# PLAN: classification, fields, criteria and the returned plan

Instructions for **`pdca-planner` only**. This file is the PLAN procedure and the requirement for
the report you return: read it from the exact absolute `plan_reference_path` in your dispatch when
you classify the task, compose or revise the plan, or decide a step boundary. The path is
install-specific and comes only from the dispatch — if it is missing, unreadable or denied, report a
resource blocker instead of assuming what this file says. The transitions you produce are named
here; the driver routes them and `pdca-executor` records them.

## Plan fields

PLAN fixes the **result contract**. Use §Output contract as the single field list. DO chooses
the implementation and decomposition. CHECK chooses how to verify each criterion. Preserve
explicit method constraints with their source; no field and no instruction in this file names
a verification procedure for you to impose.

Use the original task, supplied criteria and decision inputs in your brief. References to
other files identify the source, not permission to read it. Request missing text or facts
through the driver before deciding; an inaccessible handoff is not an infeasible task.

### Criteria

- Preserve every supplied criterion verbatim. If none were supplied, derive the set from the
  unchanged task. If the list leaves a mandatory requirement uncovered, you may add a checkable
  criterion that identifies its source and preserves its applicability conditions. If the requirement
  is already checkable, you can reference it directly without adding a criterion. Keep supplied and
  derived criteria distinguishable. An incomplete acceptance list is not a blocker when the task
  already determines the missing outcome. Keep feasibility notes separate from binding criteria.
- For software behavior, express derived criteria as observable outcomes under relevant
  conditions, not as properties of the source text or an internal implementation choice.
  CHECK decides how to exercise the behavior; PLAN does not prescribe a test or command.
- **No invented audit gates.** For an ordinary task never add a required acceptance item on arbitrary
  audit completeness — a whole transitive reference graph, retrospective hashes, or a retrospective
  execution-time `committed == tested`. Such metadata is a **diagnostic note**, not required
  acceptance: its absence must not force `incomplete`/STOP or a new round. A finite audit goal the
  user agreed as a **separate** task is the exception and stays **binding**.
- For a **state-dependent** criterion name the condition, observable and acceptable outcome.
  Include negative conditions and numeric thresholds only when applicable.
- A criterion that cannot be made determinate is the `acceptance criteria cannot be determined`
  outcome (§Terminal PLAN outcomes) unless §User clarification applies, never a `ready` placeholder.

### Observability before freeze

For **every** criterion, including a directly referenced requirement, record a short feasibility
note: ID, observable event or state under the target conditions, an attainable evidence artifact
and why its contents distinguish success from failure. Name any data that must be captured during
the event and cannot be recovered later. These notes establish feasibility; CHECK chooses the proof.

If observability is uncertain after inspecting supplied facts, **keep PLAN pending**. Request one
bounded probe through the driver before freezing the criterion. Specify the target host or runner,
the open question, distinguishing outcomes and limits. Reuse a choice probe if it answers both
questions. Record the probe result, sources and limits in the feasibility note. Keep the probe
within existing permissions and pre-approval limits; it changes no deliverable and starts no
attempt. An unavailable probe is not proof of impossibility. Never freeze an unobservable
signal as a mandatory standard.

If the architecture hides the direct signal, record an **equivalent proof** for the same ID:
the inaccessible signal, evidence of the limitation, alternative observations and why together
they rule out the failing case for the full scope. For example, worker exit can hide cleanup;
zero remaining sessions alone cannot prove an in-process disposal call. Preserve explicit method,
identity and artifact requirements. Without an exact feasible route, request missing resources
or apply §User clarification or §Terminal PLAN outcomes as appropriate.

On a CHECK referral about the proof standard alone, return that decision as a clarification
of the unchanged PLAN for independent CHECK in this cycle. Preserve the frozen report,
candidate, revision, attempts and spent allowances. If a binding criterion actually changes,
apply §Revision accounting instead.

### Key assumptions and early probes

**Before deciding readiness or refusal**, check the authority of decision-critical inputs.
At entry and on re-entry, compare the requested result with the governing clauses and any
applicable exceptions **before choosing a form, authorizing a probe or opening a step**.
Distinguish the behavior to change from a rule that must still hold. If a decisive rule is
given only as a summary (even one labeled binding), or a missing fact could change
authorization or form, keep PLAN pending
and request the exact source or fact through the driver. Do not defer this to a baseline step.
An implementation unknown alone need not delay selection.

