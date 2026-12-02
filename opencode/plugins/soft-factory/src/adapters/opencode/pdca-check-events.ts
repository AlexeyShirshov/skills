import { z } from "zod"
import { pdcaPayload, Ref } from "./pdca-artifacts.js"
import { requireConversation, type NativeSession, type OpenCodePluginContext } from "./conversation.js"
import { pdcaReport, roleMessages } from "./pdca-roles.js"
import { errorMessage } from "../../util/redact.js"
import { sha256 } from "../../util/hash.js"
import { localApi } from "./local-api.js"

const keyPrefix = "pending-check:"
const scopePrefix = "pending-scope:"
const approvalPrefix = "check-approval:"
const workerPattern = /^ses_aut_softfactory_(run_[a-z0-9_]+)_(executor|scout)(?:_i[a-f0-9]{24})?$/u
const pendingSchema = z.object({ sessionID: z.string(), reportID: z.string() })
const approvalSchema = pendingSchema.extend({
  runID: z.string(), directory: z.string(), verification: z.string().optional(), scope: z.literal(true).optional(),
})
const formSchema = z.object({
  data: z.object({
    state: z.discriminatedUnion("status", [
      z.object({ status: z.literal("pending") }),
      z.object({ status: z.literal("cancelled") }),
      z.object({ status: z.literal("answered"), answer: z.object({
        approved: z.boolean().optional(), verification: z.string().trim().max(8000).optional(),
        scope: z.string().trim().min(1).max(8000).optional(),
      }) }),
    ]),
  }),
})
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
    isPending: () => Promise<boolean>, intent?: "verification" | "scope",
  ) => Promise<boolean>,
) {
  const observations = new Map<string, Promise<void>>()
  const approvals = new Set<string>()
  const pending = async (runID: string, scope?: true) =>
    pendingSchema.safeParse(await ctx.storage.get((scope ? scopePrefix : keyPrefix) + runID)).data
  const scopeAnswerKey = (runID: string, reportID: string) => `scope-answer:${runID}:${reportID}`
  const formPath = (sessionID: string) => `/api/session/${encodeURIComponent(sessionID)}/form`

  async function inspectApproval(id: string) {
    if (approvals.has(id) || signal.aborted) return
    approvals.add(id)
    try {
      const key = approvalPrefix + id
      const request = approvalSchema.safeParse(await ctx.storage.get(key)).data
      if (!request || request.directory !== ctx.location.directory) return
      const { runID, reportID, sessionID } = request
      const isPending = async () => {
        const current = await pending(runID, request.scope)
        return !signal.aborted && current?.reportID === reportID && current.sessionID === sessionID
      }
      if (!await isPending()) {
        await ctx.storage.remove(key)
        return
      }
      const parent = await requireConversation(ctx, sessionID as NativeSession["id"])
      const result = await localApi(ctx.location.directory, "GET", `${formPath(sessionID)}/${encodeURIComponent(id)}`)
      const { state } = formSchema.parse(result).data
      if (state.status === "pending") return
      if (state.status === "answered" && request.scope && state.answer.scope) {
        await ctx.storage.set(scopeAnswerKey(runID, reportID), state.answer.scope)
        if (!await resume(parent.id, runID, reportID, state.answer.scope, isPending, "scope")) return
      } else if (state.status === "answered" && !request.scope && state.answer.approved) {
        const verification = request.verification ?? state.answer.verification
        if (verification && !verification.startsWith("--") &&
            !await resume(parent.id, runID, reportID, verification, isPending, "verification")) return
      }
      await ctx.storage.set(key, true)
    } finally {
      approvals.delete(id)
    }
  }

  async function ask(runID: string, sessionID: NativeSession["id"], reportID: string, reason: string, verification?: string, scope?: true) {
    const parts = [runID, reportID, reason, verification, ...(scope ? ["scope"] : [])]
    const id = `frm_softfactory_${sha256(JSON.stringify(parts)).slice(0, 24)}`
    const key = approvalPrefix + id
    if (await ctx.storage.get(key)) return
    await ctx.storage.set(key, {
      runID, sessionID, reportID, directory: ctx.location.directory,
      ...(verification ? { verification } : {}), ...(scope ? { scope } : {}),
    })
    try {
      await localApi(ctx.location.directory, "POST", formPath(sessionID), {
        id,
        title: scope ? "Soft Factory · Clarify campaign scope" : "Soft Factory · Authorize verification for the pending CHECK?",
        fields: scope ? [{
          key: "scope", type: "string", required: true, minLength: 1, maxLength: 8000,
          title: "Which scope applies?", description: reason,
        }] : [
          {
            key: "approved", type: "boolean", title: "Authorize verification",
            description: verification ? `${reason}\n\n${verification}` : reason,
          },
          ...(verification ? [] : [{
            key: "verification", type: "string", required: true, minLength: 1, maxLength: 8000,
            when: [{ key: "approved", op: "eq", value: true }],
            title: "What may Soft Factory do?",
            description: "Name the exact test resource and the verification you authorize. Do not include credentials.",
          }]),
        ],
      })
    } catch (error) {
      await ctx.storage.remove(key)
      log(error)
    }
  }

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
    let cursor: string | undefined
    do {
      const page = await ctx.session.list({ parentID: sessionID, limit: 100, cursor })
      for (const child of page.data) {
        if (workerPattern.exec(child.id)?.[1] === runID) observe(child.id)
      }
      cursor = page.cursor?.next ?? undefined
    } while (cursor && !signal.aborted)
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
    for await (const event of ctx.event.subscribe({ types: ["session.execution.succeeded", "form.replied"], signal })) {
      if (event.type === "form.replied") {
        void inspectApproval(event.data.id).catch(log)
      } else if (workerPattern.test(event.data.sessionID)) {
        observe(event.data.sessionID as NativeSession["id"])
      }
    }
  })().catch(log)
  void (async () => {
    let after: string | undefined
    do {
      const page = await ctx.storage.scan({ prefix: approvalPrefix, after, limit: 100 })
      for (const { key } of page.entries) void inspectApproval(key.slice(approvalPrefix.length)).catch(log)
      after = page.next
    } while (after && !signal.aborted)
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

  async function scopeQuestion(runID: string, sessionID: NativeSession["id"], reportID: string, question: string) {
    const answer = await ctx.storage.get(scopeAnswerKey(runID, reportID))
    if (typeof answer === "string") return answer
    await ctx.storage.set(scopePrefix + runID, { sessionID, reportID })
    await ask(runID, sessionID, reportID, question, undefined, true)
  }

  return { pending, update, ask, scopeQuestion, clearScope: (runID: string) => ctx.storage.remove(scopePrefix + runID) }
}
