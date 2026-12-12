---
name: pdca-incremental
description: "Incremental campaign contract of the PDCA family: one verifiable goal whose achievement method or volume is unknown, or whose next action depends on knowledge not yet obtained, advanced as a sequence of credited steps. The goal's measurement method is fixed at PLAN and the current state is measured before any work toward the goal. Adds the campaign layer to the base `pdca` common cycle contract; the user may name `pdca-incremental` explicitly."
metadata:
  opencode/autoinvoke: false
disable-model-invocation: true
---

# pdca-incremental: the incremental campaign

An incremental campaign pursues one verifiable goal. Each step is **one full base cycle**
(PLAN → DO → CHECK → ACT) with its own result and acceptance.

## Inheritance: the base contract is the single source of the shared rules

The **common cycle contract** (§Common cycle contract) in `../pdca/SKILL.md` supplies, unchanged and
normative for every step: roles, permissions and tiers; normal/autonomous modes and the approval protocol;
the phase contracts and criteria/acceptance rules, including the mandatory-requirement veto and the
whole-goal CHECK; escalation, evidence, the counters `N`, `r`, `n/3` and the evidence-path contract
revision `rv` (§State machine and counters), the same-defect threshold and the defect history; safety,
effort, recovery, workspace and status bookkeeping.

This file adds only the campaign layer. Consult the base for shared rules; it governs.

**Loading.** The base entry PLAN selects the form and the driver continues here. A direct load — the
user named `pdca-incremental` — loads the base common rules and **skips the entry classification**:
the form is fixed. A collection inherits the base for its item cycles and CHECK; if an item
is a campaign, this contract runs its steps and the collection coordinates the batch.

Before applying work on direct invocation, explicitly load base `pdca` by exact skill ID and follow
its §Preflight — required skill contracts. Inheritance alone does not prove the base is loaded. If
`pdca` cannot be loaded, its preflight owner is unavailable: stop and report the exact ID and host
loader's failure; do not wait for that rule, reconstruct it or start work. Each step's PLAN-selected
overlay closure is loaded before that step's dependent preparation or work; a missing dependency
preserves the selected pending step for resume, without entry reclassification.

**Overlay.** For code work only, apply the step's PLAN-selected overlay (`../pdca-coder/SKILL.md`
or its extension `../pdca-dotnet/SKILL.md`) for that step's domain facts, tools and evidence.
It adds no form, cycle or state machine and preserves base goals, exits and safety. Auxiliary
verification code is coding work only for that component; it doesn't reclassify the campaign.

**The original task is immutable here too.** Every step's dispatch carries the unchanged original
task, its global requirements and that step's scope and criteria (§Original task, cycle scope and
acceptance in the base). A step's accepted scope is **never** global acceptance: `done` needs the
campaign's final whole-goal CHECK against all original mandatory requirements.

## When to use

Use incremental for a clear goal with an uncertain method or volume; the method may already be known.
Verify each improvement, assess progress and choose the next step. Start by measuring current state
using PLAN's method (§Campaign goal and measurement).

- Reuse ready candidates in discovery; plan and verify each only when its turn comes.
- Honor the user's explicit form choice. An ordinary bounded task remains a step with a small PLAN.
  For a genuine strategy change use §Strategic revision and recovery, not reclassification.

## Probe, increment and step

- **Probe** — in-step computation, measurement or action bounded by a decision and observable
  outcomes, not minutes. No new PLAN or per-probe CHECK; approvals still apply.
- **Harness reuse.** Keep a working harness per compatible campaign workload across steps and
  CHECK rounds. Return its location and pinned source reference in the DO result for the next
  dispatch. Extend the working version, never prior evidence. On resume, restore missing scratch
  from the pinned version. Bind each run to its own step and candidate; reusing the harness alone
  proves neither build nor result equivalence. Isolate concurrent writers.
- **Increment** — resolution of the chosen part or question: a justified result change or
  decision-relevant knowledge. Several cheap related probes can yield one increment.
- **Step** — bounded unit with an observable result and a stop condition, never the whole project.
- **Credit is attributed; noise is not.** Attribute changes by coordinate against the pinned
  baseline; run-to-run metric wobble on a frozen package neither adds nor subtracts credit.
  Count the **net** delta: attributed positive flips minus itemized negative flips.
- **A positive increment is never refused for its size.** Apply the credit and `auto` commit
  rules in §Campaign invariants. Size the scope by the goal, not the minimum credit.

## Campaign goal and measurement

`pdca-planner` fixes the computable goal and **measurement method** at entry. Record these PLAN fields
verbatim in status: goal predicate, measurement unit, denominator, exclusion filters, thresholds,
increment unit, floor, target and known limitations. A goal requiring a value without an available metric,
instrument/data source or comparable basis is rejected at PLAN
(`goal cannot be measured under the available means`) and never enters the campaign.

