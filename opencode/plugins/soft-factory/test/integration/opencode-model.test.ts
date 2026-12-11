// Modified for Soft Factory: exercise reusable workers on a real OpenCode server.
import { once } from "node:events"
import { execFileSync, spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import { promises as fs } from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { pdcaWorkerID } from "../../src/adapters/opencode/pdca-roles.js"

const enabled = process.env.OPENCODE_MODEL_INTEGRATION === "1"
const bin = process.env.OPENCODE_BIN ?? "opencode"
const repo = process.cwd()
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type ModelRequest = {
  model?: string
  messages?: Array<{ role?: string; content?: string }>
  tools?: Array<{ name?: string; function?: { name?: string } }>
}

async function listen(server: ReturnType<typeof createServer>): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", resolve)
  })
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("local server did not bind a TCP port")
  return address.port
}

async function port(): Promise<number> {
  const server = net.createServer()
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", resolve)
  })
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("local server did not bind a TCP port")
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
  return address.port
}

async function body(request: IncomingMessage): Promise<ModelRequest> {
  let text = ""
  for await (const chunk of request) text += chunk
  return JSON.parse(text) as ModelRequest
}

function respond(
  request: ModelRequest, response: ServerResponse, text: string, toolCall?: { name: string; args: object; id?: string },
) {
  response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" })
  const chunk = (delta: Record<string, unknown>, finish: string | null = null) =>
    response.write(
      `data: ${JSON.stringify({
        id: "chatcmpl-soft-factory-test",
        object: "chat.completion.chunk",
        created: 1,
        model: request.model,
        choices: [{ index: 0, delta, finish_reason: finish }],
      })}\n\n`,
    )

  if (toolCall) {
    chunk({
      role: "assistant",
      tool_calls: [
        {
          index: 0,
          id: toolCall.id ?? "call_soft_factory_test",
          type: "function",
          function: { name: toolCall.name, arguments: JSON.stringify(toolCall.args) },
        },
      ],
    })
    chunk({}, "tool_calls")
  } else {
    chunk({ role: "assistant", content: text })
    chunk({}, "stop")
  }
  response.end("data: [DONE]\n\n")
}

async function waitForSoftFactory(server: string, authorization: string, project: string) {
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    const response = await fetch(`${server}/api/command`, {
      headers: { authorization, "x-opencode-directory": project },
    })
    if (response.ok) {
      const result = await response.json() as { data: Array<{ name?: string; id?: string }> }
      const names = result.data.map(({ name, id }) => name ?? id)
      if (names.includes("soft-factory")) {
        expect(names).not.toContain("flowgraph")
        return
      }
    }
    await wait(250)
  }
  throw new Error("OpenCode did not register /soft-factory")
}

async function serve(project: string, home: string) {
  const serverPort = await port()
  const baseURL = `http://127.0.0.1:${serverPort}`
  const password = "soft-factory-test-password"
  const authorization = `Basic ${Buffer.from(`opencode:${password}`).toString("base64")}`
  let logs = ""
  const child = spawn(bin, ["serve", "--hostname", "127.0.0.1", "--port", String(serverPort)], {
    cwd: project,
    env: {
      ...process.env,
      HOME: home,
      XDG_CONFIG_HOME: path.join(home, ".config"),
      XDG_DATA_HOME: path.join(home, ".local", "share"),
      OPENCODE_SERVER_PASSWORD: password,
      SOFT_FACTORY_OPENCODE_SERVER: baseURL,
    },
    stdio: ["ignore", "pipe", "pipe"],
  })
  for (const stream of [child.stdout, child.stderr]) {
    stream?.on("data", (chunk: Buffer) => {
      logs = `${logs}${chunk.toString()}`.slice(-8_000)
    })
  }
  const stop = async () => {
    if (child.exitCode !== null) return
    child.kill("SIGTERM")
    await Promise.race([once(child, "exit"), wait(3_000)])
    if (child.exitCode === null) child.kill("SIGKILL")
  }
  for (let attempt = 0; attempt < 120; attempt++) {
    if (child.exitCode !== null) throw new Error(`OpenCode exited before startup: ${logs}`)
    try {
      const response = await fetch(`${baseURL}/global/health`, { headers: { authorization } })
      if (response.ok) return { baseURL, authorization, stop, logs: () => logs }
    } catch {
      // The listener is not ready yet.
    }
    await wait(250)
  }
  await stop()
  throw new Error(`OpenCode did not become ready: ${logs}`)
}

async function onceProject(providerPort: number, prefix: string) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), prefix))
  const project = path.join(directory, "project")
  const home = path.join(directory, "home")
  await fs.mkdir(project)
  await fs.mkdir(home, { recursive: true })
  await fs.writeFile(
    path.join(project, "opencode.jsonc"),
    JSON.stringify(
      {
        plugins: [repo],
        providers: {
          local: {
            name: "Local test provider",
            package: "@opencode/ai/providers/openai-compatible",
            settings: { baseURL: `http://127.0.0.1:${providerPort}/v1`, apiKey: "test" },
            models: { alpha: { name: "Alpha", capabilities: { tools: true, input: ["text"], output: ["text"] } } },
          },
        },
        agents: { alpha: { description: "Alpha", mode: "primary", model: "local/alpha" } },
      },
      null,
      2,
    ),
  )
  return { directory, project, home }
}

