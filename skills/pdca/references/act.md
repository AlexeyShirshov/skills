# ACT: closing, status and handoff

Reference for the ACT phase and the durable cycle status file. Read it when the status file is
**created or updated**, not only in ACT: §Status file holds the one fixed skeleton that
`pdca-executor` renders. The transitions, the acceptance rule and the counters stay in
`../SKILL.md` (§State machine and counters, §Phase contracts → ACT, §Workspace and durable status,
§Recovery); this file does not restate them.

## Closing order

ACT closes every cycle and is its only closing path. It records the outcome the ending phase already
determined: it issues no new verdict, no expert waiver and no approval, and it never implements,
tests or changes a product, test or checked artifact.

For an unfinished campaign step wholly withdrawn by the user, apply `pdca-incremental` §Scope
withdrawal instead of the retrospective dispatch below. This exception does not close the campaign.

1. **Retrospective (mandatory)** — a short evidence-grounded retrospective via `pdca-check` in
   `retrospective` mode, recorded by `pdca-executor` in `## Lessons learned`: what worked, what did
   not, what to do differently next time, 0–3 transferable lessons, categories, evidence pointers,
   limits and uncertainty, and the completion signal. `No new lessons` is valid after actual analysis
   and still records the evidence reviewed, analysis coverage and limits. It is analysis of the closed
   cycle, not a CHECK verdict: it never overrides the originating outcome, acceptance, security, the
   no-4th rule or approvals, and it creates no new counter, attempt or verification. Use existing
   reports/evidence only; no independent proving or research.

   **Single-writer completion.** The driver routes the raw retrospective report to `pdca-executor` as
   a source input; the executor persists it verbatim or by exact reference and only then marks ACT
   completed. An absent or failed retrospective dispatch leaves the record open with an explicit
   closure blocker, preserves the originating accepted/STOP outcome without a fake CHECK, and permits
   no fallback analysis by the driver or the executor.
2. **Durable lesson (optional, beyond status)** — 0–2 transferable conclusions promoted only where the
   host already provides durable memory writable within the current permissions: reusable beyond this
   workspace, no product effect, no new write permission. Distinct from the mandatory status
   retrospective in `## Lessons learned`: promotion beyond the status file is optional and
   permission-bound; a no-op is normal, and no repository or host-config edit is required or
   implied by closing.
