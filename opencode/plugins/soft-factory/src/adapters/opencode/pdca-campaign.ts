import { realpath } from "node:fs/promises"
import { dirname, join } from "node:path"
import { z } from "zod"
import { sha256 } from "../../util/hash.js"
import { readPdcaArtifact, receipt, Ref, requirePdcaDirectories, requirePdcaRef, verifyPdcaArtifact } from "./pdca-artifacts.js"
import { campaignEnvironmentBrief, mergeCampaignEnvironment } from "./pdca-campaign-environment.js"
import { controlPdcaCycle, countersSchema, recoverPdcaCheck, regatherPdcaEvidence, regatherRoute } from "./pdca-cycle-control.js"
import { ItemDecision, itemDecisionInstructions, ReportedOverlay, requirePdcaOverlay, terminalLabels, type CampaignDecision } from "./pdca-cycle.js"
import { factRequestInstruction, finishPendingPlan } from "./pdca-plan.js"
import { pdcaSource, pdcaTurns, requirePdcaRole, requirePdcaSkill, type PdcaDrive, type PdcaReport } from "./pdca-roles.js"

const planner = "pdca-planner"
const executor = "pdca-executor"
const checker = "pdca-check"
const packetReceipt = z.object({ packet: Ref }).strict()
const stepPlanReceipt = z.union([
  z.object({ plan: Ref, state: countersSchema }).strict(),
  z.object({ state: z.literal("scope-conflict"), question: z.string().trim().min(1).max(2000) }).strict(),
])
const scopeDecision = z.discriminatedUnion("route", [
  z.object({ route: z.literal("reconcile"), surface: z.string().trim().min(1), basis: z.string().trim().min(1) }).strict(),
  z.object({ route: z.literal("clarify"), question: z.string().trim().min(1).max(2000) }).strict(),
])
const checkScope = [
  "Before confirming PLAN, compare its required operations to the immutable charter, the original PLAN and the current campaign Allowed surface. Keep campaign-wide limits separate from old step-local scope. If they conflict, do not open DO, broaden permissions or mark the step incomplete. Preserve the current record and ask a concrete question naming the conflicting scopes and their sources.",
  'For an unresolved conflict, return SOFT-FACTORY {"state":"scope-conflict","question":"..."} instead of a PLAN receipt.',
].join("\n")
const outcome = z.enum(["met", "limited", "unreachable", "blocked", "stopped"])
const checkedOutcome = z.enum(["met", "limited"])
const wholeGoalDecision = z.union([
  z.object({ verdict: z.enum(["accepted", "not-accepted"]) }).strict(),
  regatherRoute,
  z.object({ route: z.literal("blocked"), reason: z.string().trim().min(1) }).strict(),
])
const boundaryDecision = z.discriminatedUnion("route", [
  z.object({ route: z.literal("next"), overlay: ReportedOverlay }).strict(),
  z.object({ route: z.literal("final-check"), onPass: checkedOutcome }).strict(),
  z.object({ route: z.literal("stop"), outcome }).strict(),
])
const boundaryInstructions = [
  "Choose the boundary and its full next brief in the same planner turn, by plan.md §Step boundary. Scope and original requirements remain unchanged.",
  'For an accepted basis and a next step, include its actual step brief and end with: SOFT-FACTORY {"route":"next","overlay":"none"} (replace the overlay with the one selected for that step).',
  'For a separate whole-goal CHECK with a preset completion outcome, end with: SOFT-FACTORY {"route":"final-check","onPass":"met"}. Use limited only when actually authorized.',
  'For an explicit terminal campaign decision, end with: SOFT-FACTORY {"route":"stop","outcome":"..."} using met, limited, unreachable, blocked, or stopped as defined by the installed campaign skill.',
].join("\n")

