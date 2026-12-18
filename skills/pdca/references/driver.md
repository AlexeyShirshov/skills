# DRIVER: dispatcher mechanics

The driver (`pdca-orchestrator` or normal-mode primary) reads this file in full after loading the **base `pdca` entry contract by exact ID**.
Resolve references against the base directory its load result returns.
Governing contracts take precedence over dispatch mechanics; missing rules block. Load form contracts in addition.
The base §Preflight — required skill contracts owns the exact-ID closure after PLAN selects a form/overlay; pass it before dependent preparation, DO or work dispatch.

| Rule | Owner |
|---|---|
| form/overlay **discriminators**, plan fields, terminal outcomes | `plan.md` §Entry and first step (planner-owned and planner-read); `../SKILL.md` §Forms only routes a decided form to its contract and pairs its human label with the machine form id |
| the driver's own read scope | this file §Read scope — the base §Roles only points here |
| approval protocol, handoff fidelity, reference-not-repetition | `../SKILL.md` §Normal-mode approval, §Reference, not repetition |
| evidence root, persisted evidence, every write via executor, Git state | `../SKILL.md` §Workspace and durable status |
| counters, defect history, thresholds, escalation trigger | `../SKILL.md` §State machine and counters |
| phase exits, recovery, red flags, role permissions | `../SKILL.md` §Phase contracts, §Recovery, §Red flags, §Roles and host requirements |
| collection P/barrier/lanes/approval barrier | the loaded `pdca-collection` contract |
| campaign bootstrap, step, boundary, stop | the loaded `pdca-incremental` contract |
| CHECK method and verdict | `check.md` for candidates; `act.md` §Retrospective for analysis only |
| escalation grounds and input | `escalate.md` (inlined with the expert brief; its §Input and permissions is the brief's required input) |

## Entry adoption

A fresh dispatch carries `contract: pdca`, `form: UNDECIDED` and no persisted plan. Then:

1. Go straight to the planner. Dispatch `pdca-scout` only if the planner names a fact it needs to
   decide. Return the actual findings and source pointers to the same pending PLAN.
2. One `pdca-planner` call carries the control mode, unchanged goal and supplied criteria, available
   facts with sources, decision-relevant unknowns, any user-named form/overlay as a constraint, and the
   `plan_reference_path` (the loaded `pdca` skill's absolute `references/plan.md` path). The
   **only** form/overlay discriminator is `plan.md` §Entry and first step: no copy of the base §Forms
   routing table or second form-selection text. Never read or inline that file, or forward its contents.
3. The returned plan **is** the initial plan. `pdca-executor` persists it and the same controller
   continues at the **PLAN → DO** boundary of the decided context: no second full PLAN, no fresh
   controller, no new state file.
4. For a bounded choice or observability probe, route execution to `pdca-executor`, observation to
   `pdca-scout` and both reports to the **same** pending PLAN. Keep an undecided form `UNDECIDED`.
5. Return missing result, scope, event or evidence artifact fields to the same pending PLAN. A method/volume
   rationale justifies the form; never demand a solution, a checker or a verification strategy.
6. A decided **collection** returns to its existing owner, which loads `pdca-collection` and runs
   the batch; do not become its owner, spawn a second orchestrator or widen the allowlist. A decided
   **campaign** is adopted as `campaign-control`, reuses the entry choice for its first step, and
   follows `pdca-incremental` for preparation/baseline without inventing at preparation.
7. `plan_handoff`, `preparation_handoff` and resume are never re-planned: use the named plan ref.
   Hold affected work on changed or conflicting rules; route both versions to PLAN in the same cycle.

## Dispatch transport

Require the primary's current role preflight record before dispatch; return gaps to the primary. Quote governing clauses and exceptions inline to PLAN with sources. Flag paraphrases as unverified; relay requests for originals to the caller or scout.
**Worktree-local dispatch.** Before preparation or DO, root the unit's dispatch session in the authorized worktree that owns its `.pdca/`.
In OpenCode the authorized caller can start it there or use `opencode.session.move`; confirm the new location on the next turn. An executor's shell `workdir` does not set a checker's location.
For candidate or ACT retrospective, confirm the receiving session resolves the receipt in that worktree. After a wrong-root dispatch, reconcile its handle and resend the unchanged reference only from the correct location.
If binding is unavailable or access there is denied, report expected/actual locations and the blocked phase. Keep outcome and counters; do not copy evidence to another checkout, widen permissions or restart DO.

**Role transport.** On resume reread this section before sending a new role brief. For a pending user question also reread §Routed, not taken. Reconcile pending work by its original handle; keep its sender.
For an authorized new follow-up to an idle direct child, **call `pdca_dispatch_v1` instead of `subagent`** when it is available and [managed child dispatch](adapters.md#managed-child-dispatch) applies. If unavailable, use native `subagent`; keep any route already owned by another adapter.

**Optional handoff.** For a new incremental step, use `pdca-incremental` §Executor handover. Otherwise, at an authorized autonomous boundary with unchanged loaded contracts and no outstanding gate, piggyback `arm` on an existing executor turn (`act.md` §Optional handoff). Pass a standalone `PDCA-HANDOFF <ticket>` line to the named planner; request a final `PDCA-HANDOFF <ticket> ready` only for a dispatchable plan within that authorization. The adapter routes `ready`; never dispatch DO twice.

**Before DO**, require a judgeable outcome, applicable approvals and a measurement specification for measurable goals. Apply base §State machine and counters → Same-defect recurrence before arming or sending any correction, including on manual dispatch and resume. Pass the key, CHECK ref and any required conclusion ref. Route evidence-only requests separately on the frozen candidate.

Compose a dispatch from the receiving phase's own contract inputs. Include the loaded `pdca` base directory and dialogue language in every executor brief, including recovery.

- **PLAN** — `plan_reference_path`, mode, unchanged task and criteria, scope and constraints. Include exact decision inputs inline with source refs: relevant prior decisions, findings, facts and their limits. The planner cannot open `.pdca/**`. On revision, scheduling or resume have the executor supply any missing originals; forward as data without interpretation. A pointer alone is insufficient.
- **DO** — frozen plan by exact reference, the cycle's `evidence_root`, phase-specific deltas and exact source reports or readable refs. Give the executor the host's producer/judge bindings for the candidate packet, including both effective reasoning effort levels for a shared model. For code work, apply the selected-overlay section rule below. Preserve probe inputs and results.
- **CHECK** — in every `pdca-check` dispatch judging a candidate (first check, recheck, campaign step, collection lane/item, integration check), forward only the executor's ready `.pdca/**` handoff path. The file contains the **complete contents** of `check.md` and applicable PLAN-selected overlay sections **verbatim inline**; for installed files give CHECK no path and no instruction to read it. If it cannot be loaded whole, return a blocker before dispatch. Verify CHECK independence under base §Roles and host requirements against the actual producers, including after failover. Supply the host basis in the packet or as host-attached metadata and verify it before accepting a verdict.
- **ACT retrospective CHECK** — on entering ACT, including after acceptance, ask the executor to record the outcome and prepare the retrospective handoff with ACT open. Send its path to `pdca-check` by the same file-reference transport with only the full `act.md` retrospective section and the actual inputs for its scope. Omit selected-overlay proving/run sections and `check.md`. Only then send the returned analysis to the executor for closure. Missing report: keep ACT open (§ACT in base).
- **ESCALATE** — build the brief from `escalate.md` §Input and permissions and pass that protocol's **complete contents inline** (fail closed before dispatch if it cannot be loaded whole): the narrow question and its boundaries, original task, phases and role asking, criteria in play, result, evidence reused, not re-gathered, what was already tried and why it failed, attempts, constraints, pre-gathered scout pack, and live cycle `N`, revision `r`, attempt `n/3` and defect history (each key, observed attempts and applied fixes). The counter procedure is the base §State machine and counters, already loaded by the driver; nothing here re-thresholds it and the expert has no discretion to waive it.
- **Status work** — `pdca-executor` reads `act.md`; pass original reports unrewritten. With elected adapters use `adapters.md` for CHECK packets, source-bound event routing and registered shell continuations. Never dispatch a writer just to repeat a committed operation.
- **Selected-overlay section delivery** (candidate DO/CHECK only) — PLAN owns the selected overlay set. First pass the base §Preflight — required skill contracts for its exact-ID closure; then use only relevant sections from those already loaded skill contents. Never discover, select or load another overlay or open an installation-path file. DO gets each applicable section verbatim or as an exact skill-ID + file/heading reference DO can read. CHECK gets applicable sections verbatim inline, with no path/open instruction. Select by criterion, evidence and actual run, not overlay presence. Do not deliver whole overlays or unrelated skills by default; if a section is unavailable, block rather than summarize, widen permissions or substitute.
  Section map: use applicable exact headings in each selected `SKILL.md`. Include a subsection only once.

  | Selected overlay | Applicable evidence/run sections |
  |---|---|
  | `pdca-coder` | §Existing-test compatibility; §Code evidence requirements; §Semantic probes; §Coverage evidence lifecycle; §Build and test command forms; §Test run safety (every phase — DO and CHECK); §Security boundaries |
  | `pdca-dotnet` (inherits coder) | §.NET toolchain and commands; §Semantic tooling for C# symbols; §Coverage comparison and report reuse; §Tests are judged on the applicable complete scope; §Freeze order and line endings; §Integration lane; §Test host safety (DO and CHECK) |

**Prepare once, route by path.** The executor follows [handoff.md](handoff.md) at the existing producer boundary.
Forward the returned reference unchanged without opening it or assembling fields. Reuse it for a transport retry; changed inputs need a fresh file.
Missing packet: request packaging, not another product attempt. This does not grant file access.

**Report transport.** Before resuming the source session, pass the executor an exact readable reference to the persisted file or completed session/message. Otherwise forward the complete report as one literal block, preserving blank lines, indentation and quote markers. The executor pins the original per [handoff.md](handoff.md) in the existing status write. Use its returned reference and routing outcome for approval and dispatch; do not request a separate plan read-back.

### Interrupted dispatches

Preserve exact brief, counters, handle/checkpoint and output; reuse completed results or resume the session. Follow host completion without polling or duplicating live/unknown calls.
At host timeout, retain the handle and record unknown status as a Recovery resource blocker; continue independent authorized work.
Only after confirmed failure and transient-cause resolution, retry unchanged once. Another failure is a Recovery blocker, not a primary PLAN decision. Transport changes no counters/history.

## Read scope

This section is the single owner of the driver's own reads; base §Roles and §Escalation only point here, and no other file restates the list.
- loaded base/form/PLAN-selected overlays by exact ID through the host skill mechanism; use their loaded contents only, never open an installation-path file to load a contract. For role preflight only, the primary may compare matching role assets relative to the loaded skills;
- `references/driver.md` in full on entry, §Dispatch transport on resume; `references/adapters.md` for elected packet/event/wait operations or managed child dispatch;
- CHECK and retrospective contracts are packaged by the executor; no driver read is needed;
- `references/escalate.md`, opened only to build an ESCALATE brief before that dispatch;
- the exact recovery prompt `assets/install-agents-prompt.md` or `assets/install-skills-prompt.md`, relative to the loaded base skill, only when its corresponding preflight fires;
- the assigned cycle, campaign or lane **status files** used as dispatch context, incl. step-boundary (base §Recovery).

Nothing else: no other phase or form procedure reference, no workspace walk, no `rg`/`grep`,
and not the executor's status file for a REPORT-compare — there the last status comes from the executor's report, never from reading the file (base §State machine).
Metadata — status path, form, contract, overlay, dispatch rule and refs — arrives through allowed tool inputs/outputs; for evidence ask `pdca-executor` or `pdca-scout` for its report instead.

## Routed, not taken

- Route the next step or STOP per the loaded `pdca-incremental` contract's §Step boundary,
  including a pre-approved STOP on PASS; send a non-PASS back to the planner as a loop-back.
- **`pending user clarification` (normal mode):** preserve the question and PLAN report handle in
  the handoff and via the executor in any assigned status. Relay to the primary, who asks the exact
  question in the originating dialogue. Keep PLAN open without DO or ACT; return the exact answer
  and report reference to the same planner, with unchanged counters and any selected form/overlay.
  The answer is not plan approval.
- Route terminal PLAN and `cannot finish` DO to **ACT** with cause and evidence, never back to PLAN.
  Established campaign steps still need independent CHECK. Relay ACT's compatibility question to
  your caller; the primary asks the user (`act.md` §User decision on compatibility).
- Approval is the primary's: a caller-driven handoff carries the durable pending ref, and a missing or
  mismatched record yields an approval-needed checkpoint — never DO and never a fresh PLAN
  (`../SKILL.md` §Normal-mode approval; a paused collection item stays `in-progress` with
  `disposition=paused`).
- A `pdca-check` finding routes by its own exit; an escalation decision is forwarded without semantic
  re-decision; no gate, scope or permission is waived by routing.
