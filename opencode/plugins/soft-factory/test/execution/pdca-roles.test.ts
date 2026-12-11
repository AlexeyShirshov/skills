import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it } from "vitest"
import { regatherPdcaEvidence } from "../../src/adapters/opencode/pdca-cycle-control.js"
import { pdcaReport, pdcaTurn } from "../../src/adapters/opencode/pdca-roles.js"
import type { SessionMessage } from "../../src/adapters/opencode/types.js"
import { sha256 } from "../../src/util/hash.js"

it("reconciles DO after a child goes idle with background work still running", () => {
  const childID = "ses_child"
  const idle: SessionMessage = { id: "idle", type: "idle", outcome: "succeeded" }
  const assistant = (id: string, text: string): SessionMessage => ({
    id, type: "assistant", agent: "pdca-executor", content: [{ type: "text", text }],
  })
  const notice = (state: "running" | "completed"): SessionMessage => ({
    id: state, type: "synthetic",
    metadata: { source: "subagent", childID, state: "completed" },
    text: `<background-result kind="subagent" sessionID="${childID}" state="${state}">`,
  })
  const transcript: SessionMessage[] = [
    { id: "do", type: "user" },
    {
      id: "launch", type: "assistant", agent: "pdca-executor",
      content: [{ type: "tool", name: "subagent", state: { metadata: { sessionID: childID, status: "running" } } }],
    },
    assistant("started", "Implementation started."),
    idle,
  ]
  const report = () => pdcaReport(transcript, "do", "pdca-executor")
  expect(report()).toBeUndefined()
  transcript.push(notice("running"), assistant("progress", "Implementation done; tests still running."), idle)
  expect(report()).toBeUndefined()
  transcript.push(notice("completed"), assistant("final", 'SOFT-FACTORY {"packet":{"path":"candidate","sha256":"digest"}}'), idle)
  expect(report()?.id).toBe("final")
})

it("waits for the assigned shell job instead of treating the first DO idle as completion", () => {
  const shellID = "sh_tests"
  const idle: SessionMessage = { id: "idle", type: "idle", outcome: "succeeded" }
  const executor = (id: string, content: NonNullable<SessionMessage["content"]>): SessionMessage => ({
    id, type: "assistant", agent: "pdca-executor", content,
  })
  const completion = (id: string): SessionMessage => ({
    id: `notice-${id}`, type: "synthetic", metadata: { source: "shell", shellID: id, state: "completed" },
  })
  const transcript: SessionMessage[] = [
    { id: "do", type: "user" },
    executor("launch", [{ type: "tool", name: "shell", state: { metadata: { shellID, status: "running" } } }]),
    executor("progress", [{ type: "text", text: "Tests still running." }]),
    idle,
    completion("sh_unrelated"),
  ]
  const turn = () => pdcaTurn(transcript, "do", "pdca-executor")
  expect(turn()).toEqual({ report: undefined, pending: true })
  transcript.push(completion(shellID))
  expect(turn()).toEqual({ report: undefined, pending: true })
  transcript.push(executor("final", [{ type: "text", text: 'SOFT-FACTORY {"packet":{"path":"candidate","sha256":"digest"}}' }]), idle)
  expect(turn()).toMatchObject({ pending: false, report: { id: "final", promptID: "do" } })
})

it("distinguishes an assignment lost to compaction from a turn that already ran tools", () => {
  const prompt: SessionMessage = { id: "gather", type: "user" }
  const compaction: SessionMessage = { id: "summary", type: "compaction" }
  const reply: SessionMessage = {
    id: "reply", type: "assistant", agent: "pdca-executor",
    content: [{ type: "text", text: "No new assignment was provided." }],
  }
  const idle: SessionMessage = { id: "idle", type: "idle", outcome: "succeeded" }
  const tool: SessionMessage = {
    id: "tool", type: "assistant", agent: "pdca-executor", content: [{ type: "tool", name: "shell" }],
  }
  const report = (...messages: SessionMessage[]) => pdcaReport(messages, prompt.id, "pdca-executor")
  expect(report(compaction, reply, idle)).toBeUndefined()
  expect(report(prompt, compaction, reply, idle)).toMatchObject({ id: "reply", compactedWithoutTools: true })
  expect(report(prompt, tool, compaction, reply, idle)?.compactedWithoutTools).toBeUndefined()
  expect(report(prompt, compaction, tool, reply, idle)?.compactedWithoutTools).toBeUndefined()
})

it("recognizes a saved 401 as retryable only before any tool ran", () => {
  const prompt: SessionMessage = { id: "record-plan", type: "user" }
  const rejected: SessionMessage = {
    id: "idle", type: "idle", outcome: "failed", error: { type: "provider.auth", status: 401 },
  }
  const tool: SessionMessage = {
    id: "tool", type: "assistant", agent: "pdca-executor", content: [{ type: "tool", name: "shell" }],
  }
  const next: SessionMessage = { id: "after-auth", type: "user" }
  const result = (...tail: SessionMessage[]) => pdcaTurn([prompt, ...tail], prompt.id, "pdca-executor")
  expect(result(rejected, next)).toMatchObject({ authFailedBeforeTools: true })
  expect(result(tool, rejected, next).authFailedBeforeTools).toBeFalsy()
  expect(result({ ...rejected, error: { type: "provider.auth", status: 403 } }).authFailedBeforeTools).toBeFalsy()
})

