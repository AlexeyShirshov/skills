import { z } from "zod"
import { pdcaPayload, Ref } from "./pdca-artifacts.js"
import { requireConversation, type NativeSession, type OpenCodePluginContext } from "./conversation.js"
import { pdcaReport, pdcaWorkerID, roleMessages } from "./pdca-roles.js"
import { errorMessage } from "../../util/redact.js"

const keyPrefix = "pending-check:"
const workerPattern = /^ses_aut_softfactory_(run_[a-z0-9_]+)_(executor|scout)$/u
const pendingSchema = z.object({ sessionID: z.string(), reportID: z.string() })
const evidenceNotice = z.object({
  kind: z.literal("check-evidence"),
  check: z.string().regex(/^msg_[a-zA-Z0-9]+$/u),
  evidence: z.array(Ref).min(1),
}).strict()

export async function registerPdcaCheckEvents(
  ctx: OpenCodePluginContext,
  signal: AbortSignal,
  resume: (
    sessionID: NativeSession["id"], runID: string, reportID: string, evidence: string,
    isPending: () => Promise<boolean>,
  ) => Promise<boolean>,
) {
  const observations = new Map<string, Promise<void>>()
  const pending = async (runID: string) =>
    pendingSchema.safeParse(await ctx.storage.get(keyPrefix + runID)).data

  async function inspect(workerID: NativeSession["id"]) {
    const match = workerPattern.exec(workerID)
    if (!match || signal.aborted) return
    const runID = match[1]!
    const role = match[2] === "executor" ? "pdca-executor" : "pdca-scout"
    const checkpoint = await pending(runID)
    if (!checkpoint) return

    const worker = await ctx.session.get({ sessionID: workerID })
    if (worker.agent !== role || worker.parentID !== checkpoint.sessionID ||
        worker.projectID !== ctx.location.project.id || worker.location.directory !== ctx.location.directory ||
        ("workspaceID" in worker.location ? worker.location.workspaceID : undefined) !== ctx.location.workspaceID ||
        worker.metadata?.source !== "soft-factory" || worker.metadata.runID !== runID) return
    const parent = await requireConversation(ctx, worker.parentID)
    const messages = await roleMessages(ctx, workerID)
    for (const message of messages.filter((item) => item.type === "user").reverse()) {
      const report = pdcaReport(messages, message.id, role)
      if (!report) continue
      let notice: z.infer<typeof evidenceNotice> | undefined
      try {
        notice = evidenceNotice.safeParse(pdcaPayload(report.text)).data
      } catch {
        continue
      }
      if (!notice || notice.check !== checkpoint.reportID) continue
      const key = `check-evidence-notice:${runID}:${report.id}`
      if (await ctx.storage.get(key)) continue
      const isPending = async () => !signal.aborted && (await pending(runID))?.reportID === checkpoint.reportID
      if (!await isPending()) return
      const evidence = JSON.stringify({ source: { sessionID: workerID, reportID: report.id }, evidence: notice.evidence })
      if (await resume(parent.id, runID, notice.check, evidence, isPending) && !signal.aborted) {
        await ctx.storage.set(key, true)
      }
    }
  }

  async function inspectWorkers(runID: string, sessionID: NativeSession["id"]) {
    const { data: children } = await ctx.session.list({ parentID: sessionID })
    for (const role of ["pdca-executor", "pdca-scout"] as const) {
      const id = pdcaWorkerID(runID, role)
      if (children.some((child) => child.id === id)) observe(id)
    }
  }

  async function inspectPending() {
    let after: string | undefined
    do {
      const page = await ctx.storage.scan({ prefix: keyPrefix, after, limit: 100 })
      for (const { key, value } of page.entries) {
        const checkpoint = pendingSchema.safeParse(value).data
        if (checkpoint) await inspectWorkers(key.slice(keyPrefix.length), checkpoint.sessionID as NativeSession["id"])
      }
      after = page.next
    } while (after && !signal.aborted)
  }

  function observe(sessionID: NativeSession["id"]) {
    const runID = workerPattern.exec(sessionID)?.[1]
    if (!runID) return
    const previous = observations.get(runID) ?? Promise.resolve()
    const next = previous.then(() => inspect(sessionID)).catch(log).finally(() => {
      if (observations.get(runID) === next) observations.delete(runID)
    })
    observations.set(runID, next)
  }
  function log(error: unknown) {
    if (!signal.aborted) console.error(`soft-factory: CHECK evidence notification: ${errorMessage(error)}`)
  }

  await ctx.session.hook("context", async (event) => {
    const match = workerPattern.exec(event.sessionID)
    if (!match || event.agent !== `pdca-${match[2]}`) return
    const checkpoint = await pending(match[1]!)
    if (!checkpoint) return
    event.system.push({
      type: "text",
      text: `Soft Factory CHECK ${checkpoint.reportID} is pending. If this turn separately authorizes confirming changed availability for that exact CHECK and assigns no other transport receipt, return your observations and end with SOFT-FACTORY {"kind":"check-evidence","check":"${checkpoint.reportID}","evidence":[{"path":"...","sha256":"..."}]}. Use existing evidence for the same candidate. Do not probe, start work or produce this notice merely because CHECK is pending.`,
    })
  })

  void (async () => {
    for await (const event of ctx.event.subscribe({ types: ["session.execution.succeeded"], signal })) {
      if (workerPattern.test(event.data.sessionID)) observe(event.data.sessionID as NativeSession["id"])
    }
  })().catch(log)
  void inspectPending().catch(log)

  async function update(runID: string, sessionID: NativeSession["id"], reportID?: string) {
    const previous = await pending(runID)
    if (!reportID) {
      if (previous) await ctx.storage.remove(keyPrefix + runID)
    } else if (previous?.reportID !== reportID) {
      await ctx.storage.set(keyPrefix + runID, { sessionID, reportID })
      // Include reports that finished while the blocker was being recorded.
      void inspectWorkers(runID, sessionID).catch(log)
    }
  }
  return { pending, update }
}