**The recipe is a measurement specification, not a frozen procedure.** PLAN sets the metric,
basis (unit, denominator, inclusion/exclusion filters, threshold, floor, accepted baseline) and
comparability conditions; DO chooses the capture instrument. CHECK chooses how to collect and
test evidence and proves a different method comparable to the accepted baseline **before** credit.
Without a valid baseline, credit no delta. PLAN may clarify metric or criteria, not prescribe
execution or verification; a user-prescribed method remains binding.

- **A change of the goal, recipe, threshold or floor is not a refinement**: it is a **new campaign
  with a new baseline**. Removing independent units under the same method follows §Scope withdrawal.
  Old revisions and accepted results are kept; backfill is forbidden.
- **Threshold provenance.** A numeric threshold without a measured baseline is **provisional**;
  revising it on measurement is a `supersede` record with reason and evidence, not a goal change. A
  threshold backed by a measured baseline or set by the user changes only as a goal change; "red and
  on baseline" is asserted by measurement.
- **Floor and target** — the floor is the smallest **detectable** increment of the metric: a
  **credit threshold, not a work quota**. Any delta at or above it earns credit, and one step may
  deliver a batch far above it — size the work by the goal. An expensive measurement buys more
  steps, never a higher floor. The target is `baseline + floor`, or the next decision for a
  knowledge increment; neither adds an automatic cutoff.
- **Baseline.** Establish comparable current state before changing the product (§Baseline record,
  §Campaign cycle). If supplied facts already prove the goal is met, PLAN returns the terminal
  outcome `requested result already established` and goes straight to ACT. A measured current state
  that satisfies the goal goes to the whole-goal CHECK and closes `met` — no dummy implementation step.
- **Accepted basis.** The next step starts from the **accepted** state of the previous one — the
  accepted measurement or knowledge, never a forecast, an intermediate value or "about the same". No
  accepted step, no next step.
- **One credited increment per step.** A repeat without new knowledge earns nothing, and no rule
  demands a second increment after the goal is satisfied and checked.
- **A result is kept, not retried for luck.** One credited measurement per step; a replacement is
  allowed only for objective invalidity (environment, instrumentation), is archived, and is never
  chosen for a prettier number. A red measurement stays red.
- **The measurement binds to the frozen identity.** Freeze the final package first — normalisation
  included — then build and run exactly that frozen identity, and take **one** measurement on it. A
  frozen set that differs from what was built or run, or a measurement taken before the last edit, is
  invalid: it earns no credit, is archived, and is re-taken once on the final package as an evidence
  re-gather — not a product defect, not a new attempt and not a failed step.
- **Conservative accounting.** Foreign and protected changes are excluded from the credit; a forecast
  never enters the accepted column; denominator drift is explained separately.

## Step and counters

`Step` is a campaign field, not a counter. Record actual base `N`, `r`, `n/3` in each cycle record;
read `rv` from the evidence path. A step may span cycles; loop-backs keep its identity. Step IDs
need not match `N`, which grows only in ACT; a later PLAN opens the next authorized cycle, never
the closed one. Renames, session restarts, method or step changes alone reset no budget or history.
Genuine criteria revisions update counters only per the base; keep outgoing values and history.

## Campaign invariants

1. **Advance only on accepted state**, never a candidate or an approximate basis.
2. **One step at a time, one lane, no nesting.** Each step is a family cycle, not a campaign or
   collection. Parallel increments duplicate goals and break the chain.
3. **Discovery feeds, the planner decides.** A fresh gap map and ranked seed precede each step;
   `pdca-planner` decides the next step at the boundary.
4. **Carry state in status:** deferred rows with triggers, blocked arms, open tickets, accepted
   knowledge, protected/foreign changes and effort accounting.
5. **A pause is not an outcome and not a terminal status.** `blocked`/`stopped`/`unreachable` with an
   allowed next target inside an unchanged goal and bounds is a checkpoint: the campaign stays open —
   `Status: running` with `disposition: paused` recorded in `## Checkpoint` — and resumes in the same
   file with the same counters only on an explicit resume. It resets no counter, grants no extra
   attempts, is no hidden stop and is never accepted progress.
6. **Commit policy only by explicit authorization.** Auto-commit is not a right of the skill: a
   project overlay or an explicit user request grants it, and the policy is fixed in the status
   (`Commit policy: auto | none`). Under `auto`, after acceptance only the step's paths are committed
   (`git add <paths>`, not `-A`), the message names the campaign and the step, and the tip is part of
   the step's evidence. `push` — never. `none` forbids the campaign's step commits and does not forbid
   a collection's external outer completion commit. Nothing here authorizes committing the status
   file itself.
7. **No change before the accepted baseline.** The current state measured by the chosen method is the
   campaign's opening step; no change-producing step starts until that measurement is accepted. A
   supplied comparable current value takes its place; a missing or invalid measurement blocks instead
   of improvising a number.
