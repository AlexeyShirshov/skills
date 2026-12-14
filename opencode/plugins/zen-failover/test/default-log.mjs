#!/usr/bin/env node
// Log-path test.
//
// Without ZEN_FAILOVER_LOG the plugin must log to
// <tmpdir>/opencode/zen-failover.log, creating the directory if needed
// (a hard-coded "/tmp/..." resolves to C:\tmp\... on Windows and loses
// every entry when that directory does not exist). With ZEN_FAILOVER_LOG
// set, that path wins instead — also creating its directory.
//
//   node test/default-log.mjs
//
// The fake temp dir is installed before the plugin is imported — LOG is
// computed at module load — via TMPDIR (POSIX) and TEMP/TMP (Windows),
// which is what node:os tmpdir() consults. Run standalone: importing the
// plugin first would pin LOG to the real temp dir.

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const HERE = dirname(fileURLToPath(import.meta.url))
const PLUGIN = process.env.ZEN_FAILOVER_TEST_PLUGIN ?? join(HERE, "..", "index.js")

function fail(message) {
  console.error(`FAIL: ${message}`)
  process.exit(1)
}

function makeCtx() {
  const storageMap = new Map()
  return {
    storage: {
      async get(key) {
        return storageMap.get(key)
      },
      async set(key, value) {
        storageMap.set(key, value)
      },
      async remove(key) {
        storageMap.delete(key)
      },
    },
    session: {
      async create() {
        return { id: "ses_default_log" }
      },
      async generate() {
        return { text: "OK" }
      },
      async remove() {},
      async switchModel() {},
      async hook() {
        return () => {}
      },
    },
    agent: {
      async list() {
        return []
      },
      async reload() {},
      async transform(editor) {
        editor({ list: () => [], update() {} })
        return { dispose() {} }
      },
    },
    model: {
      async list() {
        return []
      },
      async transform(editor) {
        editor({ default: { get: () => undefined, set() {} } })
        return { dispose() {} }
      },
      async reload() {},
      async default() {
        return undefined
      },
    },
    event: {
      async *subscribe({ signal }) {
        await new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }))
      },
    },
  }
}

const fakeTemp = mkdtempSync(join(tmpdir(), "zen-failover-default-log-"))
const expected = join(fakeTemp, "opencode", "zen-failover.log")
const override = join(fakeTemp, "custom", "nested", "override.log")

const cleanups = []
try {
  delete process.env.ZEN_FAILOVER_LOG
  process.env.TMPDIR = fakeTemp
  process.env.TEMP = fakeTemp
  process.env.TMP = fakeTemp

  if (tmpdir() !== fakeTemp) {
    fail(`tmpdir() is ${tmpdir()}, expected the fake temp dir ${fakeTemp}`)
  }

  const plugin = (await import(pathToFileURL(PLUGIN).href)).default
  cleanups.push(await plugin.setup(makeCtx()))

  if (!existsSync(expected)) {
    fail(`default log ${expected} was not created (tmpdir()=${tmpdir()})`)
  }
  const content = readFileSync(expected, "utf8")
  if (!content.includes("loaded (rules:")) {
    fail(`default log ${expected} has unexpected content: ${JSON.stringify(content)}`)
  }
  console.log(`   ok: default log created at ${expected}`)

  // A separate module instance (cache-busting query, like the host's
  // per-location loads) re-reads the env, so the override takes effect.
  process.env.ZEN_FAILOVER_LOG = override
  const overridePlugin = (await import(`${pathToFileURL(PLUGIN).href}?override=1`)).default
  cleanups.push(await overridePlugin.setup(makeCtx()))

  if (!existsSync(override)) {
    fail(`ZEN_FAILOVER_LOG override ${override} was not created`)
  }
  const overrideContent = readFileSync(override, "utf8")
  if (!overrideContent.includes("loaded (rules:")) {
    fail(`override log ${override} has unexpected content: ${JSON.stringify(overrideContent)}`)
  }
  console.log(`   ok: ZEN_FAILOVER_LOG override created at ${override}`)
} finally {
  cleanups.forEach((cleanup) => cleanup?.())
  rmSync(fakeTemp, { recursive: true, force: true })
}
