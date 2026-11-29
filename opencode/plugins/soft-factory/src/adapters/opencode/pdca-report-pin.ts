import { link, mkdir, mkdtemp, realpath, rmdir, unlink, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { sha256 } from "../../util/hash.js"
import { requirePdcaDirectories, verifyPdcaArtifact, type Ref } from "./pdca-artifacts.js"
import { pdcaReport, pdcaTurnID, pdcaWorkerID, roleMessages, type PdcaDrive, type PdcaReport } from "./pdca-roles.js"
import type { OpenCodePluginContext } from "./conversation.js"

export const terminalReportPinTool = "softfactory_pin_terminal_report"
const executor = "pdca-executor"

type TerminalReportSource = Pick<PdcaDrive, "sessionID" | "runID" | "signal"> & {
  source: PdcaReport
  role: "pdca-planner" | "pdca-check"
}
export type TerminalReportPin = <T>(
  input: TerminalReportSource,
  turn: string,
  dispatch: () => Promise<T>,
) => Promise<T>

export async function registerTerminalReportPin(ctx: OpenCodePluginContext): Promise<TerminalReportPin> {
  const assignments = new Map<string, { input: TerminalReportSource; promptID: string }>()

  await ctx.session.hook("context", (event) => {
    if (event.agent !== executor || !assignments.has(event.sessionID)) delete event.tools[terminalReportPinTool]
  })
  await ctx.tool.transform((editor) => editor.add({
    name: terminalReportPinTool,
    description: "Pin the driver-assigned PLAN or ACT retrospective for this executor turn. Returns the exact workspace path and SHA-256; doesn't write cycle status.",
    input: { type: "object", properties: {}, additionalProperties: false },
    options: { codemode: false },
    async execute(_, context) {
      const assignment = assignments.get(context.sessionID)
      if (context.agent !== executor || !assignment) throw new Error("no assigned report for this terminal executor turn")
      const { input, promptID } = assignment
      const { source, role, runID, sessionID } = input
      const [worker, sourceWorker, executorMessages] = await Promise.all([
        ctx.session.get({ sessionID: context.sessionID }),
        ctx.session.get({ sessionID: pdcaWorkerID(runID, role) }),
        roleMessages(ctx, context.sessionID),
      ])
      if (worker.agent !== executor || sourceWorker.agent !== role || sourceWorker.id !== source.sessionID ||
          [worker, sourceWorker].some((session) =>
            session.parentID !== sessionID || session.projectID !== ctx.location.project.id ||
            session.location.directory !== ctx.location.directory ||
            ("workspaceID" in session.location ? session.location.workspaceID : undefined) !== ctx.location.workspaceID ||
            session.metadata?.source !== "soft-factory" || session.metadata.runID !== runID) ||
          executorMessages.filter((message) => message.type === "user").at(-1)?.id !== promptID || !source.promptID) {
        throw new Error("the report pin doesn't match the current run, workspace and executor dispatch")
      }
      const report = pdcaReport(await roleMessages(ctx, sourceWorker.id), source.promptID, role)
      if (report?.id !== source.id || report.text !== source.text) throw new Error("the assigned report changed")

      const base = `.pdca/sf-${runID}`
      const evidence = `${base}/rv1`
      const digest = sha256(report.text)
      const ref = { path: `${evidence}/report-${digest}.md`, sha256: digest }
      const root = await realpath(ctx.location.directory)
      const caller = {
        sessionID: context.sessionID,
        agent: context.agent,
        source: { type: "tool", messageID: context.messageID, id: context.id } as const,
      }
      await ctx.permission.assert({ ...caller, action: terminalReportPinTool, resources: ["*"] })
      await ctx.permission.assert({
        ...caller,
        action: "edit",
        resources: [ref.path, join(root, ref.path)],
      })
      input.signal.throwIfAborted()
      context.signal.throwIfAborted()
      await pinPdcaReport(root, evidence, ref, report.text)
      return { content: JSON.stringify(ref) }
    },
  }))
  return async (input, turn, dispatch) => {
    const executorID = pdcaWorkerID(input.runID, executor)
    if (assignments.has(executorID)) throw new Error("an executor report pin is already assigned for this run")
    assignments.set(executorID, { input, promptID: pdcaTurnID(input.runID, turn) })
    try {
      return await dispatch()
    } finally {
      assignments.delete(executorID)
    }
  }
}

export async function pinPdcaReport(root: string, evidence: string, ref: Ref, text: string) {
  const base = dirname(evidence)
  try {
    await verifyPdcaArtifact(root, ref, ref.path)
    return
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
  }
  for (const dir of [".pdca", base, evidence]) {
    await requirePdcaDirectories(root, [base, evidence])
    await mkdir(join(root, dir), { mode: 0o700 }).catch(allowExisting)
  }
  await requirePdcaDirectories(root, [base, evidence])
  const scratch = await mkdtemp(join(root, evidence, ".pin-"))
  const source = join(scratch, "report")
  try {
    await writeFile(source, text, { flag: "wx", mode: 0o600 })
    await link(source, join(root, ref.path)).catch(allowExisting)
    await verifyPdcaArtifact(root, ref, ref.path)
  } finally {
    await unlink(source).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error
    })
    await rmdir(scratch)
  }
}

function allowExisting(error: NodeJS.ErrnoException) {
  if (error.code !== "EEXIST") throw error
}