8. **CHECK never refuses a positive increment.** An attributed net delta at or above the recipe's
   floor or a decision-relevant knowledge increment, with every other mandatory step requirement met,
   is `accepted` **whatever its size** — even when it is far below the plan's forecast or the campaign
   target. `not accepted` on a step needs a ground that is not size: an unmet non-volume requirement
   (a red test, build, convention, an un-itemized regression or a double count), no attributed net
   delta (`≤ 0`) and no decision-relevant knowledge, an invalid or missing measurement, or a criteria
   defect routed to PLAN. "Small" is not a defect, and the campaign target is never a per-step
   criterion. This stays local: a small accepted increment proves nothing about the whole goal and
   never substitutes for the whole-goal CHECK.

## Campaign status

`.pdca/status/<campaign>.md` holds the campaign and every step's cycle records. Subdirectories or
suffixes under `.pdca/status/` are allowed; locations outside the workspace are not. Only
`pdca-executor` writes it. No per-step status files, parallel todo or second event log. No permitted
persistent storage means a handoff limitation, never durable or verified status.

**Campaign container.** Use this fixed order; demote the base skeleton only inside step records.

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

A step's `### Step <id>` demotes `##` to `####` and nested `###` to `#####`. Keep the planner's
returned text unchanged (or by accessible reference) in `#### PLAN record`. Reference the sole
verbatim `## Original task` from each step: the reference must stay valid against the immutable
raw source and preserve it entire, without summary, paraphrase or translation.

**Campaign state** comes first; counters, acceptance and defect history follow the base:

```text
# <campaign>
Status: running | limited | met | unreachable | blocked | stopped
Form: incremental   Overlay: none | pdca-coder | pdca-dotnet
Goal: <verifiable predicate>
Global acceptance: <original mandatory requirements and user-supplied criteria — unchanged>
Recipe: <the PLAN's metric/unit, denominator, filters, threshold/floor and comparability basis; no measured baseline ⇒ provisional>
Allowed surface: <subset of the unit surface the campaign may change>
Increment unit: <what one credited increment is>
Floor: <increment floor, or — when credit is knowledge>   Target: <baseline + floor | next decision>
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

**Per-step cycle records** use the **base status skeleton** from `../pdca/references/act.md` — the same
fixed headings (`## Current state` … `## Progress log`) — demoted under that step's record as above;
the base skeleton itself is never rewritten here.

Per-step ACT, including a terminal `STOP`, runs the same configured `pdca-check` retrospective as the
base contract (`retrospective` mode); the demoted `#### Lessons learned` is `pending` at step creation
and finished in ACT. It is persisted in the same campaign file, creates no new role, log, phase or
counter, and leaves the shared `## Progress log` as the single chronology.
For a user-withdrawn step with no result, use the §Scope withdrawal checkpoint instead.

### Campaign-level Lessons learned

The container's `## Lessons learned` is distinct from a step's demoted `#### Lessons learned`. It is
the final retrospective of `pdca-incremental`'s own invocation, completed **once per actually
completed invocation** — never per revision, per step or per checkpoint for this container-level
section — after the invocation has
ended in an actually finalized outcome (`met`, `limited`, `unreachable`, `blocked`, `stopped`) or
after an independently completed **preparation-only dispatch** (`preparation_handoff`/result
returned and that dispatch ended). An early refusal or failure that ends the invocation before any
step counts the same way, and no step, CHECK or execution is invented for that exit (`CHECK: not
run`). A `blocked`/`stopped`/`unreachable` case with an allowed next target inside the unchanged goal
and bounds is a **pause**, not a terminal outcome: invariant 5 keeps `Status: running` with
`disposition: paused` in `## Checkpoint`. A checkpoint, a pause, an approval wait, a session ending
alone, an intermediate boundary and an accepted or rejected step with its own retrospective are
**not** triggers; a preparation phase that continues into execution, or a still-open invocation
waiting for approval, has not completed and gets no premature retrospective; a resumed paused
invocation remains the same open invocation and fills the same pending slot once.

A genuinely completed preparation-only dispatch has no campaign runtime status. It records the
retrospective as final metadata inside the immutable **preparation document revision**
(§Preparation record), under the already authorized `preparation_ref` path — never a new standalone
path, a separate log, a baseline or a runtime status. `pdca-check` (`retrospective` mode) analyses
the frozen preparation result and the dispatch's own-process evidence before the final
`pdca-executor` write where possible; the executor then publishes an immutable revision including
`## Lessons learned` and preserves the substantive preparation result. An already published revision
is never mutated to add the retrospective: the existing new-revision mechanism is used on an
explicit authorized executor dispatch, preserving the previous revision and result. If that dispatch
or destination is not permitted, or the checker is unavailable, the record keeps an explicit
**closure blocker** and the pending status metadata, with the preparation result preserved — no
fallback analysis and no silent skip. The retrospective is not a preparation-readiness or
execution-approval gate: a `ready` result stays frozen, and a failed retrospective only prevents
complete final bookkeeping. Preparation-only output stays preparation metadata and is neither
copied nor aggregated into a later campaign container's `## Lessons learned`.