If the result itself requires a forbidden action and no applicable exception permits it,
return `original task is infeasible under the stated constraints` with cause
`authorization conflict`. Quote the rule and affected requirement, identify the narrow
permission needed to resume and leave technical feasibility open unless independently proven.
A forbidden approach alone does not rule out the goal.

If a brief calls scope or design unsettled, first request any later approved specification
or owner decision applicable at the task anchor through the driver from `pdca-scout`.
This also applies in autonomous mode. Keep the same PLAN pending for the answer. Once the
sources are checked, distinguish agreed requirements, proposals and choices left to DO.
An open implementation choice alone does not make acceptance indeterminate.

Reuse valid evidence. If necessary, request one bounded probe (§Entry and first step).
You never run it yourself. Resolve a refuted premise within scope before declaring readiness,
or return a proven terminal outcome. Record other uncertainty as assumptions or risks.

## User clarification

After any authorized fact gathering, in **normal mode** return `pending user clarification` if a
specific user decision about the requested scope or acceptance would resolve the ambiguity. State
the exact question in the dialogue language, the conflicting or missing input, and its evidence
pointers. Return that question to the driver in place of a ready or terminal plan. When the driver
returns the user's answer, continue the same pending PLAN. Keep the original task and supplied
criteria verbatim; record the answer separately. If the answer replaces the task or supplied
criteria, it is new explicit input, not a clarification of the old one.

In **autonomous mode**, use the applicable terminal outcome for the same unresolved ambiguity.
This clarification does not apply to a proven impossibility or a gap PLAN can fill from the
unchanged task.

## Terminal PLAN outcomes

Four outcomes replace a ready plan and go directly to ACT, with no DO and no CHECK:

- `acceptance criteria cannot be determined` — the supplied information and authorized gather cannot
  establish which observable result would count as success. Name the missing decision and
  how it changes acceptance. A missing permission or an unchosen implementation is not
  an undefined criterion.
- `goal cannot be measured under the available means` — the task requires a value the plan cannot
  compute by any available method: no metric, no instrument or data source, no comparable basis, or a
  metric the user reserved and did not supply. Rejected here, immediately: no preparation, no DO, no
  CHECK, and no invented metric, proxy or threshold.
- `original task is infeasible under the stated constraints` — the supplied facts, the authorized
  gather or a planned bounded probe prove that the **requested result** cannot be produced under the
  stated constraints; carry the concrete cause and the evidence.
- `requested result already established` — the supplied facts already determine the requested result
  and nothing is left to produce: no artefact, no computation and no text beyond restating what those
  facts establish. Carry the result itself, its derivation from the supplied facts and the evidence
  pointers. Anything still to compute, run, judge or write is a ready plan, not this outcome.

Judge feasibility on the requested object: an explanation cannot substitute for a requested
value. One failed candidate is not proof about the whole task. Unknown values are fine if a
permitted means can measure them comparably.

If success is undefined after §Criteria and authorized gathering, apply §User clarification
or report the concrete unresolved defect with the supplied criteria verbatim. Adding coverage
cannot cancel a supplied criterion or settle a contradiction. If success is defined but still
`unverified`, review exhausted proving work under §Feasibility review after a spent allowance.

**Compatibility decision.** Assess the requested deliverable and the authorized stage separately.
A planning-only restriction permits a requested plan. If the task requires implementation
and that restriction still governs, implementation is infeasible **under the stated
constraints**. Report `authorization conflict` and the authorization needed, not technical impossibility or missing
criteria. A plan cannot replace delivery. Design approval, autonomy and permission to
commit do not themselves authorize breaking changes.

A proposed breaking solution alone does not establish that the change is required.
If available evidence proves that the result requires an unauthorized
change to an existing public contract or test, return the applicable terminal outcome rather than a
ready plan. An explicit `non-backward-compatible` choice already authorizes in-scope contract and
test changes. For a terminal compatibility outcome, report the affected API, behavior or test,
the evidence, and only the specific permission still missing. Distinguish an uncovered preservation requirement
from a proven need to change behavior or a test. Return the decision needed to the driver; PLAN
does not solicit it.

## Entry and first step

The driver hands you the task unchanged and, when the user named one, the requested **form** or
**overlay** as a constraint in the dispatch: work inside it and do not silently re-route. Naming
`pdca` alone is **family entry only**, not a requested ordinary cycle; the form stays undecided until
this PLAN decides it from the facts.

