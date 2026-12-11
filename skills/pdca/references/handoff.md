# Prepare a handoff and preserve reports

`pdca-executor` performs these steps at the existing producer or status-write boundary. Use the
host's permitted skill, message and file tools. No bundled helper, temporary program or shell
command is required to assemble a handoff, preserve a report or validate status. If the caller
elected a host adapter for the operation, follow its transport rules instead.

## CHECK handoff

1. Bind the handoff to the brief's worktree, status path, mode and `evidence_root`. Prepare the
   original task and criterion refs, frozen candidate and evidence pointers, `N/r/n` and defect
   history, previous finding if any, and the applicable form scope and overrides. For retrospective
   mode use the completed phase reports and mark missing phases as not run.
2. Read the complete base `references/check.md`. For candidate mode copy only the applicable
   PLAN-selected overlay sections verbatim, from each exact heading through its subheadings up to
   the next heading of the same or higher level. For retrospective mode copy `references/act.md`
   §Retrospective (mandatory, ACT) verbatim instead. A missing or ambiguous section blocks the
   handoff; never summarize it or pass its installed path to CHECK.
3. Write one fresh Markdown file under `evidence_root`: the full CHECK contract, the selected
   sections, then `## Cycle brief` with `mode: candidate` or `mode: retrospective` and the actual
   brief. Finish with `<!-- end CHECK handoff -->`. Use a name that identifies this boundary and
   input version; reuse it only for the same inputs. Keep published handoffs unchanged.
4. Read the file back before returning its reference. Check that the brief is non-empty, the full contract and selected
   sections are present, the mode, candidate/scope and evidence refs match the brief, and the last
   marker is present. If incomplete or unreadable, return the exact blocker before dispatch.

## Phase reports

1. Take the complete, unmodified report returned by the host, read the exact completed
   session/message identified in the brief, or open its complete persisted original. Confirm it is
   the intended role, turn and workspace. A session ID without a specific identifiable completed
   return, a partial message, or a summary is insufficient. Request the missing original rather
   than reconstructing it; never export or persist an entire session to get a report.
2. Preserve the report verbatim in a fresh, write-once file under `evidence_root`, or reuse an
   already-persisted exact original there. Read back the full report and check it against the
   source; finish the same status write with its reference and the actual routing outcome. Keep
   earlier phase and revision files unchanged. On retry reuse a matching file; if the same path
   holds different contents, report the conflict and preserve both source and record.

## References and recovery

Return a workspace-relative `{path}`. Resolve it to a regular file under the authorized worktree's
`.pdca/` and assigned evidence directory. Reject traversal and symlinked path components. Keep any
existing `{path, sha256}` unchanged on resume. When the host supplies or requires a digest, use its
verified value and follow its integrity check; never infer a digest from the text or filename.
Without a required digest, the write-once file and its bound source and revision identify the
handoff. If provenance, containment or required integrity cannot be established, report a
transport blocker. A repair or retry of transport alone does not repeat a phase or consume an attempt.
