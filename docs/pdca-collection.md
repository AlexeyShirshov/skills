# Coordinate independent goals with `pdca-collection`

Use a collection when you have several user goals that each deserve their own acceptance decision. A collection schedules complete PDCA invocations; it does not split one implementation into subtasks. One item is valid; an empty collection has nothing to execute.

![Collection roles, Git merge path, and recovery states](../skills/pdca-collection/assets/diagram/collection-hand-dark-en.svg)

## Prepare every item before starting work

1. Give each goal a stable ID, its original brief, and any supplied criteria. An item planner chooses a cycle or campaign and defines the acceptance contract. The executor saves the cycle PLAN or campaign charter; a campaign does not need runtime or baseline evidence to be ready for scheduling.
2. Wait until every item is ready or has a recorded PLAN-terminal resolution. An unresolved clarification or missing final PLAN keeps the barrier open. The planner receives exact applicable source text inline with durable references, because it can only read the base `plan.md` on disk.
3. After the barrier, let a separate planner group items by required order. Overlapping write surfaces are integration risks, not dependencies. Record the order, prerequisites, PLAN revision vector, integration mode, and concurrency caps. Default `plan_cap` and `lane_cap` are 4; lower values need a recorded reason.

Either form can close in PLAN, before runtime, as `criteria-undetermined`, `goal-unmeasurable`, `infeasible`, or `already-established`. ACT records the exact `terminal` cause, reason and evidence, `incomplete`, `disposition=finalized`, and `attempts=0`, without readiness, DO, CHECK, or credit. This lets scheduling proceed for other ready work; it does not manufacture a result for an item that needs the absent prerequisite. Route that dependent item back to its own PLAN before DO.

## Choose how to combine lane results

- **Non-Git:** If the work produces independent outputs with no product tree edits (for example, separate analyses), each lane uses authorized output and evidence locations. Combine accepted outputs by manifest. No repository operations or commit/merge authorization are required. If work needs a tree edit, stop and replan; do not silently switch modes.
- **Git, one group:** Use the current worktree and branch where permitted. No extra branches, worktrees, or merge. Commit only if authorized.
- **Git, multiple groups:** Explicit commit and `merge --no-ff` authorization is required before allocation. Isolate groups in worktrees and use sibling group/task refs. Commit only the item's paths. Wait for all lanes to end; merge only `done` groups, never `incomplete` groups. If authorization is missing or withdrawn, stop safely and preserve work.

In either Git mode, check the project and host rules for `push` to each remote branch. Permission to commit or merge applies only to those operations.

The primary obtains normal-mode approval against the saved handoff before DO. In autonomous mode, authorized runners may coordinate lanes, or an allowed driver can coordinate them directly without taking over PLAN or CHECK. Each campaign stays in one lane with one driver. A resource pause holds that lane's queue in place, while other ready groups may proceed. A final execution failure stops the group; preserve its worktree, commits, and patches where applicable. A pre-runtime PLAN resolution is not an execution failure.

On a merge conflict, the executor aborts the merge and the driver asks the expert for advice. The expert may provide concrete instructions or new data when DO or CHECK cannot resolve the issue, or on conflict. PLAN owns changes to merge order; DO owns authorized resolution; CHECK still judges acceptance. Retry only unmerged work through the executor; preserve already integrated results.

## Verify, report, and preserve

Candidate CHECK receives the full `check.md` inline and independently verifies the exact candidate against original requirements and persisted evidence. Integration CHECK runs after all lanes are terminal and planned integration is finished, even when no group is eligible. Missing evidence is unverified, not an implementation defect. A linked corrective cycle returns to full parent integration CHECK.

A verified combined result can still leave original goals unfinished. Report the integration verdict, accepted goals, PLAN-terminal resolutions, execution failures and remaining work separately. Cleanup is separate from acceptance: remove only disposable resources of completed groups after a verified result and with permission. Preserve incomplete group work, refs, patches, status and evidence. STOP or non-PASS termination permits neither merging nor cleanup.

Once the collection itself finishes, ACT records a parent-only retrospective in `## Lessons learned`, even on refusal or early failure (`CHECK: not run` if appropriate). Waiting for approval, pausing a child or changing sessions is not a parent closure. Inline only the full base ACT retrospective section, not `check.md`. Examine defects in collection instructions or coordination, not task results or child lessons. Preserve the result and report a closure blocker if the retrospective cannot complete. On authorized re-entry, append the new report without replacing earlier entries.

See the [collection contract](../skills/pdca-collection/SKILL.md) for status fields, lane recovery and verification rules; see [the base cycle](pdca.md), [campaigns](pdca-incremental.md), and [host setup](install.md) for inherited behavior.