The container's own section reuses the configured `pdca-check` `retrospective` mode (read-only,
medium), with the retrospective contract in `../pdca/references/act.md` and the retrospective mode in
`../pdca/references/check.md` inlined plus the scope override below; the driver only routes the raw
report, and only `pdca-executor` persists it and completes the final ACT bookkeeping. The
originating result is frozen first: it adds no verdict, CHECK, verification, attempt, counter, DO
work or route, and never reopens the accepted result — final ACT bookkeeping, not a new PDCA phase
or quality gate. When an explicitly authorized already completed `form: incremental` record is
re-entered, its completed lesson entries are kept and the later invocation's own report is appended
within the same `## Lessons learned`, tied to the existing `## Progress log` closure reference — no
new counter, log, section or phase and no overwrite. Preparation revisions are immutable
per-dispatch records, so no separate append applies there.

**Scope override (this skill only).** Analyse only observed defects of `pdca-incremental`'s own
operation and evidenced instruction problems: preparation and bootstrap, step boundary/routing and
handoffs, status bookkeeping, counters and recovery, and the contract's instructions as evidenced.
Do not report task/domain results, a bad task outcome as a skill defect, a child iteration's mistakes,
a summary or aggregation of step retrospects, or a generic what-worked section. The dispatcher input
is the campaign's own instructions, status and orchestration evidence; a recorded parent-child
interaction may evidence a routing/handoff error with attribution and uncertainty stated. Output
defects with evidence, effect, proposed change and uncertainty/limits, plus 0–3 transferable lessons
in the base retrospective's shape; `No skill-level defects found` is valid only after actual
analysis. No automated edit of skills, config or `AGENTS.md`, and no parallel log, role, phase or
counter. An absent or failed dispatch keeps the section `pending` with an explicit **closure
blocker**, preserves the originating outcome, and permits no fallback analysis by the driver or the
executor.

**Progress log.** The file has exactly **one** event log: `## Progress log` as its last section, one
line per event carrying the campaign, step and cycle identity — `N`, `Step`, `r`, `n`. Each step's
demoted `#### Progress log` holds only a pointer to that shared log plus its own cycle and step IDs,
never a second chronology; duplicated events are forbidden. `## Campaign state` and a step's
`#### Current state` always match the latest event recorded for that cycle and for the campaign.

**Field rules** (campaign-specific; the base applies otherwise):

- **The steps index is append-only**: an accepted entry is never rewritten, a revised step stays the
  same identity, and an unaccepted step stays `not accepted` with its red result kept.
- **`basis`** is the accepted state of the previous step; **`credited`** names what earned the
  increment (a rejected candidate is not credited, the knowledge it produced is); **`verdict`** is the
  independent `pdca-check` verdict, not self-assessment and not the campaign's route.
- **`Checkpoint` is written at every step boundary** in the same turn.
- **The status never overrules the evidence**: a divergence is recorded and no number is repaired from
  memory. The knowledge register is an append-only fact history — conclusions may be superseded with a
  reason, nothing is backfilled, and a working result may be revised (result and fact history differ).
- An absent CHECK is stated as absent, never filled with invented results; accepted and incomplete
  outcomes stay visibly distinct.

The **Preparation record**, **Baseline record** and **Checkpoint** subsections below describe the
content of the corresponding container sections; they are not additional top-level sections.

### Preparation record

Status references the immutable **preparation document** revision; `pdca-executor` writes it once
per revision on explicit dispatch. Record the goal predicate and PLAN's measurement method
(metric/unit, denominator, filters, thresholds, comparability, limitations; mark a baseline-less
threshold provisional); increment unit, and for a measurable goal floor and `target = baseline + floor`;
allowed surface, protected/foreign areas; result criteria and definition of done (the closing
whole-goal CHECK), not DO implementation, commands or a plan for the whole volume; first step
(measure current state, or change if PLAN facts establish the baseline); effort accounting, commit
policy and who granted it; `preparation_state` and `preparation_ref`; and, for a genuinely completed preparation-only dispatch
only, the final `## Lessons learned` metadata (§Campaign-level Lessons learned) carried in the
immutable revision published under the same authorized `preparation_ref` path as the preparation
result — never a new standalone path, log, baseline or runtime status, and never an in-place edit of
an already published revision. Any change creates a **new revision**; keep previous revisions and
reference the one used, never copy it into status. Do not measure the goal here.

### Baseline record

Written by the current-state step's ACT, after its CHECK and before the first change-producing step's
DO, on a basis comparable under the method that will accept steps: the exact current value and the
measurement composition (included and filtered out); the capture actually used (command or
instrumentation), its exit status and clock timestamp; the
evidence path of the captured value and the frozen identity of its surface; the `preparation_ref@r<k>`
the runtime status is opened against. When the plan's supplied facts already establish a comparable
current value, the record cites that value and its evidence and no measurement step runs; when the
value already satisfies the goal, the same ACT finalizes `met`.

