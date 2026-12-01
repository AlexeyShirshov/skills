import { expect, it } from "vitest"
import { pdcaReport } from "../../src/adapters/opencode/pdca-roles.js"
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