describe.skipIf(!enabled)("OpenCode model inference integration", () => {
  it.each(["accepted", "accepted-attempt-packet", "accepted-autocommit", "accepted-check-continuation", "incomplete-do", "terminal-plan", "terminal-plan-pin-denied", "act-write-denied", "legacy-act", "primary-recovery", "primary-replay-blocked"])("drives a bounded PDCA cycle and reuses its completed turns on resume (%s)", async (scenario) => {
    const pinDenied = scenario === "terminal-plan-pin-denied"
    const terminal = scenario === "terminal-plan" || pinDenied
    const actDenied = scenario === "act-write-denied"
    const legacy = scenario === "legacy-act"
    const primaryReplayBlocked = scenario === "primary-replay-blocked"
    const primaryRecovery = scenario === "primary-recovery" || primaryReplayBlocked
    const attemptPacket = scenario === "accepted-attempt-packet"
    const authorizeVerification = scenario === "accepted-check-continuation"
    const autocommit = scenario === "accepted-autocommit" || authorizeVerification
    const needsFacts = scenario === "accepted" || attemptPacket || autocommit
    const task = autocommit ? "Compute the value. Автокомит." : "Compute the value"
    const cannotFinish = scenario === "incomplete-do" || actDenied || legacy || primaryRecovery
    const outcome = terminal ? "goal-unmeasurable" : cannotFinish ? "incomplete" : "accepted"
    const plan = terminal ?
      'Goal cannot be measured under the available means.\nSOFT-FACTORY {"form":"cycle","overlay":"none","state":"terminal","cause":"goal-unmeasurable","reason":"The required measurement is unavailable."}' :
      '**Form:** cycle\n**Specialized skill:** none\nAC-1: return the value.\nSOFT-FACTORY {"form":"cycle","overlay":"none","state":"ready"}'
    const turns: string[] = []
    let project = ""
    let status = ""
    let evidence = ""
    let reference = ""
    let candidate = ""
    let retrospective = ""
    let completedPlan = plan
    const evidenceRequest = "Re-gather the numeric evidence for AC-1 on the frozen result."
    const pinTool = "softfactory_pin_terminal_report"
    const hashTool = "softfactory_hash_pdca_file"
    let retrospectiveReport = "Retrospective complete."
    const retrospectiveRef = () => {
      const digest = createHash("sha256").update(retrospectiveReport).digest("hex")
      return { path: `${evidence}/report-${digest}.md`, sha256: digest }
    }
    const preparedAct = legacy || autocommit ? "" : ',"actReady":true'
    const pin = async (kind: string, text: string, directory = evidence) => {
      const sha256 = createHash("sha256").update(text).digest("hex")
      const file = `${directory}/${kind}-${sha256}.md`
      await fs.mkdir(path.join(project, directory), { recursive: true })
      await fs.writeFile(path.join(project, file), text)
      return JSON.stringify({ path: file, sha256 })
    }
    const record = async (state: string, lessons?: string) => {
      await fs.mkdir(path.dirname(path.join(project, status)), { recursive: true })
      await fs.writeFile(path.join(project, status), [
        "## Current state", `- cycle: \`N=1\` · revision: \`r=1\` · attempt: \`n=${terminal ? 0 : 1}\``,
        state, "## Original task", task,
        "## PLAN record", reference, "## Approval record", "not applicable: autonomous mode",
        "## DO result", cannotFinish ? "Result incomplete." : "Candidate evidence.",
        "## CHECK record", terminal || cannotFinish ? "not run" : "Verdict: accepted. AC-1 met.",
        "## ACT record", "", "Exact outcome and evidence from the preceding phase.", "",
        lessons ? `## Lessons learned\n\n${lessons}` :
          `## Lessons learned\n\n${terminal ? "pending: retrospective not yet conducted" : "`pending: retrospective not yet conducted`"}`, "",
        "## Revision history", "none", "## Defect history", "none", "## Changed files", "none",
        "## Git state", "not committed", "## Progress log", "Existing history.", "",
      ].join("\n"))
    }
    const recordOpenAct = () => record(`- phase: \`ACT\` · record: \`open\` · outcome: \`${outcome}\``)
    const delegatedDo = scenario === "accepted"
    const recoverCheck = autocommit
    const projectOverlay = delegatedDo || recoverCheck
    const projectCheck = "## CHECK\nCheck the fixture's project constraint."
    const candidatePacket = (brief: string, body = "", directory = evidence) => pin("check", [
      "mode: candidate", body, brief.match(/^## CHECK\n[^\n]+/mu)?.[0] ?? "", "<!-- end CHECK handoff -->\n",
    ].join("\n"), directory)
    let finishChild!: () => void
    const childMayFinish = new Promise<void>((resolve) => { finishChild = resolve })
    const delegatedTask = "Produce the candidate fixture for the executor."
    const provider = createServer(async (request, response) => {
      try {
        const parsed = await body(request)
        const messages = parsed.messages ?? []
        const user = messages.map((message) => message.role).lastIndexOf("user")
        const brief = messages[user]?.content
        function fixtureEndpointReady() {
          const outputs = messages.slice(user + 1).filter((message) => message.role === "tool")
          if (outputs.length === 0) {
            turns.push("port-bind")
            respond(parsed, response, "", {
              name: "shell", id: "call_fixture_port_bind", args: { command: "printf 'WSAEADDRINUSE\\n'; exit 1" },
            })
            return false
          }
          expect(outputs[0]?.content).toContain("WSAEADDRINUSE")
          if (outputs.length === 1) {
            turns.push("alternate-port")
            respond(parsed, response, "", {
              name: "shell", id: "call_fixture_alternate_port", args: { command: "printf 'Alternate port ready\\n'" },
            })
            return false
          }
          expect(outputs[1]?.content).toContain("Alternate port ready")
          return true
        }
        const hasPinTool = parsed.tools?.some((tool) => (tool.function?.name ?? tool.name) === pinTool) ?? false
        const pinPlan = brief?.includes("Record only the original PLAN's terminal resolution")
        expect(hasPinTool).toBe(Boolean(pinPlan))
        const toolResults = messages.slice(user + 1).filter((message) => message.role === "tool")
        const [toolResult, hashResult] = toolResults
        if (pinPlan && !toolResult) {
          turns.push("pin-terminal-plan")
          return respond(parsed, response, "", { name: pinTool, args: {} })
        }
        let text = "Auxiliary response"
        const evidenceCheck = /^Confirm available CHECK evidence (msg_[a-zA-Z0-9]+)\.$/u.exec(brief ?? "")?.[1]
        if (evidenceCheck) {
          turns.push("evidence-notice")
          expect(messages.some((message) => message.content?.includes(`Soft Factory CHECK ${evidenceCheck} is pending.`))).toBe(true)
          const file = `${evidence}/attempts/live-results.xml`
          const content = "<results passed=\"1\"/>"
          await fs.mkdir(path.dirname(path.join(project, file)), { recursive: true })
          await fs.writeFile(path.join(project, file), content)
          text = `Availability confirmed.\nSOFT-FACTORY ${JSON.stringify({
            kind: "check-evidence", check: evidenceCheck,
            evidence: [{ path: file, sha256: createHash("sha256").update(content).digest("hex") }],
          })}`
        } else if (brief?.includes("Soft Factory technical escalation") && brief.includes("Last exact assignment:")) {
          expect(brief).toContain("Last exact assignment:")
          expect(brief).toContain("Do not edit the product, .pdca")
          turns.push("primary-diagnosis")
          if (primaryRecovery) {
            expect(brief).toContain("record-incomplete-do")
            expect(brief).toContain("ENOENT")
            expect(brief).toContain(JSON.parse(retrospective).path)
            if (!primaryReplayBlocked) {
              // Simulate the original file becoming available out of band.
              await pin("check", "mode: retrospective\n<!-- end CHECK handoff -->\n")
            }
            return respond(parsed, response, 'SOFT-FACTORY {"route":"resume","diagnosis":"An already recorded artifact was unavailable.","detail":"The original evidence location is available again."}')
          }
          expect(pinDenied).toBe(true)
          return respond(parsed, response, 'SOFT-FACTORY {"route":"blocked","diagnosis":"The operation was denied.","detail":"The required permission is missing."}')
        } else if (brief?.includes("PDCA fresh entry;")) {
          expect(brief).toContain("mode: autonomous")
          if (projectOverlay) expect(brief).toContain("Keep the project constraint in PLAN.")
          turns.push("plan")
          text = needsFacts ? 'Need a fact.\nSOFT-FACTORY {"state":"needs-facts","question":"Where is the supplied value recorded?"}' : plan
        } else if (brief?.includes("Read-only fact gather requested by pdca-planner")) {
          if (brief.includes("Quote source.txt:1 verbatim.")) {
            turns.push("scout-quote")
            expect(brief).toContain("Quote the primary source verbatim where requested.")
            text = 'source.txt:1 reads "The value is 7 meters."'
          } else {
            turns.push("scout")
            expect(brief).toContain("Where is the supplied value recorded?")
            text = "The value is in source.txt:1."
          }
        } else if (brief?.includes("Continue the same pending PLAN")) {
          if (brief.includes('source.txt:1 reads "The value is 7 meters."')) {
            turns.push("finish-plan")
            text = plan
          } else {
            turns.push("request-quote")
            expect(brief).toContain("The value is in source.txt:1.")
            text = 'SOFT-FACTORY {"state":"needs-facts","question":"Quote source.txt:1 verbatim."}'
          }
        } else if (brief?.includes("Clarify the same pending PLAN")) {
          turns.push("clarify")
          expect(brief).toContain("The measurement unit is missing.")
          completedPlan = plan.replace("return the value.", "return the value in meters.")
          text = completedPlan
        } else if (brief?.includes("Record only the original PLAN's terminal resolution")) {
          expect(brief).toContain("zero consumed attempts")
          status = /^status_path: (.+)$/mu.exec(brief)![1]!
          evidence = /^evidence_root: (.+)$/mu.exec(brief)![1]!
          const digest = createHash("sha256").update(plan).digest("hex")
          const pinned = `${evidence}/report-${digest}.md`
          if (pinDenied) {
            turns.push("pin-denied")
            expect(toolResult?.content).toMatch(/denied|rule/u)
            await expect(fs.readFile(path.join(project, pinned), "utf8")).rejects.toMatchObject({ code: "ENOENT" })
            return respond(parsed, response, "The PLAN pin was denied.")
          }
          reference = JSON.stringify({ path: pinned, sha256: digest })
          expect(toolResult?.content).toContain(reference)
          if (!hashResult) return respond(parsed, response, "", { name: hashTool, args: { path: pinned } })
          expect(hashResult.content).toContain(reference)
          turns.push("record-terminal-plan")
          expect(await fs.readFile(path.join(project, pinned), "utf8")).toBe(plan)
          await recordOpenAct()
          retrospective = await pin("check", "mode: retrospective\n<!-- end CHECK handoff -->\n")
          text = `PLAN outcome recorded.\nSOFT-FACTORY {"plan":${reference},"packet":${retrospective}${preparedAct}}`
        } else if (brief?.includes("PLAN recording only.")) {
          if (!cannotFinish && !turns.includes("clarify")) {
            turns.push("withheld")
            text = 'The measurement unit is missing.\nSOFT-FACTORY {"state":"clarify-plan","missing":"measurement unit"}'
          } else {
            turns.push("record")
            status = /^status_path: (.+)$/mu.exec(brief)![1]!
            evidence = /^evidence_root: (.+)$/mu.exec(brief)![1]!
            reference = await pin("report", completedPlan)
            await record("- phase: `PLAN` · record: `open` · outcome: `pending`")
            text = `PLAN recorded.\nSOFT-FACTORY {"state":"ready","plan":${reference}}`
          }
        } else if (brief?.includes(delegatedTask) && !brief.includes("Carry out DO under the frozen contract.")) {
          await childMayFinish
          turns.push("do-child")
          text = "Delegated candidate fixture is ready."
        } else if (delegatedDo && messages.some((message) =>
          message.content?.includes("Delegated candidate fixture is ready.")) &&
          !candidate) {
          turns.push("do-finish")
          const doBrief = messages.find((message) => message.role === "user" &&
            message.content?.includes("Carry out DO under the frozen contract."))
          candidate = await candidatePacket(doBrief?.content ?? "")
          text = `Candidate complete.\nSOFT-FACTORY {"packet":${candidate}}`
        } else if (brief?.includes("Carry out DO under the frozen contract.")) {
          expect(brief).toContain("capture the necessary pre-work baseline")
          if (projectOverlay) {
            expect(brief).toContain("Apply the project constraint in DO.")
            expect(brief).toContain("copy the applicable project CHECK sections verbatim")
          }
          if (delegatedDo) {
            if (!messages.slice(user + 1).some((message) => message.role === "tool")) {
              turns.push("do")
              return respond(parsed, response, "", {
                name: "subagent",
                args: { agent: "fixture-worker", description: "Prepare candidate fixture", prompt: delegatedTask },
              })
            }
            turns.push("do-progress")
            return respond(parsed, response, "Implementation started; the child is still working.")
          }
          turns.push("do")
          if (cannotFinish) {
            text = 'Cannot finish under the frozen contract: prerequisite unavailable.\nSOFT-FACTORY {"outcome":"cannot-finish"}'
          } else {
            candidate = await candidatePacket(brief, "", attemptPacket ? `${evidence}/attempts/n1` : evidence)
            text = `Candidate complete.\nSOFT-FACTORY {"packet":${candidate}}`
          }
        } else if (brief?.includes("Exact DO → ACT source:")) {
          turns.push("record-incomplete-do")
          expect(brief).toContain("CHECK did not run")
           retrospective = await pin("check", "mode: retrospective\n<!-- end CHECK handoff -->\n")
          await recordOpenAct()
          if (primaryRecovery) await fs.unlink(path.join(project, JSON.parse(retrospective).path))
          text = `DO outcome recorded.\nSOFT-FACTORY {"packet":${retrospective}${preparedAct}}`
        } else if (brief === candidate && candidate) {
          turns.push("check")
          if (projectOverlay) {
            const { path: packet } = JSON.parse(candidate)
            expect(await fs.readFile(path.join(project, packet), "utf8")).toContain(projectCheck)
          }
          text = !turns.includes("gather-check-evidence") ? evidenceRequest :
            recoverCheck && !turns.includes("check-recover") ? "Verdict: not accepted. Test endpoint unavailable." :
              "Verdict: accepted. AC-1 met."
        } else if (brief?.includes("Original CHECK source:")) {
          turns.push("record-check")
          if (turns.includes("gather-check-evidence")) {
            if (recoverCheck && !turns.includes("check-recover")) {
              const blocked = await pin("report", "Verdict: not accepted. Test endpoint unavailable.")
              await record("- phase: `CHECK` · record: `open` · outcome: `pending`\n- Recovery: Current evidence remains unverified.")
              return respond(parsed, response, `CHECK pending.\nSOFT-FACTORY {"route":"blocked","check":${blocked},"reason":"Test endpoint unavailable."}`)
            }
            if (autocommit) expect(brief).toContain("leave ACT open and omit actReady")
              retrospective = await pin("check", "mode: retrospective\n<!-- end CHECK handoff -->\n",
                attemptPacket ? `${evidence}/attempts/n1` : evidence)
            await recordOpenAct()
            text = `CHECK recorded.\nSOFT-FACTORY {"verdict":"accepted","packet":${retrospective}${preparedAct}}`
          } else {
            const requested = await pin("report", evidenceRequest)
            text = `CHECK request recorded.\nSOFT-FACTORY {"route":"regather","check":${requested},"criteria":["AC-1"],"scout":false}`
          }
        } else if (brief?.includes("CHECK evidence re-gather only.")) {
          expect(brief).toContain("Preserve the frozen product, tests and identity")
          expect(brief).toContain("Complete the independent parts of the consolidated request")
          expect(brief).toContain("look for existing pre-work snapshots and independently attributable change history")
          expect(brief).toContain("account for every item in the consolidated request")
          expect(brief).toContain(`${evidence}/attempts/n1/regather/check-<packet-sha256>.md`)
          if (projectOverlay) expect(brief).toContain(projectCheck)
          if (delegatedDo && !fixtureEndpointReady()) return
          turns.push("gather-check-evidence")
          candidate = await candidatePacket(brief, "Observed evidence for AC-1",
            attemptPacket ? `${evidence}/attempts/n1` : evidence)
          text = `Evidence gathered.\nSOFT-FACTORY {"packet":${candidate}}`
        } else if (brief?.startsWith("Soft Factory recovery turn:")) {
          expect(brief).toContain(projectCheck)
          if (authorizeVerification) {
            expect(brief).toContain("Verify rollback on the frozen candidate in an isolated environment.")
            expect(brief).toContain("You own the verification setup and recovery from routine infrastructure failures")
            expect(brief).not.toContain("Do not rerun tests")
            expect(brief).toMatch(/\/attempts\/n1\/recovery-[a-f0-9]{8}\/check-<packet-sha256>\.md/u)
            if (!fixtureEndpointReady()) return
          } else {
            expect(brief).toContain("attempts/live-results.xml")
            expect(brief).toContain("Do not rerun tests")
          }
          turns.push("check-recover")
          const recoveryDirectory = authorizeVerification ? `${evidence}/attempts/n1/recovery-84932` : evidence
          candidate = await candidatePacket(brief, "New evidence: attempts/live-results.xml", recoveryDirectory)
          text = `Availability confirmed.\nSOFT-FACTORY {"packet":${candidate}}`
        } else if (brief?.split("\n", 1)[0] === retrospective && retrospective) {
          turns.push("retrospective")
          if (primaryRecovery) {
            expect(brief).toContain("Soft Factory transport retrospective.")
            expect(brief).toContain("The original evidence location is available again.")
            retrospectiveReport += "\nThe original evidence location became available."
          }
          text = retrospectiveReport
        } else if (brief?.includes("Exact retrospective source:")) {
          expect(legacy || autocommit).toBe(true)
          if (autocommit) {
            expect(brief).toContain("authorized by the original task")
            expect(brief).not.toContain("No commit or push is authorized")
            expect(await fs.readFile(path.join(project, status), "utf8")).toContain(task)
            const ref = await pin("report", retrospectiveReport)
            await record(`- phase: \`ACT\` · record: \`completed\` · outcome: \`${outcome}\``, ref)
          } else {
            await record(`- phase: ACT · record: completed · outcome: ${outcome}`)
          }
          turns.push("act")
          text = 'ACT closed.\nSOFT-FACTORY {"state":"completed"}'
        }
        respond(parsed, response, text)
      } catch (error) {
        response.writeHead(500).end(String(error))
      }
    })
    const fixture = await onceProject(await listen(provider), "soft-factory-bounded-")
    project = fixture.project
    const configPath = path.join(project, "opencode.jsonc")
    const config = JSON.parse(await fs.readFile(configPath, "utf8"))
    const roles = ["pdca-planner", "pdca-executor", "pdca-check"]
    if (needsFacts) roles.push("pdca-scout")
    for (const role of roles) {
      config.agents[role] = {
        description: role, mode: "subagent", ...(role === "pdca-scout" ? {} : { model: "local/alpha" }),
        permissions: [
          { action: "*", resource: "*", effect: "deny" },
          ...(role === "pdca-executor" ? [
            ...(terminal ? [{ action: pinTool, resource: "*", effect: "allow" }] : []),
            ...(terminal ? [
              { action: hashTool, resource: "*", effect: "allow" },
              { action: "read", resource: "*.pdca/sf-*/rv1/report-*.md", effect: "allow" },
            ] : []),
            ...(delegatedDo ? [{ action: "subagent", resource: "fixture-worker", effect: "allow" }] : []),
            ...(authorizeVerification || delegatedDo ? [{ action: "shell", resource: "*", effect: "allow" }] : []),
            { action: "edit", resource: "*.pdca/sf-*/rv1/report-*.md", effect: pinDenied ? "deny" : "allow" },
            { action: "edit", resource: "*.pdca/status/sf-*.md", effect: actDenied ? "deny" : "allow" },
          ] : []),
        ],
      }
    }
    if (delegatedDo) config.agents["fixture-worker"] = {
      description: "Delegated candidate producer", mode: "subagent", model: "local/alpha",
      permissions: [{ action: "*", resource: "*", effect: "deny" }],
    }
    config.agents["pdca-orchestrator"] = { description: "Configured driver model", mode: "subagent", model: "local/alpha" }
    config.permissions = [
      { action: "skill", resource: "pdca", effect: "allow" },
      ...(projectOverlay ? [{ action: "skill", resource: "fixture-pdca", effect: "allow" }] : []),
      ...roles.map((role) => ({ action: "subagent", resource: role, effect: "allow" })),
    ]
    await fs.writeFile(configPath, JSON.stringify(config))
    const skill = path.join(project, ".opencode/skills/pdca")
    await fs.mkdir(skill, { recursive: true })
    await fs.writeFile(path.join(skill, "SKILL.md"), "---\nname: pdca\ndescription: Fixture\n---\nDrive a single cycle.\n")
    const projectSkill = path.join(project, ".opencode/skills/fixture-pdca/SKILL.md")
    if (projectOverlay) {
      await fs.mkdir(path.dirname(projectSkill), { recursive: true })
      await fs.writeFile(projectSkill, [
        "---", "name: fixture-pdca", "description: Project PDCA fixture", "---",
        "## PLAN", "Keep the project constraint in PLAN.",
        "## DO", "Apply the project constraint in DO.", projectCheck,
      ].join("\n"))
    }
    const server = await serve(project, fixture.home)
    try {
      const api = async (endpoint: string, input?: unknown) => {
        const response = await fetch(`${server.baseURL}/api/session${endpoint}`, {
          ...(input === undefined ? {} : { method: "POST", body: JSON.stringify(input) }),
          headers: { authorization: server.authorization, "content-type": "application/json", "x-opencode-directory": project },
        })
        const text = await response.text()
        if (!response.ok) throw new Error(`${response.status}: ${text}`)
        const result = text ? JSON.parse(text) : undefined
        return result?.data ?? result
      }
      await waitForSoftFactory(server.baseURL, server.authorization, project)
      const chat = await api("", { title: "Origin", location: { directory: project }, agent: "alpha" })
      const command = (text: string) => api(`/${chat.id}/command`, { name: "soft-factory", text, delivery: "queue" })
      const completed = pinDenied ? "Blocked: terminal PLAN handoff was not recorded" : actDenied || primaryReplayBlocked ? "Blocked:" :
        terminal ? "PLAN → ACT completed: goal cannot be measured under the available means." :
        cannotFinish ? "DO → ACT completed without acceptance." : "Accepted status:"
      const closureNotices = async (count: number, expected = completed) => {
        type Notice = { id: string; payload?: { text?: string; description?: string } }
        let inbox: Notice[] = []
        for (let attempt = 0; attempt < 100; attempt++) {
          inbox = await api(`/${chat.id}/inbox`)
          const history = await api(`/${chat.id}/message?type=synthetic&limit=100`) as Array<{
            id: string; text?: string; description?: string
          }>
          const notices = new Map<string, Notice>(inbox.map((item) => [item.id, item]))
          for (const message of history) if (!notices.has(message.id)) {
            notices.set(message.id, { id: message.id, payload: { text: message.text, description: message.description } })
          }
          const matching = [...notices.values()].filter((item) => item.payload?.text?.includes(expected))
          if (matching.length === count) return matching
          if (inbox.some((item) => item.payload?.text?.includes("Blocked:") &&
               !item.payload.text.includes(expected) &&
               !(recoverCheck && item.payload.text.includes("Current evidence remains unverified.")) &&
               !expected.startsWith("Primary recovery:") &&
               !primaryRecovery)) break
          await wait(150)
        }
        throw new Error(JSON.stringify({ inbox, turns, logs: server.logs() }))
      }
      await command(task)
      if (recoverCheck) {
        const [pending] = await closureNotices(1, "Current evidence remains unverified.")
        expect(pending!.payload!.text).not.toContain("Test endpoint unavailable.")
        const [, run, check] = /--resume (run_[a-z0-9_]+) --check-evidence (msg_[a-zA-Z0-9]+)/u.exec(pending!.payload!.text!)!
        await fs.writeFile(projectSkill, "Changed after PLAN.\n")
        const beforeRecovery = [...turns]
        await command(`--resume ${run}`)
        await closureNotices(2, "Current evidence remains unverified.")
        expect(turns).toEqual(beforeRecovery)
        if (authorizeVerification) {
          await command(`--resume ${run} Verify rollback on the frozen candidate in an isolated environment.`)
        } else {
          const children = await api(`?parentID=${chat.id}`)
          const scout = children.find((worker: { agent: string }) => worker.agent === "pdca-scout")
          await api(`/${scout.id}/prompt`, { text: `Confirm available CHECK evidence ${check}.`, delivery: "queue" })
        }
      }
      if (delegatedDo) {
        await expect.poll(async () => {
          const children = await api(`?parentID=${chat.id}`)
          const executor = children.find((item: { agent: string }) => item.agent === "pdca-executor")
          if (!executor) return false
          const messages = await api(`/${executor.id}/message`)
          return messages[0]?.type === "idle" && messages[1]?.content?.some((part: { text?: string }) =>
            part.text === "Implementation started; the child is still working.")
        }, { timeout: 15_000 }).toBe(true)
        expect((await api(`?parentID=${chat.id}`)).some((item: { agent: string }) => item.agent === "pdca-check")).toBe(false)
        expect((await api(`/${chat.id}/inbox`)).some((item: { payload?: { text?: string } }) =>
          item.payload?.text?.includes("Blocked:"))).toBe(false)
        finishChild()
      }
      if (primaryReplayBlocked) {
        const [blocked] = await closureNotices(2)
        const id = /run_[a-z0-9_]+/u.exec(blocked!.payload!.text!)![0]
        await command(`--resume ${id}`)
        await closureNotices(3)
        expect(turns).toEqual(["plan", "record", "do", "record-incomplete-do", "primary-diagnosis"])
        return
      }
      const [done] = await closureNotices(1)
      if (pinDenied) await closureNotices(1, "Primary recovery: The required permission is missing.")
      let finalStatus: string | undefined
      if (pinDenied) await expect(fs.stat(path.join(project, status))).rejects.toMatchObject({ code: "ENOENT" })
      else {
        finalStatus = await fs.readFile(path.join(project, status), "utf8")
        if (actDenied) {
          expect(done?.payload?.text).toMatch(/denied|rule/u)
          expect(finalStatus).toContain("record: `open`")
          await expect(fs.stat(path.join(project, retrospectiveRef().path))).rejects.toMatchObject({ code: "ENOENT" })
        } else {
          expect(done?.payload?.text).toContain(status)
          if (terminal) {
            const digest = createHash("sha256").update(plan).digest("hex")
            expect(done?.payload?.text).toContain("DO was not started.")
            expect(done?.payload?.text).toContain(`PLAN report: \`${evidence}/report-${digest}.md\`.`)
            expect(done?.payload?.description).toContain("DO was not started.")
            expect(done?.payload?.description).toContain("The required measurement is unavailable.")
            expect(done?.payload?.description).toContain(`PLAN report: \`${evidence}/report-${digest}.md\`.`)
          }
          if (!legacy) {
            expect(finalStatus).toContain(`record: \`completed\` · outcome: \`${outcome}\``)
            expect(finalStatus).toContain("Exact outcome and evidence from the preceding phase.")
            expect(finalStatus).toContain(`## Lessons learned\n\n${JSON.stringify(retrospectiveRef())}`)
            expect(finalStatus).toContain("Existing history.\n")
            expect(await fs.readFile(path.join(project, retrospectiveRef().path), "utf8")).toBe(retrospectiveReport)
          }
        }
      }
      expect(turns).toEqual(pinDenied ? ["plan", "pin-terminal-plan", "pin-denied", "primary-diagnosis"] :
        terminal ? ["plan", "pin-terminal-plan", "record-terminal-plan", "retrospective"] : [
        "plan", ...(cannotFinish ? [] : ["scout", "request-quote", "scout-quote", "finish-plan", "withheld", "clarify"]), "record", "do",
        ...(delegatedDo ? ["do-progress", "do-child", "do-finish"] : []),
        ...(cannotFinish ? ["record-incomplete-do"] : [
          "check", "record-check", ...(delegatedDo ? ["port-bind", "alternate-port"] : []),
          "gather-check-evidence", "check", "record-check",
        ]),
        ...(recoverCheck ? [
          ...(authorizeVerification ? ["port-bind", "alternate-port"] : ["evidence-notice"]),
          "check-recover", "check", "record-check",
        ] : []),
         ...(primaryRecovery ? ["primary-diagnosis"] : []),
         "retrospective", ...(legacy || autocommit ? ["act"] : []),
      ])
      const firstTurns = [...turns]
      const children = await api(`?parentID=${chat.id}`)
      expect(children.map((item: { agent: string }) => item.agent).sort()).toEqual(roles.filter((role) => !pinDenied || role !== "pdca-check").sort())
      const id = /run_[a-z0-9_]+/u.exec(done!.payload!.text!)![0]
      await command(`--resume ${id}`)
      await closureNotices(2)
      if (primaryRecovery) {
        const [journal] = await closureNotices(1, "Soft Factory transport retrospective.")
        expect(journal?.payload?.text).toContain("Result: resumed.")
      }
      expect(await api(`/${chat.id}`)).toMatchObject({ title: "Origin" })
      expect(turns).toEqual(firstTurns)
      if (finalStatus) expect(await fs.readFile(path.join(project, status), "utf8")).toBe(finalStatus)
    } finally {
      finishChild()
      await server.stop()
      await new Promise<void>((resolve) => provider.close(() => resolve()))
      await fs.rm(fixture.directory, { recursive: true, force: true })
    }
  }, 90_000)

  it.each([
    { isolated: false, unresolvedDispatch: false, boundaryCase: "direct" },
    { isolated: true, unresolvedDispatch: false, boundaryCase: "direct" },
    { isolated: false, unresolvedDispatch: true, boundaryCase: "direct" },
    { isolated: false, unresolvedDispatch: false, boundaryCase: "malformed" },
    { isolated: false, unresolvedDispatch: false, boundaryCase: "observed" },
    { isolated: false, unresolvedDispatch: false, boundaryCase: "unavailable" },
  ])("routes incremental measurement ($isolated isolated, $unresolvedDispatch unresolved dispatch, boundary $boundaryCase)", async ({ isolated, unresolvedDispatch, boundaryCase }) => {
    let plan = ""
    const correctedPlan = 'Measure the existing baseline; preserve required changes for a later step.\nSOFT-FACTORY {"kind":"current-state"}'
    const dispatchConflict = "The assigned measurement requires changing the deliverable."
    const turns: string[] = []
    const briefs = new Map<string, string>()
    const preservationRequest = [
      "DOC-1 needs an outside observation: verify each example against its exact overload and expected result.",
      "PRESERVE-1 needs attribution of a protected file change.",
    ].join("\n")
    const preservationBlocked = "The existing write record is unavailable."
    const preservationVerification = "Verify the newly available write record."
    const secondBlocked = "The second step needs its own test authorization."
    const secondVerification = "Verify the second step's test endpoint."
    const secondPlan = 'Check the second campaign increment.\nSOFT-FACTORY {"route":"next","overlay":"none"}'
    const secondChange = 'Change the second increment from the observed fixture baseline.\nSOFT-FACTORY {"kind":"change"}'
    const secondBasis = "The disposable fixture contains two compatible rows and no foreign key."
    const missingBasis = "Supply the target mapping for this exact fixture."
    const authBlocked = "model provider rejected authentication (HTTP 401) before any tool ran"
    const entryQuestion = "The prior step's status excludes measurement; the campaign charter permits it. Which applies to this successor?"
    const entryAnswer = "Use the campaign charter for the successor; the old limit belongs to the prior step."
    const boundaryQuestion = "Is there a saved observation for both layouts?"
    const boundaryObservation = "The record contains only one layout."
    const finalOutcome = boundaryCase === "malformed" || boundaryCase === "unavailable" ? "blocked" : "met"
    const probeRequest = {
      state: "needs-probe",
      question: "Does the mapping match under both layouts?",
      procedure: "Read both mappings in a local disposable fixture.",
      observable: "One mapping per layout for the same bucket.",
    }
    const probeEvidence = "The local fixture returned the same mapping under both layouts."
    const probeBlocker = "The authorized disposable fixture is unavailable."
    let rejectedBrief: string | undefined
    let project = "", campaign = "", evidence = "", stepPlan = ""
    let secondFrozen = ""
    let assignedWorkspace = ""
    const stepRecords = new Map<number, string>()
    let finalized = false
    const save = async (file: string, text: string) => {
      await fs.mkdir(path.dirname(path.join(project, file)), { recursive: true })
      await fs.writeFile(path.join(project, file), text)
      return { path: file, sha256: createHash("sha256").update(text).digest("hex") }
    }
    const pin = async (root: string, kind: string, text: string) =>
      save(`${root}/${kind}-${createHash("sha256").update(text).digest("hex")}.md`, text)
    const packet = async (root: string, key: string) => {
      const pinned = await pin(root, "check", key)
      briefs.set(JSON.stringify(pinned), key)
      return pinned
    }
    const stepStatus = (phase: string, state: string, outcome: string, step = 1) => {
      const attemptDisplay = step === 2 ? " (1/3)" : ""
      stepRecords.set(step, [
        `### Step ${step}`, "#### Current state",
        `- cycle: \`N=1\` · revision: \`r=1\` · attempt: \`n=1\`${attemptDisplay}`,
        `- phase: \`${phase}\` · record: \`${state}\` · outcome: \`${outcome}\``,
        "#### PLAN record", step === 1 ? stepPlan : secondFrozen, "#### Approval record", "not applicable: autonomous",
      ].join("\r\n"))
      const status = finalized ? `Status: ${finalOutcome}  ` : "Status: running"
      return save(campaign, [status, "## Step records", ...stepRecords.values()].join("\r\n"))
    }
    const provider = createServer(async (request, response) => {
      try {
        const parsed = await body(request)
        const brief = parsed.messages?.filter((message) => message.role === "user").at(-1)?.content ?? ""
        const field = (name: string) => new RegExp(`^${name}: ([^\\n]+)$`, "mu").exec(brief)?.[1] ?? ""
        const reply = (key: string, text: string | object) => {
          turns.push(key)
           respond(parsed, response, typeof text === "string" ? text : `SOFT-FACTORY ${JSON.stringify(text)}`)
        }
        if (brief.includes("PDCA fresh entry;")) {
          expect(brief).toContain("This campaign scope gate takes precedence")
          return reply("entry", isolated ? { state: "scope-conflict", question: entryQuestion } : plan)
        }
        if (brief.startsWith("Continue the same entry PLAN")) {
          expect(brief).toContain(`Question presented to the user:\n${entryQuestion}`)
          expect(brief).toContain(`User's answer:\n${entryAnswer}`)
          expect(brief).toContain("Original task verbatim:\nVerify the campaign goal in a separate worktree, including all artifacts.")
          expect(parsed.messages?.some((message) => message.role === "user" && message.content?.includes("PDCA fresh entry;"))).toBe(true)
          return reply("entry-scope-answer", { state: "needs-worktree", base: "HEAD" })
        }
        if (brief.startsWith("Continue entry PLAN in its assigned worktree")) {
          assignedWorkspace = field("Workspace")
          expect(assignedWorkspace).not.toBe(origin)
          expect(assignedWorkspace).not.toBe(fixture.project)
          expect(git("-C", assignedWorkspace, "rev-parse", "HEAD")).toBe(git("-C", origin, "rev-parse", "HEAD"))
          expect(git("-C", assignedWorkspace, "branch", "--show-current")).toMatch(/^soft-factory\/run_[a-z0-9_]+$/u)
          await expect(fs.stat(path.join(assignedWorkspace, ".pdca"))).rejects.toMatchObject({ code: "ENOENT" })
          return reply("entry-worktree", { state: "needs-facts", question: "Which baseline is checked out here?" })
        }
        if (brief.includes("Read-only fact gather requested by pdca-planner")) {
          if (brief.includes(boundaryQuestion)) return reply("boundary-scout", boundaryObservation)
          expect(field("Workspace")).toBe(assignedWorkspace)
          expect(brief).toContain("use this workspace as the working directory")
          expect(brief).toContain("Which baseline is checked out here?")
          return reply("entry-scout", "The assigned worktree is on the requested baseline.")
        }
        if (brief.startsWith("Continue the same pending PLAN")) {
          if (brief.includes(boundaryObservation)) {
             expect(brief).toContain("request one bounded offline PLAN probe")
             if (boundaryCase === "malformed") {
               return reply("boundary-invalid", { state: "needs-probe", question: "Compare both layouts." })
             }
             return reply("boundary-probe-request", probeRequest)
          }
          expect(brief).toContain("The assigned worktree is on the requested baseline.")
          return reply("entry-with-facts", plan)
        }
        if (brief.includes("Preparation only. Pin and adopt")) {
          project = /workspace: ([^\r\n]+)/u.exec(brief)![1]!
          expect(project !== fixture.project).toBe(isolated)
          campaign = field("campaign_status_path")
          evidence = field("campaign_evidence_root")
          const charter = /first charter at (.+?), with/u.exec(brief)![1]!
          return reply("prepare", { preparation: await save(charter, "Immutable charter") })
        }
        if (brief.includes("Reconcile the scope conflict for step 1")) {
          expect(brief).toContain("The charter is authoritative; the status field is stale.")
          return reply("review-scope", {
            route: "reconcile", surface: "Read-only measurement", basis: "The immutable charter permits measurement.",
          })
        }
        if (brief.startsWith("Current assignment: record PLAN for campaign step 2.")) {
          const summary = brief.slice(brief.indexOf("Prior environment observations"))
          expect(summary).toContain("tool.fixture: fixture.exe status")
          expect(summary).toContain("2026-12-02T10:00:00Z")
          expect(summary).toContain("probe.log")
          expect(summary).not.toContain("unverified.exe")
          expect(summary).not.toContain("password")
          expect(brief).not.toContain(preservationVerification)
          expect(Buffer.byteLength(summary)).toBeLessThan(400)
          if (!brief.includes(secondChange)) {
            expect(brief).toContain(secondPlan)
            return reply("second-dispatch-conflict", { state: "dispatch-conflict", reason: "The fixture basis is missing." })
          }
          const frozen = await pin(field("step_evidence_root"), "report", secondChange)
          secondFrozen = JSON.stringify(frozen)
          await stepStatus("PLAN", "open", "pending", 2)
          return reply("open-second", { plan: frozen, state: { N: 1, r: 1, n: 1, rv: 1 } })
        }
        if (brief.includes("Active step: 2;")) {
          const root = field("evidence_root")
          expect(brief).not.toContain("Prior environment observations")
          if (brief.includes("Carry out DO under the frozen contract.")) {
            return reply("do-second", { packet: await packet(`${root}/attempts/n1`, "check-second") })
          }
          if (brief.startsWith("Soft Factory recovery turn:")) {
            expect(brief).toContain(secondVerification)
            expect(brief).not.toContain(preservationVerification)
            return reply("recover-second", { packet: await packet(root, "check-second-recovered") })
          }
          if (brief.includes("Original CHECK source:")) {
            if (!turns.includes("check-second-recovered")) {
              await stepStatus("CHECK", "open", "pending", 2)
              return reply("record-second-blocked", {
                route: "blocked", reason: secondBlocked, verification: secondVerification,
                check: await pin(root, "report", secondBlocked),
              })
            }
            await stepStatus("ACT", "open", "accepted", 2)
            return reply("record-second", { verdict: "accepted", packet: await packet(`${root}/attempts/n1`, "second-retro") })
          }
          if (brief.includes("Exact retrospective source:")) {
            await stepStatus("ACT", "completed", "accepted", 2)
            return reply("second-act", { state: "completed" })
          }
        }
         if (brief.includes("Soft Factory technical escalation") && brief.includes("Last exact assignment:")) {
           expect(unresolvedDispatch).toBe(true)
           expect(brief).toContain(dispatchConflict)
           expect(brief).toContain("record-corrected-plan-dispatch")
           return reply("primary-dispatch-diagnosis", { route: "blocked", diagnosis: "The corrected dispatch still conflicts.", detail: "PLAN remains pending." })
         }
         if (unresolvedDispatch && /^Soft Factory run_/u.test(brief)) {
           return respond(parsed, response, "Waiting for the factory.")
         }
         if (brief.includes("Correct the PLAN dispatch for the same unopened campaign step 2.")) {
           return reply("second-dispatch-correction", 'Measure the fixture before changing it.\nSOFT-FACTORY {"kind":"current-state"}')
         }
         if (brief.includes("Keep campaign step 2 in the same pending PLAN")) {
           return reply("request-basis-probe", {
             state: "needs-probe", question: "Is the fixture comparable?",
             procedure: "Inspect the disposable fixture.", observable: "Rows and foreign keys.",
           })
         }
         if (brief.includes("Execute the single bounded PLAN basis probe for unopened step 2")) {
           expect(stepRecords.has(2)).toBe(false)
           expect(stepRecords.get(1)).toContain("`ACT` · record: `completed`")
           expect(brief).toContain("Do not modify product, protected files, or campaign status")
           return reply("observe-basis-probe", { state: "observed", evidence: secondBasis })
         }
         if (brief.includes("Resolve the same unopened step 2 using the bounded probe")) {
           expect(brief).toContain(secondBasis)
           return reply("basis-pending", { state: "needs-facts", question: missingBasis })
         }
         if (brief.includes("Continue the same unopened step 2 from")) {
           expect(brief).toContain("The one PLAN probe has already run; do not run it again.")
           expect(brief).toContain("The mapping is child.OwnerId to parent.Id.")
           expect(stepRecords.has(2)).toBe(false)
           return reply("plan-with-observed-basis", secondChange)
         }
         if (brief.includes("Correct the PLAN dispatch for the same unopened campaign step")) {
           expect(brief).toContain(dispatchConflict)
           expect(brief).toContain(plan)
           return reply("correct-plan-dispatch", correctedPlan)
         }
         if (brief.includes("step_kind: current-state")) {
          if (!isolated) {
            if (rejectedBrief === undefined) {
              rejectedBrief = brief
              turns.push("auth-rejected")
              response.writeHead(401, { "content-type": "application/json" })
                .end(JSON.stringify({ error: { code: "token_expired", message: "Provided authentication token is expired." } }))
              return
            }
             if (!turns.includes("dispatch-conflict")) {
               expect(brief).toBe(rejectedBrief)
               expect(brief).toContain("Before pinning or recording PLAN")
               return reply("dispatch-conflict", { state: "dispatch-conflict", reason: dispatchConflict })
             }
             expect(brief).toContain(createHash("sha256").update(correctedPlan).digest("hex"))
             if (unresolvedDispatch) {
               return reply("dispatch-still-conflicts", { state: "dispatch-conflict", reason: dispatchConflict })
             }
          }
           if (isolated) {
            if (brief.startsWith("Current assignment: record PLAN")) {
              const frozen = await pin(field("campaign_evidence_root"), "report", plan)
              stepPlan = JSON.stringify(frozen)
              await stepStatus("PLAN", "open", "pending")
              return reply("wrong-step-receipt", { plan: frozen, state: { N: 1, r: 1, n: 1, rv: 1 } })
            }
            if (brief.startsWith("Recover the PLAN handoff")) {
              expect(brief).toContain("Inspect the assigned step's records before writing.")
              expect(brief).toContain(`expected a PDCA artifact at ${field("step_evidence_root")}/report-`)
              expect(brief).toContain("Correct the reference in this step's shared status and in the receipt")
              return reply("wrong-reconciliation-receipt", { state: "completed" })
            }
            if (!brief.startsWith("Reconcile the campaign scope")) {
              expect(brief).toMatch(/^PLAN recording only: campaign step 1\./u)
              expect(brief).toContain("Preserve all prior step records. Do not reopen ACT, run DO or commit.")
              expect(brief).toContain(`Exact authorized planner report follows:\n${plan}`)
              expect(brief).toContain(`verify SHA-256 ${createHash("sha256").update(plan).digest("hex")}`)
              expect(brief).toContain("the current campaign Allowed surface")
              return reply("scope-conflict", {
                state: "scope-conflict", question: "The charter permits measurement; the status says no read access. Which record applies?",
              })
            }
            expect(brief).toContain("Correct the stale campaign Allowed surface only if it reflects those existing limits.")
          }
           const frozen = await pin(field("step_evidence_root"), "report", isolated ? plan : correctedPlan)
          stepPlan = JSON.stringify(frozen)
          // The executor can record PLAN→DO before the measurement is dispatched.
          await stepStatus(isolated ? "PLAN" : "DO", "open", "pending")
          return reply("open-step", { plan: frozen, state: { N: 1, r: 1, n: 1, rv: 1 } })
        }
        if (brief.includes("Carry out DO under the frozen contract.")) {
          expect(brief).toMatch(/^Current assignment: execute DO for cycle N=1, revision r1, attempt n1\./u)
          expect(brief).toContain("This step measures only; no product changes.")
          expect(brief).not.toContain("The executor closes the step in the shared status")
          if (isolated) {
            if (!turns.includes("do-echoed-plan")) {
              return reply("do-echoed-plan", { plan: JSON.parse(stepPlan), state: { N: 1, r: 1, n: 1, rv: 1 } })
            }
            expect(brief).toContain("only confirmed PLAN")
            expect(brief).toContain("Do not record PLAN again, restart the attempt, or revisit earlier steps.")
             expect(brief).toContain(`Exact authorized planner report follows:\n${plan}`)
           } else {
             const draft = `${field("evidence_root")}/baseline-draft.txt`
             if (!turns.includes("do-partial")) {
               await save(draft, "Saved observation")
               return reply("do-partial", "The observation is saved. DO is still open.")
             }
             expect(brief).toContain("Continue the open DO")
             expect(brief).toContain("do not repeat completed work")
             expect(await fs.readFile(path.join(project, draft), "utf8")).toBe("Saved observation")
             if (!turns.includes("do-premature-stop")) {
               return reply("do-premature-stop", 'The rest of the measurement is unfinished.\nSOFT-FACTORY {"outcome":"cannot-finish"}')
             }
             expect(brief).toContain("without verified evidence of a concrete blocker")
           }
          return reply("measure", `**Measurement finished; the baseline is recorded.** See [the report](https://example.invalid/report) and \`baseline.json\` for the exact measurement inputs and results.\n\nFull measurement details stay available.\n\nSOFT-FACTORY ${JSON.stringify({
            packet: await packet(field("evidence_root"), "check-measurement"),
          })}`)
        }
        if (brief.includes("Original CHECK source:")) {
          expect(brief).not.toContain('Include "actReady":true')
          if (!turns.includes("check-measurement-recheck")) {
            await stepStatus("CHECK", "open", "pending")
            return reply("record-step-evidence-request", {
              route: "regather", criteria: ["DOC-1", "PRESERVE-1"], scout: true,
              check: await pin(field("evidence_root"), "report", preservationRequest),
            })
          }
          if (isolated && !turns.includes("check-measurement-recovered")) {
            return reply("record-step-blocked", {
              route: "blocked", reason: preservationBlocked,
              verification: preservationVerification,
              check: await pin(field("evidence_root"), "report", preservationBlocked),
            })
          }
          if (isolated && !turns.includes("check-handoff-echo")) {
            const sent = [...briefs].find(([, key]) => key === "check-measurement-recovered")![0]
            return reply("check-handoff-echo", { packet: JSON.parse(sent) })
          }
          if (isolated) expect(brief).toContain("Exact completed independent CHECK follows:\nIndependent review report.")
          await stepStatus("ACT", "open", "accepted")
          // Older campaign receipts can still carry actReady from before this routing change.
          return reply("record-check", { verdict: "accepted", packet: await packet(field("evidence_root"), "step-retro"), actReady: true })
        }
        if (brief.startsWith("Soft Factory recovery turn:")) {
          expect(brief).toContain("Caller-authorized verification:")
          expect(brief).toContain("use the configured CLI (`opencode api`)")
          const directory = `${field("evidence_root")}/attempts/n1/recovery-4df1a6d0`
          return reply("recover-step", { packet: await packet(directory, "check-measurement-recovered") })
        }
        if (brief.includes("Exact retrospective source:")) {
          expect(brief).toContain("The executor closes the step in the shared status")
          await stepStatus("ACT", "completed", "accepted")
          if (!isolated) return reply("step-act", { state: "completed" })
          expect(brief).toContain('Optionally add "environmentFacts"')
          const observedAt = "2026-12-02T10:00:00Z"
          const evidence = await save(`${field("evidence_root")}/probe.log`, "fixture.exe status: exit 0")
          return reply("step-act", {
            state: "completed",
            environmentFacts: [
              { key: "tool.fixture", observation: "fixture.exe status", observedAt, evidence },
              { key: "tool.invalid", observation: "unverified.exe", observedAt, evidence: { ...evidence, sha256: "0".repeat(64) } },
              { key: "tool.secret", observation: "password=fixture-secret", observedAt, evidence },
            ],
          })
        }
        if (brief.includes("Exact pinned CHECK request:")) {
          expect(brief).toContain("use the configured CLI (`opencode api`)")
          expect(brief).toContain(preservationRequest)
          return reply("observe-doc", "DOC-1: the protected file protocol is documented.")
        }
         if (brief.includes("Campaign discovery for the next boundary")) return reply("discovery", "The basis is accepted; a whole-goal check is possible.")
         if (brief.includes("Execute the single bounded offline campaign boundary probe")) {
           expect(brief).toContain(probeRequest.procedure)
           expect(brief).toContain("without network or database access")
           expect(brief).toContain("Do not edit the checkout, campaign status or protected files")
           return reply("boundary-probe", boundaryCase === "observed"
             ? { state: "observed", evidence: probeEvidence }
             : { state: "unavailable", reason: probeBlocker })
         }
         if (brief.includes("Resolve the same campaign boundary using its bounded offline PLAN probe")) {
           expect(brief).toContain("do not request another probe")
           expect(parsed.messages?.some((message) => message.role === "assistant" && message.content?.includes(probeRequest.question))).toBe(true)
           expect(brief).toContain(boundaryCase === "observed" ? probeEvidence : probeBlocker)
           return boundaryCase === "observed"
             ? reply("boundary", { route: "final-check", onPass: "met" })
             : reply("boundary-invalid", probeRequest)
         }
         if (brief.startsWith("Correct the invalid transport receipt for the same pending PLAN")) {
           expect(brief).toContain("Do not repeat the rejected receipt, execute a probe yourself")
          expect(brief).toContain('{"route":"stop","outcome":"blocked"}')
          expect(parsed.messages?.some((message) => message.role === "assistant" && message.content?.includes('"state":"needs-probe"'))).toBe(true)
          return reply("boundary-repaired", 'Missing observation: compare the same bucket under both layouts.\nSOFT-FACTORY {"route":"stop","outcome":"blocked"}')
        }
        if (brief.includes("Choose the boundary and its full next brief")) {
          if (isolated && !turns.includes("second-act")) return reply("boundary-next", secondPlan)
           if (boundaryCase !== "direct") return reply("boundary-facts", { state: "needs-facts", question: boundaryQuestion })
          return reply("boundary", { route: "final-check", onPass: "met" })
        }
        if (brief.includes("Exact authorized whole-goal CHECK brief")) return reply("final-packet", { packet: await packet(evidence, "check-goal") })
        if (brief.includes("Pin and record the exact whole-goal CHECK")) {
          if (!turns.includes("check-goal-recheck")) {
            return reply("record-evidence-request", {
              route: "regather", criteria: ["GOAL-1"], scout: false,
              check: await pin(evidence, "report", "Missing whole-goal evidence for GOAL-1."),
            })
          }
          return reply("record-final", { verdict: "accepted" })
        }
        if (brief.includes("CHECK evidence re-gather only.")) {
          expect(brief).toContain("Do not change the revision, attempt, or defect history.")
          if (brief.includes("Active step: 1;")) {
            expect(brief).toContain("Exact observation report:")
            expect(brief).toContain(preservationRequest)
            expect(brief).toContain('Requested criteria: ["DOC-1","PRESERVE-1"]')
            expect(brief).toContain("map every case to a result")
            expect(brief).toContain("Compare the results from your work and any scout against the entire request before handoff.")
            expect(brief).toContain("inspect the existing OpenCode session history during this same re-gather, even if the scout was assigned a different item")
            expect(brief).toContain("include concurrent sessions for that checkout")
            expect(brief).toContain("opencode api get '/api/session/<sessionID>/message?limit=100'")
            expect(brief).toContain("compare the hashes against the snapshots")
            const directory = `${field("evidence_root")}/attempts/n1/regather`
            return reply("gather-step-evidence", { packet: await packet(directory, "check-measurement-recheck") })
          }
          return reply("gather-goal-evidence", { packet: await packet(evidence, "check-goal-recheck") })
        }
        if (brief.includes(`Finalize campaign outcome ${finalOutcome}`)) {
           if (finalOutcome === "blocked") expect(brief).toContain("Missing observation: compare the same bucket under both layouts.")
          return reply("prepare-act", { packet: await packet(evidence, "campaign-retro") })
        }
        if (brief.includes("Exact campaign retrospective")) {
          finalized = true
          await stepStatus("ACT", "completed", "accepted")
          return reply("campaign-act", { state: "completed" })
        }
        const check = briefs.get(brief.split("\n", 1)[0]!)
        if (check === "check-measurement") return reply(check, preservationRequest)
        if (isolated && check === "check-measurement-recheck") return reply(check, preservationBlocked)
        if (check === "check-second" || check === "check-second-recovered") {
          const prior = stepRecords.get(1)!.slice("### Step ".length)
          const hash = createHash("sha256").update(prior).digest("hex")
          expect(brief).toContain(`SHA-256 before step 2 was dispatched`)
          expect(brief).toContain(`Current comparison: matches (${hash})`)
          expect(brief).toContain("excludes the active step")
        }
        if (check === "check-second") return reply(check, secondBlocked)
        if (check === "check-goal") return reply(check, "Missing whole-goal evidence for GOAL-1.")
        if (check) return reply(check, "Independent review report.")
        throw new Error(`Unexpected campaign brief: ${brief}`)
      } catch (error) {
        response.writeHead(500).end(String(error))
      }
    })
    const fixture = await onceProject(await listen(provider), "soft-factory-incremental-")
    project = fixture.project
    const git = (...args: string[]) => execFileSync("git", args, { cwd: fixture.project, encoding: "utf8" }).trim()
    const configPath = path.join(project, "opencode.jsonc")
    const config = JSON.parse(await fs.readFile(configPath, "utf8"))
    const roles = ["pdca-planner", "pdca-executor", "pdca-check", "pdca-scout"]
    for (const role of roles) {
      config.agents[role] = {
        description: role, mode: "subagent", model: "local/alpha",
        permissions: [{ action: "*", resource: "*", effect: "deny" }],
      }
    }
    const skills = ["pdca", "pdca-incremental"]
    config.permissions = [
      ...skills.map((resource) => ({ action: "skill", resource, effect: "allow" })),
      ...roles.map((resource) => ({ action: "subagent", resource, effect: "allow" })),
    ]
    await fs.writeFile(configPath, JSON.stringify(config))
    for (const skill of skills) {
      await save(`.opencode/skills/${skill}/SKILL.md`, `---\nname: ${skill}\ndescription: Fixture\n---\nTest the transport.\n`)
    }
    const origin = isolated ? `${fixture.project}-previous-worktree` : project
    if (isolated) {
      git("init", "-q")
      git("add", ".")
      git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Fixture base")
      git("worktree", "add", "--detach", origin)
      git("-C", origin, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "--allow-empty", "-qm", "Previous run base")
    }
    const goal = isolated ? "Campaign entry and measurement contract." :
      "Campaign entry: measure the current baseline and complete the existing draft deliverable in this first step."
    plan = `${goal}\nSOFT-FACTORY ${JSON.stringify({
      form: "incremental", first: { overlay: "none", kind: "current-state" },
    })}`
    const server = await serve(project, fixture.home)
    try {
      const api = async (endpoint: string, input?: unknown) => {
        const response = await fetch(`${server.baseURL}/api/session${endpoint}`, {
          ...(input === undefined ? {} : { method: "POST", body: JSON.stringify(input) }),
          headers: { authorization: server.authorization, "content-type": "application/json", "x-opencode-directory": project },
        })
        const text = await response.text()
        if (!response.ok) throw new Error(`${response.status}: ${text}`)
        const data = text ? JSON.parse(text) : undefined
        return data?.data ?? data
      }
      await waitForSoftFactory(server.baseURL, server.authorization, project)
      const chat = await api("", { title: "Campaign origin", location: { directory: origin }, ...(unresolvedDispatch ? { agent: "alpha" } : {}) })
      const command = (text: string) => api(`/${chat.id}/command`, { name: "soft-factory", text, delivery: "queue" })
      let reportCommand: string | undefined
      const outcome = async (count: number, expectedBlocker = false) => {
        for (let i = 0; i < 150; i++) {
          const inbox = await api(`/${chat.id}/inbox`) as Array<{ payload?: { text?: string; description?: string } }>
          const messages = inbox.flatMap((item) => item.payload?.text ? [item.payload.text] : [])
           const notices = messages.filter((text) => text.includes(`Campaign ACT completed: ${finalOutcome}.`))
          if (notices.length === count) {
            expect(messages.filter((text) => text.includes("Step 1 accepted; ACT completed."))).toHaveLength(1)
            const decisions = messages.filter((text) => text.includes("Measurement finished; the baseline is recorded."))
            expect(decisions).toHaveLength(1)
            expect(decisions[0]).toContain("**Response from `pdca-executor`** (DO")
            expect(decisions[0]).toContain("**Soft Factory decision:** Send the frozen candidate to independent CHECK:")
            expect(decisions[0]).not.toContain('SOFT-FACTORY {"packet"')
            const display = inbox.find((item) => item.payload?.text === decisions[0])?.payload?.description ?? ""
             expect(display.startsWith("Response from pdca-executor")).toBe(true)
             expect(display).toContain("Soft Factory decision: Send the frozen candidate")
             expect(display).toContain("Measurement finished; the baseline is recorded.")
             expect(display).not.toContain("Full measurement details stay available.")
             reportCommand = /Full report: \/soft-factory (--report msg_[a-zA-Z0-9_]+)/u.exec(display)?.[1]
             expect(reportCommand).toBeDefined()
            expect(display).not.toMatch(/\*\*|`|https:\/\/example\.invalid/u)
            expect(display.split("\n").every((line) => line.length <= 66)).toBe(true)
            return notices.at(-1)!
          }
          const blockers = messages.filter((text) => text.includes("Blocked:"))
           const unexpected = blockers.filter((text) => !text.includes(secondBlocked) && !text.includes(missingBasis))
           if (unexpected.length > 1) throw new Error(`${blockers.join("\n")}\n${turns.join(", ")}\n${server.logs()}`)
          if (blockers.length) {
            expect(blockers[0]).toContain(isolated ? preservationBlocked : authBlocked)
            if (expectedBlocker) return blockers[0]!
          }
          await wait(150)
        }
        throw new Error(`Missing campaign outcome: ${turns.join(", ")}\n${server.logs()}`)
      }
      await command(isolated ? "Verify the campaign goal in a separate worktree, including all artifacts." : "Verify the campaign goal")
      if (isolated) {
        const scopeForm = async (question: string) => (await api(`/${chat.id}/form`)).find(
          (form: { fields: Array<{ description?: string }> }) => form.fields[0]?.description?.includes(question),
        )
        await expect.poll(() => scopeForm(entryQuestion), { timeout: 12_000 }).toBeDefined()
        expect(turns).toEqual(["entry"])
        await expect(fs.stat(path.join(project, ".pdca"))).rejects.toMatchObject({ code: "ENOENT" })
        const entryForm = await scopeForm(entryQuestion)
        await api(`/${chat.id}/form/${entryForm.id}/reply`, { answer: { scope: entryAnswer } })

        await expect.poll(() => scopeForm("Which record applies?"), { timeout: 12_000 }).toBeDefined()
        const form = await scopeForm("Which record applies?")
        expect(turns).not.toContain("measure")
        expect(turns).not.toContain("campaign-act")
        await api(`/${chat.id}/form/${form.id}/reply`, {
          answer: { scope: "The charter is authoritative; the status field is stale." },
        })
      }
      const blocked = await outcome(1, true)
      if (isolated) {
        const forms = await api(`/${chat.id}/form`)
        expect(forms).toHaveLength(1)
        expect(forms[0].fields[0].description).toContain(preservationBlocked)
        expect(forms[0].fields[0].description).toContain(preservationVerification)
         await api(`/${chat.id}/form/${forms[0].id}/reply`, {
           answer: { approved: true },
         })
         const basisCommand = async () => {
           const inbox = await api(`/${chat.id}/inbox`) as Array<{ payload?: { text?: string } }>
           const notice = inbox.find((item) => item.payload?.text?.includes(missingBasis))?.payload?.text ?? ""
           return /--resume run_[a-z0-9_]+ --facts msg_[a-zA-Z0-9]+/u.exec(notice)?.[0]
         }
         await expect.poll(basisCommand, { timeout: 15_000 }).toBeDefined()
         expect(stepRecords.has(2)).toBe(false)
         await command(`${await basisCommand()}\nThe mapping is child.OwnerId to parent.Id.`)
         const nextForm = async () => (await api(`/${chat.id}/form`)).find(
          (form: { fields: Array<{ description?: string }> }) => form.fields[0]?.description?.includes(secondBlocked),
        )
        await expect.poll(nextForm, { timeout: 15_000 }).toBeDefined()
        expect(turns).not.toContain("recover-second")
        await api(`/${chat.id}/form/${(await nextForm()).id}/reply`, { answer: { approved: true } })
      } else {
        expect(turns).toEqual(["entry", "prepare", "auth-rejected"])
        await command(`--resume ${/run_[a-z0-9_]+/u.exec(blocked)![0]}`)
      }
       if (unresolvedDispatch) {
         await expect.poll(() => turns.at(-1), { timeout: 15_000 }).toBe("primary-dispatch-diagnosis").catch(async (error) => {
           throw new Error(`${error}\n${turns.join(", ")}\n${server.logs()}`)
         })
         const messages = await api(`/${chat.id}/message?type=user&limit=20`) as Array<{ text?: string }>
         expect(messages.filter(({ text }) => text?.includes("Soft Factory technical escalation"))).toHaveLength(1)
         expect(turns).toEqual([
           "entry", "prepare", "auth-rejected", "dispatch-conflict", "correct-plan-dispatch",
           "dispatch-still-conflicts", "primary-dispatch-diagnosis",
         ])
         expect(stepRecords.size).toBe(0)
         return
       }
       const done = await outcome(1)
      const runID = /run_[a-z0-9_]+/u.exec(done)![0]
      const step = "campaign:step:1"
      const executorPrompts = await api(`/${pdcaWorkerID(runID, "pdca-executor", step)}/message?type=user&limit=40`)
      expect(executorPrompts.some(({ text }: { text: string }) => text.includes("Carry out DO under the frozen contract."))).toBe(true)
      expect(executorPrompts.some(({ text }: { text: string }) => text.includes("Exact retrospective source:"))).toBe(true)
      const checkerPrompts = (messages: Array<{ type: string; text: string }>) =>
        messages.filter(({ type }) => type === "user").map(({ text }) => briefs.get(text))
      const stepChecks = await api(`/${pdcaWorkerID(runID, "pdca-check", step)}/message?limit=30`)
      expect(checkerPrompts(stepChecks).reverse()).toEqual([
        "check-measurement", "check-measurement-recheck",
        ...(isolated ? ["check-measurement-recovered"] : []), "step-retro",
      ])
       const plannerMessages = await api(`/${pdcaWorkerID(runID, "pdca-planner")}/message?limit=30`)
       if (!isolated) {
         expect(plannerMessages.some((message: { text?: string }) =>
           message.text?.includes("Correct the PLAN dispatch for the same unopened campaign step"))).toBe(true)
       }
        if (finalOutcome === "blocked") {
         expect(stepRecords.size).toBe(1)
       } else {
         const boundary = plannerMessages.find((message: { content?: Array<{ text?: string }> }) =>
           message.content?.some(({ text }) => text?.includes('"route":"final-check"')))
         const wholeChecks = await api(`/${pdcaWorkerID(runID, "pdca-check", `campaign:whole-goal:${boundary.id}`)}/message?limit=30`)
         expect(checkerPrompts(wholeChecks).reverse()).toEqual(["check-goal", "check-goal-recheck"])
       }
      if (isolated) {
        await expect(fs.stat(path.join(fixture.project, ".pdca"))).rejects.toMatchObject({ code: "ENOENT" })
        await expect(fs.stat(path.join(origin, ".pdca"))).rejects.toMatchObject({ code: "ENOENT" })
        expect(project).toBe(assignedWorkspace)
        expect(git("-C", origin, "branch", "--show-current")).toBe("")
        expect(git("-C", project, "branch", "--show-current")).toBe(`soft-factory/${runID}`)
        const scout = await api(`/${pdcaWorkerID(runID, "pdca-scout")}`)
        expect(scout.location.directory).toBe(assignedWorkspace)
        expect(git("worktree", "list", "--porcelain").split("\n").filter((line) => line.startsWith("worktree ")).sort())
          .toEqual([`worktree ${fixture.project}`, `worktree ${origin}`, `worktree ${project}`].sort())
      }
       expect(await fs.readFile(path.join(project, campaign), "utf8")).toContain(`Status: ${finalOutcome}`)
      expect(turns).toEqual([
        "entry", ...(isolated ? ["entry-scope-answer", "entry-worktree", "entry-scout", "entry-with-facts"] : []), "prepare", ...(isolated
           ? ["wrong-step-receipt", "wrong-reconciliation-receipt", "scope-conflict", "review-scope"]
           : ["auth-rejected", "dispatch-conflict", "correct-plan-dispatch"]),
         "open-step", ...(isolated ? ["do-echoed-plan"] : ["do-partial", "do-premature-stop"]),
         "measure", "check-measurement", "record-step-evidence-request",
        "observe-doc", "gather-step-evidence", "check-measurement-recheck",
        ...(isolated ? ["record-step-blocked", "recover-step", "check-measurement-recovered", "check-handoff-echo"] : []),
        "record-check", "step-retro", "step-act",
        ...(isolated ? [
          "discovery", "boundary-next", "second-dispatch-conflict", "second-dispatch-correction", "request-basis-probe",
          "observe-basis-probe", "basis-pending", "plan-with-observed-basis", "open-second", "do-second", "check-second", "record-second-blocked",
          "recover-second", "check-second-recovered", "record-second", "second-retro", "second-act",
        ] : []),
          "discovery",
          ...(boundaryCase === "direct" ? [] : ["boundary-facts", "boundary-scout"]),
          ...(boundaryCase === "observed" || boundaryCase === "unavailable" ? ["boundary-probe-request", "boundary-probe"] : []),
          ...(finalOutcome === "blocked" ? ["boundary-invalid", "boundary-repaired"] : [
           "boundary", "final-packet", "check-goal", "record-evidence-request", "gather-goal-evidence",
           "check-goal-recheck", "record-final",
         ]), "prepare-act", "campaign-retro", "campaign-act",
      ])
      const firstTurns = [...turns]
      await command(`--resume ${runID}`)
      await outcome(2)
      await command(reportCommand!)
      await expect.poll(async () => {
        const inbox = await api(`/${chat.id}/inbox`) as Array<{ payload?: { description?: string } }>
        return inbox.find((item) => item.payload?.description?.startsWith("Full response from pdca-executor"))?.payload?.description
      }).toContain("Full measurement details stay available.")
      expect(turns).toEqual(firstTurns)
    } finally {
      await server.stop()
      await new Promise<void>((resolve) => provider.close(() => resolve()))
      await fs.rm(fixture.directory, { recursive: true, force: true })
    }
  }, 90_000)

  it("starts the native PDCA planner from /soft-factory without invoking the parent or Flowgraph reports", async () => {
    const requests: ModelRequest[] = []
    const provider = createServer(async (request, response) => {
      try {
        const parsed = await body(request)
        requests.push(parsed)
         respond(parsed, response, "**Форма:** `collection`")
      } catch (error) {
        response.writeHead(500).end(String(error))
      }
    })
    const providerPort = await listen(provider)
    const { directory, project, home } = await onceProject(providerPort, "soft-factory-pdca-command-")
    const configPath = path.join(project, "opencode.jsonc")
    const config = JSON.parse(await fs.readFile(configPath, "utf8"))
    config.providers.local.models.parent = { ...config.providers.local.models.alpha, name: "Parent" }
    config.model = "local/parent"
    config.agents["pdca-planner"] = {
      description: "PDCA planner", mode: "subagent", model: "local/alpha",
      permissions: [{ action: "*", resource: "*", effect: "deny" }],
    }
    config.permissions = [
      { action: "skill", resource: "pdca", effect: "allow" },
      { action: "skill", resource: "pdca-collection", effect: "allow" },
      { action: "subagent", resource: "pdca-planner", effect: "allow" },
    ]
    await fs.writeFile(configPath, JSON.stringify(config))
    const skillDirectory = path.join(project, ".opencode/skills/pdca")
    await fs.mkdir(path.join(skillDirectory, "references"), { recursive: true })
    await fs.writeFile(path.join(skillDirectory, "SKILL.md"), "---\nname: pdca\ndescription: PDCA transport fixture\n---\nThe driver dispatches PLAN.\n")
    await fs.writeFile(path.join(skillDirectory, "references/plan.md"), "# PLAN\nReturn the plan.\n")
    const server = await serve(project, home)
    try {
      const api = async (endpoint: string, input?: unknown) => {
        const response = await fetch(`${server.baseURL}/api/session${endpoint}`, {
          ...(input === undefined ? {} : { method: "POST", body: JSON.stringify(input) }),
          headers: {
            authorization: server.authorization,
            "content-type": "application/json",
            "x-opencode-directory": project,
          },
        })
        const text = await response.text()
        if (!response.ok) throw new Error(`${response.status}: ${text}`)
        const data = text ? JSON.parse(text) : undefined
        return data?.data ?? data
      }
      await waitForSoftFactory(server.baseURL, server.authorization, project)
      const chat = await api("", { location: { directory: project }, model: { providerID: "local", id: "parent" } })
      const task = "1. Первая задача.\n2. Вторая задача."
      const eventType = "rpc.soft-factory.pdcaPlanFinished"
      const events = await fetch(`${server.baseURL}/api/event?types=${eventType}`, {
        headers: { authorization: server.authorization },
        signal: AbortSignal.timeout(18_000),
      })
      expect(events.ok).toBe(true)
      await api(`/${chat.id}/command`, { name: "soft-factory", text: task, delivery: "queue" })

      let child: { id: string; parentID: string; agent: string; outcome?: string } | undefined
      const deadline = Date.now() + 20_000
      while (Date.now() < deadline) {
        const children = await api(`?parentID=${chat.id}`)
        if (children.length === 1) child = await api(`/${children[0].id}`)
        if (child?.outcome === "succeeded") break
        await wait(200)
      }
      expect(child, server.logs()).toMatchObject({ parentID: chat.id, agent: "pdca-planner", outcome: "succeeded" })
      expect(child!.id).toMatch(/^ses_aut_softfactory_/u)
      const plannerRequests = requests.filter((request) => request.messages?.some((message) =>
        message.role === "user" && message.content?.includes("PDCA fresh entry")))
      expect(plannerRequests).toHaveLength(1)
      const brief = plannerRequests[0]!.messages!.find((message) => message.role === "user")!.content
      expect(brief).toContain(`plan_reference_path: ${path.join(skillDirectory, "references/plan.md")}\n`)
      expect(brief?.endsWith(task)).toBe(true)
      expect(plannerRequests[0]!.tools?.some((tool) => (tool.function?.name ?? tool.name) === "flowgraph_report") ?? false).toBe(false)
      const workerContext = await api(`/${child!.id}/context`) as Array<{ id: string; type: string }>
      const report = workerContext.find((message) => message.type === "assistant")
      expect(report).toBeDefined()
      const blocker = JSON.stringify('OpenCode did not resolve the full "pdca-collection" skill').slice(1, -1)
      let notices = ""
      for (let attempt = 0; attempt < 30; attempt++) {
        const [transcript, inbox] = await Promise.all([api(`/${chat.id}/context`), api(`/${chat.id}/inbox`)])
        notices = JSON.stringify({ transcript, inbox })
        if (notices.includes(blocker)) break
        await wait(100)
      }
      expect(notices).not.toContain("PLAN report:")
      expect(notices, server.logs()).toContain(blocker)
      expect(await api(`/${chat.id}`)).toMatchObject({ title: "1. Первая задача." })
      expect(await api(`?parentID=${chat.id}`)).toHaveLength(1)
      const reader = events.body!.pipeThrough(new TextDecoderStream()).getReader()
      try {
        let received = ""
        let firstEventEnd = -1
        while (firstEventEnd < 0) {
          const frame = await reader.read()
          if (frame.done) break
          received += frame.value
          const eventStart = received.indexOf(eventType)
          if (eventStart >= 0) firstEventEnd = received.indexOf("\n", eventStart)
        }
        const eventLine = received.split("\n").find((line) => line.startsWith("data:") &&
          line.includes(eventType))
        expect(eventLine, received).toBeDefined()
        expect(JSON.parse(eventLine!.slice(5))).toMatchObject({
          type: eventType,
          data: { sessionID: chat.id, workerID: child!.id, reportID: report!.id },
        })
      } finally {
        await reader.cancel()
      }
      expect(requests.some((request) => request.model === "parent")).toBe(false)

      const denied = await api("", {
        title: "No delegate", location: { directory: project },
        model: { providerID: "local", id: "parent" },
        permissions: [{ action: "subagent", resource: "pdca-planner", effect: "deny" }],
      })
      await api(`/${denied.id}/command`, { name: "soft-factory", text: task, delivery: "queue" })
      expect(await api(`?parentID=${denied.id}`)).toEqual([])
    } finally {
      await server.stop()
      await new Promise<void>((resolve) => provider.close(() => resolve()))
      await fs.rm(directory, { recursive: true, force: true })
    }
  }, 90_000)

  it.each(["accepted", "unrepresentable", "stopped"])("routes collection items through the PLAN barrier (%s)", async (scenario) => {
    const unrepresentable = scenario === "unrepresentable"
    const stopped = scenario === "stopped"
    const task = "1. Existing result\n\n2. Add a program"
    const cause = unrepresentable ? "goal-unmeasurable" : "already-established"
    const entryPlan = "**Form:** collection"
    const terminalPlan = `Terminal resolution.\nSOFT-FACTORY {"form":"cycle","overlay":"none","state":"terminal","cause":"${cause}"}`
    const readyPlan = 'Program contract.\nSOFT-FACTORY {"form":"cycle","overlay":"coder","state":"ready"}'
    const turns: string[] = []
    const checkBriefs = new Map<string, string>()
    const rows = [
      { state: "pending", plan: "pending", terminal: "execution", file: "-", rev: "-", group: "-" },
      { state: "pending", plan: "pending", terminal: "execution", file: "-", rev: "-", group: "-" },
    ]
    let project = ""
    let collection = ""
    let group = ""
    let collectionEnd = ""

    const ref = (file: string, text: string) => ({ path: file, sha256: createHash("sha256").update(text).digest("hex") })
    const write = async (file: string, text: string) => {
      await fs.mkdir(path.dirname(path.join(project, file)), { recursive: true })
      await fs.writeFile(path.join(project, file), text)
      return ref(file, text)
    }
    const pin = (root: string, prefix: string, text: string) => write(`${root}/${prefix}-${ref("", text).sha256}.md`, text)
    const record = () => write(collection, [
      "## Items",
      "| id | status | plan_state | terminal | status_path | plan_revision | group | attempts |",
      "| --- | --- | --- | --- | --- | --- | --- | --- |",
      ...rows.map((row, i) => `| t${i + 1} | ${row.state} | ${row.plan} | ${row.terminal} | ${row.file} | ${row.rev} | ${row.group} | 0 |`),
      "", "## Groups", "| id | order | status |", "| --- | --- | --- |",
      ...(group ? [`| g1 | t2 | ${group} |`] : []),
      "", collectionEnd,
    ].join("\n"))
    const packet = async (root: string, label: string) => {
      const fileRef = await pin(root, "check", label)
      checkBriefs.set(JSON.stringify(fileRef), label)
      return fileRef
    }
    const provider = createServer(async (request, response) => {
      try {
        const parsed = await body(request)
        const brief = parsed.messages?.filter((message) => message.role === "user").at(-1)?.content ?? ""
        const root = /^evidence_root: (.+)$/mu.exec(brief)?.[1] ?? ""
        const file = /^status_path: (.+)$/mu.exec(brief)?.[1] ?? ""
        const sources = [terminalPlan, readyPlan]
        const index = file.endsWith("-t1-1.md") ? 0 : 1
        const saved = ref("", sources[index]!)
        const planRef = ref(`${root}/report-${saved.sha256}.md`, sources[index]!)
        const saveCycle = (phase: string, state: string, outcome: string) => write(file, [
          "## Current state", `- phase: \`${phase}\` · record: \`${state}\` · outcome: \`${outcome}\``,
          "## Original task", "Task", "## PLAN record", JSON.stringify(planRef), "## Approval record",
        ].join("\n"))
        const reply = (turn: string, text: string | object) => {
          turns.push(turn)
           respond(parsed, response, typeof text === "string" ? text : `SOFT-FACTORY ${JSON.stringify(text)}`)
        }
        if (brief.includes("PDCA fresh entry;")) return reply("entry", entryPlan)
        if (brief.includes("Initialize the collection status only.")) {
          collection = /^collection status: (.+)$/mu.exec(brief)![1]!
          return reply("open", { record: await record(), entry: await pin(root, "report", entryPlan) })
        }
        if (brief.includes("COLLECTION TASK PLAN for t1.")) return reply("t1-plan", terminalPlan)
        if (brief.includes("COLLECTION TASK PLAN for t2.")) {
          expect(brief).toContain("Define observable acceptance criteria without prescribing implementation or verification")
          expect(brief).toContain(`collection_status_path: ${path.join(project, collection)}`)
          expect(brief).toContain(`"sha256":"${ref("", entryPlan).sha256}"`)
          return reply("t2-plan", unrepresentable ? readyPlan : { state: "needs-facts", question: "Locate the baseline." })
        }
        if (brief.includes("Read-only fact gather requested by pdca-planner")) {
          return reply("t2-scout", "The original baseline is unavailable in the current worktree.")
        }
        if (brief.includes("The exact read-only report with fact pointers")) {
          return reply("t2-pending", { state: "needs-facts", question: "Locate the baseline." })
        }
        if (brief.includes("The caller supplied the following evidence for your exact pending request.")) {
          expect(brief).toContain("Original baseline: archive tree.")
          return reply("t2-resolved", readyPlan)
        }
        if (brief.includes("Record only the original PLAN's terminal resolution")) {
          rows[0]!.file = file
          await saveCycle("ACT", "open", cause)
          return reply("t1-terminal", { plan: await pin(root, "report", terminalPlan), packet: await packet(root, "t1-retro") })
        }
        if (brief.includes("PLAN recording only.")) {
          expect(brief).toContain("Soft Factory adds no baseline or verification gate")
          rows[1]!.file = file
          await saveCycle("PLAN", "open", "pending")
          return reply("t2-record", {
            state: "ready",
            plan: await pin(root, "report", readyPlan),
          })
        }
        if (brief.includes("Exact retrospective source:")) {
          await saveCycle("ACT", "completed", index === 0 ? cause : stopped ? "incomplete" : "accepted")
          return reply(`t${index + 1}-act`, { state: "completed" })
        }
        if (brief.includes("Record t1 as incomplete")) {
          if (unrepresentable) return reply("t1-unprojectable", { state: "unprojectable" })
          Object.assign(rows[0]!, { state: "incomplete", terminal: cause, rev: "r1" })
          return reply("t1-project", { record: await record() })
        }
        if (brief.includes("Record t2 as pending")) {
          Object.assign(rows[1]!, { plan: "ready", rev: "r1" })
          return reply("t2-project", { record: await record() })
        }
        if (brief.includes("Read-only collection schedule facts for")) {
          return reply("schedule-facts", "Revision vector: entry r1, t1 r1, t2 r1. Pinned refs verified. Dependencies: none declared. Footprints: t1 read-only audit with reports in the assigned worktree and /tmp/opencode; t2 read-only snapshots and Git with reports only in the assigned worktree. Prerequisites resolved; no blocker.")
        }
        if (brief.includes("Collection clustering after the ALL PLAN barrier")) {
          expect(brief).toContain(`plan_reference_path: ${path.join(project, ".opencode/skills/pdca/references/plan.md")}\n`)
          expect(brief).toContain("Revision vector: entry r1, t1 r1, t2 r1.")
          expect(brief).toContain(`"sha256":"${ref("", readyPlan).sha256}"`)
          return reply("schedule", { groups: [["t2"]] })
        }
        if (brief.includes("Persist the completed ALL PLAN barrier")) {
          rows[1]!.group = "g1"
          group = "pending"
          return reply("schedule-record", { record: await record() })
        }
        if (brief.includes("Apply the persisted schedule:")) {
          rows[1]!.state = group = "in-progress"
          return reply("t2-start", { record: await record() })
        }
        if (brief.includes("Carry out DO under the frozen contract.")) {
          expect(brief).toContain("Load pdca-coder by exact skill ID")
          return reply("t2-do", stopped ? { outcome: "cannot-finish" } : { packet: await packet(root, "t2-check") })
        }
        if (brief.includes("Exact DO → ACT source:")) {
          return reply("t2-incomplete-do", { packet: await packet(root, "t2-retro") })
        }
        if (brief.includes("Original CHECK source:")) {
          return reply("t2-record-check", { verdict: "accepted", packet: await packet(root, "t2-retro") })
        }
        if (brief.includes("Project t2 as done")) {
          rows[1]!.state = group = "done"
          return reply("t2-done", { record: await record() })
        }
        if (brief.includes("Project execution failure of t2")) {
          rows[1]!.state = group = "incomplete"
          return reply("t2-incomplete", { record: await record() })
        }
        if (brief.includes("COLLECTION integration evidence.")) {
          expect(brief.includes("The sole group stopped.")).toBe(stopped)
          return reply("integration-evidence", { record: await record(), packet: await packet(root, "integration-check") })
        }
        if (brief.includes("Pin the independent integration CHECK")) {
          if (stopped && !turns.includes("integration-recheck")) {
            return reply("integration-request", {
              route: "regather", criteria: ["INT-1"], scout: true, record: await record(),
              check: await pin(root, "report", "Missing integration evidence for INT-1."),
            })
          }
          if (stopped && !turns.includes("integration-recovered")) {
            return reply("integration-blocked", {
              route: "blocked", reason: "Integration evidence is temporarily unavailable.", record: await record(),
            })
          }
          return reply("integration-record", { verdict: "accepted", record: await record(), packet: await packet(root, "integration-retro") })
        }
        if (brief.startsWith("Soft Factory recovery turn:")) {
          expect(brief).toContain("Existing integration evidence is available.")
          return reply("recover-integration", { packet: await packet(root, "integration-recovered") })
        }
        if (brief.includes("Exact pinned CHECK request:")) {
          return reply("observe-integration", "Integration observation.")
        }
        if (brief.includes("CHECK evidence re-gather only.")) {
          return reply("gather-integration-evidence", { packet: await packet(root, "integration-recheck") })
        }
        if (brief.includes("Finalize parent ACT.")) {
          collectionEnd = "- integrated-tree CHECK: `pass`\n- completeness: `partial`"
          return reply("collection-act", { record: await record() })
        }
        const check = checkBriefs.get(brief)
        if (stopped && check === "integration-check") return reply(check, "Missing integration evidence for INT-1.")
        if (check) return reply(check, "Accepted / retrospective complete.")
        throw new Error(`Unexpected request: ${brief}`)
      } catch (error) {
        response.writeHead(500).end(String(error))
      }
    })
    const fixture = await onceProject(await listen(provider), "soft-factory-collection-")
    project = fixture.project
    const configPath = path.join(project, "opencode.jsonc")
    const config = JSON.parse(await fs.readFile(configPath, "utf8"))
    const roles = ["pdca-planner", "pdca-executor", "pdca-check", ...(!unrepresentable ? ["pdca-scout"] : [])]
    const skills = ["pdca", "pdca-collection", "pdca-coder"]
    for (const role of roles) {
      config.agents[role] = {
        description: role, mode: "subagent", model: "local/alpha",
        permissions: [{ action: "*", resource: "*", effect: "deny" }],
      }
    }
    config.permissions = [
      ...skills.map((resource) => ({ action: "skill", resource, effect: "allow" })),
      ...roles.map((resource) => ({ action: "subagent", resource, effect: "allow" })),
    ]
    await fs.writeFile(configPath, JSON.stringify(config))
    for (const skill of skills) {
      const folder = path.join(project, ".opencode/skills", skill)
      await fs.mkdir(folder, { recursive: true })
      await fs.writeFile(path.join(folder, "SKILL.md"), `---\nname: ${skill}\ndescription: Fixture\n---\nTest the transport.\n`)
    }
    const server = await serve(project, fixture.home)
    try {
      const api = async (endpoint: string, input?: unknown) => {
        const response = await fetch(`${server.baseURL}/api/session${endpoint}`, {
          ...(input === undefined ? {} : { method: "POST", body: JSON.stringify(input) }),
          headers: { authorization: server.authorization, "content-type": "application/json", "x-opencode-directory": project },
        })
        const text = await response.text()
        if (!response.ok) throw new Error(`${response.status}: ${text}`)
        const result = text ? JSON.parse(text) : undefined
        return result?.data ?? result
      }
      await waitForSoftFactory(server.baseURL, server.authorization, project)
      const chat = await api("", { title: "Origin", location: { directory: project } })
      const command = (text: string) => api(`/${chat.id}/command`, { name: "soft-factory", text, delivery: "queue" })
      const expected = unrepresentable ? `cannot represent terminal=${cause}` : "Integration accepted; collection partial."
      let previousIntegrationBlocker: string | undefined
      const completion = async (count: number, expectedText = expected) => {
        for (let attempt = 0; attempt < 140; attempt++) {
          const inbox = await api(`/${chat.id}/inbox`)
          const messages = inbox.map((item: { payload?: { text?: string } }) => item.payload?.text ?? "")
          const matches = messages.filter((text: string) => text.includes(expectedText))
          if (matches.length === count) return matches.at(-1) as string
          const wrongBlocker = messages.find((text: string) => text.includes("Blocked:") &&
            text !== previousIntegrationBlocker && !text.includes(expectedText) &&
            !text.includes("the requested facts did not resolve the pending PLAN"))
          if (wrongBlocker) throw new Error(`${wrongBlocker}\n${turns.join(", ")}\n${server.logs()}`)
          await wait(150)
        }
        throw new Error(`Missing collection completion notice: ${turns.join(", ")}\n${server.logs()}`)
      }
      await command(task)
      if (!unrepresentable) {
        const pending = await completion(1, "the requested facts did not resolve the pending PLAN")
        const run = /run_[a-z0-9_]+/u.exec(pending)![0]
        const report = /\/(msg_[a-zA-Z0-9]+)/u.exec(pending)![1]
        expect(turns).not.toContain("schedule")
        await command(`--resume ${run} --facts ${report}\nOriginal baseline: archive tree.`)
      }
      if (stopped) {
        const blocked = await completion(1, "collection CHECK remains pending at")
        previousIntegrationBlocker = blocked
        const run = /run_[a-z0-9_]+/u.exec(blocked)![0]
        const report = /--check-evidence (msg_[a-zA-Z0-9]+)/u.exec(blocked)![1]
        await command(`--resume ${run} --check-evidence ${report}\nExisting integration evidence is available.`)
      }
      const done = await completion(1)
      expect(turns).toEqual([
        "entry", "open", "t1-plan", "t1-terminal", "t1-retro", "t1-act",
        unrepresentable ? "t1-unprojectable" : "t1-project", "t2-plan",
        ...(unrepresentable ? [] : ["t2-scout", "t2-pending", "t2-resolved"]),
        "t2-record", "t2-project",
        ...(unrepresentable ? [] : [
          "schedule-facts", "schedule", "schedule-record", "t2-start", "t2-do",
          ...(stopped ? ["t2-incomplete-do", "t2-retro", "t2-act", "t2-incomplete"] : [
            "t2-check", "t2-record-check", "t2-retro", "t2-act", "t2-done",
          ]),
          "integration-evidence", "integration-check",
          ...(stopped ? [
            "integration-request", "observe-integration", "gather-integration-evidence", "integration-recheck",
            "integration-blocked", "recover-integration", "integration-recovered",
          ] : []),
          "integration-record", "integration-retro", "collection-act",
        ]),
      ])
      const run = /run_[a-z0-9_]+/u.exec(done)![0]
      async function workers() {
        return (await api(`?parentID=${chat.id}&limit=100`)) as Array<{ id: string; agent: string; metadata?: { turn?: string } }>
      }
      const children = await workers()
      expect([...new Set(children.map(({ agent }) => agent))].sort()).toEqual([...roles].sort())
      const isolated = children.filter(({ agent }) => agent !== "pdca-planner")
      await Promise.all(isolated.map(async ({ id, agent, metadata }) => {
        expect(metadata?.turn).toBeTruthy()
        expect(id).toBe(pdcaWorkerID(run, agent as "pdca-executor" | "pdca-check" | "pdca-scout", metadata?.turn))
        expect(await api(`/${id}/message?type=user&limit=10`)).toHaveLength(1)
      }))
      expect(isolated.filter(({ agent }) => agent === "pdca-scout")).toHaveLength(stopped ? 3 : unrepresentable ? 0 : 2)
      const plannerSessions = children.filter(({ agent }) => agent === "pdca-planner")
      const plannerTurns = [
        [undefined, 1], ["collection:t1:plan", 1],
        ["collection:t2:plan", unrepresentable ? 1 : 3],
        ...(!unrepresentable ? [["collection:schedule:3", 1]] as const : []),
      ] as const
      expect(plannerSessions).toHaveLength(plannerTurns.length)
      await Promise.all(plannerTurns.map(async ([scope, prompts]) => {
        const id = pdcaWorkerID(run, "pdca-planner", scope)
        expect(plannerSessions.find((session) => session.id === id)?.metadata?.turn).toBe(scope)
        expect(await api(`/${id}/message?type=user&limit=10`)).toHaveLength(prompts)
      }))
      const checkerTurns = isolated.filter(({ agent }) => agent === "pdca-check").map(({ metadata }) => metadata?.turn)
      expect(checkerTurns).toContain("t1:retrospective")
      if (!unrepresentable) {
        expect(checkerTurns).toContain("t2:retrospective")
        expect(checkerTurns).toContain("collection:integration-check")
        expect(checkerTurns).toContain("collection:retrospective")
      }
      const firstTurns = [...turns]
      await command(`--resume ${run}`)
      await completion(2)
      expect(turns).toEqual(firstTurns)
      expect((await workers()).map(({ id }) => id).sort()).toEqual(children.map(({ id }) => id).sort())
    } finally {
      await server.stop()
      await new Promise<void>((resolve) => provider.close(() => resolve()))
      await fs.rm(fixture.directory, { recursive: true, force: true })
    }
  }, 90_000)
})