### Checkpoint

Before dispatching the next step, the driver composes the boundary checkpoint: accepted basis
(unchanged after rejection), current step identity/state, base counters with outgoing values and
history intact, remaining accounting, next-step seed and planner decision, new knowledge with
evidence pointers, `disposition` (open or paused), and the one-line first action on resume.

Use §Executor handover to open a different step. Elect packet, event and wait capabilities
independently in Checkpoint per base `references/adapters.md`; use the active step's coordinates
and shared log.

## Campaign cycle

The campaign's PLAN work has two owners: `pdca-scout` gathers facts (discovery), `pdca-planner`
decides (brief, boundary) — both PLAN, neither a separate DO.

### 0. Bootstrap (once)

Three operations that never substitute for each other:

1. **Preparation record** — on explicit dispatch, before any DO (for a collection item, before or at
   the barrier): the preparation document, its state, reference and refs, carrying the measurement
   method returned by PLAN. The goal is not measured, the product does not change, no runtime status is
   created.
2. **Current-state step** — the campaign's first step, after the barrier: open the runtime status
   (`Status: running`, referencing the preparation record); the step's DO computes the current value by
   the chosen method and changes no product; its CHECK verifies that the measurement is valid,
   comparable and complete; its ACT writes `## Baseline record` and fixes the accepted basis. No
   change-producing step starts before that acceptance. A comparable current value already established
   by the plan's facts replaces the step and is recorded as the baseline with its evidence; a value
   that already satisfies the goal goes to the whole-goal CHECK and ACT `met`.
3. **Change-producing DO** — only after the accepted baseline and the step's own PLAN.

If the measurement cannot produce a comparable value, its CHECK fails: the step is not credited, no
baseline is invented, and the boundary finalizes `blocked` with the proven cause; a method change is a
new campaign (§Campaign goal and measurement), never a silent repair. A recipe shown inapplicable, a
goal unreachable within the bounds or an insufficient surface returns to `pdca-planner` and the active
approval — never a silent restatement of the criteria.

### 1. Discovery (before each step)

`pdca-scout` (cheap, read-only) assembles a fresh gap map from the last accepted basis and a ranked
list of goals — expected yield, reachability route, blockers, already closed families, deferred rows
whose trigger has fired, and any ready candidates. Facts only: it does not rank for the planner's
decision and writes no brief. The result is the next-step seed in the status. The gap map also
classifies the remainder **R/U** — reachable with its route, or unreachable with the reason per
coordinate — and carries the upper bound `covered + UpperBound(R)`. When that bound is below the
campaign target, the boundary has the material for a proven `unreachable` STOP instead of another
batch; a static pool size alone is never a yield. Discovery is not the step's PLAN and does not
repeat what an existing candidate list already settles.

Route related read-only lookups as one question to `pdca-scout`, in discovery or when the active
executor asks the driver for facts during the step. Give scout the question and the relevant
paths or refs: for example, inspect the current status section, compare Git state, or extract
failures from a saved log. Scout returns concise findings with `file:line` or artifact pointers;
the driver forwards that report through the base report transport, not the raw command output.
Use scout's existing permissions. Keep builds, tests and state-changing commands with the executor
under the phase contract. For verbose runs, save the full log as evidence and return the exit code,
a short result or unique errors, and the log path. Keep small reads needed for the immediate edit
with the executor.

### 2. Step brief

The first step's brief comes from the initial PLAN; every later one from the boundary call that
accepted the previous increment. Passed by reference, it carries six blocks — the minimum that keeps a
step from re-opening what is closed:

```text
1. GOAL: the campaign predicate, its limitations, and the step's place in the chain (basis → observable).
2. CURRENT STATE: the exact accepted basis, the composition of the last accepted result or knowledge,
   the remaining accounting — for the current-state step, "no baseline yet" is the basis it computes.
3. HARD CONSTRAINTS: thresholds and their provenance/provisional marks, the allowed surface,
   protected/foreign areas, the commit policy (`auto`: only the accepted step and its paths; `push`
   never), what counts as a valid increment.
4. SCOPE: what is executed, the mandatory controls, the measurement method when the goal is measurable.
5. ACCEPTANCE: the increment unit, the credit rule (result change or decision-relevant knowledge),
   what counts as a failure (a forecast substituted for a number, denominator drift, a dropped row).
6. TARGETS: the seed clusters with `file:line`/nodes and estimates, and explicitly what is not part of
   this step.
```

Six is a lower bound, not a format: the plan's detail stays `pdca-planner`'s decision, and an overlay
may extend the blocks, never shorten them. The step's plan is a full plan of **that step**, not of the
campaign.

### 3. Step execution

