---
name: pdca-incremental
description: "Advance one verifiable goal in sequential PDCA steps when the method, volume, or next action is uncertain. Each step starts from accepted evidence. Adds the campaign form to pdca."
metadata:
  opencode/autoinvoke: false
disable-model-invocation: true
---

# pdca-incremental: the incremental campaign

## Inheritance: the base contract is the single source of the shared rules

This form inherits the **common cycle contract** in `../pdca/SKILL.md` (§Common cycle contract): roles, permissions and tiers;
normal/autonomous modes and the approval protocol; acceptance, escalation, safety, effort, recovery,
workspace and status bookkeeping. Follow its §State machine and counters. Before applying work,
load base `pdca` by exact skill ID and follow §Preflight — required skill contracts; on direct
invocation skip only entry classification. If unavailable, stop and report the exact ID and
host loader's failure. Before dependent preparation or work,
load the step's PLAN-selected overlays; on failure preserve the pending selection for resume.
Coding overlays apply only to the code component (including auxiliary verification code), not the form.
A collection coordinates the campaign's lane; campaign acceptance does not replace integration CHECK.

## When to use

Use one bounded base cycle per step when a verifiable goal has uncertain method, volume or next action.
Reuse prepared candidates, planning each at its turn. Honor explicit form choice: even a bounded step
stays inside the campaign. Pass the immutable original task, all global requirements and local scope
and criteria to each step. Local acceptance is not whole-goal acceptance.

## Campaign goal and measurement

PLAN fixes the goal predicate, its meaning, the comparable starting basis and what
qualifies as credit. Record the specification verbatim. For quantitative progress, specify the metric,
direction of improvement, comparison conditions, uncertainty and known limits; record applicable
units, denominator, filters, thresholds and provenance. For knowledge, state which decision the
finding can justify and under what conditions. A goal that **requires a value** but has no available
means of establishing it is rejected at PLAN: `goal cannot be measured under the available means`.
It never enters execution. Method of capture, implementation and verification are phase owners'
choices unless the user or applicable policy constrains them. Expert escalation can supply concrete
instructions or new facts to unblock DO or CHECK; it does not take over that phase's authority.

- **Comparable before changing.** Establish the current state before change-producing DO. A
  comparable supplied basis replaces the current-state step. If supplied facts already prove the
  result at entry, PLAN returns `requested result already established` and goes straight to ACT.
  If the opening CHECK establishes satisfaction of all original criteria, use it as whole-goal CHECK;
  open no dummy implementation step.
- **Attribute net progress.** Credit demonstrated improvement in the declared direction accounting for
  adverse changes, or independently accepted decision-relevant knowledge. Discount uncertainty, exclude
  protected/foreign changes, explain denominator drift separately, and never credit noise, duplication,
  forecasts or intermediate results. An accepted finding from a rejected candidate does not change
  that candidate's verdict or numeric basis.
- **One accepted result per step.** Evidence must apply to the exact final candidate; evidence for a
  materially different build, run or revision earns no credit. Keep invalid evidence and the objective
  reason for replacement; recover it as an evidence re-gather, not a defect or new attempt. Keep valid
  red evidence; never rerun for a prettier result or cherry-pick observations. CHECK judges adequacy
  and comparability, including when the evidence uses a different capture method.
- **Change control.** A user-set or established threshold is binding. A proposed threshold contingent
  on the opening observation is provisional; supersede it with the evidence and reason, never backfill.
  Changing the goal or comparability contract requires a new campaign and current-state basis, except
  for independently attributable retained units under scope withdrawal. Preserve prior evidence and history.

## Step and counters

`Step` is an identity, not `N`. A step may span cycles; loop-backs retain its ID. Record actual
`N`, `r`, `n/3`; read `rv` from the evidence path. `N` changes only in ACT; a further PLAN opens the
next authorized cycle, not the closed one. Preserve outgoing coordinates, approvals, accounting and
defect history across steps, revisions and sessions. Only base rules update budgets and counters.

## Campaign invariants

