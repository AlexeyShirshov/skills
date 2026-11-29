import { Agent } from "@opencode/plugin"
import { isAbsolute } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { sha256 } from "../../util/hash.js"
import { errorMessage } from "../../util/redact.js"
import type { TerminalReportPin } from "./pdca-report-pin.js"
import { requireConversation, type NativeSession, type OpenCodePluginContext } from "./conversation.js"
import type { SessionMessage } from "./types.js"

export type PdcaRole = "pdca-planner" | "pdca-executor" | "pdca-check" | "pdca-scout" | "pdca-escalate"
export type PdcaReport = { sessionID: string; id: string; text: string; promptID?: string }
export const pdcaSource = (report: PdcaReport) => JSON.stringify({ sessionID: report.sessionID, messageID: report.id })

export async function requirePdcaSkill(ctx: OpenCodePluginContext, sessionID: string, id: string) {
  await ctx.permission.assert({ sessionID, action: "skill", resources: [id] })
  const skill = (await ctx.skill.list()).data.find((item) => item.id === id)
  if (!skill || !skill.content.trim() || !isAbsolute(skill.path)) {
    throw new Error(`OpenCode did not resolve the full "${id}" skill`)
  }
  return skill
}

export async function requirePdcaRole(
  ctx: OpenCodePluginContext,
  sessionID: string,
  agent: PdcaRole,
) {
  await ctx.permission.assert({ sessionID, action: "subagent", resources: [agent] })
  const { data: agents } = await ctx.agent.list()
  const role = agents.find(({ id }) => id === agent)
  if (!role || role.hidden || (role.mode !== "subagent" && role.mode !== "all")) {
    throw new Error(`the native ${agent} subagent is unavailable`)
  }
  // A native subagent without its own model inherits the orchestrator's
  // model. The visible chat is only the transport parent here.
  const model = role.model ?? agents.find(({ id }) => id === "pdca-orchestrator")?.model
  if (!model || !(await ctx.model.list()).data.some((candidate) =>
    candidate.providerID === model.providerID && candidate.id === model.id)) {
    throw new Error(`no available configured model for ${agent}`)
  }
  return model
}

export async function pdcaChild(
  ctx: OpenCodePluginContext,
  parent: NativeSession,
  agent: PdcaRole,
  id: NativeSession["id"],
  metadata: Record<string, string>,
): Promise<NativeSession> {
  const model = await requirePdcaRole(ctx, parent.id, agent)
  const restrictions = (parent.permissions ?? []).filter((rule) => rule.effect !== "allow")
  const child = await ctx.session.create({
    id, parentID: parent.id, agent: Agent.ID.make(agent), model,
    title: `Soft Factory · ${agent}`,
    metadata,
    permissions: restrictions,
  })
  if (child.id !== id || child.parentID !== parent.id || child.agent !== agent ||
      child.projectID !== parent.projectID || child.location.directory !== parent.location.directory ||
      Object.entries(metadata).some(([key, value]) => child.metadata?.[key] !== value)) {
    throw new Error(`OpenCode did not resolve the assigned ${agent} child`)
  }
  const rules = child.permissions ?? []
  const missing = restrictions.filter((rule) => !rules.some((present) => isDeepStrictEqual(rule, present)))
  if (missing.length) await ctx.session.update({ sessionID: child.id, permissions: [...rules, ...missing] })
  return child
}

export async function roleMessages(ctx: OpenCodePluginContext, workerID: NativeSession["id"]): Promise<readonly SessionMessage[]> {
  return await ctx.session.context({ sessionID: workerID }) as unknown as readonly SessionMessage[]
}

export function pdcaReport(messages: readonly SessionMessage[], promptID: string, agent: PdcaRole) {
  const start = messages.findIndex((message) => message.type === "user" && message.id === promptID)
  if (start < 0) return
  const end = messages.findIndex((message, index) => index > start && (message.type === "idle" || message.type === "user"))
  if (end < 0 || messages[end]?.type !== "idle" || messages[end]?.outcome !== "succeeded") return
  const report = messages.slice(start + 1, end).reverse().find((message) => message.type === "assistant")
  if (report?.agent !== agent) return
  const texts = (report.content ?? []).filter((part) => part.type === "text")
  if (texts.length !== 1 || !texts[0]?.text?.trim()) return
  return { id: report.id, text: texts[0].text, promptID }
}

export async function sendPdcaBrief(
  ctx: OpenCodePluginContext, workerID: NativeSession["id"], promptID: string, text: string,
): Promise<void> {
  try {
    await ctx.session.prompt({ sessionID: workerID, id: promptID as never, text, delivery: "queue" })
  } catch (error) {
    throw new Error(`admission uncertain for ${workerID}/${promptID}; inspect before retrying: ${errorMessage(error)}`)
  }
}

export type PdcaDrive = {
  ctx: OpenCodePluginContext
  sessionID: string
  runID: string
  pdcaPath: string
  task: string
  plan: PdcaReport
  terminalReportPin?: TerminalReportPin
  suppliedFacts?: { reportID: string; text: string }
  signal: AbortSignal
  notify: (text: string) => Promise<unknown>
}

export function pdcaWorkerID(runID: string, agent: PdcaRole): NativeSession["id"] {
  const suffix = agent === "pdca-planner" ? "" : `_${agent.slice(5)}`
  return `ses_aut_softfactory_${runID}${suffix}` as NativeSession["id"]
}

export function pdcaTurnID(runID: string, turn: string) {
  return `msg_sf_${sha256(`${runID}:${turn}`).slice(0, 24)}`
}

export function pdcaTurns({ ctx, sessionID, runID, signal }: PdcaDrive) {
  return async (agent: PdcaRole, turn: string, brief: string, beforeSend?: () => Promise<void>): Promise<PdcaReport & { brief: string }> => {
    signal.throwIfAborted()
    const parent = await requireConversation(ctx, sessionID)
    const id = pdcaWorkerID(runID, agent)
    const session = await pdcaChild(ctx, parent, agent, id, { source: "soft-factory", runID })
    const promptID = pdcaTurnID(runID, turn)
    const messages = await roleMessages(ctx, id)
    const { busy: busyAt, idle: idleAt } = session.time
    // Fast turns can start and end in the same millisecond.
    const busy = busyAt !== undefined &&
      (busyAt > (idleAt ?? -1) || (busyAt === idleAt && messages.at(-1)?.type !== "idle"))
    const prior = messages.find((message) => message.type === "user" && message.id === promptID)
    if (prior) {
      const existing = pdcaReport(messages, promptID, agent)
      if (existing) return { ...existing, sessionID: id, brief: prior.text ?? "" }
      if (!busy) throw new Error(`cannot reconcile ${turn} in ${id}/${promptID}`)
    } else {
      if (messages.length && busy) throw new Error(`${agent} is still working in ${id}`)
      await beforeSend?.()
      signal.throwIfAborted()
      await sendPdcaBrief(ctx, id, promptID, brief)
    }
    await ctx.session.wait({ sessionID: id }, { signal })
    signal.throwIfAborted()
    const report = pdcaReport(await roleMessages(ctx, id), promptID, agent)
    if (!report) throw new Error(`${agent} supplied no completed report for ${id}/${promptID}`)
    return { ...report, sessionID: id, brief: prior?.text ?? brief }
  }
}