Run the base cycle inline, including its phase contracts, counters, evidence, approval and exits.
Use the declared overlay only for code; no reclassification, second PLAN or second status.
Every step CHECK dispatch, first verdict or loop-back, carries the full inline base CHECK contract.

At the first CHECK or retrospective for a step, start a **fresh `pdca-check` child** of the
driver. Reuse that checker for the step's rechecks and ACT retrospective, including after a
plan revision. Record its session handle with the step's CHECK handoff or checkpoint so recovery
can reconcile pending work. For the first dispatch use the ready packet via the ordinary
new-child route; an adapter that sends to an existing checker may target only this step's
checker. Reconcile an unknown delivery by its original handle before any retry.

Use one `pdca-executor` session for the step through ACT, including its loop-backs and recovery.
If context grows within the step, compact that session at a safe point after persisting the current
state and evidence; keep its ownership, dispatch handles and counters. Compaction does not close
the step or replace a handover.

If the step falls short, the route follows the base phase contracts: an implementation defect is
`CHECK → DO` in the same step identity; a wrong or unachievable contract is `CHECK → PLAN` for a
genuine revision (`r+1`). A DO that **cannot finish** goes straight `DO → ACT`, which finalizes
`blocked`/`incomplete` with cause, evidence and residual requirements: the step is **not credited**,
the campaign is **blocked** with that residual work, and the failure neither reboots the step, nor
erases history, nor earns an increment, nor advances to the next step. A red result is kept.
Apply the base feasibility review (`references/check.md`) within the current step before any boundary
decision on exhausted proving work. Substantive attempt exhaustion follows the base counters and
escalation — escalation or an ACT-finalized STOP with the
recorded remainder, never a silent move on.

### Step boundary

After the step's CHECK, **one** planner call decides and, in the same turn, emits either the next
brief or a STOP; the driver routes and books, it does not run a second PLAN. The decision procedure
and the planner-call accounting are the planner's, in `../pdca/references/plan.md` §Step boundary —
the campaign layer does not restate them.

- **Accepted increment:** advance basis and index (§Acceptance and carry-over). Credit knowledge
  from a rejected candidate, not the candidate.
- **Current-state step:** credit the baseline as knowledge (index step 1), not goal progress. Its
  measured or supplied value becomes the basis. If its CHECK proves the whole goal, issue STOP
  without opening an implementation step.
- **Revised or rejected step:** keep its ID; `r`/`n` follow base loop-back rules. Never rewrite CHECK
  to `met` or credit a bypass. Failure alone does not settle the campaign; the planner routes.
- **New step:** preserve history, counters and accounting; count every actual cost and attempt.

**Whole-goal verification.** A STOP with `met` needs a whole-goal CHECK against **every** original
mandatory requirement — combined with the increment's CHECK when that CHECK already covers them,
separate when the last CHECK was local. A `limited` STOP verifies the scope the user's new explicit
instruction revised and records what stays unmet on the original task; it is never a shortcut to
`met`. After a local CHECK the planner issues the final-check brief and a **pre-set completion
condition in the same boundary call**; a whole-goal PASS permits the designated outcome, otherwise the
result loops back. On PASS the driver routes the pre-approved STOP to **ACT** for `pdca-executor` to
finalize — no new planner call, no independent verdict. A separate final CHECK is not a step and adds
no planner call; `unreachable` still requires the proven remainder.

For a separate whole-goal CHECK, start a **fresh `pdca-check` child** instead of resuming the
step's checker. Its ready packet includes the original criteria, the accepted basis and exact
evidence refs. Recover an interrupted dispatch in that whole-goal session. When the step's
CHECK already covers the whole goal, its checker and verdict serve both scopes.

If the current-state step meets the goal, count **two planner calls**: initial PLAN → CHECK →
boundary → STOP. The measurement CHECK serves as the whole-goal CHECK.

### Executor handover

For a planner-authorized **new step**, after all applicable approvals:

1. Have the outgoing executor complete ACT, pin the reports and persist the checkpoint in the
   shared status. Confirm the outgoing writer is idle and its writes, shell jobs and managed
   deliveries are reconciled. On unknown admission or outcome, recover the original operation first.
2. Dispatch a **fresh `pdca-executor` child** by the ordinary new-child route. Pass the assigned
   status and checkpoint, the authorized next step's exact PLAN reference, evidence root, and
   applicable constraints. Prior reports stay accessible by exact reference.
3. Before writing, the new executor verifies the persisted checkpoint and expected predecessor
   coordinates. Its first status write opens the authorized step as sole writer; if packet, event
   or wait adapters are elected, bind `Adapter owner` and `Adapter evidence` to the new session
   and actual evidence root in that same write. Preserve elections, receipts, history and accounting.
   A mismatch is a recovery blocker. Keep the step ID and cycle number distinct.