- **One lane, no nested forms.** One step at a time. Each step has a bounded observable result and a
  stop condition; related in-step investigations do not add a PLAN or CHECK or waive approval. Neither a
  particular harness nor a fixed batch size, step count or measurement count is required.
- **Advance on acceptance.** Use the exact prior accepted state, not a candidate or forecast. No
  accepted step, no next step. A positive increment is never refused for its size when supported under
  the declared credit rule and with every other mandatory step requirement met. Forecasts and the
  campaign's overall target are not step thresholds. No rule demands a second increment after the goal
  is satisfied and checked. The base mandatory-requirement veto applies; no additional gate or rubric.
- **A pause is not an outcome and not a terminal status.** A non-final `blocked`/`stopped`/`unreachable`
  with an allowed next target under unchanged goal and bounds stays `Status: running` with
  `disposition: paused`. Only an explicit resume continues in the same file with the same counters
  and budget. A pause earns no credit.
- **Commit policy only by explicit authorization.** Record the granting overlay policy or explicit
  user authorization. Under `auto`, stage and commit only accepted step paths, name campaign and step
  in the message and record the tip. Otherwise record `no commit` and why, including failed commits;
  acceptance rests on evidence, not commits. `none` doesn't forbid a separately authorized collection
  completion commit. The status file needs separate authorization. For pushes, follow base §Git policy.

## Campaign status

One file under `.pdca/status/<campaign>.md`, with subdirectories or suffixes allowed inside the
workspace status root. Only `pdca-executor` writes. No per-step files, parallel todo or duplicate
chronology. If persistent storage is not permitted, report a handoff limitation, not durable status.

```text
## Campaign state        # the block below — campaign index, global metrics, actual counters
## Original task         # the task exactly as the user supplied it, verbatim
## Preparation record    # state and reference of the preparation revision
## Baseline record       # the captured baseline and its evidence
## Checkpoint            # the last step boundary and the resume point
## Step records          # one ### Step <id> per step, in order
## Campaign outcome      # empty while running; the finalized ACT outcome
## Lessons learned       # pending at creation; the campaign's own final retrospective at closure
## Progress log          # last: the one shared event log of the whole file
```

```text
# <campaign>
Status: running | limited | met | unreachable | blocked | stopped
Form: incremental   Overlay: none | pdca-coder | pdca-dotnet
Goal: <verifiable predicate>
Global acceptance: <original mandatory requirements and user-supplied criteria — unchanged>
Recipe: <the PLAN's predicate evidence, direction or decision, comparability, uncertainty and applicable metric fields>
Allowed surface: <subset of the unit surface the campaign may change>
Increment unit: <what one credited increment is>
Floor: <detection limit if applicable, else —>   Target: <goal threshold or justified decision, as applicable>
Preparation ref: <preparation_ref@r<k> — reference only, no copy>
Commit policy: none | auto (<who allowed it: overlay / explicit request>)
Constraints: <hard constraints, declared risks and stop conditions>
Effort accounting: <PLAN estimate, recorded, never a cutoff; elapsed values observed only>
Baseline evidence: <captured baseline and accepted-step evidence paths>
Evidence root: <the actual `.pdca/<task>/rv<k>/…` locators in use — no separate rv field>
Steps:              <index: step id → accepted basis → credited → verdict → evidence>
Current step: <id>   Phase: <phase>   Cycle: <N>   Plan revision: r<N>   Attempt: n/3
Next-step seed: <candidate clusters and why they are next>
Accepted knowledge: <finding → scope, conditions, evidence, limits → superseded? reason>
Assumptions and unknowns: <…>
Rejected approaches: <approach → why → conditions for reconsideration>
Deferred: <row → reason → reopening trigger>
Blockers: <ticket/condition → which goals are closed>
Protected/foreign: <paths/hashes excluded from the credit>
Decisions: <decision → why; accepted limitations; changed artefacts>
Defect history: <key → observed r/n, fixes, evidence, last recurrence, escalation outcome>
Checkpoint: <last boundary: accepted basis, next-step seed, disposition open|paused, resume point — or —>
Pending approval ref / Approval record: <normal mode only — the base slots, same protocol>
Stop verdict: <empty while running; else outcome, cause, evidence, remaining unmet/unverified, handoff>
```

