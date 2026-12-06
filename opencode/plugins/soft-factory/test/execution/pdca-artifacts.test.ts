import { mkdtemp, mkdir, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it } from "vitest"
import { canonicalPdcaArtifact, pdcaPayload } from "../../src/adapters/opencode/pdca-artifacts.js"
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