Do not arm `pdca_handoff_v1` with `boundary: next-step`: it delivers DO to the outgoing executor.
Reconcile any existing ticket with the base recovery rules before changing the route. If a legacy
ticket already opened the step, finish that step with its current executor and rotate at the next
boundary. A revised plan, retry or separate whole-goal CHECK is not a new step.

## Acceptance and carry-over

`pdca-check` gives the verdict, `pdca-planner` routes, `pdca-executor` writes. A rejected step is
not an accepted step followed by STOP. After acceptance, append the index entry and fix the next
basis at the accepted state plus credited change; knowledge advances knowledge, not a number.
Follow §Campaign invariants for `auto` and the tip; if committing is prohibited or fails, record
`no commit` and why. Acceptance rests on evidence, not the commit. Persist registers, knowledge
and the next-step seed.

## Claims and veto

The campaign adds **no separate claim, rubric or veto layer**. Acceptance is the base
mandatory-requirement veto: a result cannot be accepted, and `done` cannot be recorded, while any
mandatory requirement or criterion is `unmet`/`unverified` (§CHECK in `../pdca/SKILL.md`), and no score,
margin or rubric compensates. A metric or rubric that is part of the original requirement is a
**criterion** with its evidence, not a parallel taxonomy. A local step acceptance never clears a global
requirement. Independently refuting evidence is CHECK's ordinary judging under the base CHECK
contract (`../pdca/references/check.md`, inlined in full in every dispatch) — no campaign-side or
non-author gate — and `limited` exists only under the Stop rule below.

## Stop

A `met`/`limited` stop is the planner's decision at the boundary, or the pre-set condition of the
final-check brief recorded without a new call. A **DO cannot finish** outcome is not a planner decision
and not a CHECK: `DO → ACT` finalizes it directly.

| condition | status | what is recorded |
|---|---|---|
| the whole-goal CHECK passed: the predicate holds on the **accepted** state and every original mandatory requirement is verified | `met` | the final result, the remainder, the evidence |
| the remainder is provably unreachable | `unreachable` | per cluster: why, how it was proven, where it was redistributed |
| an external blocker (ticket, environment, access) | `blocked` | the blocker and which goals it closes |
| the current step's DO cannot finish under the contract | `blocked` | cause, evidence, residual requirements; no accepted increment, no auto-replan |
| a verified blocker, security boundary or user stop | `stopped` | what is done, what remains, where to continue |
| a **new explicit user instruction** revises the task or criterion, and the result is reported against that revised scope | `limited` | that instruction verbatim, the revised scope, what remains unmet on the original task |

`met` is the only success — the campaign record's `done` — and needs the whole-goal CHECK: accepted
increments and PASS on every mechanical row do **not** prove the whole goal. `limited` is only for a
scope the user explicitly revised through a new instruction, never a weakened goal; no mode may narrow
the task itself, and plan approval is not a revision of the input. The original task and that
instruction both stay recorded verbatim, and nothing on the original task is silently accepted as met.
`unreachable` is proven with numbers — on an R/U-classified remainder, `covered + UpperBound(R)`
below `⌈target⌉`, or a required product change or an unavailable source — never declared from
fatigue. Every non-`met` row is finalized **in ACT**, not on a separate terminal path. A step's
`PLAN → ACT` terminal outcome stays a cycle close in ACT: a **proven infeasible original task** projects
to `unreachable`; a goal shown unmeasurable after entry — the measurement cannot produce a comparable
value — is `blocked` with that proof and is never silently re-methoded; otherwise `blocked`/`stopped`
as the cause supports, with no new status value. A current-state step whose verified value already
satisfies the predicate closes `met` on that CHECK (§Campaign cycle → 0. Bootstrap); no implementation
step is opened for a goal that is already met. Under `blocked`/`stopped` the chain does not pretend to
be closed: the next session continues from the last accepted basis and the residual work recorded by
ACT, and invariant 5 decides whether the campaign is paused or finally closed. Every **actually
finalized** outcome above — and an independently completed preparation-only dispatch or a pre-step
exit that ended the invocation — closes the campaign's own `## Lessons learned` once (§Campaign
status, §Campaign-level Lessons learned); a pause or an approval wait does not.

## Effort accounting and safety

The base §Effort and time policy applies unchanged: **no autonomous cutoff** — estimates, elapsed time,
tokens, cost, revisions, steps and measurement totals are accounting, never a stop condition, and no
legacy or resume budget is revived. Work ends on an accepted whole goal, a verified irreducible blocker
for the **agreed goal**, a security/permission boundary or explicit user cancellation; a failed
candidate or incomplete evidence returns to the step boundary. Normal-mode estimate and stop choice,
per-command timeouts and safety hold as in the base. The **commit policy** (§Campaign invariants, item 6) is
the only campaign-specific permission, and `push` is never part of it.

## Strategic revision and recovery

### Scope withdrawal