Use the base status skeleton (`../pdca/references/act.md`) demoted under each `### Step <id>`:
`##` → `####`, `###` → `#####`. Keep the PLAN verbatim or by exact readable reference; each step
points to the sole verbatim original task. Append to the steps index and knowledge register; retain
rejected/red outcomes, mark superseded knowledge with a reason, and never backfill. `basis` is the
prior accepted state, `credited` is the accepted change or finding, and `verdict` is CHECK's decision,
not the planner's route. Record divergence from evidence, never repair from memory.

Keep exactly one event log, `## Progress log`, last; one event per line with campaign, `N`, `Step`,
`r`, `n`. The demoted `#### Progress log` points to it with its cycle/step IDs. Both state blocks
match the latest applicable event. Record an absent CHECK as `CHECK: not run`.

### Preparation record

On explicit dispatch before DO (for a collection, before or at its barrier), publish an immutable
preparation revision with `preparation_state` and `preparation_ref`: goal, PLAN evidence and credit
specification, allowed/protected/foreign surface, criteria, whole-goal closure, first step, effort,
and commit policy/provenance. Reference the revision, not a copy; preserve predecessors. No baseline,
substantive DO, runtime status or plan of the full volume is required or produced here.

### Baseline record

The current-state step's ACT records the accepted current state, exact evidence and subject identity,
observation conditions/composition and capture provenance (including outcome/time where applicable),
and the `preparation_ref@r<k>` opening runtime status. Cite supplied comparable facts instead when
applicable. No change-producing step starts before that acceptance. If CHECK cannot establish a
comparable basis after the applicable evidence/recovery route, ACT records `blocked` and proof; no
baseline or credit is invented. Route an inapplicable specification or insufficient surface through
PLAN and applicable approval rather than silently changing criteria.

### Checkpoint

Persist at every step boundary before dispatching another step: accepted basis (unchanged after
rejection), current ID/state, counters with outgoing history, accounting, seed and planner decision,
new evidence-backed knowledge, `disposition: open | paused` and first resume action. Carry deferred
work with reopening triggers, blockers/open tickets, and protected/foreign changes. Elect packet,
event and wait adapters independently per `../pdca/references/adapters.md`; use active coordinates
and the shared log.

### Campaign-level Lessons learned

Apply `../pdca/references/act.md` §Retrospective (mandatory, ACT). The configured `pdca-check` runs
in `retrospective` mode with only that complete section inline, not `check.md`. Per-step ACT (including terminal STOP) closes its own
pending `#### Lessons learned` in the same file; scope withdrawal without a candidate or verdict is
an exception. The top-level section is for the campaign's **own** invocation: scope is preparation,
bootstrap, step routing/handoffs, bookkeeping, counters, recovery and evidenced instruction defects.
Apply the shared parent-only evidence and output rules; do not aggregate or assess child results.
Recorded handoffs may evidence a campaign routing defect with attribution and uncertainty.

Trigger once per actually completed invocation: finalized `met`, `limited`, `unreachable`, `blocked`,
or `stopped`; pre-step refusal/failure that ends the invocation (no invented step or CHECK); or an
independently completed preparation-only dispatch returning `preparation_handoff`. Checkpoints,
pauses, approval waits, session endings alone, step closure and preparation continuing into execution
are not completion. Resume of a paused invocation uses the same pending slot. On authorized re-entry
append to the same section, retaining prior entries and linking the existing log's closure event.

For preparation-only completion persist `## Lessons learned` as final metadata of the immutable
preparation document under the same authorized `preparation_ref`, with no standalone path, log or
runtime status. Freeze the substantive result first; obtain the report before publication if permitted,
otherwise use an authorized new revision, never mutate the published one. Retain the result and `ready`
state on closure failure; follow the shared pending/closure-blocker rule with no fallback analysis.
This bookkeeping is neither readiness nor execution approval, and is not copied into later runtime status.