export async function drivePdcaCampaign(input: PdcaDrive, selection: CampaignDecision): Promise<void | "awaiting-scope"> {
  if (!("first" in selection)) throw new Error("the selected standalone campaign did not include its first-step handoff")
  const { ctx, runID, sessionID, pdcaPath, plan, task, notify } = input
  const incremental = await requirePdcaSkill(ctx, sessionID, "pdca-incremental")
  await Promise.all(([executor, checker] as const).map((role) => requirePdcaRole(ctx, sessionID, role)))
  const invoke = pdcaTurns(input)
  const root = await realpath(ctx.location.directory)
  const campaign = `sf-${runID}`
  const status = `.pdca/status/${campaign}.md`
  const evidence = `.pdca/${campaign}/rv1`
  const charterPath = `.pdca/${campaign}/preparation.md`
  await requirePdcaDirectories(root, [`.pdca/${campaign}`, evidence])
  const context = [
    "contract: pdca + pdca-incremental",
    `form: incremental; mode: autonomous; workspace: ${root}`,
    `campaign_status_path: ${status}\ncampaign_evidence_root: ${evidence}`,
    `base_pdca: ${pdcaPath}\nincremental_contract: ${incremental.path}`,
    "Load both governing skills by exact IDs. The one canonical campaign status holds all step records; the executor writes it and preserves its shared log.",
  ].join("\n")

  const preparation = await invoke(executor, "campaign:prepare", [
    context,
    `Preparation only. Pin and adopt the original incremental entry PLAN ${pdcaSource(plan)}. Write the immutable first charter at ${charterPath}, with the original task and PLAN's measurement method unchanged. No baseline measurement, runtime status, worktree, or product edit.`,
    'Only after durably writing it, end with: SOFT-FACTORY {"preparation":{"path":"...","sha256":"..."}}',
    "Original task verbatim:",
    task,
  ].join("\n"))
  const charter = receipt(preparation.text, z.object({ preparation: Ref }).strict()).preparation
  requirePdcaRef(charter, charterPath)
  const campaignContext = `${context}\npreparation_ref: ${charter.path}@r1 (${charter.sha256})`
  const planPath = join(dirname(pdcaPath), "references", "plan.md")
  let executorStep: string | undefined

  async function wholeGoal(source: PdcaReport, onPass: z.infer<typeof checkedOutcome>, key: string) {
    const wholeInvoke: typeof invoke = (role, turn, brief, beforeSend) =>
      invoke(role, turn, brief, beforeSend, role === checker ? `campaign:whole-goal:${key}` : executorStep)
    const made = await wholeInvoke(executor, `campaign:final-check:${key}`, [
      campaignContext,
      `Exact authorized whole-goal CHECK brief: ${pdcaSource(source)}. Its pre-set completion outcome is ${onPass}. Use the complete original requirements; work on the existing frozen result without a new step or any product edits.`,
      "Pin the brief, record the pending verification and prepare it with the base CHECK candidate packaging procedure.",
      'After recording, end with: SOFT-FACTORY {"packet":{"path":"...","sha256":"..."}}',
    ].join("\n"))
    let { packet } = receipt(made.text, packetReceipt)
    let turn = key
    const allowance = new Set<string>()
    for (;;) {
      requirePdcaRef(packet, `${evidence}/check-${packet.sha256}.md`)
      const checked = await wholeInvoke(checker, `campaign:whole-goal:${turn}`, JSON.stringify(packet))
      const recorded = await wholeInvoke(executor, `campaign:record-final-check:${turn}`, [
        campaignContext,
        `Pin and record the exact whole-goal CHECK ${pdcaSource(checked)}. Preserve its actual verdict and scope. Do not change product, counters, or the preset stop outcome.`,
        'For a substantive verdict, end with: SOFT-FACTORY {"verdict":"accepted"} or {"verdict":"not-accepted"}.',
        'For an explicit evidence request with allowance left: SOFT-FACTORY {"route":"regather","check":{"path":"...","sha256":"..."},"criteria":["..."],"scout":false}',
        'For a resource blocker, retain the pending CHECK and end with: SOFT-FACTORY {"route":"blocked","reason":"..."}',
        "Do not classify missing evidence as a defect or a substantive non-PASS. Set scout only if CHECK requested outside observation.",
      ].join("\n"))
      const decision = receipt(recorded.text, wholeGoalDecision)
      const next = "verdict" in decision
        ? decision.verdict === "accepted" ? `Proceed to campaign ACT with outcome ${onPass}.` : "Return to the planner for the next campaign decision."
        : decision.route === "blocked" ? `Keep whole-goal CHECK open: ${decision.reason}`
          : "Gather the requested evidence and repeat whole-goal CHECK on the same candidate."
      await input.onDecision?.("Whole-goal CHECK", checked, next)
      if ("verdict" in decision) return { check: checked, accepted: decision.verdict === "accepted" }
      if (decision.route === "blocked") {
        packet = await recoverPdcaCheck({
          input, invoke: wholeInvoke, root, evidence, executorSessionID: recorded.sessionID,
          profile: `${campaignContext}\nRecover the whole-goal CHECK without changing its preset completion outcome.`,
          checked, packet, reason: `whole-goal CHECK remains pending at ${status}: ${decision.reason}`,
        })
        turn = `${key}:recovery:${checked.id}`
        continue
      }
      turn = `${key}:evidence:${checked.id}`
      packet = await regatherPdcaEvidence({
        invoke: wholeInvoke, root, evidence, profile: campaignContext, checked, request: decision, packet, allowance,
        suffix: `:campaign:final:${turn}`,
      })
    }
  }

  async function close(chosen: z.infer<typeof outcome>, source: string) {
    const prepared = await invoke(executor, "campaign:prepare-act", [
      campaignContext,
      `Finalize campaign outcome ${chosen} from ${source}. Check the selected STOP prerequisites against the durable campaign record. A successful outcome requires accepted whole-goal CHECK evidence for its exact scope. Do not invent missing input or a verdict.`,
      "Record the originating outcome without closing ACT; package the campaign's mandatory retrospective with the incremental parent-only scope.",
      'Only when the outcome is supported and the retrospective is ready, end with: SOFT-FACTORY {"packet":{"path":"...","sha256":"..."}}',
    ].join("\n"), undefined, executorStep)
    const { packet } = receipt(prepared.text, packetReceipt)
    requirePdcaRef(packet, `${evidence}/check-${packet.sha256}.md`)
    const lessons = await invoke(checker, "campaign:retrospective", JSON.stringify(packet))
    const finalized = await invoke(executor, "campaign:close-act", [
      campaignContext,
      `Exact campaign retrospective ${pdcaSource(lessons)}. Record it in the campaign-level Lessons learned and finalize the originating outcome ${chosen}. Preserve the step history.`,
      'Once the status is finalized, end with: SOFT-FACTORY {"state":"completed"}',
    ].join("\n"), undefined, executorStep)
    receipt(finalized.text, z.object({ state: z.literal("completed") }).strict())
    const content = (await readPdcaArtifact(root, status)).toString("utf8")
    if (!content.split(/\r?\n/u).includes(`Status: ${chosen}`)) throw new Error("campaign ACT does not record the originating outcome")
    await input.onDecision?.("Campaign ACT", finalized, `Close the campaign with recorded outcome ${chosen}.`)
    await notify(`Campaign ACT completed: ${chosen}. Status: ${status}.`)
  }

  let step = 1
  let current = plan
  let overlay = selection.first.overlay
  let kind = selection.first.kind
  let lastCheck: PdcaReport | undefined
  // Durable ACT receipts rebuild this bounded summary when the driver replays the campaign.
  let environment: Parameters<typeof campaignEnvironmentBrief>[0] = []
  if (selection.first.kind === "whole-goal-check") {
    const first = await wholeGoal(plan, selection.first.onPass, "entry")
    if (first.accepted) return close(selection.first.onPass, `the pre-set entry outcome and whole-goal CHECK ${pdcaSource(first.check)}`)
    lastCheck = first.check
  }

  for (;;) {
    if (!lastCheck) {
      const overlayInstructions = await requirePdcaOverlay(input, overlay)
      const stepBase = `.pdca/${campaign}-step-${step}`
      const stepEvidence = `${stepBase}/rv1`
      const stepKey = `campaign:step:${step}`
      const stepInvoke: typeof invoke = (role, turn, brief, beforeSend) =>
        invoke(role, `${stepKey}:${turn}`, brief, beforeSend, stepKey)
      const planHash = sha256(current.text)
      const planRef = { path: `${stepEvidence}/report-${planHash}.md`, sha256: planHash }
      await requirePdcaDirectories(root, [stepBase, stepEvidence])
      const openBrief = [
        `Current assignment: record PLAN for campaign step ${step}. Previous steps are history; do not close or revisit their ACT.`,
        campaignContext,
        `step_id: ${step}; step_kind: ${kind}; step_overlay: ${overlay}\nstep_evidence_root: ${stepEvidence}`,
        ...(step > 1 ? [`Before your first write, verify that the shared checkpoint records step ${step - 1} with accepted ACT completed; preserve the prior records and ownership history.`] : []),
        checkScope,
        `Pin the exact dispatched PLAN ${pdcaSource(current)}. Adopt it without a new PLAN. Record the checkpoint and the step's demoted base cycle skeleton inside the campaign record as open PLAN, pending outcome. Do not start DO or run the step in this turn.`,
        kind === "current-state" ?
          "Open the current-state step; DO may calculate the chosen value, not change product files. There is no accepted baseline until independent CHECK and ACT." :
          "Before change-producing work, verify that the recorded basis is accepted and applicable. If the initial PLAN already establishes a comparable current value, carry its exact evidence into the baseline record as specified by the campaign contract.",
        'After recording, end with: SOFT-FACTORY {"plan":{"path":"...","sha256":"..."},"state":{"N":1,"r":1,"n":1,"rv":1}} using the actual recorded counters.',
      ].join("\n")
      let opened = await stepInvoke(executor, "record-plan", openBrief + campaignEnvironmentBrief(environment))
      let handoff: z.infer<typeof stepPlanReceipt>
      try {
        handoff = receipt(opened.text, stepPlanReceipt)
      } catch {
        await input.onDecision?.(`Step ${step} PLAN handoff`, opened, "Reconcile the executor's response against the assigned PLAN before starting DO.")
        const recovered = await stepInvoke(executor, "record-plan:reconcile", [
          `Recover the PLAN handoff for campaign step ${step}. The earlier response ${pdcaSource(opened)} did not supply the required {plan,state} receipt.`,
          "Inspect the assigned step's records before writing. If its exact authorized PLAN is already recorded, verify and reuse it with its existing initial counters. If the step has not been opened, record only the already authorized PLAN below. Do not regenerate the PLAN, revisit earlier ACT, run DO or commit.",
          openBrief,
        ].join("\n"))
        try {
          handoff = receipt(recovered.text, stepPlanReceipt)
          opened = recovered
        } catch {
          await input.onDecision?.(`Step ${step} PLAN recovery`, recovered, "Retry recording the authorized PLAN with its exact text included; keep DO on hold.")
          const recorded = await stepInvoke(executor, "record-plan:inline", [
            `PLAN recording only: campaign step ${step}. The preceding reply did not confirm that this PLAN was recorded.`,
            campaignContext,
            `step_id: ${step}; step_kind: ${kind}; step_overlay: ${overlay}\nstep_evidence_root: ${stepEvidence}`,
            `The planner report ${pdcaSource(current)} below is already authorized. It is the only PLAN to record.`,
            `Pin the exact report at ${planRef.path} and verify SHA-256 ${planRef.sha256}. The source message is authoritative for the exact bytes.`,
            checkScope,
            `Inspect the shared status for "### Step ${step}" before editing. If the exact PLAN is already recorded, reuse it. Otherwise verify the accepted basis where applicable and record only this step's initial counters, PLAN checkpoint and base cycle skeleton with a pending outcome. Preserve all prior step records. Do not reopen ACT, run DO or commit.`,
            `Return a receipt only after verifying the PLAN and its entry in the shared status. End with SOFT-FACTORY {"plan":${JSON.stringify(planRef)},"state":{"N":${step},"r":1,"n":1,"rv":1}}, using the actual recorded N.`,
            "Exact authorized planner report follows:",
            current.text,
          ].join("\n"))
          try {
            handoff = receipt(recorded.text, stepPlanReceipt)
            opened = recorded
          } catch (error) {
            await input.onDecision?.(`Step ${step} PLAN recovery`, recorded, "Pause: the executor did not confirm that this step's PLAN was recorded.")
            throw new Error(`campaign step ${step} PLAN handoff could not be recovered from ${pdcaSource(recorded)}: ${error instanceof Error ? error.message : String(error)}`)
          }
        }
      }
      while (handoff.state === "scope-conflict") {
        const conflict = opened
        let question = handoff.question
        let questionSource = conflict
        for (;;) {
          await input.onDecision?.(`Step ${step} PLAN scope`, questionSource, `Await scope clarification before DO. ${question}`)
          const answer = await input.onScopeQuestion?.(questionSource.id, question)
          if (!answer) return "awaiting-scope"
          const resolved = await stepInvoke(planner, `review-scope:${questionSource.id}`, [
            campaignContext,
            `Reconcile the scope conflict for step ${step} without changing its frozen PLAN or the campaign goal.`,
            `Original campaign PLAN: ${pdcaSource(plan)}. Exact step PLAN: ${pdcaSource(current)}.`,
            `Read the immutable charter and compare its hard limits, the campaign status and the exact step PLAN below.`,
            `Original scope conflict (${pdcaSource(conflict)}):\n${conflict.text}`,
            `Exact step PLAN:\n${current.text}`,
            `Question presented to the user:\n${question}`,
            `User's answer:\n${answer}`,
            "The answer may resolve which existing scope record is authoritative. It cannot override the immutable charter, widen a permission or replace required PLAN or approval. If the step still cannot proceed unchanged, ask a specific follow-up.",
            'Return SOFT-FACTORY {"route":"reconcile","surface":"the exact campaign Allowed surface to restore","basis":"the exact charter and PLAN evidence that supports it"} or {"route":"clarify","question":"..."}.',
          ].join("\n"))
          const decision = receipt(resolved.text, scopeDecision)
          if (decision.route === "clarify") {
            question = decision.question
            questionSource = resolved
            continue
          }
          opened = await stepInvoke(executor, `record-plan:scope:${resolved.id}`, [
            "Reconcile the campaign scope and record the pending step PLAN; do not start DO.",
            `The exact planner decision ${pdcaSource(resolved)} found that the unchanged charter authorizes this campaign surface: ${decision.surface}`,
            `Supporting basis: ${decision.basis}`,
            "Independently verify that basis against the pinned charter and original PLAN. Correct the stale campaign Allowed surface only if it reflects those existing limits. Cite the previous text and authority in the durable record; preserve history and all protections. If the conflict remains, return another scope question.",
            openBrief,
          ].join("\n"))
          handoff = receipt(opened.text, stepPlanReceipt)
          break
        }
      }
      if (handoff.plan.sha256 !== planHash || handoff.state.r !== 1 || handoff.state.n !== 1 || handoff.state.rv !== 1) {
        throw new Error("campaign step handoff does not match the exact PLAN and recorded initial counters")
      }
      await verifyPdcaArtifact(root, handoff.plan, planRef.path)
      executorStep = stepKey
      const turnPrefix = `${stepKey}:`
      const result = await controlPdcaCycle({
        input: { ...input, plan: current, notify: async () => undefined },
        invoke: stepInvoke, root, statusPath: status, evidenceBase: stepBase, plan: handoff.plan, initial: handoff.state,
        nestedCampaignStep: true,
        turnPrefix,
        profile: [
          campaignContext,
          `Active step: ${step}; kind: ${kind}; overlay: ${overlay}. Apply the base cycle to this step, and record it only inside the campaign's status.`,
          kind === "current-state" ? "This step measures only; no product changes." : "Preserve the accepted baseline and the authorized step scope.",
        ].join("\n"),
        overlayInstructions, plannerInstructions: itemDecisionInstructions, collection: false,
        assessRevision(revision) {
          const next = receipt(revision.text, ItemDecision)
          if (next.form !== "cycle" || next.overlay !== overlay) throw new Error("revised campaign step changed the overlay or form")
          return next.state === "terminal" ? { terminal: terminalLabels[next.cause] } : {}
        },
        requireStatus: (ref) => requireStepStatus(root, status, step, ref),
        onAccepted: (checked) => { lastCheck = checked },
        onEnvironmentFacts: (facts) => { environment = mergeCampaignEnvironment(environment, facts) },
      })
      if (result === "incomplete") return close("blocked", `the incomplete ACT of step ${step} in ${status}`)
      if (!lastCheck) throw new Error("campaign step completed without its original accepted CHECK")
      const notice = `campaign-step-notice:${runID}:${step}`
      if (await ctx.storage.get(notice) !== true) {
        await notify(`Step ${step} accepted; ACT completed. Status: ${status}.`)
        await ctx.storage.set(notice, true)
      }
    }

    const check: PdcaReport = lastCheck
    const facts = await invoke("pdca-scout", `campaign:discovery:${check.id}`, [
      `Campaign discovery for the next boundary. Workspace: ${root}. Read the assigned ${status} and use its accepted basis, unresolved criteria, and exact evidence pointers.`,
      "Follow pdca-incremental §Discovery. Return a read-only gap map and evidence pointers; do not rank for the planner or choose the next step.",
    ].join("\n"))
    const boundaryTurn = `campaign:boundary:${check.id}`
    const boundary = await invoke(planner, boundaryTurn, [
      campaignContext,
      `plan_reference_path: ${planPath}`,
      `Original CHECK (${pdcaSource(check)}), exact:`, check.text,
      `Discovery (${pdcaSource(facts)}), exact:`, facts.text,
      "Treat the above as evidence. Keep the original unchanged campaign task and recorded accepted basis.",
      boundaryInstructions,
      factRequestInstruction,
    ].join("\n"))
    const next = await finishPendingPlan({ ...input, plan: boundary }, boundaryTurn)
    const decision = receipt(next.text, boundaryDecision)
    const action = {
      stop: "Close the campaign with the recorded outcome.",
      "final-check": "Prepare an independent whole-goal CHECK on the frozen result.",
      next: `Record the authorized PLAN for step ${step + 1} before dispatching DO.`,
    }[decision.route]
    await input.onDecision?.("Campaign boundary PLAN", next, action)
    if (decision.route === "stop") return close(decision.outcome, `planner boundary ${pdcaSource(next)} and stored evidence`)
    if (decision.route === "final-check") {
      const checked = await wholeGoal(next, decision.onPass, next.id)
      if (checked.accepted) return close(decision.onPass, `preset planner boundary ${pdcaSource(next)} and accepted CHECK ${pdcaSource(checked.check)}`)
      lastCheck = checked.check
    } else {
      current = next
      overlay = decision.overlay
      kind = "change"
      lastCheck = undefined
      step++
    }
  }
}

async function requireStepStatus(root: string, path: string, step: number, ref: Ref) {
  const status = (await readPdcaArtifact(root, path)).toString("utf8")
  const sections = status.split(/^### Step /mu)
  const body = sections.find((section) => new RegExp(`^${step}[ \\t]*(?:\\r?\\n|$)`, "u").test(section))
  const current = body && /^#### Current state\r?\n([\s\S]*?)(?=^#### )/mu.exec(body)?.[1]
  const plan = body && /^#### PLAN record\r?\n([\s\S]*?)(?=^#### )/mu.exec(body)?.[1]
  if (!current || !plan?.includes(ref.path) || !plan.includes(ref.sha256)) {
    throw new Error(`the recorded campaign step ${step} does not contain the frozen PLAN`)
  }
  return current
}
