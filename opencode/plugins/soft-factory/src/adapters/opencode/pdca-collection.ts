import { realpath } from "node:fs/promises"
import { dirname, join } from "node:path"
import { z } from "zod"
import { sha256 } from "../../util/hash.js"
import { receipt, Ref, requirePdcaDirectories, requirePdcaRef, verifyPdcaArtifact } from "./pdca-artifacts.js"
import { ItemDecision, itemDecisionInstructions, PdcaPlanNotReady, preparePdcaCycle } from "./pdca-cycle.js"
import { recoverPdcaCheck, regatherActionInstructions, regatherPdcaEvidence, regatherRoute } from "./pdca-cycle-control.js"
import { finishPendingPlan, PdcaFactsUnresolved } from "./pdca-plan.js"
import { PdcaCallerActionRequired, pdcaSource, pdcaTurns, requirePdcaRole, requirePdcaSkill, type PdcaDrive } from "./pdca-roles.js"

const planner = "pdca-planner"
const executor = "pdca-executor"
const checker = "pdca-check"
type Item = { id: string; task: string }
type Prepared = Awaited<ReturnType<typeof preparePdcaCycle>>
const RecordReceipt = z.object({ record: Ref }).strict()
const IntegrationReview = z.union([
  RecordReceipt.extend({ verdict: z.literal("accepted"), packet: Ref }),
  regatherRoute.extend({ record: Ref }),
  RecordReceipt.extend({ route: z.literal("blocked"), reason: z.string().trim().min(1) }),
])

// A collection decision comes from the planner. This only locates the original
// item text in supported list syntax, preserving the text within each item.
export function collectionItems(task: string): Item[] {
  const markers = [...task.matchAll(/^(?:\d+[.)]|[-*+])[ \t]+(?=\S)/gmu)]
  if (markers.length === 0 || task.slice(0, markers[0]!.index).trim() !== "") {
    throw new Error("collection input must start with a numbered or bulleted task list")
  }
  if (markers.length > 32) throw new Error("collections support up to 32 tasks")
  return markers.map((marker, index) => ({
    id: `t${index + 1}`,
    task: task.slice(marker.index + marker[0].length, markers[index + 1]?.index ?? task.length)
      .replace(/(?:\r?\n[ \t]*)+$/u, ""),
  }))
}

