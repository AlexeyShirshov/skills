import { Agent } from "@opencode/plugin"
import { isAbsolute } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { sha256 } from "../../util/hash.js"
import { errorMessage } from "../../util/redact.js"
import type { TerminalReportPin } from "./pdca-report-pin.js"
import { pdcaHashInstruction } from "./pdca-artifacts.js"
import { requireConversation, type NativeSession, type OpenCodePluginContext } from "./conversation.js"
import type { SessionMessage } from "./types.js"
import { projectOverlayBrief } from "./pdca-project-overlay.js"
import { localApi } from "./local-api.js"

export type PdcaRole = "pdca-planner" | "pdca-executor" | "pdca-check" | "pdca-scout" | "pdca-escalate"
export type PdcaReport = {
  sessionID: string
  id: string
  text: string
  promptID?: string
  role?: PdcaRole
  compactedWithoutTools?: true
}
export const pdcaSource = (report: PdcaReport) => JSON.stringify({ sessionID: report.sessionID, messageID: report.id })
export const pdcaOriginal = (report: PdcaReport) =>
  `Original completed report ${pdcaSource(report)}. Preserve the text of this JSON string verbatim:\n${JSON.stringify(report.text)}`
export class PdcaCallerActionRequired extends Error {}

export async function requirePdcaSkill(ctx: OpenCodePluginContext, sessionID: string, id: string) {
  await ctx.permission.assert({ sessionID, action: "skill", resources: [id] })
  const skill = (await ctx.skill.list()).data.find((item) => item.id === id)
  if (!skill || !skill.content.trim() || !isAbsolute(skill.path)) {
    throw new PdcaCallerActionRequired(`OpenCode did not resolve the full "${id}" skill`)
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

const compactedHistories = new WeakMap<OpenCodePluginContext, Map<string, { last: string; messages: SessionMessage[] }>>()

export async function roleMessages(ctx: OpenCodePluginContext, workerID: NativeSession["id"]): Promise<readonly SessionMessage[]> {
  const context = await ctx.session.context({ sessionID: workerID }) as unknown as readonly SessionMessage[]
  if (!context.some((message) => message.type === "compaction")) return context

  // The plugin SDK exposes model context only. The CLI uses the local service's
  // public history endpoint, which retains prompts and replies across compaction.
  const last = context.at(-1)!
  let histories = compactedHistories.get(ctx)
  if (!histories) {
    histories = new Map()
    compactedHistories.set(ctx, histories)
  }
  const cached = histories.get(workerID)
  if (last.type === "idle" && cached?.last === last.id) return cached.messages

  const messages: SessionMessage[] = []
  let cursor: string | undefined
  do {
    const query = new URLSearchParams({ limit: "100" })
    if (cursor) query.set("cursor", cursor)
    const page = await localApi<{ data: SessionMessage[]; cursor?: { next?: string | null } }>(ctx.location.directory, "GET",
      `/api/session/${encodeURIComponent(workerID)}/message?${query}`,
    )
    messages.push(...page.data)
    cursor = page.cursor?.next ?? undefined
  } while (cursor)
  if (!messages.some((message) => message.id === last.id)) {
    throw new Error(`OpenCode history for ${workerID} did not include the current context`)
  }
  messages.reverse()
  if (messages.at(-1)?.id === last.id && last.type === "idle") {
    histories.delete(workerID)
    histories.set(workerID, { last: last.id, messages })
    if (histories.size > 8) histories.delete(histories.keys().next().value!)
  }
  return messages
}

export function pdcaTurn<Role extends string>(messages: readonly SessionMessage[], promptID: string, agent: Role): {
  report?: Omit<PdcaReport, "sessionID" | "role"> & { role: Role }
  pending?: boolean
  authFailedBeforeTools?: boolean
} {
  const start = messages.findIndex((message) => message.type === "user" && message.id === promptID)
  if (start < 0) return {}
  const background = new Map<string, boolean>()
  let assistant: SessionMessage | undefined
  let idleOutcome: SessionMessage["outcome"]
  let continuation = true
  let compacted = false
  let usedTools = false
  let report: Omit<PdcaReport, "sessionID" | "role"> & { role: Role } | undefined
  let authFailedBeforeTools = false
  for (const message of messages.slice(start + 1)) {
    if (message.type === "user") return { report, authFailedBeforeTools }
    if (message.type === "shell") usedTools = true
    if (message.type === "compaction") {
      compacted = true
    } else if (message.type === "synthetic") {
      const { source, childID, shellID, state } = message.metadata ?? {}
      const job = source === "subagent" ? childID : source === "shell" ? shellID : undefined
      if (job && state && background.has(job)) {
        // A child can complete a model turn while its own background work is
        // still active. The native notice header distinguishes that case.
        const notice = source === "subagent"
          ? /^<background-result kind="subagent" sessionID="([^"]+)" state="([^"]+)"/u.exec(message.text ?? "")
          : null
        const status = notice?.[1] === job ? notice[2] : state
        background.set(job, status === "running")
        continuation = true
        idleOutcome = undefined
        report = undefined
      }
    } else if (continuation && message.type === "assistant") {
      assistant = message
      for (const part of message.content ?? []) {
        if (part.type === "tool") usedTools = true
        const job = part.state?.metadata
        if (part.type !== "tool" || job?.status !== "running") continue
        if (part.name === "subagent" && job.sessionID) background.set(job.sessionID, true)
        if (part.name === "shell" && job.shellID) background.set(job.shellID, true)
      }
    } else if (continuation && message.type === "idle") {
      idleOutcome = message.outcome
      continuation = false
      authFailedBeforeTools = message.outcome === "failed" && message.error?.type === "provider.auth" &&
        message.error.status === 401 && !usedTools
      const texts = assistant?.content?.filter((part) => part.type === "text")
      if (message.outcome === "succeeded" && ![...background.values()].some(Boolean) &&
          assistant?.agent === agent && texts?.length === 1 && texts[0]?.text?.trim()) {
        report = {
          id: assistant.id, text: texts[0].text, promptID, role: agent,
          ...(compacted && !usedTools ? { compactedWithoutTools: true } : {}),
        }
      }
      assistant = undefined
    }
  }
  return {
    report,
    ...(authFailedBeforeTools ? { authFailedBeforeTools } : {}),
    pending: background.size > 0 &&
      (continuation || (idleOutcome === "succeeded" && [...background.values()].some(Boolean))),
  }
}

export function pdcaReport(messages: readonly SessionMessage[], promptID: string, agent: PdcaRole) {
  return pdcaTurn(messages, promptID, agent).report
}

async function waitForPdcaReport(
  ctx: OpenCodePluginContext, sessionID: NativeSession["id"], promptID: string, agent: PdcaRole, signal: AbortSignal,
) {
  await ctx.session.wait({ sessionID }, { signal })
  const read = async () => pdcaTurn(await roleMessages(ctx, sessionID), promptID, agent)
  const state = await read()
  if (!state.pending) return state

  const subscription = new AbortController()
  const events = ctx.event.subscribe({
    types: ["session.execution.succeeded", "session.execution.failed", "session.execution.interrupted"],
    signal: AbortSignal.any([signal, subscription.signal]),
  })[Symbol.asyncIterator]()
  try {
    // Subscribe before rereading the transcript so an idle during setup is not lost.
    let event = events.next()
    void event.catch(() => undefined)
    let latest = await read()
    while (latest.pending) {
      const next = await event
      signal.throwIfAborted()
      if (next.done) throw new Error(`OpenCode stopped reporting continuations for ${sessionID}/${promptID}`)
      if (next.value.data.sessionID === sessionID) latest = await read()
      if (latest.pending) event = events.next()
    }
    return latest
  } finally {
    subscription.abort()
    await events.return?.()
  }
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
  projectOverlay?: string
  task: string
  plan: PdcaReport
  terminalReportPin?: TerminalReportPin
  suppliedFacts?: { reportID: string; text: string }
  suppliedCheckEvidence?: { reportID: string; text: string }
  checkContinuation?: { reportID: string; text: string }
  onCheckPending?: (reportID: string, reason: string, verification?: string) => Promise<void>
  onScopeQuestion?: (reportID: string, question: string) => Promise<string | undefined>
  onDecision?: (phase: string, report: PdcaReport, next: string) => Promise<void>
  onAssignment?: (source: string) => void
  transportRetrospective?: () => Promise<string>
  signal: AbortSignal
  notify: (text: string) => Promise<unknown>
}

export function pdcaWorkerID(runID: string, agent: PdcaRole, scope?: string): NativeSession["id"] {
  const suffix = agent === "pdca-planner" ? "" : `_${agent.slice(5)}`
  const scoped = scope ? `_i${sha256(scope).slice(0, 24)}` : ""
  return `ses_aut_softfactory_${runID}${suffix}${scoped}` as NativeSession["id"]
}

export function pdcaTurnID(runID: string, turn: string) {
  return `msg_sf_${sha256(`${runID}:${turn}`).slice(0, 24)}`
}

function roleBusy(session: NativeSession, messages: readonly SessionMessage[]) {
  const { busy, idle } = session.time
  // Fast turns can start and end in the same millisecond.
  return busy !== undefined &&
    (busy > (idle ?? -1) || (busy === idle && messages.at(-1)?.type !== "idle"))
}

export function pdcaTurns(
  { ctx, sessionID, runID, signal, projectOverlay, onAssignment }: PdcaDrive,
  { collection = false, plannerScope }: { collection?: boolean; plannerScope?: string } = {},
) {
  const legacyScopes = new Set<string>()
  const legacyHistory = new Map<PdcaRole, Promise<readonly SessionMessage[]>>()
  function history(agent: PdcaRole, legacyID: NativeSession["id"]) {
    let saved = legacyHistory.get(agent)
    if (!saved) {
      saved = (async () => {
        let cursor: string | undefined
        do {
          const page = await ctx.session.list({ parentID: sessionID, limit: 100, cursor })
          if (page.data.some((worker) => worker.id === legacyID)) return roleMessages(ctx, legacyID)
          cursor = page.cursor?.next ?? undefined
        } while (cursor)
        return []
      })()
      legacyHistory.set(agent, saved)
    }
    return saved
  }
  return async (agent: PdcaRole, turn: string, brief: string, beforeSend?: () => Promise<void>,
    iteration?: string,
  ): Promise<PdcaReport & { brief: string }> => {
    if (agent === "pdca-executor") {
      const [opening, ...body] = brief.split("\n")
      brief = [opening, pdcaHashInstruction, ...body].join("\n")
    }
    if (projectOverlay && (agent === "pdca-planner" || agent === "pdca-executor")) {
      brief += `\n\n${projectOverlayBrief(projectOverlay, agent)}`
    }
    signal.throwIfAborted()
    const parent = await requireConversation(ctx, sessionID)
    let promptID = pdcaTurnID(runID, turn)
    const legacyID = pdcaWorkerID(runID, agent)
    const assignedScope = collection
      ? agent === "pdca-planner" ? plannerScope : turn
      : agent === "pdca-executor" || agent === "pdca-check" ? iteration : undefined
    let id = pdcaWorkerID(runID, agent, assignedScope)
    if (assignedScope) {
      const scopeKey = `${agent}:${assignedScope}`
      const firstPlanID = agent === "pdca-planner" ? pdcaTurnID(runID, assignedScope) : undefined
      // Resume old assignments in place. A PLAN that started in the original
      // planner stays there for its clarifications and revisions as well.
      if (legacyScopes.has(scopeKey) || (await history(agent, legacyID)).some((message) =>
        message.type === "user" && (message.id === promptID || message.id === firstPlanID))) {
        legacyScopes.add(scopeKey)
        id = legacyID
      }
    }
    const track = (reportID?: string) => {
      onAssignment?.(`${agent} · ${turn} · ${id}/${reportID ?? promptID}`)
    }
    track()
    await pdcaChild(ctx, parent, agent, id, {
      source: "soft-factory", runID,
      ...(collection && assignedScope && id !== legacyID ? { turn: assignedScope } : {}),
    })
    let messages = await roleMessages(ctx, id)
    let busy = roleBusy(await ctx.session.get({ sessionID: id }), messages)
    const findPrompt = () => messages.find((message) => message.type === "user" && message.id === promptID)
    let prior = findPrompt()
    if (!prior && messages.length && busy) {
      // A completed report can be visible before OpenCode releases the worker.
      // Wait for that release and reconcile the stable prompt before admission.
      await ctx.session.wait({ sessionID: id }, { signal })
      messages = await roleMessages(ctx, id)
      busy = roleBusy(await ctx.session.get({ sessionID: id }), messages)
      prior = findPrompt()
    }
    const authError = () => new PdcaCallerActionRequired(`${agent}: model provider rejected authentication (HTTP 401) before any tool ran for ${turn}. Reconnect the provider, then resume this Soft Factory run.`)
    while (prior) {
      const existing = pdcaTurn(messages, promptID, agent)
      if (existing.report) {
        track(existing.report.id)
        return { ...existing.report, sessionID: id, brief: prior.text ?? "" }
      }
      if (existing.authFailedBeforeTools) {
        const nextID = pdcaTurnID(runID, `${turn}:after-auth:${promptID}`)
        const savedRetry = messages.find((message) => message.type === "user" && message.id === nextID)
        if (!savedRetry && (busy || messages.filter((message) => message.type === "user").at(-1) !== prior || !prior.text)) {
          throw authError()
        }
        brief = prior.text ?? brief
        promptID = nextID
        prior = savedRetry
        continue
      }
      if (!busy && !existing.pending) throw new Error(`cannot reconcile ${turn} in ${id}/${promptID}`)
      break
    }
    if (!prior) {
      if (messages.length && busy) throw new Error(`${agent} is still working in ${id}`)
      await beforeSend?.()
      signal.throwIfAborted()
      await sendPdcaBrief(ctx, id, promptID, brief)
    }
    const completed = await waitForPdcaReport(ctx, id, promptID, agent, signal)
    signal.throwIfAborted()
    if (completed.authFailedBeforeTools) throw authError()
    const { report } = completed
    if (!report) throw new Error(`${agent} supplied no completed report for ${id}/${promptID}`)
    track(report.id)
    return { ...report, sessionID: id, brief: prior?.text ?? brief }
  }
}
