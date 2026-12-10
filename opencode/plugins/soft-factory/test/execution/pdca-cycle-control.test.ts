import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it } from "vitest"
import { controlPdcaCycle } from "../../src/adapters/opencode/pdca-cycle-control.js"
import type { PdcaDrive, pdcaTurns } from "../../src/adapters/opencode/pdca-roles.js"
import { sha256 } from "../../src/util/hash.js"

it("routes correction, repeat-defect consultation, and a contract revision using the same cycle", async () => {
  const root = await mkdtemp(join(tmpdir(), "pdca-cycle-control-"))
  try {
    const skill = join(root, "pdca")
    await mkdir(join(skill, "references"), { recursive: true })
    await writeFile(join(skill, "references", "escalate.md"), "# ESCALATE\n\nFull expert protocol fixture.\n")
    const evidenceBase = ".pdca/task"
    const ref = (kind: string, text: string, version = 1) => ({
      path: `${evidenceBase}/rv${version}/${kind}-${sha256(text)}.md`,
      sha256: sha256(text),
    })
    const envelope = (value: object) => `SOFT-FACTORY ${JSON.stringify(value)}`
    const plan = ref("report", "Original plan")
    const revised = ref("report", "Exact revised plan", 2)
    const firstFinding = "Confirmed implementation defect."
    const repeatedFinding = "The same implementation defect recurred after its fix."
    const contractFinding = "After reviewing the expert's limits, CHECK finds a criteria defect."
    const candidate1 = ref("check", "first candidate")
    const candidate2 = ref("check", "corrected candidate")
    const consulted = ref("check", "same candidate with expert advice")
    const candidate3 = ref("check", "candidate under revised plan", 2)
    const retrospective = ref("check", "retrospective", 2)
    const order: string[] = []
    const saved = new Map<string, Awaited<ReturnType<ReturnType<typeof pdcaTurns>>>>()
    let phase = "PLAN"
    let outcome = "pending"
    let recorded = { N: 1, r: 1, n: 1, rv: 1 }
    let boundRevision = 1

    const invoke: ReturnType<typeof pdcaTurns> = async (agent, key, brief, beforeSend) => {
      const old = saved.get(key)
      if (old) return old
      await beforeSend?.()
      order.push(`${agent}:${key}`)
      let text: string
      if (key === "do") text = envelope({ packet: candidate1 })
      else if (brief === JSON.stringify(candidate1)) text = firstFinding
      else if (key === "record-check") {
        phase = "DO"
        recorded = { ...recorded, n: 2 }
        text = envelope({ route: "do", check: ref("report", firstFinding), state: recorded, defect: "bug-1" })
      } else if (key === "do:r1:n2") {
        expect(brief).toContain(JSON.stringify(plan))
        expect(brief).toContain(JSON.stringify(ref("report", firstFinding)))
        text = envelope({ packet: candidate2 })
      } else if (brief === JSON.stringify(candidate2)) text = repeatedFinding
      else if (key === "record-check:r1:n2") {
        text = envelope({ route: "escalate", check: ref("report", repeatedFinding), state: recorded, input: "Narrow question about bug-1 and its fix." })
      } else if (key.startsWith("escalate:expert:")) {
        expect(brief).toContain("# ESCALATE\n\nFull expert protocol fixture.")
        expect(brief).toContain("Narrow question about bug-1 and its fix.")
        text = "Advice: reconsider the criterion; I issue no product verdict."
      } else if (key.startsWith("record-expert:")) {
        expect(brief).toContain("Exact expert source:")
        text = envelope({ packet: consulted })
      } else if (brief === JSON.stringify(consulted)) text = contractFinding
      else if (key.startsWith("record-check:expert:")) {
        text = envelope({ route: "plan", check: ref("report", contractFinding) })
      } else if (key.startsWith("revise-plan:")) {
        expect(brief).toContain(contractFinding)
        text = "Exact revised plan"
      } else if (key.startsWith("record-revision:")) {
        phase = "PLAN"
        recorded = { N: 1, r: 2, n: 1, rv: 2 }
        text = envelope({ plan: revised, state: recorded })
      } else if (key === "do:r2:n1") {
        expect(brief).toContain(JSON.stringify(revised))
        text = envelope({ packet: candidate3 })
      } else if (brief === JSON.stringify(candidate3)) text = "Accepted."
      else if (key === "record-check:r2:n1") text = envelope({ verdict: "accepted", packet: retrospective })
      else if (brief === JSON.stringify(retrospective)) text = "Lessons recorded."
      else if (key === "close-act") {
        phase = "ACT"
        outcome = "accepted"
        text = envelope({ state: "completed" })
      } else throw new Error(`Unexpected dispatch: ${agent}/${key}`)
      const report = { id: key, sessionID: agent, text, brief }
      saved.set(key, report)
      return report
    }
    const input = {
      pdcaPath: join(skill, "SKILL.md"), task: "Original task",
      notify: async () => undefined,
    } as unknown as PdcaDrive
    const original = {
      input, invoke, plan, root, statusPath: ".pdca/status/task-1.md", evidenceBase, profile: "contract: pdca",
      overlayInstructions: "", plannerInstructions: "", collection: true,
      async rebindPlan(revision: { plan: typeof revised; state: typeof recorded }) {
        expect(revision.plan).toEqual(revised)
        expect(revision.state).toEqual(recorded)
        boundRevision = revision.state.r
      },
      assessRevision: () => ({}),
      requireStatus: async () => [
        `- cycle: \`N=${recorded.N}\` · revision: \`r=${recorded.r}\` · attempt: \`n=${recorded.n}\``,
        `- phase: \`${phase}\` · record: \`${phase === "ACT" ? "completed" : "open"}\` · outcome: \`${outcome}\``,
      ].join("\n"),
    }
    const requireBinding = async ({ r }: typeof recorded) => { expect(boundRevision).toBe(r) }
    await expect(controlPdcaCycle(original, requireBinding)).resolves.toBe("accepted")
    expect(order.filter((step) => step.startsWith("pdca-executor:do"))).toEqual([
      "pdca-executor:do", "pdca-executor:do:r1:n2", "pdca-executor:do:r2:n1",
    ])
    expect(order.filter((step) => step.startsWith("pdca-escalate:"))).toHaveLength(1)
    const count = order.length
    await expect(controlPdcaCycle(original, requireBinding)).resolves.toBe("accepted")
    expect(order).toHaveLength(count)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it("does not admit a fourth DO attempt even if a transport receipt requests it", async () => {
  const evidenceBase = ".pdca/task"
  const ref = (kind: string, text: string) => ({
    path: `${evidenceBase}/rv1/${kind}-${sha256(text)}.md`, sha256: sha256(text),
  })
  const finding = "Confirmed implementation defect."
  const started: number[] = []
  let next = 1
  const invoke: ReturnType<typeof pdcaTurns> = async (agent, key, brief, beforeSend) => {
    await beforeSend?.()
    let result: object | undefined
    if (key === "do" || key.startsWith("do:")) {
      started.push(next)
      result = { packet: ref("check", `Candidate ${next}`) }
    }
    if (key.startsWith("record-check")) {
      next++
      result = {
        route: "do", defect: `defect-${next}`, check: ref("report", finding),
        state: { N: 1, r: 1, n: next, rv: 1 },
      }
    }
    return { id: key, sessionID: agent, brief, text: result ? `SOFT-FACTORY ${JSON.stringify(result)}` : finding }
  }
  await expect(controlPdcaCycle({
    input: { notify: async () => undefined } as unknown as PdcaDrive,
    invoke, root: process.cwd(), statusPath: ".pdca/status/task-1.md", evidenceBase, plan: ref("report", "Original plan"),
    profile: "", plannerInstructions: "", overlayInstructions: "", collection: false, assessRevision: () => ({}),
    requireStatus: async () => [
      `- cycle: \`N=1\` · revision: \`r=1\` · attempt: \`n=${next}\``,
      `- phase: \`${next === 1 ? "PLAN" : "DO"}\` · record: \`open\` · outcome: \`pending\``,
    ].join("\n"),
  })).rejects.toThrow("unsupported transport receipt")
  expect(started).toEqual([1, 2, 3])
})
