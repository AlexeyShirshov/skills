import { execFile } from "node:child_process"
import { realpath } from "node:fs/promises"
import { dirname, join } from "node:path"
import { promisify } from "node:util"
import { z } from "zod"
import type { PdcaPlanFinishedEvent } from "../../pdca-rpc.js"
import { newMessageID, newRunID } from "../../util/ids.js"
import { sha256 } from "../../util/hash.js"
import { errorMessage } from "../../util/redact.js"
import { requireConversation, type NativeSession, type OpenCodePluginContext } from "./conversation.js"
import { PdcaCallerActionRequired, pdcaChild, pdcaTurn, requirePdcaSkill, roleMessages, sendPdcaBrief, type PdcaReport } from "./pdca-roles.js"
import { itemDecisionInstructions, PdcaPlanNotReady, PLAN_TASK_MARKER, plannerDecision, preparePdcaCycle, terminalLabels } from "./pdca-cycle.js"
import { drivePdcaCollection } from "./pdca-collection.js"
import { drivePdcaCampaign } from "./pdca-campaign.js"
import { entryScopeInstruction, finishEntryPlan, PdcaFactsUnresolved } from "./pdca-plan.js"
import { primaryRecovery } from "./pdca-primary-recovery.js"
import { registerTerminalReportPin } from "./pdca-report-pin.js"
import { registerPdcaArtifactHash } from "./pdca-artifacts.js"
import { registerPdcaCheckEvents } from "./pdca-check-events.js"
import { projectOverlayBrief, projectPdcaInstructions } from "./pdca-project-overlay.js"

const PLANNER = "pdca-planner"
const maxTaskBytes = 16 * 1024
const maxTitleLength = 80
const RESUME = /^--resume (run_[a-z0-9_]+)(?:[ \t\r\n]+(\S[\s\S]*))?$/u
const REPORT = /^--report (msg_[a-zA-Z0-9_]+)$/u
const EVIDENCE = /^(--facts|--check-evidence|--authorize-verification) (msg_[a-zA-Z0-9]+)[ \t\r\n]+(\S[\s\S]*)$/u
const worktreeInstruction =
  'If the original task explicitly requests a separate worktree, request it before repository-local PLAN research: SOFT-FACTORY {"state":"needs-worktree","base":"HEAD"}. Use the caller\'s exact commit SHA instead of HEAD when specified. HEAD means the initiating checkout\'s HEAD. Once the factory confirms the assignment, continue PLAN there and omit worktree from the final report. If an explicitly requested non-HEAD base needs resolution, request only the facts needed to resolve that base before requesting the worktree.'
const entryInstructions = [
  `${itemDecisionInstructions}\nFor a collection, state the form as its own Form: collection line, with no transport footer.`,
  worktreeInstruction,
  entryScopeInstruction,
].join("\n")
const Workspace = z.object({
  origin: z.string(), directory: z.string(), base: z.string().optional(), branch: z.string().optional(),
})
const execFileAsync = promisify(execFile)

async function requireWorktreeBranch(directory: string, origin: string, branch: string) {
  const git = async (...args: string[]) =>
    (await execFileAsync("git", args, { cwd: directory, timeout: 30_000 })).stdout.trim()
  const current = await git("branch", "--show-current")
  if (current === branch) return
  const [root, checkout, source] = await Promise.all([
    realpath(await git("rev-parse", "--show-toplevel")), realpath(directory), realpath(origin),
  ])
  // A run that already moved must never silently switch or recreate its branch.
  if (root !== checkout || checkout === source) {
    throw new Error(`the assigned worktree ${directory} is not on branch ${branch}`)
  }
  await git("switch", "--no-guess", "-c", branch)
}

function reportAnswer(text: string): string {
  return text.trimEnd().replace(/(?:^|\r?\n)SOFT-FACTORY \{[^\n]+\}$/u, "").trimEnd()
}

function terminalText(text: string): string {
  // OpenCode renders synthetic descriptions as plain text without wrapping.
  return text.split(/\r?\n/u).map((line) => {
    const lines: string[] = []
    let rest = line.trimEnd()
    while (rest.length > 66) {
      const space = rest.lastIndexOf(" ", 66)
      const end = space > 0 ? space : 66
      lines.push(rest.slice(0, end))
      rest = rest.slice(end).trimStart()
    }
    return [...lines, rest].join("\n")
  }).join("\n")
}