When the user explicitly removes a named unit, stop work on that unit. Record the instruction
verbatim, the excluded unit and any outstanding work handle at the checkpoint. If the entire active
step was withdrawn before it produced a candidate or verdict, close it in ACT in **that same executor
write**: mark the step
`not accepted`, `CHECK: not run`, zero credit and `Lessons learned: not applicable — user withdrawal`.
No separate retrospective, evidence packaging or commit. Ignore late results for the removed unit.
Keep the original task, accepted results, counters and defect history. If a step also covers retained
units, keep it open for those units; preserve any existing candidate or verdict under its actual scope.

At the next boundary, the planner selects the remaining work. If retained units have the same criteria,
method and independently attributable evidence, continue the same campaign from the last accepted
state. Record the revised denominator separately; reuse comparable rows and measure only missing or
affected ones. An inseparable aggregate or a changed metric, threshold or floor still needs a new
baseline under §Campaign goal and measurement. On verified completion of the reduced scope, report
`limited` against the original task (§Stop); normal-mode approval and the final CHECK still apply.

### Strategy changes

New facts may require revising the strategy at an explicit safe checkpoint while preserving the goal,
history, result, knowledge, constraints and unfinished work. Silent in-flight switching and resetting
counters or history to bypass limits are forbidden; `pdca-planner` decides, not the cheap driver. A
revision is genuine only when the contract rows, units, dependencies or bounding approach actually
change while the original acceptance criterion is preserved — a rename, a session reset or a rejected
candidate is not one.

The base recovery rules apply. **Campaign-specific:** the checkpoint at every step boundary
(§Checkpoint) is what a new session restores. After a lost controller, restart, timeout or compaction
the driver restores from the status: **accepted steps are never repeated**, `N`/`r`/`n`, the accounting
and the defect history are **not reset**, and work continues from the last checkpoint; an interrupted
dispatch is retried only as the retry rules allow. Session exhaustion is controller loss: a planned
handover to a new session of the same cheap `pdca-orchestrator` restores from the checkpoint — not a
new role and not a second writer. A result whose evidence is missing is re-measured comparably under
the recipe, never restored from memory.

## Economics and sizing

- A step has a fixed price — plan, measurement, evidence, review, status write — and an increment
  cheaper than that does not pay off (the floor formalises this for measurable goals). An oversized
  step is blind-written and a failure costs the whole cycle, so aim for one or two plan revisions.
- Derive step count from remainder and actual deltas, never a quota. Discount estimates; don't credit them.
- **The last step takes the whole remainder.** When the remainder is comparable to the floor
  (≲ 2×floor), plan for the remainder, not another floor; falling short is one revision or one more
  step with the same target — never "the floor, because it is easier".

## Red flags (campaign-specific)

The base self-check applies. On any of these — **stop, name the deviation, return to the contract**:

- I wrote a forecast or intermediate value into the accepted column, repeated a failed measurement for
  a nicer number, or moved the threshold, denominator or filter — and confused a provisional threshold
  with a baseline-backed one.
- I refused a small positive increment, let a forecast, a quota or the campaign target decide a step's
  acceptance, or treated a correctly measured `+1` attributed result as a failure.
- I started a change-producing step before an accepted baseline, let a DO improvise the metric because
  PLAN returned none, or treated the current-state measurement as a dummy step and skipped its CHECK.
- I started a step without the previous accepted basis, let "about the same" stand for it, or lost a
  deferred row, blocker or accepted finding between steps.
- I ran two increments in parallel, inflated the whole project into one step, or demanded a second
  increment after the goal was satisfied and checked.
- I let the boundary become a second planner call on unchanged content, let the reviewer choose the
  route, or decided the plan, form, overlay or verdict myself.
- I declared `met` on a step-local or partial check or on accepted increments alone, treated STOP as a
  path beside ACT, or skipped CHECK, closed without ACT or recorded `done` without an accepted CHECK.
- I built a full plan or a projected backlog before acting, or demanded an up-front plan for work
  whose shape is unknown; I built a new campaign instead of recording a genuine revision.
- After a `cannot finish` I rebooted the step, retried its measurement for luck, reset the counters or
  the history, or repeated an accepted step after a controller loss.
- I edited outside the allowed surface, committed or pushed outside the explicit commit policy, or
  narrowed the task or a criterion without a new explicit user instruction.
- I re-opened a repeated defect key without a new measure, or turned it into a STOP of my own, where
  the contract required expert escalation instead.

## References

- `../pdca/SKILL.md` — the **common cycle contract** inherited here; the planner reference path is
  derived from that directory, never from this one.
- `../pdca/references/act.md` — the canonical status skeleton the per-step cycle records use.
- `../pdca/references/plan.md` — the planner-only procedure and output contract
  (classification, plan fields, step boundary); the driver passes its exact absolute path and never
  reads or inlines it.
- `../pdca/references/check.md` — the executor includes the full CHECK contract inline in
  every step `pdca-check` dispatch (CHECK cannot read the installed file).