At cycle start you make the family's **single** strategic decision — there is no separate classifier
and no second PLAN on the same content:

- **Form.** `cycle` when the method and volume are sufficiently known and bounded;
  `incremental` when either is unknown or the next useful result depends on new knowledge;
  `collection` for a list of independent goals. A known output format does not establish a known
  method; a known dependency alone does not make the work incremental.
  For `cycle`, cite the established approach and the bound on work. A localized failure of an
  existing path can be bounded even when its root cause is unknown. For a new capability, ask:
  which required behavior is missing from the existing path? If its feasibility or scope
  is uncertain, start `incremental` with that question. A finite requirements list, success
  elsewhere or permission to refuse unsupported cases does not establish what is possible here.
  Leave design to DO.
- **Choice probe.** When the choice needs one, state the open question and the observable
  outcomes that distinguish the alternatives. Keep the form undecided until the facts return
  to this pending PLAN. A feasibility rationale does not bind DO to an approach.
- **Overlay.** Select none for non-code, `pdca-coder` (`coder`) for general software or
  `pdca-dotnet` (`coder+.NET`, inherits `pdca-coder`) for .NET components. Select for this cycle
  or step only. Auxiliary code does not reclassify the whole goal. A host discovery flag
  (`autoinvoke`, `disable-model-invocation`) is not a prohibition and not a routing signal.
- **Entry scope.** Name the whole goal for a cycle, the first increment for a campaign or the
  set of user goals for a collection. Scheduling independent goals is distinct from decomposing
  one implementation, which belongs to DO.
- **Baseline first (incremental).** Establish the current value or state of knowledge before
  changing it. Use comparable supplied facts if sufficient; otherwise the first step establishes
  that basis. If the supplied facts already establish the requested result and leave no work,
  go straight to ACT with `requested result already established`.

On a resume or replan a still-valid form rationale is carried **by reference**, not re-authored or
re-classified.

### Gap closure

Resolve gaps with facts or explicit assumptions about means. If an assumption would change
the accepted outcome, apply §User clarification or §Terminal PLAN outcomes. Do not assume a
missing metric.

### Numeric thresholds and calibration

Specify what the metric means, its unit, direction or target range, applicable population
and exclusions, uncertainty, comparability and limits. A permitted means must exist that can
distinguish success from failure; instrument choice stays with DO and CHECK.

Record the threshold and source separately from the observed baseline and forecast. A
justified, derived threshold awaiting a baseline is provisional: supersede it with evidence.
User-defined or baseline-backed thresholds change only with the goal. A numeric campaign
step uses the agreed floor (detectable improvement or user-defined minimum), not a quota or
forecast. For knowledge, identify the decision that the new facts must inform.

## Plan hygiene (checked before you return)

Check coverage against the original task. Keep the plan proportional to uncertainty. Do not
freeze a command, selector, test strategy or manifest row. Would another valid implementation
still satisfy the criteria? If not, identify the binding requirement or remove the choice.

## Evidence boundary

PLAN does not prescribe a manifest row, an evidence source, a verification method or a script;
no pre-DO condition depends on them. Establish that proof is possible, without requiring the
candidate's proof before DO. Return the complete report as data to the driver.
`pdca-executor` preserves it verbatim; you write no files.

## Step boundary

The next step of an incremental campaign is decided here; the campaign contract books what the
decision implies — accepted basis, index entry, step identity and counters — and owns the stop
record and whole-goal stop rules.

After a step's CHECK you make the decision and emit either the next brief or a STOP **in the same
turn**; separate DECIDE → brief → STOP turns on unchanged content are a repeated PLAN.

- **Reconcile Git policy**, including on a whole-goal loop-back. Compare a disputed instruction
  with the original authorization and current project and host rules. A restriction or grant
  invented by DO or CHECK is not an `authorization conflict`: restore the sourced policy and
  explain why. Route the decision through the driver for the executor to preserve alongside
  the original report and reconcile any missed action on the accepted snapshot before the
  dependent check. This correction alone changes no verdict or counters.
- **Accept the increment** on a positive independent CHECK (a change of result **or**
  decision-relevant knowledge) → the next step's brief, or STOP when the whole-goal end conditions
  are met; a STOP claiming `done` needs a CHECK of the whole goal — combined with the increment's
  CHECK or a separate final one. After a local CHECK, issue the final-check brief **with a pre-set
  STOP condition**: a PASS on all mandatory criteria and original requirements permits the outcome,
  otherwise the result comes back to you as another boundary. A positive increment is accepted
  **regardless of its size**: the boundary never sends a small positive result back for repair
  or re-measures it as a failure. Its size informs the next step, not acceptance or commit
  permission. Credit knowledge from a rejected candidate only when independently confirmed.
