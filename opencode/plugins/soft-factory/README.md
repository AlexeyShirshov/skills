# Soft Factory

Use `/soft-factory` to run the installed PDCA roles from your current OpenCode
chat. The plugin routes the roles and reports the outcome to that chat. Its
workers do not wake the chat's model when they finish.

## Set up and run

1. Use OpenCode **2.4.2** or **2.4.3** and Bun. From this package directory, run
   `bun install --frozen-lockfile`.
2. [Install the PDCA skills and roles](../../../docs/install.md). Configure
   models for `pdca-planner`, `pdca-executor`, and `pdca-check`. A role without
   a model uses the model configured on `pdca-orchestrator`.
3. Add this package directory to `plugins` in your project's `opencode.jsonc`.
   If your project is this repository and you configure OpenCode through
   `.opencode/opencode.jsonc`, use:

   ```jsonc
   {
     "plugins": ["../opencode/plugins/soft-factory"]
   }
   ```

4. From a top-level chat in the project, run `/soft-factory TASK`. Replace
   `TASK` with your task text. The chat returns the run ID and posts the
   outcome or blocker. The TUI also shows a notification when PLAN finishes.

The initiating chat needs permission to load the selected skills and launch
the roles. Cycle records and evidence are in `.pdca/` in the target project.

## Resume a run

From the original chat, run `/soft-factory --resume RUN_ID`. Replace `RUN_ID`
with the ID from the start notice. The plugin reconciles the saved turns
and uses the workspace's existing `.pdca/` records.

If a pending PLAN asks you for evidence, use:

```text
/soft-factory --resume RUN_ID --facts MESSAGE_ID
EVIDENCE
```

Replace `MESSAGE_ID` with the request ID from the blocker notice and
`EVIDENCE` with the facts or source references requested by PLAN.

When CHECK is open and blocked on evidence availability, Soft Factory can
resume it when the assigned executor or scout confirms new evidence in a
completed role report. The report's `SOFT-FACTORY` footer carries
`{"kind":"check-evidence","check":"CHECK_MESSAGE_ID","evidence":[{"path":"…","sha256":"…"}]}`.
The role needs separate authorization to confirm availability. The plugin
listens for OpenCode's execution completion; it doesn't poll for evidence.
For an older run, resume once to register its saved blocker.

You can also supply evidence directly from the original chat:

```text
/soft-factory --resume RUN_ID --check-evidence CHECK_MESSAGE_ID
EVIDENCE_REFERENCES
```

Provide references to existing results from the same candidate. The executor
confirms the change and packages the evidence for the same checker. This
keeps the PLAN, candidate, and attempt counters unchanged.

To authorize Soft Factory to obtain evidence in a separate verification job,
use `/soft-factory --resume RUN_ID --check-work CHECK_MESSAGE_ID` followed by
the exact work and its constraints. Soft Factory assigns it to the executor,
then sends the resulting package to the same checker. This leaves product
code, tests, PLAN, and attempt counters unchanged. It does not grant an
additional CHECK re-gather.

## What the plugin does

`pdca-planner` classifies the task and sets the acceptance criteria.
`pdca-executor` owns the workspace records, and `pdca-check` judges
independently. In an ordinary cycle, the executor can prepare ACT in the
same turn that records the outcome. After `pdca-check` writes the
retrospective, the executor adapter applies the executor's edit permissions,
saves the exact report, and closes ACT without another model turn.

Soft Factory also supports standalone incremental campaigns and
single-lane collections of ordinary cycles. It does not support campaigns
inside collections, multiple collection lanes, linked corrective cycles
for integration defects, or expert review originating directly in PLAN
or DO. A collection whose terminal item outcome cannot be represented by
the installed status linter stays open before scheduling.

## Test

From this directory, run `bun run check`. To include the integration tests
with a local OpenCode server and scripted model responses, run:

```sh
OPENCODE_MODEL_INTEGRATION=1 bun run test:integration
```

## Attribution

Soft Factory began as a fork of
[`alvarolorentedev/opencode-flowgraph` v1.0.1](https://github.com/alvarolorentedev/opencode-flowgraph/tree/v1.0.1)
(`16a1a3d8b1a857f7526127f6409de4558a297a31`). This package retains
the upstream [Apache 2.0 license](LICENSE) for the code it reuses.
