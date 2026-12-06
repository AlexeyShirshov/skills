import { lstat, readFile, realpath } from "node:fs/promises"
import { relative, resolve, sep } from "node:path"
import { z } from "zod"
import { sha256 } from "../../util/hash.js"

export const Ref = z.object({ path: z.string(), sha256: z.string().regex(/^[a-f0-9]{64}$/u) }).strict()
export type Ref = z.infer<typeof Ref>

export function requirePdcaRef(ref: Ref, expected: string): void {
  if (ref.path !== expected) throw new Error(`expected a PDCA artifact at ${expected}`)
}

export function pdcaPayload(text: string): unknown {
  const line = text.trimEnd().split("\n").at(-1)
  // A role may format its final receipt as a Markdown list item. The receipt
  // itself is unchanged; accept the standard list markers before it.
  const match = /^(?:(?:[-*+]|\d+[.)])[ \t]+)?SOFT-FACTORY (\{.+\})$/u.exec(line ?? "")
  if (!match) return
  try {
    return JSON.parse(match[1]!)
  } catch {
    throw new Error("the role returned a malformed JSON transport receipt")
  }
}

export function receipt<T>(text: string, schema: z.ZodType<T>): T {
  const payload = pdcaPayload(text)
  if (payload === undefined) throw new Error("the role did not return its required transport receipt")
  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    throw new Error(`the role returned an unsupported transport receipt: ${z.prettifyError(parsed.error)}`)
  }
  return parsed.data
}

export async function readPdcaArtifact(root: string, name: string): Promise<Buffer> {
  const path = resolve(root, name)
  const scope = relative(root, path)
  if (!scope.startsWith(`.pdca${sep}`)) throw new Error(`not a workspace PDCA artifact: ${name}`)
  const info = await lstat(path)
  if (!info.isFile() || info.size > 2 * 1024 * 1024 || await realpath(path) !== path) {
    throw new Error(`cannot verify regular PDCA artifact: ${name}`)
  }
  return readFile(path)
}

export async function verifyPdcaArtifact(root: string, ref: Ref, expected: string): Promise<Buffer> {
  requirePdcaRef(ref, expected)
  const bytes = await readPdcaArtifact(root, expected)
  if (sha256(bytes) !== ref.sha256) throw new Error(`PDCA artifact does not match its receipt: ${expected}`)
  return bytes
}

export async function canonicalPdcaArtifact(root: string, ref: Ref, expected: string): Promise<Ref> {
  if (ref.path === expected) return ref
  const bytes = await readPdcaArtifact(root, expected).catch(() => undefined)
  if (bytes === undefined || sha256(bytes) !== ref.sha256) return ref
  return { ...ref, path: expected }
}

export async function requirePdcaDirectories(root: string, paths: string[]): Promise<void> {
  for (const directory of [".pdca", ".pdca/status", ...paths]) {
    const path = resolve(root, directory)
    const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error
    })
    if (info && (!info.isDirectory() || await realpath(path) !== path)) {
      throw new Error(`PDCA directory is not a regular workspace directory: ${directory}`)
    }
  }
}
