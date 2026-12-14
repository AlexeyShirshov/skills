# `pdca-coder`: the programming overlay

For developers running PDCA on software changes, this overlay explains what counts as code evidence.
It applies only to the software component of the current cycle, campaign step, or collection item.
Writing a checker for a non-coding task does not reclassify the task. The base and active form still
govern the cycle.

## Who decides what

PLAN states observable outcomes and carries forward any methods required by the user or project.
DO chooses the implementation, tools, and developer checks within those constraints. CHECK
independently verifies the actual candidate, including the integrated result after a merge.
Experts can offer concrete advice or new facts when a phase is stuck; the requesting phase
retains its decision. ACT records the outcome in the base status record.

## Existing-test compatibility

By default, preserve the unit and integration tests present at task start, including their checks
and the effect of shared fixtures or configuration. You can add tests without altering the
baseline. In backward-compatible mode, scoped consent to change an existing public guarantee
does not authorize baseline test changes, and test consent does not authorize contract changes.
An explicit non-backward-compatible choice permits both within task scope, subject to explicit
preservation requirements. Neither autonomy nor general plan approval grants permission. If DO
needs authorization it does not have, it stops before the change and reports the decision needed.

## Choose a check

Use a check that distinguishes the required behavior from a plausible failure. Reuse a matching
result if it already makes that distinction. If it does not, select a probe that observes the
missing behavior without changing it. A probe is not a substitute for a required deliverable test.

## Evidence and safety

- Record every started run, including failures and interruptions, with its identity, exact
  arguments, phase, actual exit status and counts where available, and full-log path. Keep
  retries separate. Bind evidence to the candidate, including relevant uncommitted inputs.
- Check that the intended cases actually ran. A stale build, wrong selection, or missing result
  cannot prove a criterion. For a bug fix, show the regression test failing for the original
  defect without the fix and passing with it. This comparison does not prescribe when to write
  the test or the fix.
- Choose build and test scope within the permissions, resource limits and checks the project
  requires. A filter does not make an integration run a unit run.
- Compare quantitative results on a comparable basis. A focused measurement does not replace
  a required complete scope. Reuse evidence while its relevant inputs remain equivalent.
- Bound test-host resources and retain failed runs. Classify infrastructure failures from evidence,
  not an exit code alone. Review changes to trust boundaries with sanitized evidence; if a required
  property cannot be checked safely, it stays unverified.

See the [programming overlay contract](../skills/pdca-coder/SKILL.md), the
[base cycle](pdca.md), or the [.NET overlay](pdca-dotnet.md).
