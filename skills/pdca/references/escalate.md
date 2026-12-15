# ESCALATE: expert review input and disposition

Detailed protocol for the `pdca-escalate` consultation: the driver reads this file before dispatch
and passes its protocol with the expert input. The machine, counters, phase contracts and host
permissions stay in `../SKILL.md` (§State machine and counters, §Phase contracts, §Roles and host
requirements); this file changes none of them.

## Grounds

Use the strong expert to resolve a substantive impasse. When DO cannot find a viable fix or
CHECK cannot distinguish competing explanations after targeted investigation, bring the
failed approaches and the precise uncertainty. Other grounds:

1. a genuinely ambiguous requirement or criterion where guessing is unacceptable;
2. the cycle **not passing by the counter** — the attempt budget and same-defect threshold are
   defined once in `../SKILL.md` §State machine and counters and are never re-thresholded here;
3. a risky or irreversible **implementation** decision inside DO's authority, or a trade-off with
   long-lasting consequences;
4. an acceptance decision needing a **risk assessment** CHECK cannot make confidently;
5. a PLAN or DO decision still low-confidence after a targeted `pdca-scout` gather, reported as such
   by the responsible role.

Use scout for ordinary lookups. Missing evidence alone is not a dispute. Keep proven terminal
outcomes on their existing routes. The expert cannot supply a user decision or grant permission.

## Input and permissions

A **narrow question**, with the boundaries of what must not change, and the original task; the phases
and role that ask; the criteria it touches; the result; evidence (reused, not re-gathered); what was
already tried and why it did not work, as pointers; attempts; constraints; the live cycle `N`, plan
revision `r`, attempt `n/3` and the defect history as it stands — each defect key with its observed
revisions/attempts and the applied fixes. For recurrence identify the key, failed fix and
confirming CHECK by coordinates and source reference. Return that binding with the conclusion.
For a verification impasse, include the actual
proving actions, rounds and outcomes, not just a claim that a criterion is exhausted.
A missing fact may be gathered by `pdca-scout`
within existing permissions — not mandatory per consultation. ESCALATE is read-only, may use that
delegation, and never edits, runs state-changing work, or decides for the phase.

The threshold procedure is the base `../SKILL.md` §State machine and counters, already loaded by the
driver that passes this protocol: the expert applies no threshold of its own and has no discretion to
waive the counter rule, grant an extra attempt or erase the defect history.

## Conclusion and limits

Diagnose why the prior work stalled. Return a **recommended disposition** with the concrete
instructions, new evidence or discriminating check the asking phase needs to proceed. Explain
what changes the previous conclusion, identify sources, assumptions and risks, and state what
would confirm or refute the recommendation. If still unresolved, name the missing fact or
constraint precisely. Request targeted scout help when it can close a gap.

For missing proof, reconcile the history against CHECK's **per-action** allowance. An exhausted
action does not exhaust a criterion. Recommend any permitted, unspent action that can distinguish
the outcomes on the same candidate, even if CHECK requested it earlier but it never ran.
Otherwise flag a resource blocker or the need for CHECK's feasibility referral before STOP.
A new way to verify an unchanged requirement uses the same PLAN revision and counters.

The answer returns to the **phase that asked** through the driver. DO executes permitted
instructions; CHECK evaluates the actual result independently. The expert does not accept in
place of CHECK, change PLAN's criteria or perform the implementation.

Expert advice never waives CHECK, never replaces a required user approval, and never widens
permissions; in **normal mode** a genuine criteria revision still needs a **fresh user approval**
before DO. A consultation allocates no extra attempt; an exhausted revision follows `../SKILL.md`
§State machine and counters.