function table(text: string, heading: "Items" | "Groups"): Array<Map<string, string>> {
  const lines = text.split(/\r?\n/u)
  const start = lines.indexOf(`## ${heading}`)
  if (start < 0) throw new Error(`collection status is missing ## ${heading}`)
  const startTable = lines.findIndex((line, index) => index > start && line.trim() !== "")
  const rows: string[] = []
  for (let index = startTable; index >= 0 && /^\s*\|.*\|\s*$/u.test(lines[index] ?? ""); index++) {
    rows.push(lines[index]!)
  }
  const cells = (line: string) => line.trim().slice(1, -1).split("|").map((cell) => cell.trim().replace(/^`([^`]+)`$/u, "$1"))
  const [header, separator, ...data] = rows
  if (!header || !separator) throw new Error(`collection status is missing the ${heading} table`)
  const keys = cells(header)
  if (new Set(keys).size !== keys.length || !keys.includes("id") || !keys.includes("status")) {
    throw new Error(`collection status has invalid ${heading} columns`)
  }
  return data.map((line) => {
    const values = cells(line)
    if (values.length !== keys.length) throw new Error(`collection status has an invalid ${heading} row`)
    return new Map(keys.map((key, index) => [key, values[index]!]))
  })
}

export async function drivePdcaCollection(input: PdcaDrive): Promise<void> {
  const { ctx, sessionID, runID, pdcaPath, plan, task, notify } = input
  const items = collectionItems(task)
  const skill = await requirePdcaSkill(ctx, sessionID, "pdca-collection")
  await Promise.all(([executor, checker] as const).map((role) => requirePdcaRole(ctx, sessionID, role)))
  const id = `sf-${runID}`
  const root = await realpath(ctx.location.directory)
  const status = `.pdca/status/collection-${id}.md`
  const evidence = `.pdca/${id}/rv1`
  await requirePdcaDirectories(root, [`.pdca/${id}`, evidence, ".pdca/scripts"])
  const linter = join(dirname(skill.path), "scripts", "status_lint.py")
  const scheduleTurn = "collection:schedule:3"
  const invoke = pdcaTurns(input, { collection: true, plannerScope: scheduleTurn })
  const context = [
    "contract: pdca + pdca-collection",
    "form: collection; mode: autonomous",
    `workspace: ${root}\ncollection-id: ${id}\ncollection status: ${status}\nevidence_root: ${evidence}`,
    `Installed linter: ${linter}`,
    "Load pdca and pdca-collection by exact IDs. For each shared status write, stage a byte-identical copy of the installed linter at .pdca/scripts/status_lint.py and run it from the project root. Validate staged changes before publishing; exit 0 is required. The only shared status writer is you, pdca-executor.",
    "Keep existing contents and preserve the original entry and item evidence. Use literal headings ## Items and ## Groups, each followed immediately (ignoring blank lines) by a single-line-row Markdown table. Include literal lowercase item columns id, status, group, plan_state, plan_revision, status_path, terminal and attempts, in addition to other contract columns. Use r1 for the plan_revision and a plain relative path (not a Markdown link) for status_path. Do not create branches, worktrees, commits or merges.",
  ].join("\n")
  const recordInstruction = 'After a successful write and lint, end with: SOFT-FACTORY {"record":{"path":"...","sha256":"..."}}'
  const readRecord = (ref: Ref) => verifyPdcaArtifact(root, ref, status).then((bytes) => bytes.toString("utf8"))
  const requirePacket = (ref: Ref) => requirePdcaRef(ref, `${evidence}/check-${ref.sha256}.md`)
  const itemList = items.map(({ id }) => id).join(", ")

  const opened = await invoke(executor, "collection:open", [
    context,
    `Initialize the collection status only. Pin the exact completed entry PLAN ${pdcaSource(plan)} using report_ref.py OpenCode mode. Do not reclassify the batch.`,
    `Record pending item rows in input order: ${itemList}. Put the form, plan_cap, lane_cap and cap_reason in the leading Markdown bullet block (for example, "- form: collection"). Set both caps to 1 because this driver prepares items sequentially and supports one execution lane. Do not elect a schedule yet.`,
    "Record the verbatim original collection input and item briefs, separate from the queue. Items JSON is a transport envelope; the task values are the verbatim briefs:",
    JSON.stringify(items),
    'After a successful write and lint, end with: SOFT-FACTORY {"record":{"path":"...","sha256":"..."},"entry":{"path":"...","sha256":"..."}}',
    "The rest is the original collection input verbatim:",
    "",
    task,
  ].join("\n"))
  const initial = receipt(opened.text, RecordReceipt.extend({ entry: Ref }))
  if (sha256(plan.text) !== initial.entry.sha256) throw new Error("the pinned collection entry does not match its native PLAN")
  requirePdcaRef(initial.entry, `${evidence}/report-${initial.entry.sha256}.md`)
  let record = initial.record
  const ready = new Map<string, Extract<Prepared, { execute: unknown }>>()
  const prepared = new Map<string, Prepared>()
  const gaps: string[] = []

  // Replaying earlier turns can encounter the status from a later turn. Check
  // the preceding hash only at the point a new turn is about to be sent.
  const requireRecord = async () => { await readRecord(record) }

  async function write(turn: string, instructions: string) {
    const report = await invoke(executor, `collection:${turn}`, [context, instructions, recordInstruction].join("\n"), requireRecord)
    record = receipt(report.text, RecordReceipt).record
  }

  for (const item of items) {
    const itemTurn = `collection:${item.id}:plan`
    const invokeItem = pdcaTurns(input, { collection: true, plannerScope: itemTurn })
    const firstPlan = await invokeItem(planner, itemTurn, [
      `COLLECTION TASK PLAN for ${item.id}. This is the item's first PLAN; retain the saved collection choice and do not reclassify the batch.`,
      `collection_status_path: ${join(root, status)}\ntask_id: ${item.id}`,
      `contract: pdca + pdca-collection\nmode: autonomous\nform: UNDECIDED for this item only\nplan_reference_path: ${join(dirname(pdcaPath), "references", "plan.md")}`,
      `Read the exact entry decision ${JSON.stringify(initial.entry)}, pinned from ${pdcaSource(plan)}. Carry forward its applicable findings; don't alter a terminal cause to fit the status format. Do not schedule yet.`,
      "Other original briefs for dependency context only:",
      JSON.stringify(items.filter((other) => other.id !== item.id)),
      itemDecisionInstructions,
      "The rest is this item's original task verbatim:",
      "",
      item.task,
    ].join("\n"), requireRecord)
    let saved: Prepared
    try {
      const itemPlan = await finishPendingPlan({ ...input, task: item.task, plan: firstPlan }, itemTurn, requireRecord, itemTurn)
      const decision = receipt(itemPlan.text, ItemDecision)
      if (decision.form === "incremental") {
        gaps.push(`${item.id}: campaign preparation is unavailable`)
        continue
      }
      saved = await preparePdcaCycle({ ...input, task: item.task, plan: itemPlan, notify: async () => undefined }, decision, item.id)
    } catch (error) {
      if (!(error instanceof PdcaPlanNotReady || error instanceof PdcaFactsUnresolved)) throw error
      gaps.push(`${item.id}: ${error.message}`)
      continue
    }
    prepared.set(item.id, saved)
    if (saved.execute) ready.set(item.id, saved)
    const projection = saved.terminal ?
      `Record ${item.id} as incomplete, plan_state not ready, terminal=${saved.terminal}, attempts=0, disposition=finalized. The exact source is its completed ACT at ${saved.statusPath}. Do not translate the cause, invent a CHECK, or give goal credit.` :
      `Record ${item.id} as pending, plan_state=ready, terminal=execution, attempts=0. Point to ${saved.statusPath} and its frozen PLAN ${JSON.stringify(saved.planRef)}. Record revision, footprint, dependencies and prerequisites from that PLAN without inventing or changing criteria.`
    const update = await invoke(executor, `collection:${item.id}:project`, [
      context,
      projection,
      recordInstruction,
      'If the installed linter cannot represent the exact PLAN-terminal cause, preserve the current valid status and end with: SOFT-FACTORY {"state":"unprojectable"}',
    ].join("\n"), requireRecord)
    const projectionResult = receipt(update.text, z.union([RecordReceipt, z.object({ state: z.literal("unprojectable") }).strict()]))
    if ("record" in projectionResult) {
      record = projectionResult.record
    } else {
      if (!saved.terminal) throw new Error(`projection of ready item ${item.id} is missing`)
      gaps.push(`${item.id}: installed collection linter cannot represent terminal=${saved.terminal}; exact resolution in ${saved.statusPath}`)
    }
  }

  async function requireBarrier() {
    const rows = table(await readRecord(record), "Items")
    if (rows.length !== items.length || items.some(({ id }) => {
      const matches = rows.filter((row) => row.get("id") === id)
      const [row] = matches
      const saved = prepared.get(id)
      if (!row || matches.length !== 1 || !saved || row.get("status_path") !== saved.statusPath || row.get("plan_revision") !== "r1") return true
      return saved.terminal ?
        row.get("terminal") !== saved.terminal || row.get("attempts") !== "0" || row.get("status") !== "incomplete" || row.get("plan_state") === "ready" :
        row.get("terminal") !== "execution" || row.get("plan_state") !== "ready" || row.get("status") !== "pending"
    })) {
      throw new Error("collection status does not establish the ALL PLAN barrier")
    }
  }

  if (gaps.length) {
    // Do not stage a schedule or admit product work while any item cannot
    // project its genuine PLAN to the installed collection status schema.
    await requireRecord()
    throw new PdcaCallerActionRequired(`collection ALL PLAN barrier is unresolved: ${gaps.join("; ")}`)
  }

  const scheduleFacts = await invoke("pdca-scout", `${scheduleTurn}:facts`, [
    `Read-only collection schedule facts for ${runID}. Workspace: ${root}.`,
    `Verify the collection status ${JSON.stringify(record)} and the pinned entry and item PLANs below before reporting.`,
    JSON.stringify({ entry: initial.entry, items: [...ready].map(([id, { statusPath, planRef }]) => ({ id, statusPath, planRef })) }),
    "Return exact facts with pointers, not recommendations: the revision vector for the entry and every ready item; the pinned entry and item PLAN refs (path and sha256); declared dependencies or 'none declared'; each item's footprint and write boundaries; each item's prerequisites from its PLAN record and whether existing evidence resolves them; and any blocker to a single-lane schedule.",
    "Do not decide the schedule, edit files, reopen item plans, or start DO.",
  ].join("\n"))
  const scheduleReport = await invoke(planner, scheduleTurn, [
    "Collection clustering after the ALL PLAN barrier. Do not replan or change any item.",
    `plan_reference_path: ${join(dirname(pdcaPath), "references", "plan.md")}`,
    `Collection status: ${JSON.stringify(record)}.`,
    `Entry PLAN: ${JSON.stringify(initial.entry)}.`,
    `Ready item PLANs: ${JSON.stringify([...ready].map(([id, { statusPath, planRef }]) => ({ id, statusPath, planRef })))}.`,
    "lane_cap: 1",
    `Read-only schedule facts from ${pdcaSource(scheduleFacts)}:`,
    scheduleFacts.text,
    "Every ready item must appear exactly once in the queue; an empty queue is not valid while ready items exist.",
    'End with: SOFT-FACTORY {"groups":[["ITEM_IDS_IN_ORDER"]]}.',
  ].join("\n"), requireBarrier)
  const { groups } = receipt(scheduleReport.text, z.object({ groups: z.array(z.array(z.string()).min(1)) }).strict())
  const order = groups.flat()
  if (groups.length > 1 || order.length !== ready.size || new Set(order).size !== order.length ||
      order.some((itemID) => !ready.has(itemID))) {
    throw new Error("PLAN did not return a supported single-lane schedule covering every ready item")
  }
  await write("schedule-record", [
    `Persist the completed ALL PLAN barrier, one-lane schedule (or no group when no items need DO), and full PLAN revision binding.`,
    `Exact planner source: ${pdcaSource(scheduleReport)}. Ordered ready items: ${JSON.stringify(order)}. Group ID: g1 when present.`,
    "For the group table use id, order (comma-separated item IDs without spaces), status, worktree, and branch columns. Assign the ready items to g1. Use the current tree and branch; perform no Git operations.",
  ].join("\n"))

  let stopped = false
  for (const itemID of order) {
    const saved = ready.get(itemID)!
    await write(`${itemID}:start`, `Apply the persisted schedule: record ${itemID} and g1 as in-progress. Check that the saved PLAN's prerequisites still hold using the already available evidence; if they require a new planner decision, do not advance the status or return a receipt.`)
    const outcome = await saved.execute(async ({ r }) => {
      const state = await readRecord(record)
      const [group] = table(state, "Groups")
      const item = table(state, "Items").find((row) => row.get("id") === itemID)
      if (group?.get("id") !== "g1" || group.get("order") !== order.join(",") ||
          group.get("status") !== "in-progress" || item?.get("status") !== "in-progress" ||
          item.get("plan_state") !== "ready" || item.get("status_path") !== saved.statusPath ||
          item.get("plan_revision") !== `r${r}` || item.get("group") !== "g1" || item.get("disposition") === "paused") {
        throw new Error(`collection status does not authorize DO for ${itemID}`)
      }
    }, async ({ plan: revised, state, report }) => {
      const reviseTurn = `${itemID}:schedule-r${state.r}`
      const compatibility = await invoke(planner, `collection:${reviseTurn}`, [
        "Decide the revised item's compatibility with the already started collection schedule. This is not an item PLAN; do not replan, regroup, or change its criteria.",
        `Read the elected collection schedule and reservations at ${status}. Item: ${itemID}. Existing group and order: g1 / ${order.join(",")}.`,
        `Recorded cycle N=${state.N}, revised PLAN r${state.r}: ${JSON.stringify(revised)}. The exact source report is ${pdcaSource(report)}.`,
        "Compare the actual changes in assumptions, dependencies and reserved surface with the elected schedule. Use facts already established; if compatibility is unverified or the revised plan conflicts with the schedule, hold the item pending an explicit authorized decision.",
        'For a compatible local revision, end with: SOFT-FACTORY {"route":"continue"}. For an incompatible or unverified revision, end with: SOFT-FACTORY {"route":"pause","reason":"..."}',
      ].join("\n"), requireRecord)
      const decision = receipt(compatibility.text, z.discriminatedUnion("route", [
        z.object({ route: z.literal("continue") }).strict(),
        z.object({ route: z.literal("pause"), reason: z.string().trim().min(1) }).strict(),
      ]))
      await input.onDecision?.(`Collection PLAN · ${itemID}`, compatibility, decision.route === "pause"
        ? `Pause this item: ${decision.reason}`
        : `Bind the revised PLAN to the existing schedule before dispatching DO.`)
      const source = `Exact planner decision: ${pdcaSource(compatibility)}. Revised PLAN: ${JSON.stringify(revised)}.`
      if (decision.route === "pause") {
        await write(`${reviseTurn}:pause`, [
          source,
          `Preserve the elected schedule and completed goals. Set ${itemID}'s disposition to paused, keep the item and g1 in-progress, and record the reason and pending decision. Do not rebind, regroup, or start DO.`,
        ].join("\n"))
         throw new PdcaCallerActionRequired(`collection item ${itemID} is paused at r${state.r}: ${decision.reason}. See ${status}`)
      }
      await write(`${reviseTurn}:bind`, [
        source,
        `Record the compatible local revision and bind ${itemID} to r${state.r} in both its row and the collection PLAN revision vector. Keep order, group, scope and completed results unchanged. Leave the item and g1 in-progress; do not start DO.`,
      ].join("\n"))
    })
    if (outcome === "incomplete") {
      await write(`${itemID}:incomplete`, [
        `Project execution failure of ${itemID}, whose ACT is complete at ${saved.statusPath}. Record it as incomplete with terminal=execution and the actual reason and evidence. Mark g1 incomplete; mark its remaining pending items incomplete with the reason "the group is stopped".`,
        "Preserve prior accepted work. Preserve a patch of the failed item's own uncommitted product changes, and isolate only those changes from the integration candidate as the collection's single-lane stop procedure requires. Never undo pre-existing or other work. If the failed item's changes cannot be safely isolated, report the blocker and retain the evidence; do not present an integration candidate.",
      ].join("\n"))
      stopped = true
      break
    }
    await write(`${itemID}:done`, `Project ${itemID} as done and finalized based on accepted and completed ACT at ${saved.statusPath}. Preserve every other item and the schedule. ${itemID === order.at(-1) ? "The sole group is done; no merge applies." : "The group remains in-progress."}`)
  }

  const candidate = await invoke(executor, "collection:integration-packet", [
    context,
    "COLLECTION integration evidence. Scheduling is over; use the actual terminal item and group statuses. Record the integrated candidate identity and item evidence. There is no merge in the current worktree.",
    ...(stopped ? [
      "The sole group stopped. Record the stop, preserved patch and skipped remainder. Verify and package only the eligible work present in the frozen tree, even if there is no eligible group result. Incomplete and skipped items cannot earn goal credit.",
    ] : []),
    "Prepare the independent parent integration CHECK with check_handoff.py candidate. Scope: the integrated result, item statuses, evidence, and the collection invariants. Include the complete check.md and applicable selected-overlay sections inline, with no installed file paths for CHECK.",
    'End with: SOFT-FACTORY {"packet":{"path":"...","sha256":"..."},"record":{"path":"...","sha256":"..."}}',
  ].join("\n"), async () => {
    const state = await readRecord(record)
    const groups = table(state, "Groups")
    const rows = table(state, "Items")
    if (groups.length !== (order.length ? 1 : 0) ||
        (order.length && (groups[0]?.get("id") !== "g1" || groups[0].get("status") !== (stopped ? "incomplete" : "done"))) ||
        rows.length !== items.length || rows.some((row) => !["done", "incomplete"].includes(row.get("status") ?? ""))) {
      throw new Error("collection status does not establish a terminal schedule for integration")
    }
  })
  const integration = receipt(candidate.text, RecordReceipt.extend({ packet: Ref }))
  record = integration.record
  let packet = integration.packet
  let suffix = ""
  const allowance = new Map<string, number>()
  for (;;) {
    requirePacket(packet)
    const verdict = await invoke(checker, `collection:integration-check${suffix}`, JSON.stringify(packet), requireRecord)
    const review = await invoke(executor, `collection:record-integration${suffix}`, [
      context,
      `Pin the independent integration CHECK ${pdcaSource(verdict)} verbatim and record its exact verdict. Do not mark unresolved or PLAN-terminal items accepted.`,
      "For accepted integration only, prepare the mandatory parent ACT retrospective packet using check_handoff.py retrospective. Apply the pdca-collection parent-only scope and output override. Include only collection coordination evidence, complete check.md and the ACT retrospective contract. Do not close ACT yet.",
      'For accepted integration, end with: SOFT-FACTORY {"verdict":"accepted","packet":{"path":"...","sha256":"..."},"record":{"path":"...","sha256":"..."}}',
      'For an explicit evidence request with allowance left, record the request without advancing status: SOFT-FACTORY {"route":"regather","check":{"path":"...","sha256":"..."},"criteria":["..."],"actions":["..."],"scout":false,"record":{"path":"...","sha256":"..."}}',
      regatherActionInstructions(allowance),
      'For a resource blocker, keep CHECK pending: SOFT-FACTORY {"route":"blocked","reason":"...","record":{"path":"...","sha256":"..."}}',
      "Set scout only if CHECK requested an outside observation. Evidence re-gather does not change the integrated candidate, consume an attempt or reopen an item.",
    ].join("\n"), requireRecord)
    const decision = receipt(review.text, IntegrationReview)
    record = decision.record
    await input.onDecision?.("Collection CHECK", verdict, "verdict" in decision
      ? "Proceed to collection ACT with integration accepted."
      : decision.route === "blocked" ? `Keep integration CHECK open: ${decision.reason}`
        : "Gather the requested evidence and recheck the same integration candidate.")
    if ("verdict" in decision) {
      packet = decision.packet
      break
    }
    if (decision.route === "blocked") {
      packet = await recoverPdcaCheck({
        input, invoke, root, evidence,
        isolatedTurns: true, executorSessionID: review.sessionID,
        profile: `${context}\nRecover the collection integration CHECK. Record the confirmation in the new evidence packet; leave the shared collection status unchanged until the next CHECK report.`,
        checked: verdict, packet, reason: `collection CHECK remains pending at ${status}: ${decision.reason}`,
        beforeSend: requireRecord,
      })
      suffix = `:recovery:${verdict.id}`
      continue
    }
    suffix = `:evidence:${verdict.id}`
    packet = await regatherPdcaEvidence({
      invoke: (role, turn, brief) => invoke(role, `collection:${turn}`, brief, requireRecord),
      root, evidence, profile: `${context}\nPersist the integration re-gather as evidence and in the new handoff; leave the shared status unchanged until the next CHECK report.`,
      checked: verdict, request: decision, packet, allowance, suffix,
    })
  }
  requirePacket(packet)
  const transport = await input.transportRetrospective?.()
  const lessons = await invoke(checker, "collection:retrospective", [JSON.stringify(packet), transport].filter(Boolean).join("\n\n"), requireRecord)
  const completeness = !stopped && prepared.size === ready.size ? "complete" : "partial"
  await write("close-act", [
    `Finalize parent ACT. Pin the parent retrospective ${pdcaSource(lessons)} and record it in ## Lessons learned. Distinguish integration PASS from collection completeness.`,
    ...(transport ? [transport, "Preserve each escalation ID and its recorded result in Lessons learned."] : []),
    `Use the lines "- integrated-tree CHECK: \`pass\`" and "- completeness: \`${completeness}\`". Preserve every original item outcome and retained evidence.`,
  ].join("\n"))
  const final = await readRecord(record)
  if (!final.split(/\r?\n/u).includes(`- completeness: \`${completeness}\``) ||
      !final.split(/\r?\n/u).includes("- integrated-tree CHECK: `pass`")) {
    throw new Error("collection ACT receipt is not backed by the final integration and completeness record")
  }
  await notify(`Collection ACT completed. Integration accepted; collection ${completeness}. Status: ${status}.`)
}