function terminalDecision(phase: string, report: PdcaReport, answer: string, next: string): string {
  const plain = (text: string) => text.replace(/^#{1,6}[ \t]+/gmu, "")
    .replace(/\[([^\]\n]+)\]\([^)]+\)/gu, "$1")
    .replace(/\*\*([^*\n]+)\*\*|`([^`\n]+)`/gu, "$1$2")
  const firstLine = plain(answer.trimStart().split(/\r?\n/u, 1)[0] ?? "") || "The role returned a structured response."
  const preview = firstLine.length > 100 ? `${firstLine.slice(0, 99).trimEnd()}…` : firstLine
  return terminalText([
    `Response from ${report.role ?? "the assigned role"} (${phase})`,
    preview,
    plain(`Soft Factory decision: ${next}`),
    `Full report: /soft-factory --report ${report.id}`,
  ].join("\n"))
}

export async function registerPdcaCommand(
  ctx: OpenCodePluginContext,
  onPlanFinished: (event: PdcaPlanFinishedEvent) => Promise<void>,
): Promise<() => void> {
  const shutdown = new AbortController()
  const active = new Map<string, Promise<void>>()
  const terminalReportPin = await registerTerminalReportPin(ctx)
  await registerPdcaArtifactHash(ctx)
  const command: Parameters<Parameters<Parameters<typeof ctx.command.transform>[0]>[0]["add"]>[0] = {
    name: "soft-factory",
    description: "Run PDCA with the installed roles",
    async execute({ sessionID, prompt, delivery }) {
      const notify = (text: string, mode = delivery, runID?: string, description?: string) => ctx.session.synthetic({
        sessionID,
        text: runID ? `Soft Factory ${runID} · ${text}` : text,
        description: description ?? `Soft Factory: ${text}${runID ? `\nRun: ${runID}` : ""}`,
        delivery: mode,
        resume: false,
      })

      if (!prompt.text.trim()) {
        await notify("Usage: `/soft-factory <task>`, `/soft-factory --resume RUN_ID`, or `/soft-factory --report MESSAGE_ID`")
        return
      }

      const commandText = prompt.text.trim()
      if (/^--report(?:\s|$)/u.test(commandText)) {
        const [, id] = REPORT.exec(commandText) ?? []
        if (!id) {
          await notify("Usage: /soft-factory --report MESSAGE_ID")
          return
        }
        try {
          const workerID = await ctx.storage.get(`report:${sessionID}:${id}`)
          if (typeof workerID !== "string") throw new Error("this report was not published in this chat")
          const worker = await ctx.session.get({ sessionID: workerID as NativeSession["id"] })
          if (worker.parentID !== sessionID) throw new Error("this report does not belong to this chat")
          const message = (await roleMessages(ctx, worker.id)).find((item) => item.type === "assistant" && item.id === id)
          const text = message?.content?.find((part) => part.type === "text")?.text
          if (!text) throw new Error("the original role response is unavailable")
          const title = `Full response from ${worker.agent} (${id})`
          await notify(title, delivery, undefined, terminalText(`${title}\n\n${reportAnswer(text) || text}`))
        } catch (error) {
          await notify(`Could not show report: ${errorMessage(error)}`)
        }
        return
      }

      const [, resume, additional] = RESUME.exec(commandText) ?? []
      const [, option, reportID, text] = EVIDENCE.exec(additional ?? "") ?? []
      const supplied = reportID && text ? { reportID, text } : undefined
      const suppliedFacts = option === "--facts" ? supplied : undefined
      const suppliedCheckEvidence = option === "--check-evidence" ? supplied : undefined
      const continuation = option === "--authorize-verification" ? text : additional && !option ? additional : undefined
      let checkContinuation: { reportID: string; text: string } | undefined
      let plan: { runID: string; workerID: NativeSession["id"]; promptID: string; pdcaPath: string; projectOverlay?: string }
      try {
        if ((!resume && /^--resume(?:\s|$)/u.test(prompt.text.trimStart())) || continuation?.startsWith("--")) {
          throw new Error("use --resume RUN_ID, followed by an authorized verification request or by --facts MESSAGE_ID / --check-evidence MESSAGE_ID with the evidence")
        }
        if (Buffer.byteLength(prompt.text, "utf8") > maxTaskBytes) {
          throw new Error(`the task exceeds ${maxTaskBytes} bytes`)
        }
        if (prompt.files?.length || prompt.agents?.length || prompt.skills?.length) {
          throw new Error("pass the task as text; attachments are not supported by this entry point")
        }

        const parent = await requireConversation(ctx, sessionID)
        const skill = await requirePdcaSkill(ctx, sessionID, "pdca")

        const runID = resume ?? newRunID()
        const workerID = `ses_aut_softfactory_${runID}` as NativeSession["id"]
        if (active.has(runID)) {
          await notify("Run is already being observed.", delivery, runID)
          return
        }
        if (resume) {
          const worker = await ctx.session.get({ sessionID: workerID })
          const metadata = worker.metadata
          if (worker.parentID !== sessionID || worker.agent !== PLANNER ||
              worker.projectID !== parent.projectID || worker.location.directory !== parent.location.directory ||
              metadata?.source !== "soft-factory" || metadata.runID !== runID ||
              typeof metadata.promptID !== "string") {
            throw new Error("the assigned PLAN does not belong to this chat")
          }
          if (continuation) {
            const pending = await checkpoint.pending(runID)
            if (!pending || pending.sessionID !== sessionID || (option === "--authorize-verification" && pending.reportID !== reportID)) {
              throw new Error(`no paused CHECK is registered for ${runID}; resume the run without instructions first`)
            }
            checkContinuation = { reportID: pending.reportID, text: continuation }
          }
          const projectOverlay = await ctx.storage.get(`project-overlay:${runID}`)
          plan = {
            runID, workerID, promptID: metadata.promptID, pdcaPath: skill.path,
            projectOverlay: typeof projectOverlay === "string" ? projectOverlay : undefined,
          }
        } else {
          const promptID = newMessageID()
          const projectOverlay = await projectPdcaInstructions(ctx, sessionID)
          await pdcaChild(ctx, parent, PLANNER, workerID, { source: "soft-factory", phase: "PLAN", runID, promptID })
          if (projectOverlay) await ctx.storage.set(`project-overlay:${runID}`, projectOverlay)
          const text = [
            "PDCA fresh entry; no persisted plan.",
            "contract: pdca",
            "form: UNDECIDED",
            "mode: autonomous",
            `plan_reference_path: ${join(dirname(skill.path), "references", "plan.md")}`,
            "Available fact pointers: none supplied. Request missing facts if required by the plan reference.",
            "In the normal PLAN report, state the selected machine form (cycle, incremental, collection) and the selected specialized skill (or none) explicitly.",
            entryInstructions,
            ...(projectOverlay ? [projectOverlayBrief(projectOverlay, PLANNER)] : []),
            PLAN_TASK_MARKER + prompt.text,
          ].join("\n")
          await sendPdcaBrief(ctx, workerID, promptID, text)
          plan = { runID, workerID, promptID, pdcaPath: skill.path, projectOverlay }
          if (!parent.title?.trim()) {
            try {
              const chat = await ctx.session.get({ sessionID })
              if (!chat.title?.trim()) {
                const firstLine = prompt.text.trim().split(/\r?\n/u, 1)[0]!.trim().replace(/\s+/gu, " ")
                const characters = Array.from(firstLine)
                const title = characters.length > maxTitleLength
                  ? characters.slice(0, maxTitleLength - 1).join("").trimEnd() + "…"
                  : firstLine
                await ctx.session.update({ sessionID, title })
              }
            } catch (error) {
              console.warn(`soft-factory: naming ${sessionID}: ${errorMessage(error)}`)
            }
          }
        }
      } catch (error) {
        await notify(`Could not ${resume || prompt.text.trimStart().startsWith("--resume") ? "resume" : "start PLAN"}: ${errorMessage(error)}`)
        return
      }

      if (active.has(plan.runID)) return
      const progress = (text: string) => notify(text, "queue", plan.runID)
      const recovery = primaryRecovery(ctx, sessionID, plan.runID, shutdown.signal)
      let lastAssignment = `${PLANNER} · entry PLAN · ${plan.workerID}/${plan.promptID}`
      let retry = false
      const observe = (async () => {
        if (!resume) await notify("PLAN started.", delivery, plan.runID)
        await ctx.session.wait({ sessionID: plan.workerID }, { signal: shutdown.signal })
        if (shutdown.signal.aborted) return
        const messages = await roleMessages(ctx, plan.workerID)
        const { report, authFailedBeforeTools } = pdcaTurn(messages, plan.promptID, PLANNER)
        await requireConversation(ctx, sessionID)
        if (!report) {
          if (!resume) await onPlanFinished({ runID: plan.runID, sessionID, workerID: plan.workerID })
          if (authFailedBeforeTools) throw new PdcaCallerActionRequired("the PLAN provider rejected authentication (HTTP 401); reconnect it before resuming")
          throw new Error(`no completed PLAN report for ${plan.workerID}/${plan.promptID}; no DO was dispatched`)
        }
        lastAssignment = `${PLANNER} · entry PLAN · ${plan.workerID}/${report.id}`
        const original = messages.find((message) => message.type === "user" && message.id === plan.promptID)?.text
        const boundary = original?.indexOf(PLAN_TASK_MARKER) ?? -1
        if (original === undefined || boundary < 0) throw new Error("the original task is unavailable in the assigned PLAN")
        const initial = {
          ctx, sessionID, runID: plan.runID, pdcaPath: plan.pdcaPath,
          projectOverlay: plan.projectOverlay,
          task: original.slice(boundary + PLAN_TASK_MARKER.length),
          plan: { ...report, sessionID: plan.workerID }, signal: shutdown.signal, notify: progress,
          suppliedFacts, suppliedCheckEvidence, checkContinuation, terminalReportPin,
          onAssignment: (source: string) => { lastAssignment = source },
          transportRetrospective: recovery.retrospective,
          async onCheckPending(reportID: string, reason: string, verification?: string) {
            await checkpoint.update(plan.runID, sessionID, reportID)
            if (checkContinuation?.reportID !== reportID && suppliedCheckEvidence?.reportID !== reportID) {
              await checkpoint.ask(plan.runID, sessionID, reportID, reason, verification)
            }
          },
          onScopeQuestion: (reportID: string, question: string) =>
            checkpoint.scopeQuestion(plan.runID, sessionID, reportID, question),
          async onDecision(phase: string, report: PdcaReport, next: string) {
            const key = `decision:${plan.runID}:${phase}:${report.id}`
            try {
              if (await ctx.storage.get(key) === true) return
               const answer = reportAnswer(report.text)
               await ctx.storage.set(`report:${sessionID}:${report.id}`, report.sessionID)
              await notify([
                `**Response from ${report.role ? `\`${report.role}\`` : "the assigned role"}** (${phase})`,
                answer || report.text,
                `Source: \`${report.sessionID}/${report.id}\``,
                `**Soft Factory decision:** ${next}`,
              ].join("\n\n"), "queue", plan.runID, terminalDecision(phase, report, answer, next))
              await ctx.storage.set(key, true)
            } catch (error) {
              console.warn(`soft-factory: publishing ${plan.runID}/${report.id}: ${errorMessage(error)}`)
            }
          },
        }
        const workspaceKey = `workspace:${plan.runID}`
        const savedWorkspace = await ctx.storage.get(workspaceKey)
        const origin = ctx.location.directory
        let assignment = savedWorkspace === undefined ? undefined : Workspace.parse(savedWorkspace)
        async function enterWorkspace(base?: string) {
          if (assignment && base && assignment.base && base !== assignment.base) {
            throw new Error("the requested base differs from the assigned worktree base")
          }
          if (!assignment) {
            const worktree = base && await ctx.worktree.create({
              projectID: ctx.location.project.id,
              from: origin,
              branch: base,
              name: `sf-${plan.runID}`,
            })
            assignment = {
              origin, directory: worktree ? worktree.directory : origin, base,
              branch: worktree ? `soft-factory/${plan.runID}` : undefined,
            }
            await ctx.storage.set(workspaceKey, assignment)
          }
          if (assignment.directory !== origin && assignment.origin !== origin) {
            throw new Error(`resume this run in its assigned workspace: ${assignment.directory}`)
          }
          if (assignment.branch) await requireWorktreeBranch(assignment.directory, origin, assignment.branch)
          if (assignment.directory === origin) return assignment.directory
          // Steer applies the location switch even when the initiating chat is idle.
          await ctx.session.move({ sessionID, directory: assignment.directory as typeof origin, delivery: "steer" })
          await ctx.session.wait({ sessionID }, { signal: shutdown.signal })
          const moved = await ctx.session.get({ sessionID })
          if (moved.location.directory !== assignment.directory) throw new Error(`the chat did not move to the assigned worktree ${assignment.directory}`)
          await ctx.session.command({ sessionID, name: "soft-factory", text: `--resume ${plan.runID}`, delivery: "queue" })
        }
        const entry = await finishEntryPlan(initial, entryInstructions, enterWorkspace)
        if (!entry) return
        const resolved = entry.report
        const planFinishedKey = `entry-plan-finished:${plan.runID}`
        if ((!resume || entry.scopeClarified || entry.workspaceAssigned) && await ctx.storage.get(planFinishedKey) !== true) {
          await onPlanFinished({ runID: plan.runID, sessionID, workerID: plan.workerID, reportID: resolved.id })
          await ctx.storage.set(planFinishedKey, true)
        }
        const input = { ...initial, plan: resolved }
        const decision = plannerDecision(resolved.text, !original.slice(0, boundary).includes("For a dispatchable ordinary cycle, end with:"))
        if (!decision) throw new Error("the PLAN did not declare an unambiguous form and overlay; no DO was dispatched")
        if (!await enterWorkspace(entry.workspaceAssigned ? undefined : decision.worktree?.base)) return
        await input.onDecision("Entry PLAN", resolved, decision.form === "cycle" && decision.state === "terminal"
          ? `Proceed to ACT without DO: ${terminalLabels[decision.cause]}.`
          : `Prepare the ${decision.form === "incremental" ? "campaign" : decision.form} in the assigned workspace.`)
        if (decision.form === "collection") {
          await drivePdcaCollection(input)
        } else if (decision.form === "cycle") {
          const prepared = await preparePdcaCycle(input, decision)
          if (prepared.execute) await prepared.execute()
          else await progress([
            `PLAN → ACT completed: ${terminalLabels[prepared.terminal]}. DO was not started.`,
            ...(prepared.reason ? [prepared.reason] : []),
            `PLAN report: \`${prepared.planRef.path}\`.`,
            `Status: \`${prepared.statusPath}\`.`,
          ].join("\n"))
        } else {
          if (await drivePdcaCampaign(input, decision) === "awaiting-scope") return
        }
        if (!shutdown.signal.aborted) {
          await checkpoint.clearScope(plan.runID)
          await checkpoint.update(plan.runID, sessionID)
          await recovery.replayProgress()
          const retrospective = await recovery.retrospective()
          const retrospectiveKey = `published-transport-retrospective:${plan.runID}`
          const digest = sha256(retrospective)
          if (retrospective && await ctx.storage.get(retrospectiveKey) !== digest) {
            await progress(retrospective)
            await ctx.storage.set(retrospectiveKey, digest)
          }
        }
      })().catch(async (error) => {
        if (shutdown.signal.aborted) return
        await requireConversation(ctx, sessionID)
        const reason = errorMessage(error)
        await progress(`Blocked: ${reason}`)
        if (error instanceof PdcaCallerActionRequired || error instanceof PdcaFactsUnresolved ||
            (error instanceof PdcaPlanNotReady && error.missingField) ||
            reason.startsWith("Permission denied:")) return
        const resolution = await recovery.escalate(error, lastAssignment)
        if (resolution?.retry) retry = true
        else if (resolution?.detail) await progress(`Primary recovery: ${resolution.detail}`)
      }).catch((error) => {
        console.error(`soft-factory: observing ${plan.runID}: ${errorMessage(error)}`)
      }).finally(async () => {
        active.delete(plan.runID)
        if (retry && !shutdown.signal.aborted) {
          await ctx.session.command({
            sessionID, name: "soft-factory", text: resume ? commandText : `--resume ${plan.runID}`, delivery: "queue",
          }).catch((error) => console.error(`soft-factory: queueing recovery for ${plan.runID}: ${errorMessage(error)}`))
        }
      })
      active.set(plan.runID, observe)
    },
  }
  const checkpoint = await registerPdcaCheckEvents(ctx, shutdown.signal, async (sessionID, runID, reportID, evidence, isPending, intent) => {
    while (active.has(runID)) await active.get(runID)
    shutdown.signal.throwIfAborted()
    if (!await isPending()) return false
    await command.execute({
      sessionID: sessionID as Parameters<typeof command.execute>[0]["sessionID"], delivery: "queue",
      prompt: { text: intent === "scope" ? `--resume ${runID}`
        : `--resume ${runID} ${intent === "verification" ? "--authorize-verification" : "--check-evidence"} ${reportID}\n${evidence}` },
    })
    const resumed = active.get(runID)
    if (!resumed) return false
    await resumed
    return true
  })
  await ctx.command.transform((editor) => editor.add(command))
  return () => shutdown.abort()
}