## Campaign cycle

### 0. Bootstrap (once)

Prepare as above, then open runtime status against the preparation ref after any barrier. Unless
comparable current-state facts already exist, the campaign's first step establishes them: DO observes
without changing the product, CHECK verifies validity/comparability/completeness, ACT records the
baseline (knowledge, not progress). Only then may a change-producing step start on its own plan.

### 1. Discovery (before each step)

`pdca-scout` supplies fresh evidence on gaps, blockers, deferred triggers and ready candidates from
the accepted basis; reuse established facts. To claim impossibility, show why the remaining routes
cannot meet the goal within the authorized bounds. Use a quantitative bound when justified; pool size
alone does not establish achievable yield. Scout gathers facts, planner chooses. Batch related read-only
lookups as one question to `pdca-scout`, with exact refs; forward the raw findings through base report
transport. Keep builds, tests and state-changing commands with the executor; retain run evidence.

### 2. Step brief

Initial PLAN or the boundary call returns the brief: goal and relation to step; exact basis (or
`no baseline yet`) and remainder; hard constraints/provenance; bounded scope and mandatory controls;
observable result and credit/failure criteria; candidate seed and exclusions. The plan is
complete for this step, not the whole campaign. Use the base driver handoff: give PLAN all exact inputs
inline with source refs; preserve the returned plan for downstream dispatch.

### 3. Step execution

Run the base cycle inline. For every candidate CHECK (first or recheck), inline the complete
`../pdca/references/check.md` and apply the base DO/CHECK model verification. At the first CHECK or
retrospective for a step, start a **fresh `pdca-check` child**; reuse that checker for the step's rechecks
and ACT retrospective, even after replan. Record the handle, use the ordinary new-child route first,
and target only this step's checker for adapter reuse. Reconcile unknown delivery before retry.

Use one executor session through step ACT, including revisions, retries and recovery; persist first if
compacting. A product defect returns to DO; missing/invalid evidence follows base evidence recovery;
a criteria defect returns to PLAN for genuine revision. Before deciding on exhausted proving work,
apply base CHECK feasibility review; apply base escalation to attempt exhaustion and recurrent defects.
A DO that cannot finish goes straight `DO → ACT`: it is not a planner decision and not a CHECK.

### Step boundary

After CHECK, **one** planner call decides and emits the brief or STOP in the same turn, per
`../pdca/references/plan.md` §Step boundary. The driver routes; the executor persists the raw verdict,
checkpoint and accepted basis. Never promote rejected work, advance by bypass or erase a red result.
Revised/rejected work retains its step ID. Record actual costs and attempts. If the current-state
step CHECK meets the goal, the count is two planner calls (initial and boundary).

For a disputed Git action, include the governing clauses and the disputed report in that
boundary call. Reconcile actions due on the accepted step before any whole-goal CHECK that
depends on them. Preserve the accepted snapshot and credit on recovery.

For `met`, verify all original requirements on the accepted state; for authorized `limited`, verify
the revised scope and report the original remainder. Use the step CHECK only if it covers that
scope; its checker and verdict serve both scopes. For a separate whole-goal CHECK, start a **fresh
`pdca-check` child**, with the full candidate CHECK contract, original criteria, accepted basis
and exact evidence. Recover in that session. The same boundary call sets the final brief and pre-approved completion condition: PASS
routes to ACT STOP; otherwise loop back. A separate final CHECK is not a step, a second PLAN or a
driver verdict.

### Executor handover

1. After approvals for a planner-authorized new step, outgoing ACT pins reports and persists the
   checkpoint. Confirm the outgoing writer is idle and reconcile writes, shell jobs and managed
   deliveries. Recover unknown operations using their original handles first.
2. Start a **fresh `pdca-executor` child** by the ordinary route with the authorized plan ref,
   status/checkpoint, evidence root and constraints. Prior reports remain accessible by exact ref.
