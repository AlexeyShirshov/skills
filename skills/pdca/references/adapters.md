# Optional executor mechanics

Elect at **status creation**, not once per turn. Treat each tool in the effective role tool
catalog separately. Missing or disallowed before election → existing manual procedure for that
operation. No probe task or installation. `pdca_handoff_v1` has its own unchanged election in
`act.md`. With none of the following tools, add no fields and do no extra work.

| Tool | Election | Replaces |
| --- | --- | --- |
| `pdca_check_packet_v1` | `packet-v1` | Assemble and verify the selected CHECK inputs |
| `pdca_record_event_v1` | `events-v1` | Record an exact phase decision and project a supported transition |
| `pdca_wait_v1` | `wait-v1` | Track an executor's already launched background shell |

Put `Adapters: packet-v1 events-v1 wait-v1` (only elected names), `Adapter owner: <executor session>`
and `Adapter evidence: .pdca/<task>/rv<k>` on separate lines in Current state (bounded cycle) or
Checkpoint (campaign). Use the base canonical English machine fields for coordinates; narrative
and reports retain their original language. Bind each operation to the exact status, evidence
directory and recorded `expect: {N,r,n,phase}` (also numeric `step` for campaigns). Keep the owner
session for the cycle. A revision changing the evidence root requires a reconciled checkpoint
update before using that directory. While a v1 ticket owns a boundary, finish/release it first.

## CHECK packet

Alongside the election, record `Packet requirements candidate N1/r1: {"path":"…","sha256":"…"}`
using the actual mode and coordinates, for the transport recipe from PLAN/CHECK. Keep the original
PLAN immutable. Only include method-selected or explicitly required inputs. This is
not a new independent pre-CHECK audit or a way to change CHECK's method. The recipe JSON contains
`mode` (`candidate` or `retrospective`), criterion IDs `criteria`, `slots` (`id`, `criterion`,
`kind`: `run`, `observation` or `evidence`), optional mandatory `inputPaths` and selected overlay
`sections` (`skill`, `heading`). Bind a changed recipe to the actual decision before using it.
Use the mode-specific contract in `handoff.md`. If an adapter cannot deliver it intact or could
record acceptance before CHECK independence is confirmed, reconcile pending work and use the manual route.

The executor supplies the complete brief plus a pinned **manifest** in the elected evidence
directory. Manifest fields: `mode`, `brief` (pinned ref), `criteria`, frozen `candidate` identity,
`inputs` (workspace path/SHA-256 pairs), `required` (`id`, `criterion`, `ref`), `runs` (`log` slot
ID, `command`, integer `exit`, same `candidate`), and `sections`. Each ref is `{path,sha256}`.
Keep observations and logs under the evidence root; product inputs stay in their checkout.
Put per-observation bindings and reuse reasons in the brief. For changed inputs create a fresh
manifest and key; update affected observations only. Preserve required digests and original refs.
`prepare` with a stable `key`, `expect` and `manifest` returns the normal `{path,sha256}` ref.
Fix a missing declared input before dispatch. Return substantive evidence insufficiency to CHECK.
For an existing authorized sibling checker, `send` with that same key, manifest, `expect` and
`checker` delivers the ref; **otherwise the driver alone dispatches it normally**. Choose one sender.
With `events-v1` elected, use `send` with `track: true` in the existing executor turn. This one call
prepares the packet, records the candidate and sends it. The packet asks the checker to append
`PDCA-RECORD <key>-verdict <kind>` to its full report. The adapter records that exact turn on
completion even after a reload. Route the resulting decision; do not call a second model to record
it. A checker that returns an unmarked report still owns the decision; use ordinary recording after
reconciling the receipt.
An `inspect` result includes the prepared ref and any pending/sent inbox ID. `sent` is admission,
never a verdict.

## Record a decision

The producer decides; the adapter persists. In an existing routing turn, pass the exact producer
`session`, final `message`, stable `key`, `kind`, and expected coordinates. Ask the producer to end
the completed report with `PDCA-RECORD <key> <kind>`. Only the elected executor or its actual
parent driver (with explicit `owner`) routes it. For its own DO or ACT event the executor can
instead pass a pinned `ref` during substantive work. A verification decision must come from
`pdca-check`, a plan from `pdca-planner`. Keep one key per logical decision even on retry.

Supported kinds: `plan` (pending revision), `do`, `check`, `act`, `retrospective` (record in
phase); `candidate` (DO→CHECK), `incomplete` (DO→ACT), `accepted` or `stop` (CHECK→ACT),
`contract` (CHECK→PLAN), and `revised-plan` (pin a genuine new contract, preserve the outgoing
attempt and previous revisions, reset for the new revision). Recording ACT does not close the
cycle or waive its retrospective. Approval, substantive repair budgets, escalation and final
closure keep the base procedures. For an unsupported operation use that manual route once, never
repeat an already projected event. Before any corrective dispatch apply the base recurrence
gate. A transport receipt is not an expert conclusion. Record an equivalent-proof clarification
in the existing cycle, never as `revised-plan` just to refresh evidence.

## Wait and take over

After `shell` returns a background ID, register it with `job`, `next` (one authorized continuation)
and `expect` before going idle. On its native notification, consume the recorded continuation.
`completed` includes the exit code when available; inspect the actual log. `interrupted` and
`unknown` do not establish a test result. Startup or `recover` reconciles the same job and can
wake the same owner to investigate lost work. Never launch a replacement on an unknown outcome.