3. **Status file — finalized by `pdca-executor`**, always: the driver passes the reports of the phases
   that actually ran (PLAN's returns, DO's results, CHECK's verdict) **as returned** — each complete
   original in its own language, or an exact reference to a complete persisted artefact the executor
   can read, never a digest or translation — and the executor records the outcome, the criteria
   outcome and the handoff — or, for a non-accepted outcome, the cause, evidence, residual
   `unmet`/`unverified` requirements, counters and defect history, with no `PASS` and no `done`.
4. **Lifetime** — finalized and **kept**, never deleted: the record of a closed flow and the input to
   any later PLAN. Cycle `N` is finalized in ACT; a further cycle is a separate authorized PLAN under
   §State machine and counters, never an automatic reopening.

Work discovered while finalizing is never slipped in under ACT: before the result is accepted and
finalized it goes through the existing phase contracts (an implementation change → DO and a final
CHECK; a contract defect → the CHECK finding that routes it to PLAN). ACT adds no transition of its
own.

**Per route, ACT only writes down what the phase determined:**

| Route | Recorded |
|---|---|
| `CHECK → ACT`, accepted | the accepted result, the criteria outcome per criterion, the evidence pointers, limitations, handoff |
| `PLAN → ACT` | the resolution — `acceptance criteria cannot be determined` with the concrete missing information and reason, `goal cannot be measured under the available means` with the missing metric/instrument/basis and the evidence, `original task is infeasible under the stated constraints` with the proven cause and evidence, or `requested result already established` with the result, its derivation and the evidence pointers (recording that no independent CHECK ran); no invented criteria, no substitute deliverable, no `PASS`, no CHECK |
| `DO → ACT` | the cause, what was completed, what remains (`unmet`/`unverified`), evidence pointers; no CHECK, no planner detour |
| `CHECK → ACT`, terminal | the incomplete/`STOP` outcome with the remaining criteria, counters and defect history; no `PASS`, no `done` |

The status file states the phase actually reached and names a check that did not happen as absent
instead of reconstructing a history. Accepted and incomplete outcomes stay visibly distinct.

**When STOP is the outcome.** STOP is an outcome of ACT, never a phase or a path beside it: it is
finalized only once the **originating phase** confirms that no permitted continuation remains — an
unresolved consultation, a PLAN that cannot determine the criteria, proves the goal unmeasurable or
proves the original task infeasible, an unresolvable constraint, a DO that cannot finish, a refused
required approval, or CHECK attempts exhausted under the no-4th rule — and only that phase, applying
its own transitions, decides it; a consultation alone needs no new plan (`../SKILL.md` §Phase
contracts → ACT).

### User decision on compatibility

When a PLAN or DO report says compatibility needs a user decision, record the outcome as usual.
Return a separate question with the affected task or item and an evidence pointer to the driver.
Child drivers relay it to their caller; the primary asks the user directly in the dialogue
language, in either control mode. Retain the recorded outcome and wait for explicit user
instruction before dispatching the affected work again.

Lead with the choice, not with `STOP`, `blocked` or a phase name. Say what must change and why, or
what the acceptance criteria fail to cover if the need for a change isn't established. Ask which
way to proceed:

- Keep the existing contract, behavior and tests, and revise or clarify the task requirements.
- Approve the specific change needed for the requested result. Name the public API or behavior
  and any existing tests whose edits need consent; ask only for authorization still missing.

For example: “To deliver [result], we need to change [behavior] because [reason]. Would you rather
keep the current behavior and revise the task, or approve [specific change] and continue? That
change also requires updating [existing test]; please confirm whether to update it.”

## Retrospective (mandatory, ACT)

Except for the scope withdrawal in §Closing order, every closure runs a short evidence-grounded retrospective through `pdca-check` in `retrospective`
mode — successful `CHECK → ACT`, terminal `CHECK → ACT` (`STOP`), `PLAN → ACT` and `DO → ACT`.
Intermediate `CHECK → DO` and `CHECK → PLAN` do not trigger it. The retrospective is analysis, not
a new CHECK: it returns no verdict, no criteria matrix and no transition authority, and it never
overrides the originating outcome, acceptance, security, the no-4th rule or approvals.

**Inputs.** The original task and cycle scope; the phase reports that actually ran — PLAN return(s),
DO result, CHECK report where CHECK ran, and any terminal/STOP payload — each as returned or by exact
reference to a complete persisted artefact, with absent evidence marked absent; counters and defect
history; status and evidence pointers. No CHECK is required for `PLAN → ACT` or `DO → ACT`; a missing
CHECK stays `CHECK: not run`, never reconstructed. Preserve raw reports; mark absent evidence.

**Contents.** What worked, what did not, what to do differently next time; 0–3 useful lessons is a
reasonable editorial default; transferable actionable conclusions; categories; evidence pointers;
limits and uncertainty. Distinguish observed fact from uncertain inference. `No new lessons` is valid
after actual analysis. Partial evidence and limits are transparent, especially for `STOP`. No new
verification, proving or research: use existing reports and evidence. Do not reopen accepted work,
add DO work, auto-edit AGENTS/skills/config, create an audit gate or alter the frozen result.

**Dispatch.** The executor includes the complete retrospective contract (this section of
`act.md`) inline in the ready handoff together with the complete `check.md`; a
driver that cannot load them whole raises an explicit blocker before dispatch. The same role and
effective tier as normal CHECK (medium). The driver routes the raw report; only `pdca-executor`
persists it into `## Lessons learned` and the completion signal, and ACT is not completed until that
report is recorded.


## Status file

### Optional handoff

Choose mechanics per operation at the first status write. Without `pdca_handoff_v1`, keep
PLAN → DO manual. With it, elect `Mechanics: pdca-handoff-v1` inside
Current state (cycle) or Checkpoint (campaign). The executor remains the writer: its adapter performs
supported transitions; other writes keep their usual route.
Elect other advertised tools separately per `adapters.md`; installing a newer plugin does not
transfer any active operation to a second writer.

Arm in an existing executor turn only when the driver has authorized the conditional autonomous DO:
pass `status`, `planner` (existing sibling session), `evidence` (existing revision directory),
`brief` (original task, criteria, scope, loaded overlay and constraints by reference) and `boundary`
(`plan` for a pending PLAN). Use `pdca-incremental` §Executor handover for new campaign steps. Return the
ticket to the driver. Do not start a separate model turn just to arm. First classification, changed
dependencies, normal-mode approvals, terminal decisions and collection barriers use the ordinary
route. Do not replan to obtain a ticket. If an existing status doesn't have the canonical shape,
do not arm it. Use the ordinary route.

On recovery inspect the ticket: `armed` waits for the named decision; `held` has a pinned report for
the driver; `pending` has committed the status update but delivery is unconfirmed; `delivered` means
the host admitted DO, not that DO finished. `recover` reuses the same inbox ID. On new instructions
or interruption, reconcile instead of sending another DO. `release` disarms an armed/held ticket.
If the plugin disappears, quiesce the writer, decode its base64 JSON checkpoint and reconcile the
planner report and executor inbox before transferring to `Mechanics: manual`. With unknown admission,
keep the handle and recovery blocker. Neither transfer nor restart resets counters.

For the optional `pdca_handoff_v1` capability, keep the writer election in the existing status.
Use the cycle skeleton's exact autonomous mode, current phase and counter lines. When arming an
open PLAN use `pending` under its empty `### r<r>`; never replace an accepted or frozen PLAN.
To reconcile a legacy `next-step` ticket, the outgoing campaign state uses `Status: running`, `Mode: autonomous` and
`Current step: <integer>   Phase: ACT   Cycle: <N>   Plan revision: r<r>   Attempt: <n>/3`
in Campaign state, `Baseline: accepted` in Baseline record, `Record: completed; outcome: accepted`
in the outgoing step's ACT record, and `Disposition: open` and one `Resume: …` line in Checkpoint.
Read these markers from the actual completed records. Preserve the adapter's checkpoint comment
and shared log. A pending handoff owns its transition exclusively until delivery or reconciliation;
other status updates resume afterward. Manual records need no new fields.

Default path `.pdca/status/<task>-<N>.md`: `<task>` a kebab slug, `<N>` the task's cycle number
(`../SKILL.md` §State machine and counters). Written only by `pdca-executor`, in the same turn as the
event.

**One fixed shape.** `pdca-executor` initializes a new file as exactly the skeleton below **at the
first status write** and then fills only the section(s) that the phase which actually ran owns — ACT
fills `## ACT record` **and** `## Lessons learned` in the same write. A phase that did not run keeps
its `pending`/`not reached`/`not applicable` value and reason. It never derives
the shape from a neighbouring status file, never picks where a phase goes by imitation, and never
invents an ordering: the headings stay stable, `## CHECK record` always precedes `## ACT record` and
the log, and `## Progress log` is last. Task-specific data (code rows, .NET rows, collection
disposition, sub-task tables) nests inside the matching section — never as a new competing top-level
section. The body is written in the language of the user's dialogue, and the user's task, the criteria
and every phase report are recorded verbatim in their original language. A missing source is recorded
as missing and is never replaced by an invented report. When a raw block itself contains fences,
enclose it in an outer fence longer than any fence it contains; the recorded bytes are unchanged.

````markdown
# Cycle status: <task> / cycle <N>

## Current state

- task: `<task-slug>` · form: `<form>` · specialized skill: `<none | pdca-coder | pdca-dotnet>`
- mode: `<normal | autonomous>`
- cycle: `N=<N>` · revision: `r=<r>` · attempt: `n=<n>`
- scope: `<what this cycle covers>` · status path: `<path>`
- goal: `<the requested result in one line>` — the §PLAN record and §Original task are authoritative
- phase: `<PLAN | DO | CHECK | ACT>` · record: `<open | completed>` · outcome: `pending` (a completed record keeps its last real phase `ACT` plus the final outcome; neither adds a phase)
- source: `<where the task came from>` · context refs: `<refs>`
- criteria: `<current cycle criteria identity>` — exact text in §PLAN record `r<r>` (source: `<ref>`), not retyped here

## Original task

`pending: original task not supplied` — or the user's task verbatim, in its original language, with
the user-supplied criteria if any. Never a summary, translation or reconstruction.

## PLAN record

### r1

`not reached: no PLAN yet` — or the planner's **complete** returned report, verbatim, in its original
language: record the whole plan by its pinned `{path, sha256}`, not a digest alone. A revision appends `### r<new>` with its own reference and
keeps every earlier `### r<k>` block byte-identical; a later block never replaces an earlier one.

## Approval record

`not applicable: autonomous mode` · or `pending: approval requested <ref> at <time>` · or the approval
against that ref (task/`cycle_id`, `N`, `r`, criteria set): approver, time, reason and any explicit
stop-at-estimate choice. Never fabricated.

## DO result

`not reached: no DO yet` — or what was completed, the candidate, unit states and evidence pointers
(exit status, key numbers, log path). A candidate is not a verdict.

## CHECK record

`not run: <reason>` (for example `PLAN → ACT`, `DO → ACT`) — or the independent report as returned:
verdict, per-criterion matrix `met | unmet | unverified`, findings, evidence pointers, plus its
source reference. Record the verified `{path, sha256}` rather than transcribing the matrix. Recorded as returned; the driver does not rewrite it.

## ACT record

`pending` — or only what the ending phase determined: outcome, completed work, remaining work
(`unmet`/`unverified`), reasons, limitations and the handoff (next authorized action). No new
verdict, and no `PASS` for a check that did not run.

## Lessons learned

`pending: retrospective not yet conducted` — or the retrospective recorded in ACT: what worked, what
did not, what to do differently next time, lessons (0–3), categories, evidence pointers, limits and
uncertainty, and the retrospective completion signal. `No new lessons` is valid after actual analysis.
A missing source is recorded as missing; the retrospective never creates a verdict, criteria result,
counter, attempt or new verification.

## Revision history

`none` — append-only: `<time> | r<old> → r<new> | <motive + outgoing attempt identity>`.

## Defect history

`none` — one row per stable defect key: `key | revisions/attempts observed | fixes applied | evidence | last recurrence/escalation`.

## Changed files

`none` — task-owned artefacts only: `path → what changed`, or pointers. Not the whole dirty tree.

## Git state

`status path: <path> — created|modified this cycle · tracked|untracked (durable on disk, not
committed)` — plus the same-cycle touched-file ledger with any task change pending commit, never
claimed as indexed; no automatic add, stage or commit.

## Progress log

append-only, one row per event, never edited retroactively:

`<UTC time> | <phase> | revision r | attempt n | <event> | <evidence pointer>`
````

A phase that has not happened stays `pending`/`not reached` with its reason: a `PLAN → ACT` outcome
fabricates no ready plan, criteria, approval or CHECK, a `DO → ACT` outcome records `CHECK: not run`,
and no `PASS` is ever written for a check that did not run.

1. **Creation** — as PLAN finishes, before the start signal. Initialize the file as the skeleton and
   record the PLAN as returned. The file is created as soon as there is something to record, so it
   does not depend on a ready plan: a PLAN-terminal outcome is recorded there too. `awaiting user
   approval` is logged only when PLAN produced a complete criteria set, so that an approval is
   actually required (normal mode); a `PLAN → ACT` outcome records its resolution instead, and
   autonomous mode has no plan-approval wait at all.
2. **Progress** — every event of DO and CHECK, and each replan.
3. **Replan** (`CHECK → PLAN`) — the file records the genuine revised contract and the resulting
   counters per §State machine and counters; an unchanged plan is not a revision. The outgoing attempt
   is recorded first, then `Replanned: <reason> (r <old>→<new>)`, in the same file.
4. **Finalization** — in ACT, per the closing order.

**Progress log** — append-only, one row per event, never edited retroactively, in exactly the row
format shown in the skeleton above (§Progress log); earlier rows are never rewritten. The time is the
recording time from a real tool or environment clock; where no clock record exists,
mark it unknown. Recording time is not occurrence time: never invent or reorder a timestamp and never
reconstruct unsupported phase history. Log at least: plan ready when a plan was produced, approval
events only in normal mode, `DO started` only when DO actually started; phase transitions and
loop-backs with their cause; unit state changes and closures with the exit status and log path of the
run that decided them, where a run did; each CHECK report and verdict; each failure/fix with the
defect key and the applied fix count; replans with the outgoing attempt; unit additions and
replacements; escalation and its outcome; `Recovered after compaction`; `Notice: …` (autonomous); ACT
closed, including a terminal outcome with its cause and residual criteria.

**Inherited forms with a shared log.** A form may supply an explicit cycle-record locator and a
shared-log locator. The inherited per-step template then demotes its headings under the step entry,
and its final `## Progress log` section references the shared log by cycle/step IDs instead of
repeating the events: one chronology, no duplicated event log. The fixed skeleton is the shape of a
cycle record: a form-owned container's explicitly defined outer sections do not replace or reorder
the cycle skeleton nested and demoted inside them, and the standalone bounded cycle needs no
containing frame. The template above is unchanged.

**Durable state** — explicit fields, restored from this file alone:

- **Counters** — `Current cycle N`, `Plan revision r`, `Attempt n`; §State machine and counters is the
  sole source for their definitions and effects. Where a contract names an `rv`, it is the identity of
  the evidence root/path and is restored from that path — not a separate counter field. A restart or a
  session reset preserves the counters and resets no recorded history; a rejected candidate never
  counts as accepted progress.
- **Defect history** — one row per stable defect key (a criterion/failure identity, independent of `r`):
  observed revisions and attempts, applied fix count, evidence pointers, last recurrence and escalation
  outcome. Outgoing attempts are never erased and an unaccepted attempt never becomes progress. A key
  that recurs with **no new measure** is not a third fix: it goes to the mandatory escalation (base
  §State machine and counters), and never to a STOP of its own — STOP is an ACT outcome, not a defect
  decision.

**Content — a brief handoff, not a report.** The skeleton fixes the shape; every obligation lands in
its own section:

- **§Current state** — phase, counters, active units, known blockers; form and specialized skill.
- **§Original task** — the user's task and any user-supplied criteria verbatim, in their language,
  with the source pointer.
- **§PLAN record** — the planner's complete report per revision; constraints, assumptions, declared
  risks and stop conditions, including the bound access and resources the cycle relied on; in normal
  mode the PLAN's effort estimate (recorded, never a cutoff); decisions made and why, accepted
  limitations and deferred work with the signal that revives it.
- **§DO result** — what was done, the candidate and its evidence pointers; the **DO execution units**
  only when the work was split: ID | state | criteria covered | dependency or
  `superseded → replacement` pointer (`../SKILL.md` §DO, execution units); never a verdict.
- **§CHECK record** — only where CHECK actually ran: acceptance criteria with their IDs where the
  criteria were determined, its outcome and the verification methods it chose with the evidence each
  produced (nothing frozen before DO); an absent CHECK is stated as absent, never filled with invented
  results.
- **§ACT record** — the handoff: actual outcome and reasons, completed and unfinished work, remaining
  `unmet`/`unverified` requirements, known issues and constraints, the recovery step and the next
  authorized action — not a future implementation plan and not a mandate for a new session.
- **§Lessons learned** — the record's retrospective slot: `pending: retrospective not yet conducted`
  until the same-role `pdca-check` retrospective report is returned, then the completed handoff
  persisted by `pdca-executor`; §Retrospective (mandatory, ACT) and §Closing order are the protocol, and
  the slot adds no verdict, counter, attempt or verification of its own.
- **§Revision history / §Defect history** — append-only, per the fields above.
- **§Changed files** — the **pointers** (`file:line` evidence, approvals, open questions) and the
  task-owned artefacts, without retelling content. `none` is a legitimate value when the task produces
  no file change: no source edit is required for a `PASS`.
- **§Git state** — the ledger below.
- **§Progress log** — the append-only lines above.

**Durable on disk is not Git-tracked.** The default path is a durable record because it persists on
disk and a fresh session reads it back — not because Git tracks it. A written status file may
legitimately end `untracked`; adding, staging or committing it needs an explicit user instruction or a
recorded policy (a contract's explicit commit mode included), never the word "durable" alone. `## Git
state` records the status path, whether it was created or modified in this cycle, its
tracked/untracked state, and whether task changes are pending commit — never claimed as indexed — from
the baseline the cycle supplied at creation (and the same-cycle touched-file ledger at the ACT
handoff), refreshed only for paths the cycle knows it touched; with no baseline, inspect once and
record unknown attribution honestly instead of claiming untracked names. Work outside the task's own
delta stays untouched and unclaimed.

**Autocommit.** Treat `autocommit`, `автокомит`, or `автокоммит` in the original user request as
explicit authorization to commit the accepted task's own changes in its authorized scope.
Follow the selected form's commit policy, if any. For an ordinary cycle, do this in accepted ACT
after independent CHECK; keep ACT with the executor if a commit is still due. Record the commit
hash or the blocker in `## Git state`, and reuse a verified existing commit on recovery. A commit
request does not authorize a push or add PDCA records to the commit scope.

**Approval slots (normal mode only).** The slots exist only when a ready plan exists and an approval
was actually requested; a `PLAN → ACT` outcome has no pending ref, since there is no DO to authorize.
`Pending approval ref` (§Approval record) binds the stable task/`cycle_id`, cycle `N`, plan revision
`r` and the criteria set; the recorded approval stores the approval against that same identity
(approver, time, reason), including a user stop-at-estimate choice, if one was made. A fresh revision
needs a fresh approval ref; a new estimate does not reset an already agreed cutoff. Both slots are
absent in autonomous mode, which is normal, not a gap. `../SKILL.md` §Normal-mode approval is the
source for the protocol.

The file must let a fresh session restore, without the transcript: the current phase, the criteria and
their revision, the actual result and its evidence pointers, the counters and defect history, the
blockers, the remaining work and the next authorized transition. Everything a successor needs lives in
the skeleton's sections; a separate `Next session` section is not part of the shape.
