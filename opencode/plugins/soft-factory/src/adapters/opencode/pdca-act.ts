import { randomUUID } from "node:crypto"
import { rename, unlink, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { sha256 } from "../../util/hash.js"
import { readPdcaArtifact, verifyPdcaArtifact, type Ref } from "./pdca-artifacts.js"
import { pinPdcaReport } from "./pdca-report-pin.js"
import { pdcaReport, pdcaWorkerID, roleMessages, type PdcaDrive, type PdcaReport } from "./pdca-roles.js"

const executor = "pdca-executor"
const pendingLessons = "pending: retrospective not yet conducted"

export function actPreparation(outcome: string): string {
  return [
    `Only when recording ACT with outcome ${outcome}, prepare closure in this turn.`,
    `Use the exact current-state line: ${actState("open", outcome)}`,
    "Keep the canonical cycle, revision and attempt line.",
    "Write the complete already-determined outcome, evidence, limitations and handoff in ## ACT record now.",
    `Leave ## Lessons learned as exactly \`${pendingLessons}\`. The executor adapter adds the completion marker and retrospective reference once the independent retrospective finishes.`,
    'Include "actReady":true in your transport receipt only after writing this prepared ACT.',
  ].join("\n")
}

function actState(record: "open" | "completed", outcome: string): string {
  return `- phase: \`ACT\` · record: \`${record}\` · outcome: \`${outcome}\``
}

export type PreparedPdcaAct = {
  input: PdcaDrive
  root: string
  statusPath: string
  origin: PdcaReport
  outcome: string
  counters: { N: number; r: number; n: number }
}

export async function finalizePreparedAct(
  prepared: PreparedPdcaAct, evidence: string, plan: Ref, lessons: PdcaReport,
): Promise<void> {
  const { input: { ctx, sessionID, runID, signal }, root, statusPath, origin, outcome, counters } = prepared
  const workerID = pdcaWorkerID(runID, executor)
  const [worker, messages] = await Promise.all([ctx.session.get({ sessionID: workerID }), roleMessages(ctx, workerID)])
  const latest = messages.filter((message) => message.type === "user").at(-1)
  const saved = origin.promptID && pdcaReport(messages, origin.promptID, executor)
  if (worker.id !== origin.sessionID || worker.agent !== executor || worker.parentID !== sessionID ||
      worker.projectID !== ctx.location.project.id || worker.location.directory !== ctx.location.directory ||
      ("workspaceID" in worker.location ? worker.location.workspaceID : undefined) !== ctx.location.workspaceID ||
      worker.metadata?.source !== "soft-factory" || worker.metadata.runID !== runID ||
      latest?.id !== origin.promptID || !saved || saved.id !== origin.id || saved.text !== origin.text ||
      (worker.time.busy ?? -1) > (worker.time.idle ?? -1)) {
    throw new Error("the saved ACT preparation is not the assigned executor's completed turn")
  }
  const evidencePrefix = `.pdca/sf-${runID}/rv`
  if (statusPath !== `.pdca/status/sf-${runID}-${counters.N}.md` ||
      !evidence.startsWith(evidencePrefix) || !/^[1-9]\d*$/u.test(evidence.slice(evidencePrefix.length))) {
    throw new Error("the prepared ACT does not match the assigned status and evidence paths")
  }

  const digest = sha256(lessons.text)
  const ref = { path: `${evidence}/report-${digest}.md`, sha256: digest }
  const original = await readPdcaArtifact(root, statusPath)
  const completed = renderClosure(original.toString("utf8"), plan, ref, outcome, counters)
  if (completed === undefined) {
    await verifyPdcaArtifact(root, ref, ref.path)
    return
  }

  await ctx.permission.assert({
    sessionID: workerID,
    agent: worker.agent,
    action: "edit",
    resources: [statusPath, join(root, statusPath), ref.path, join(root, ref.path)],
  })
  signal.throwIfAborted()
  await pinPdcaReport(root, evidence, ref, lessons.text)
  const temporary = join(root, dirname(statusPath), `.${runID}.${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, completed, { flag: "wx", mode: 0o600 })
    if (!(await readPdcaArtifact(root, statusPath)).equals(original)) {
      throw new Error("the prepared ACT status changed before closure")
    }
    signal.throwIfAborted()
    await rename(temporary, join(root, statusPath))
  } finally {
    await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error
    })
  }
}

function renderClosure(status: string, plan: Ref, ref: Ref, outcome: string, { N, r, n }: PreparedPdcaAct["counters"]) {
  const eol = status.includes("\r\n") ? "\r\n" : "\n"
  const lines = status.split(eol)
  const current = lines.indexOf("## Current state")
  const task = lines.indexOf("## Original task", current + 1)
  const planStart = lines.lastIndexOf("## PLAN record")
  const approval = lines.indexOf("## Approval record", planStart + 1)
  const act = lines.lastIndexOf("## ACT record")
  const lessons = lines.lastIndexOf("## Lessons learned")
  const revision = lines.indexOf("## Revision history", lessons + 1)
  const progress = lines.lastIndexOf("## Progress log")
  const state = lines.slice(current + 1, task)
  const frozen = lines.slice(planStart + 1, approval).join(eol)
  const counters = `- cycle: \`N=${N}\` · revision: \`r=${r}\` · attempt: \`n=${n}\``
  const phase = state.findIndex((line) => line.startsWith("- phase: "))
  if (!(current >= 0 && task > current && planStart > task && approval > planStart &&
        act > approval && lessons > act && revision > lessons && progress > revision) ||
      !frozen.includes(plan.path) || !frozen.includes(plan.sha256) ||
      !state.some((line) => line.replaceAll("`", "") === counters.replaceAll("`", "")) ||
      phase < 0 || state.slice(phase + 1).some((line) => line.startsWith("- phase: "))) {
    throw new Error("the prepared ACT status does not match the cycle and frozen PLAN")
  }
  const reference = JSON.stringify(ref)
  const lessonBody = lines.slice(lessons + 1, revision).join(eol).trim()
  const completed = actState("completed", outcome)
  const marker = `\`completed; outcome: ${outcome}\``
  if (state[phase] === completed && lessonBody === reference && lines[act + 2] === marker) return
  const actBody = lines.slice(act + 1, lessons).join(eol).trim()
  if (state[phase]!.replaceAll("`", "") !== actState("open", outcome).replaceAll("`", "")) {
    throw new Error("the executor has not prepared ACT for this outcome and retrospective")
  }
  if (![pendingLessons, `\`${pendingLessons}\``].includes(lessonBody) ||
      !actBody || /^`?pending(?:\b|$)/u.test(actBody)) {
    throw new Error("the prepared ACT needs a final outcome narrative and a pending Lessons learned section")
  }
  lines[current + 1 + phase] = completed
  lines.splice(lessons + 1, revision - lessons - 1, "", reference, "")
  lines.splice(act + 1, 0, "", marker)
  const text = lines.join(eol)
  return text + (text.endsWith(eol) ? "" : eol) +
    `${new Date().toISOString()} | ACT | revision ${r} | attempt ${n} | ACT completed (${outcome}) | ${ref.path}` + eol
}