On plugin loss **quiesce it first**. Read the original status: `pdca-op` identifies committed
events, `pdca-delivery` identifies CHECK recipient and message ID, and `PDCA wait <id>:` records
the shell and delivery. Compare pending IDs with the actual recipient inbox/history. Resume the
missing operation only: use the existing packet, continue an admitted CHECK, or recover the original
job/output. An unknown admission stays a blocker. Remove only the reconciled capability from
`Adapters:` (or mark manual); preserve receipts and other elections. A subsequent plugin reload
cannot reclaim a manually owned operation.

## Managed child dispatch

This route applies when `pdca_dispatch_v1` is available for the driver and the already authorized
follow-up targets an idle direct `pdca-planner`, `pdca-executor`, `pdca-escalate`, or `pdca-scout`
child whose previous work is complete. Use the existing route for a new child, CHECK, or an
operation with its own adapter or required final marker. No status election is needed.

Call `pdca_dispatch_v1` with `action: "send"`, a fresh stable `key` for the logical role turn,
the existing `child` session ID, and the exact prepared `brief`. Use one sender. If an existing
key or an uncertain admission is reported, reconcile that turn instead of switching to `subagent`.

**Report capture.** For an executor follow-up that pins a completed report, pass the `PDCA-REPORT`
token from its notification as the `report` value. The plugin supplies the exact session/message
pair from OpenCode. On an eligible native follow-up, put the whole `PDCA-REPORT <token>` line in the
brief instead. Without a token or managed transport, use the ordinary exact-reference procedure.

When the plugin registers an eligible OpenCode orchestrator's native follow-up, the native tool
remains the only sender and returns a managed key. Reconcile it by that key without sending again.

`admitted` means queued, not running. Wait for the managed result notice. Use its exact child
session/message reference as the ordinary role report; the completion marker says transport is
complete and is not a phase decision. `inspect` reads the receipt; `recover` reconciles the same key
when a restart, missing notice, or explicit request calls for recovery. Treat `unknown` as a resource
blocker until reconciled. Keep the same phase and counters; never duplicate a managed turn. The
role omits its completion marker from interim reports while required background work is pending.

## Dynamic subagent host

This route applies when the host registers subagents dynamically per conversation (Antigravity
`agy`, using `define_subagent`, `invoke_subagent`, and `send_message`) instead of reading static
agent files from disk. No status election is needed.

1. **Load hidden sibling contracts.** In `agy`, contracts with `disable-model-invocation: true`
   (`pdca-coder`, `pdca-dotnet`, `pdca-collection`, `pdca-incremental`) are omitted from
   `Available skills`, and `agy` loads a skill by reading its `SKILL.md` via `read_file`. When PLAN
   selects one of those IDs, read `../<skill-id>/SKILL.md` (relative to the loaded `pdca/SKILL.md`
   directory) with `read_file`; only report a missing contract if that file is absent or unreadable.
2. **Check for concrete model IDs before dispatching.**
   - **If concrete model IDs are bound** in host rules (`AGENTS.md`, `GEMINI.md`, `rules/pdca-models.md`)
     or the user prompt (e.g. `gemini-4-hydrogen-medium`, `gemini-4-neon-medium`,
     `claude-opus-5-5-medium`), **do NOT call `define_subagent` or `invoke_subagent`** —
     `invoke_subagent` only accepts tier aliases (`flash_lite`, `flash`, `pro`, `inherit`) and
     would silently substitute host tier defaults instead of the bound models. Instead, dispatch each
     role as an isolated CLI session:
     - Run `agy -p --model <id> --output-format json` (adding `--mode plan` for read-only roles, and
       `--resume <conversationId>` for follow-ups), passing the role's `SystemPrompt` from
       `assets/agy-agents/<role>.json` plus the prepared brief.
     - Never invent a model ID: confirm exact IDs with `agy models` (or ask the user). Running `agy`
       from a sandboxed shell may require unsandboxed execution if `~/.gemini/antigravity-cli` is
       read-only inside the sandbox.
   - **Otherwise (tier-alias mode)**, register roles once per conversation and dispatch via
     `invoke_subagent`:
     1. Read each needed role spec from the installed skill's `assets/agy-agents/<role>.json` (and
        `pdca-security-auditor.json` from `pdca-coder` or `pdca-dotnet` when selected) and call
        `define_subagent` with its exact `Name`, `Description`, `SystemPrompt`, `EnableWriteTools`,
        `EnableSubagentTools`, and `EnableMCPTools`. Do not alter `SystemPrompt` or widen
        `EnableWriteTools` / `EnableSubagentTools`.
     2. Call `invoke_subagent` with `TypeName` set to the role name, a short `Role` label, the
        prepared `Prompt`, `Workspace: "inherit"` (or `"share"`/`"branch"` when an isolated lane is
        authorized), and `Model` mapped by tier: `cheap` (`pdca-scout`, `pdca-executor`,
        `pdca-orchestrator`) → `flash_lite`, `medium` (`pdca-planner`, `pdca-check`,
        `pdca-security-auditor`) → `flash`, `strong` (`pdca-escalate`) → `pro`. Never leave
        `Model` unset (`inherit`) when a tier split is required.
     3. Send follow-ups to an existing subagent's `conversationId` via `send_message` rather than
        launching a duplicate child.
