import { mkdtemp, mkdir, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it, vi } from "vitest"
import { canonicalPdcaArtifact, pdcaPayload, registerPdcaArtifactHash } from "../../src/adapters/opencode/pdca-artifacts.js"
import type { OpenCodePluginContext } from "../../src/adapters/opencode/conversation.js"
import { sha256 } from "../../src/util/hash.js"

it("uses the canonical copy when a matching ACT packet was recorded under the attempt root", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "pdca-artifact-")))
  try {
    const text = "retrospective packet"
    const digest = sha256(text)
    const nested = `.pdca/task/rv1/attempts/n1/retrospective/check-${digest}.md`
    const canonical = `.pdca/task/rv1/check-${digest}.md`
    await mkdir(join(root, ".pdca/task/rv1/attempts/n1/retrospective"), { recursive: true })
    await writeFile(join(root, nested), text)
    await writeFile(join(root, canonical), text)

    await expect(canonicalPdcaArtifact(root, { path: nested, sha256: digest }, canonical))
      .resolves.toEqual({ path: canonical, sha256: digest })

    const missing = `.pdca/task/rv1/check-${"0".repeat(64)}.md`
    await expect(canonicalPdcaArtifact(root, { path: nested, sha256: digest }, missing))
      .resolves.toEqual({ path: nested, sha256: digest })

    await writeFile(join(root, canonical), "different bytes")
    await expect(canonicalPdcaArtifact(root, { path: nested, sha256: digest }, canonical))
      .resolves.toEqual({ path: nested, sha256: digest })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it("reads a transport receipt that the final report formatted as a list item", () => {
  const receipt = { record: { path: ".pdca/status/collection.md", sha256: "a".repeat(64) } }
  const line = `SOFT-FACTORY ${JSON.stringify(receipt)}`
  expect(pdcaPayload(`- ${line}`)).toEqual(receipt)
  expect(pdcaPayload(`* ${line}`)).toEqual(receipt)
  expect(pdcaPayload(`1. ${line}`)).toEqual(receipt)
  expect(pdcaPayload(`Report:\n- ${line}`)).toEqual(receipt)
  expect(pdcaPayload(`prefix ${line}`)).toBeUndefined()
})

it("hashes the executor's own artifact without shell access and rejects other runs", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "pdca-hash-")))
  const runID = "run_fixture"
  const workerID = `ses_aut_softfactory_${runID}_executor`
  const artifact = `.pdca/sf-${runID}/rv1/brief.md`
  type Editor = Parameters<Parameters<OpenCodePluginContext["tool"]["transform"]>[0]>[0]
  type Tool = Parameters<Editor["add"]>[0]
  const add = vi.fn<(tool: Tool) => void>()
  const assert = vi.fn()
  const ctx = {
    location: { directory: root, project: { id: "project" } },
    permission: { assert },
    tool: { transform: (register: (editor: Pick<Editor, "add">) => void) => register({ add }) },
    session: {
      hook: vi.fn(),
      get: async () => ({
        id: workerID, agent: "pdca-executor", projectID: "project", location: { directory: root },
        metadata: { source: "soft-factory", runID },
      }),
    },
  } as unknown as OpenCodePluginContext
  try {
    await mkdir(join(root, `.pdca/sf-${runID}/rv1`), { recursive: true })
    await writeFile(join(root, artifact), "complete brief\n")
    await registerPdcaArtifactHash(ctx)
    const tool = add.mock.calls[0]![0]
    const context = {
      agent: "pdca-executor", sessionID: workerID, messageID: "msg_fixture", id: "call_hash",
      signal: new AbortController().signal,
    } as Parameters<Tool["execute"]>[1]
    await expect(tool.execute({ path: ".pdca/sf-run_other/rv1/brief.md" }, context)).rejects.toThrow("current PDCA run")
    await expect(tool.execute({ path: `.pdca/sf-${runID}/../sf-run_other/rv1/brief.md` }, context))
      .rejects.toThrow("current PDCA run")
    expect(assert).not.toHaveBeenCalled()
    await expect(tool.execute({ path: artifact }, context)).resolves.toEqual({
      content: JSON.stringify({ path: artifact, sha256: sha256("complete brief\n") }),
    })
    expect(assert.mock.calls.map(([request]) => request.action)).toEqual(["softfactory_hash_pdca_file", "read"])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
