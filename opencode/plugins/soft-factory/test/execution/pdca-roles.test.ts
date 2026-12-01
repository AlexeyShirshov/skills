import { expect, it } from "vitest"
import { pdcaReport, pdcaTurn } from "../../src/adapters/opencode/pdca-roles.js"
import type { SessionMessage } from "../../src/adapters/opencode/types.js"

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