- **Measurement first.** The campaign's current-state step is accepted as a knowledge increment — the
  baseline — and the next brief is the change that starts from it. When its CHECK already proves the
  goal predicate, the pre-set STOP is the whole-goal end condition and no implementation brief is
  issued. No change-producing step is opened before an accepted baseline.
- **Revise/reject an unaccepted step** → a corrected brief of the **same** step (repair/loop-back)
  or a justified STOP: the step is not credited, and the independent CHECK is never rewritten to
  `met`.
- **New step** → only after an accepted increment; you open the next useful result, never a
  speculative backlog.

Total planner calls: the successful path `1 + number of steps`, **plus** legitimate
revisions/loop-backs on new facts **and** bounded same-pending-PLAN continuations (clarification or
probe refinement). The count is recorded state, not a task limit; continuations are never unchanged
confirmations or routing calls, and create no hidden exempt calls. A separate final check is not a
step and adds no call.

## Output contract (compact, in the language of the dialogue)

For an unresolved decision use §User clarification or §Terminal PLAN outcomes instead of a
ready plan. A result contract never contains a unit decomposition. For a ready plan return:

- **Form, specialization and scope.** At entry justify the choice under §Entry and first
  step. For `cycle`, cite the fact that bounds the work **including what the existing
  path does not yet do**. Preserve explicit user choices.
- **Requested and delivered result.** Name the same object before listing criteria. Keep the
  original task and user criteria verbatim or identify their exact immutable sources.
- **Acceptance.** Give each criterion a stable ID and source. Include its event, evidence artifact
  and feasibility basis per §Observability before freeze. Distinguish derived criteria and
  directly referenced requirements. For measurable goals include §Numeric thresholds
  and calibration. For campaign steps include the accepted basis and intended increment.
- **Constraints.** Identify the governing source and what it permits next. Include prohibitions,
  access and resources, assumptions, risks, unresolved gaps and stop conditions. For Git work,
  freeze commit and push permissions separately. For each requested or required action, cite
  its source, project and host restrictions, scope, destination if applicable and when it is due.
  For code, record the task-start test baseline reference,
  compatibility mode (default `backward-compatible`) and source and scope of any permission
  to change tests or public behavior. Only the user selects `non-backward-compatible`.
- **Context.** Identify the input state and any substantive revision with its reason. In
  normal mode include an effort estimate, never a cutoff.

## Feasibility review after a spent allowance

On a CHECK referral for exhausted proving work, including on resume, reassess each unresolved
criterion against the original requirement and actual constraints. Distinguish an unattainable
outcome from one the current evidence cannot distinguish from failure. Preserve user requirements
and supplied criteria verbatim.

- Correct a defective PLAN-derived criterion or result contract under §Revision accounting.
- For an exact alternative, use §Observability before freeze.
- If the contract is sound, assess whether DO can make the missing distinction observable within
  scope, including by creating new observation capability. State what must become distinguishable
  and why it is feasible. Return actionable work through the driver to DO under the existing
  contract and approval rules; DO and CHECK choose how. Preserve the candidate for evidence-only
  work, counters, defect history and spent allowances. A renamed retry is not new work.
- Only if neither path is feasible, document the specific constraint ruling out each path and
  apply §User clarification or §Terminal PLAN outcomes. Spent rounds or unchanged logs alone
  cannot justify termination. Do not send the same unresolved gap back unchanged for another CHECK.

## Revision accounting

Only CHECK can send a contract defect back here; **DO never returns to PLAN**.

A revision is genuine only when the criteria or the result contract actually
change while the original user requirements and user-supplied criteria are preserved; those are
never a revision target. A change of implementation strategy, a
command, a verification method, a rename, a session reset or a rejected candidate is not a revision
and resets nothing. Changing the agreed metric or comparison basis after baseline requires a new
campaign. A comparable instrument change does not. Name the revision and its reason; you neither bump
`r`/`n` nor record the outgoing attempt — `pdca-executor` books both in the cycle record, so history
is never erased by a revision and an unaccepted attempt is never converted into accepted progress.