3. Before writing, verify the checkpoint and predecessor coordinates; mismatch blocks recovery. In
   the first write open only the authorized step as sole writer and bind `Adapter owner` and
   `Adapter evidence` to the new session and evidence root for elected adapters. Preserve elections,
   receipts, history and accounting.

Do not arm `pdca_handoff_v1` with `boundary: next-step`: it sends DO to the outgoing executor.
Resolve any existing ticket per base recovery; if it already opened the step, finish with its current
executor and rotate at the next boundary. A retry, revision or separate whole-goal CHECK is not a new step.

## Stop

Finalization is in ACT, never a separate terminal path. Keep remaining unmet/unverified work and the
handoff. A pause follows the campaign invariant instead of closing the invocation.

| Condition | Status | Record |
|---|---|---|
| Whole-goal CHECK verifies the accepted state against every original mandatory requirement | `met` | Final result, remainder and evidence; the only campaign `done` |
| New explicit user instruction revises scope and final CHECK verifies it | `limited` | Instruction verbatim, revised scope and original unmet/unverified remainder; no mode or plan approval can narrow the input |
| Evidence proves the original goal infeasible independently of missing permission | `unreachable` | Remaining routes, why they cannot suffice and proof, including unavailable prerequisites if decisive |
| External blocker or comparable measurement shown unavailable after entry | `blocked` | Cause, evidence and affected goals; no silent re-methoding |
| the current step's DO cannot finish under the contract | `blocked` | cause, evidence, residual requirements; no accepted increment, no auto-replan |
| Verified stop condition, safety/permission boundary or explicit cancellation | `stopped` | Done, remaining and authorized resume point if any |

On DO inability, the step is **not credited**; the campaign is **blocked** with that residual work.
The failure neither reboots the step, nor erases history, nor earns an increment, nor advances to the next step.
A base terminal `PLAN → ACT` keeps its exact cause and invents no execution or CHECK. At entry retain
the terminal PLAN outcome without opening a campaign runtime. In an open campaign classify
by cause first. If a governing rule forbids the required result, record `stopped` even when
PLAN says `infeasible under the stated constraints`. Preserve the exact rule, residual work
and permission needed for re-entry. This also applies to older reports without a cause tag.
An unavailable external resource is `blocked`. Only independently proven infeasibility
projects to `unreachable`, unmeasurability to `blocked`, and undetermined criteria to `blocked` or
`stopped` as the evidence warrants. An `already-established` PLAN is not a whole-goal CHECK or a
campaign PASS: if ending an open campaign with `met` is proposed, use the whole-goal CHECK route.

## Effort accounting and safety

Apply base limits, normal-mode approvals and stop choice, and safety. No autonomous cutoff: elapsed
work, cost, attempt totals across steps and measurement totals are accounting, not outcome criteria.

## Strategic revision and recovery

### Scope withdrawal

On explicit removal, stop that unit and record the instruction verbatim, exclusions and outstanding
handles at the checkpoint. If it removes the entire active step before candidate or verdict, close in
one executor ACT write: `not accepted`, `CHECK: not run`, zero credit and
`Lessons learned: not applicable — user withdrawal`. No separate retrospective, packaging or commit.
Ignore late results for withdrawn units; retain existing verdicts under actual scope and keep work on
retained units active. Continue from independently comparable retained evidence under unchanged
criteria; record denominator changes separately. Inseparable evidence requires a new basis. Approvals
and `limited` final CHECK still apply.

### Strategy changes

Planner may genuinely revise contract rows, units, dependencies or bounds at a safe checkpoint when
new facts warrant it. Preserve original criteria, accepted results, knowledge and unfinished work;
a rename, rejected candidate or session reset is not a revision. Base recovery rules apply: restore
from durable state/checkpoint; reconcile the original dispatch before retry. Never replay accepted
steps, reset counters/defect history or reconstruct missing evidence from memory. Recover comparable
evidence under the same specification. Controller loss or session exhaustion can hand over to a new
session of the same driver, not a second writer.