it("limits repeated CHECK work without blocking a different action for the same criterion", async () => {
  const root = await mkdtemp(join(tmpdir(), "soft-factory-regather-"))
  try {
    const evidence = ".pdca/step/rv1"
    await mkdir(join(root, evidence), { recursive: true })
    const pin = async (kind: string, text: string) => {
      const hash = sha256(text)
      const path = `${evidence}/${kind}-${hash}.md`
      await writeFile(join(root, path), text)
      return { path, sha256: hash }
    }
    const checked = { sessionID: "checker", id: "request", text: "Need a live SQLite ordering check for C1." }
    const check = await pin("report", checked.text)
    const packet = await pin("check", "Original candidate.")
    const renewed = await pin("check", "Same candidate with more evidence.")
    const turns: string[] = []
    const allowance = new Map<string, number>()
    let reviewed = false
    const result = await regatherPdcaEvidence({
      root, evidence, checked, packet, allowance, profile: "CHECK", suffix: ":evidence:request",
      request: { route: "regather", check, criteria: ["C1"], actions: ["live-order:sqlite", "LIVE-ORDER:SQLITE"], scout: false },
      async beforeCompactionRecovery() { reviewed = true },
      async invoke(role, turn, brief, beforeSend) {
        expect(role).toBe("pdca-executor")
        turns.push(turn)
        const reply = { sessionID: "executor", id: turn, brief }
        if (turns.length === 1) return { ...reply, text: "No assignment.", compactedWithoutTools: true }
        await beforeSend?.()
        expect(reviewed).toBe(true)
        expect(brief).toContain(packet.path)
        expect(brief).toContain(check.path)
        return { ...reply, text: `SOFT-FACTORY ${JSON.stringify({ packet: renewed })}` }
      },
    })
    expect(result).toEqual(renewed)
    expect([...allowance]).toEqual([["action:live-order:sqlite", 1]])
    expect(turns).toEqual(["check-gather:evidence:request", "check-gather:evidence:request:after-compaction"])

    const secondCheck = { ...checked, id: "second-request", text: "Retry the same SQLite check for C2." }
    const secondReport = await pin("report", secondCheck.text)
    const finalPacket = await pin("check", "Same candidate with the remaining evidence.")
    const nextRound: Parameters<typeof regatherPdcaEvidence>[0] = {
      root, evidence, allowance, profile: "CHECK", checked: secondCheck, packet: renewed,
      suffix: ":evidence:second-request",
      request: { route: "regather", check: secondReport, criteria: ["C2"], actions: ["live-order:sqlite"], scout: false },
      async invoke(role, turn, brief) {
        expect(role).toBe("pdca-executor")
        expect(brief).toContain("Re-gather rounds: action:live-order:sqlite: 2/2.")
        return {
          sessionID: "executor", id: turn, brief,
          text: `SOFT-FACTORY ${JSON.stringify({ packet: finalPacket })}`,
        }
      },
    }
    await expect(regatherPdcaEvidence(nextRound)).resolves.toEqual(finalPacket)

    const thirdCheck = { ...checked, id: "third-request", text: "C1 needs a live PostgreSQL check in addition to SQLite." }
    const thirdReport = await pin("report", thirdCheck.text)
    const postgresPacket = await pin("check", "Same candidate with PostgreSQL evidence.")
    await expect(regatherPdcaEvidence({
      ...nextRound,
      checked: thirdCheck,
      packet: finalPacket,
      suffix: ":evidence:third-request",
      request: {
        route: "regather", check: thirdReport, criteria: ["C1"],
        actions: ["live-order:sqlite", "live-order:postgresql"], scout: false,
      },
      async invoke(role, turn, brief) {
        expect(role).toBe("pdca-executor")
        expect(brief).toContain("Re-gather rounds: action:live-order:postgresql: 1/2.")
        expect(brief).toContain("Skip exhausted actions: action:live-order:sqlite.")
        return {
          sessionID: "executor", id: turn, brief,
          text: `SOFT-FACTORY ${JSON.stringify({ packet: postgresPacket })}`,
        }
      },
    })).resolves.toEqual(postgresPacket)
    await expect(regatherPdcaEvidence({
      ...nextRound,
      packet: postgresPacket,
      async invoke() { throw new Error("a spent allowance must not dispatch work") },
    })).rejects.toThrow("allowance was spent")
    expect([...allowance]).toEqual([["action:live-order:sqlite", 2], ["action:live-order:postgresql", 1]])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
