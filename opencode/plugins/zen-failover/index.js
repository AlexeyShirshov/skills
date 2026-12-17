// zen-failover — when a subscription provider's usage limit is hit, move the
// whole server off it: every agent and the default model that point at that
// provider switch to its pay-as-you-go fallback, the session that hit the
// limit is switched too, and the decision persists until the monthly reset.
//
// Rules (env ZEN_FAILOVER_RULES, "source=fallback;..."):
//   opencode-go=openai/gpt-6.2-sol#low    Go plan -> GPT-6.2 Sol (low)
//   openai=opencode/<id>                  ChatGPT Plus/Pro -> Console twin
// `<id>` keeps the model id (minus a `-fast` suffix).
//
// Trigger: two limit errors from the same source within five minutes, or one
// 402. A single transient 429 is retried without switching.
//
// Free models (zero cost per token, or an id ending in `-free`) are exempt:
// degrading a subscription never switches them, a limit they hit themselves
// never degrades the source, and a probe prefers a paid model. A free model
// does not consume the paid allowance, so it keeps working while the plan is
// exhausted.
//
// Their own cap is a separate state. A free pool can answer `429` with a long
// `retry-after` (a daily quota: 17 h was observed); the runtime honours up to
// 15 minutes per attempt, so waiting it out stalls a whole lane. Instead the
// plugin records that model as capped until the reset, moves the affected
// session and every agent bound to it onto the source's fallback, and retries
// at once. The source itself stays healthy: nothing is marked degraded, and
// when the cap expires the free binding comes back on its own.
//
// A provider-side 5xx ("Upstream request failed: Endpoint is unavailable.") is
// not a quota: the upstream behind the model is down. The runtime's retries
// only delay the lane until its allowance is spent, so two such failures within
// the same window move the model onto its fallback for a short window; after it
// the binding is tried again. A free model falls back by its source rule; a
// billed model only moves when it has its own override (ZEN_FAILOVER_MAP) —
// one unavailable model is not an exhausted plan, and the source stays healthy.
//
// Sources listed in ZEN_FAILOVER_QUOTA_ONLY (default: openai) must name an
// exhausted quota in the error text: a subscription answers a transient
// per-minute 429 with the same status, and switching the whole server off the
// plan for a week on a burst limit is exactly the false positive we had on
// 2026-10-20 (ChatGPT at 95%/79% remaining, Sol moved to Console).
//
// Once degraded, the plugin does not wait for the cooldown: every
// ZEN_FAILOVER_PROBE_MS (default 5 min, 0 disables) it asks the source
// directly — a throwaway session on the source model, one minimal generation —
// and restores the agents/sessions as soon as that probe succeeds. The cooldown
// in `resetAt` stays as a backstop.
//
// The host instantiates this plugin once per location, so one process can hold
// several copies. The probe is a real request to the plan (and, while the plan
// is out, a real rejection in its usage log): it fires once per interval per
// degraded source for the whole process, and the copies share the verdict.
//
// Env:
//   ZEN_FAILOVER_RULES         source=fallback rules (see above)
//   ZEN_FAILOVER_MAP           "src/model=dst/model,..." per-model override;
//                              it also wins for a capped free model (ember -> Go DeepSeek#max)
//                              and is what lets a billed model move on its own
//                              upstream outage (spark -> the free twin)
//   ZEN_FAILOVER_QUOTA_ONLY    sources where a bare 429 is not a limit (openai)
//   ZEN_FAILOVER_PROBE_MS      availability probe interval, 0 disables (300000)
//   ZEN_FAILOVER_PROBE_ON_START  "0" skips the probe at process start (on)
//   ZEN_FAILOVER_PROBE_START_WAIT_MS  max startup wait for that probe (5000)
//   ZEN_FAILOVER_RESET_<SRC>   cooldown, "7d" | "5h" | "month" (default 7d)
//   ZEN_FAILOVER_RESET_AT      ISO timestamp or epoch ms (tests; overrides all)
//   ZEN_FAILOVER_MIN_HITS      limit errors before switching  (2)
//   ZEN_FAILOVER_WINDOW_MS     window for those errors        (300000)
//   ZEN_FAILOVER_FREE_CAP_MIN_MS  smallest retry-after treated as a free-model
//                              cap rather than a burst hiccup    (60000)
//   ZEN_FAILOVER_FREE_CAP_MAX_MS  longest recorded free-model cap (86400000)
//   ZEN_FAILOVER_LOG           debug log path                (<tmpdir>/opencode/zen-failover.log)
//   ZEN_FAILOVER_DEBUG         "1" to log every retry event

import { appendFileSync, mkdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

const RULES_TEXT =
  process.env.ZEN_FAILOVER_RULES ??
  ["opencode-go=openai/gpt-6.2-sol#low", "openai=opencode/<id>"].join(";")
const RULES = parseRules(RULES_TEXT)
const MODEL_MAP = parseMap(
  process.env.ZEN_FAILOVER_MAP ??
    [
      // Both Ember routes try Go DeepSeek before leaving the Go plan.
      "opencode/muse-ember-1.1-free=opencode-go/deepseek-v4.1-flash#max",
      "opencode-go/muse-ember-1.1=opencode-go/deepseek-v4.1-flash#max",
      // Spark bills the Go plan, so an upstream outage must not degrade the
      // whole source: the orchestrator moves to the free twin for the window.
      "opencode-go/muse-spark-1.3-contributor=opencode-go/subq-savant-1.4-free",
    ].join(","),
)
const RESET_AT_ENV = process.env.ZEN_FAILOVER_RESET_AT
const LOG = process.env.ZEN_FAILOVER_LOG ?? join(tmpdir(), "opencode", "zen-failover.log")
try {
  mkdirSync(dirname(LOG), { recursive: true })
} catch {}
const DEBUG = process.env.ZEN_FAILOVER_DEBUG === "1"
const MIN_HITS = Number(process.env.ZEN_FAILOVER_MIN_HITS ?? 2)
const HIT_WINDOW = Number(process.env.ZEN_FAILOVER_WINDOW_MS ?? 5 * 60 * 1000)
const QUOTA_ONLY = new Set(
  String(process.env.ZEN_FAILOVER_QUOTA_ONLY ?? "openai")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean),
)
const QUOTA_TEXT =
  /usage.?limit|quota|insufficient|weekly limit|plan limit|subscription limit|exceeded your/i
const RATE_TEXT = /rate.?limit|limit reached|too many requests|budget|exceeded/i
const PROBE_MS = Number(process.env.ZEN_FAILOVER_PROBE_MS ?? 5 * 60 * 1000)
const PROBE_ON_START = process.env.ZEN_FAILOVER_PROBE_ON_START !== "0"
const PROBE_START_WAIT_MS = Number(process.env.ZEN_FAILOVER_PROBE_START_WAIT_MS ?? 5000)
// A free pool's own cap: the smallest `retry-after` that counts as a cap rather
// than a burst hiccup, and the longest a cap may keep a model off the free pool.
const FREE_CAP_MIN = Number(process.env.ZEN_FAILOVER_FREE_CAP_MIN_MS ?? 60 * 1000)
const FREE_CAP_MAX = Number(process.env.ZEN_FAILOVER_FREE_CAP_MAX_MS ?? 24 * 60 * 60 * 1000)
// A provider-side outage names no reset, so a free model moves to its fallback
// for this window and is tried on the free pool again afterwards. 0 disables.
const UPSTREAM_TTL = Number(process.env.ZEN_FAILOVER_UPSTREAM_TTL_MS ?? 5 * 60 * 1000)
const PROBE_PROMPT = "Reply with the single word OK."
const STORAGE_KEY = "zen-failover"
const STORAGE_VERSION = 3
const PROBE_LOOP_KEY = Symbol.for("opencode.zen-failover.probe-loop")
// How long a verdict is reused by the other copies. Strictly shorter than the
// interval: with `PROBE_MS` a tick that lands a few milliseconds before
// "interval elapsed" would reuse the verdict and the loop would silently probe
// every second interval (observed: 10 min gaps with a 5 min setting).
const PROBE_FRESH_MS = PROBE_MS * 0.9

let registrations = null
let applying = null
let restoreRegistration = null
let probeTimer = null
let probeInFlight = false
const recentHits = new Map()
const recentUpstream = new Map()
// Zero-cost models are exempt from failover: degrading a subscription must not
// take away a model that never touches its paid allowance.
let freeModels = new Set()

function log(line) {
  try {
    appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`)
  } catch {}
}

function debug(line) {
  if (DEBUG) log(line)
}

function unwrap(value) {
  return value && typeof value === "object" && "data" in value ? value.data : value
}

/** A price tier that bills nothing for input, output or cache. */
function zeroTier(tier) {
  return (
    Number(tier?.input) === 0 &&
    Number(tier?.output) === 0 &&
    Number(tier?.cache?.read ?? 0) === 0 &&
    Number(tier?.cache?.write ?? 0) === 0
  )
}

/**
 * A free model never consumes the source's paid allowance, so a degraded
 * subscription must leave it alone. The catalog is authoritative where it has
 * prices; the `-free` suffix keeps the rule working for providers whose models
 * carry no price metadata (custom/mock providers).
 */
function isFreeModel(providerID, ref) {
  const id = modelID(ref)
  if (!id) return false
  return /-free$/.test(id) || freeModels.has(`${providerID}/${id}`)
}

async function loadFreeModels(ctx) {
  try {
    const models = unwrap(await ctx.model.list()) ?? []
    const next = new Set()
    for (const model of models) {
      const cost = model?.cost ?? []
      const providerID = model?.providerID
      const id = model?.id ?? model?.modelID
      if (!providerID || !id) continue
      if (cost.length > 0 && cost.every(zeroTier)) next.add(`${providerID}/${id}`)
    }
    freeModels = next
  } catch (error) {
    // No catalog: the `-free` suffix rule still applies.
    debug(`free-model catalog unavailable: ${error?.message ?? error}`)
  }
}

function parseModel(text) {
  const raw = String(text ?? "").trim()
  const hash = raw.indexOf("#")
  const ref = hash >= 0 ? raw.slice(0, hash).trim() : raw
  const variant = hash >= 0 ? raw.slice(hash + 1).trim() : ""
  const slash = ref.indexOf("/")
  if (slash <= 0 || slash === ref.length - 1) throw new Error(`zen-failover: bad model "${text}"`)
  return { providerID: ref.slice(0, slash), id: ref.slice(slash + 1), ...(variant ? { variant } : {}) }
}

/** A model ref for a transform/switch call, keeping an explicit variant. */
function targetRef(ref) {
  return { providerID: ref.providerID, id: ref.id, ...(ref.variant ? { variant: ref.variant } : {}) }
}

/** `provider/model`, the key a model-level fallback is stored under. */
function modelKey(providerID, ref) {
  const id = modelID(ref)
  return providerID && id ? `${providerID}/${id}` : null
}

/**
 * The fallback a free model moves to while its own pool is capped or down. A
 * per-model override wins (`ZEN_FAILOVER_MAP`), otherwise the source rule's
 * target applies. An override may stay on the same provider (Ember -> the paid
 * Go DeepSeek model), so a capped free model does not always leave the
 * subscription. A billed model is only moved when an explicit override exists.
 */
function freeFallbackFor(source, ref) {
  const id = modelID(ref)
  if (!id) return null
  const hit = MODEL_MAP.get(`${source}/${id}`)
  if (hit) return targetRef(hit)
  const rule = RULES.get(source)
  if (!rule) return null
  const target = rule.fallback.id === "<id>" ? id : rule.fallback.id
  return { ...targetRef(rule.fallback), id: target }
}

/** The recorded fallback for this model, while its window lasts. */
function capFor(state, providerID, ref) {
  const key = modelKey(providerID, ref)
  if (!key) return null
  const entry = state.free?.[key]
  if (!entry || Date.now() >= entry.until) return null
  return entry.fallback ?? null
}

/**
 * A billed model is moved on its own only when the operator gave it a
 * per-model override: that is the one case where a model-level outage has a
 * sane target and must not take the whole subscription down.
 */
function hasModelOverride(source, ref) {
  const key = modelKey(source, ref)
  return Boolean(key && MODEL_MAP.has(key))
}

/** `retry-after-ms` / `retry-after` (seconds or HTTP date) from a header map. */
function retryAfterFromHeaders(headers) {
  if (!headers || typeof headers !== "object") return null
  const lower = {}
  for (const [name, value] of Object.entries(headers)) lower[name.toLowerCase()] = value
  const ms = Number(lower["retry-after-ms"])
  if (Number.isFinite(ms)) return Math.max(0, Math.ceil(ms))
  const raw = lower["retry-after"]
  if (raw === undefined || raw === null) return null
  const seconds = Number(raw)
  if (Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds * 1000))
  const at = Date.parse(String(raw))
  if (!Number.isNaN(at)) return Math.max(0, at - Date.now())
  return null
}

/**
 * The wait a provider asked for. The runtime exposes `retryAfterMs` only when
 * the HTTP response itself carried a `Retry-After` header; the opencode-go
 * gateway puts it inside the JSON error body instead (`headers.retry-after`),
 * so read that as a fallback or a daily cap looks like a burst hiccup.
 */
function retryAfterOf(error) {
  const direct = Number(error?.retryAfterMs)
  if (Number.isFinite(direct) && direct >= 0) return direct
  const raw = error?.response?.body
  if (typeof raw !== "string" || raw === "") return null
  try {
    const body = JSON.parse(raw)
    return retryAfterFromHeaders(body?.headers ?? body?.error?.headers)
  } catch {
    return null
  }
}

/** A provider that asked for at least a minute: a cap, not a burst hiccup. */
function capDuration(error) {
  const wait = retryAfterOf(error)
  if (wait === null || wait < FREE_CAP_MIN) return null
  return Math.min(wait, FREE_CAP_MAX)
}

function parseRules(text) {
  const rules = new Map()
  for (const pair of String(text ?? "").split(";")) {
    const [from, to] = pair.split("=").map((part) => part.trim())
    if (!from || !to) continue
    rules.set(from, { source: from, fallback: parseModel(to) })
  }
  return rules
}

function parseMap(text) {
  const map = new Map()
  for (const pair of String(text ?? "").split(",")) {
    const [from, to] = pair.split("=").map((part) => part.trim())
    if (!from || !to) continue
    const source = parseModel(from)
    map.set(`${source.providerID}/${source.id}`, parseModel(to))
  }
  return map
}

/** Model ref as it appears in agents/model defaults (id or modelID). */
function modelID(ref) {
  return ref?.id ?? ref?.modelID
}

/** `provider/model[#variant]` for logs. */
function modelLabel(ref) {
  const id = modelID(ref)
  return id ? `${ref.providerID}/${id}${ref.variant ? `#${ref.variant}` : ""}` : "-"
}

/** Map a source model ref to its fallback (an explicit target variant is kept). */
function fallbackFor(source, ref, useProviderFallback = false) {
  const id = modelID(ref)
  if (!id) return null
  if (isFreeModel(source, ref)) return null
  const hit = MODEL_MAP.get(`${source}/${id}`)
  if (hit && !useProviderFallback) return targetRef(hit)
  const rule = RULES.get(source)
  if (!rule) return null
  const target = rule.fallback.id === "<id>" ? id.replace(/-fast$/, "") : rule.fallback.id
  return { ...targetRef(rule.fallback), id: target }
}

/**
 * Where an agent or session bound to this model belongs right now: a recorded
 * model-level window (a free pool's cap or one model's outage) wins; otherwise
 * a free model stays put and a billed one follows a degraded source.
 */
function targetFor(state, degraded, source, ref) {
  if (!source) return null
  const local = capFor(state, source, ref)
  if (local) return local
  if (isFreeModel(source, ref)) return null
  if (!degraded.has(source)) return null
  return fallbackFor(source, ref)
}

/**
 * A provider-side 5xx (the inference gateway reports "Upstream request
 * failed"), as opposed to a limit the provider names. The session error keeps
 * the provider's status, and a gateway may only expose the internal type.
 */
function isUpstreamError(error) {
  if (!error) return false
  return error.type === "provider.internal" || Number(error.status) >= 500
}

/**
 * A quota-only source (a subscription plan) must spell out that the plan is
 * exhausted: its transient per-minute 429 carries the same status and a
 * "rate limit" wording. `402` stays an immediate signal for every source.
 */
function isLimitError(source, error) {
  if (!error) return false
  if (error.status === 402) return true
  const text = `${error.type ?? ""} ${error.code ?? ""} ${error.message ?? ""}`
  if (QUOTA_TEXT.test(text)) return true
  if (QUOTA_ONLY.has(source)) return false
  return error.status === 429 || RATE_TEXT.test(text)
}

/**
 * A single 429 can be a transient burst limit; only a sustained run from the
 * same source is treated as an exhausted plan. 402 switches immediately.
 */
function sustainedLimit(source, error) {
  if (error?.status === 402) return true
  const now = Date.now()
  const hits = (recentHits.get(source) ?? []).filter((at) => now - at < HIT_WINDOW)
  hits.push(now)
  recentHits.set(source, hits)
  return hits.length >= MIN_HITS
}

/**
 * A single 5xx can be a blip the runtime retries on its own; only a sustained
 * run of upstream failures from the same free model is an outage worth moving.
 */
function sustainedUpstream(key) {
  const now = Date.now()
  const hits = (recentUpstream.get(key) ?? []).filter((at) => now - at < HIT_WINDOW)
  hits.push(now)
  recentUpstream.set(key, hits)
  return hits.length >= MIN_HITS
}

/** Parse "month", "7d", "5h", "30m" (default: 7d, the weekly cap window). */
function parseReset(raw) {
  const text = String(raw ?? "").trim().toLowerCase()
  if (text === "month") {
    const now = new Date()
    return Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0)
  }
  const match = /^(\d+)([hdm])$/.exec(text)
  if (!match) return Date.now() + 7 * 24 * 60 * 60 * 1000
  const value = Number(match[1])
  const unit = match[2] === "h" ? 3600000 : match[2] === "m" ? 60000 : 86400000
  return Date.now() + value * unit
}

function nextResetAt(source) {
  if (RESET_AT_ENV) {
    const asNumber = Number(RESET_AT_ENV)
    const date = Number.isFinite(asNumber) ? new Date(asNumber) : new Date(RESET_AT_ENV)
    if (!Number.isNaN(date.getTime())) return date.getTime()
  }
  // Both sources have weekly sub-limits; a monthly cap simply re-degrades on
  // the next probe after a week instead of blocking the subscription all month.
  const key = `ZEN_FAILOVER_RESET_${String(source).toUpperCase().replace(/[^A-Z0-9]/g, "_")}`
  return parseReset(process.env[key] ?? "7d")
}

async function loadState(ctx) {
  const state = await ctx.storage.get(STORAGE_KEY)
  if (!state || !state.sources) {
    return { version: STORAGE_VERSION, sources: {}, free: {} }
  }
  if (state.version !== STORAGE_VERSION) {
    // v2 knew only degraded sources; model-level fallbacks are additive, so an
    // existing degraded state keeps working across the upgrade.
    if (state.version === 2) {
      return { ...state, version: STORAGE_VERSION, free: state.free ?? {} }
    }
    return { version: STORAGE_VERSION, sources: {}, free: {} }
  }
  // `free` keeps its historic name: it holds every model-level window, both a
  // free pool's cap and a billed model's upstream outage.
  if (!state.free) state.free = {}
  return state
}

async function saveState(ctx, state) {
  const empty =
    Object.keys(state.sources).length === 0 && Object.keys(state.free ?? {}).length === 0
  if (empty) {
    await ctx.storage.remove(STORAGE_KEY)
  } else {
    await ctx.storage.set(STORAGE_KEY, state)
  }
}

function track(map, session, source) {
  if (session?.model?.providerID === source && !map[session.id]) {
    const id = modelID(session.model)
    map[session.id] = { id, providerID: source, variant: session.model.variant }
  }
}

async function switchSession(ctx, sessionID, model, target) {
  if (!target) return
  try {
    await ctx.session.switchModel({ sessionID, model: target })
    log(`switchModel ${sessionID}: ${modelLabel(model)} -> ${modelLabel(target)}`)
  } catch (error) {
    debug(`switchModel ${sessionID} failed: ${error?.message ?? error}`)
  }
}

async function ensureDegraded(ctx, source, sessionID, model) {
  if (applying) return applying
  applying = (async () => {
    const state = await loadState(ctx)
    let entry = state.sources[source]
    if (!entry) {
      entry = { degradedAt: Date.now(), resetAt: nextResetAt(source), agents: {}, sessions: {} }
      const agents = unwrap(await ctx.agent.list()) ?? []
      for (const agent of agents) {
        if (agent?.model?.providerID === source && !isFreeModel(source, agent.model)) {
          entry.agents[agent.id] = {
            id: modelID(agent.model),
            providerID: source,
            variant: agent.model.variant,
          }
        }
      }
      state.sources[source] = entry
      await saveState(ctx, state)
      log(`limit hit: ${source} degraded`)
    }

    if (
      sessionID &&
      model?.providerID === source &&
      !isFreeModel(source, model) &&
      !entry.sessions[sessionID]
    ) {
      track(entry.sessions, { id: sessionID, model }, source)
      await saveState(ctx, state)
    }

    const original = entry.sessions[sessionID]
    const primary = original && MODEL_MAP.get(`${source}/${modelID(original)}`)
    if (
      primary?.providerID === source &&
      model?.providerID === source &&
      primary.id === modelID(model) &&
      !entry.providerFallbacks?.[sessionID]
    ) {
      // The same-provider override also hit the plan limit. Keep the original
      // binding for restoration, but don't send this session back to the override.
      entry.providerFallbacks ??= {}
      entry.providerFallbacks[sessionID] = true
      await saveState(ctx, state)
    }

    // Re-register on every limit hit: a transform registered during setup is
    // replaced when the location config loads, and only a live registration
    // affects the retry that is about to be scheduled.
    await registerTransforms(ctx)
    for (const [id, original] of Object.entries(entry.sessions)) {
      const target = fallbackFor(source, original, entry.providerFallbacks?.[id])
      if (!target) continue
      try {
        await ctx.session.switchModel({ sessionID: id, model: target })
        log(`switchModel ${id}: ${modelLabel(id === sessionID ? model : original)} -> ${modelLabel(target)}`)
      } catch (error) {
        debug(`switchModel ${id} failed: ${error?.message ?? error}`)
      }
    }
    log(
      `switched ${Object.keys(entry.agents).length} agent(s), ` +
        `${Object.keys(entry.sessions).length} session(s) off ${source}`,
    )
    await startProbes(ctx)
    return state
  })()
  try {
    return await applying
  } finally {
    applying = null
  }
}

/**
 * Record a temporary fallback for one model, so agents and sessions bound to
 * it move there. The source is not degraded: its paid allowance was never
 * touched, and when the window expires the original binding returns on its
 * own. An existing longer window is never shortened.
 */
async function recordModelFallback(ctx, source, model, until, reason) {
  const fallback = freeFallbackFor(source, model)
  const key = modelKey(source, model)
  if (!fallback || !key) return null
  const state = await loadState(ctx)
  const existing = state.free[key]
  if (existing && existing.until >= until && existing.fallback) return existing.fallback
  state.free[key] = { until, cappedAt: Date.now(), fallback, reason }
  await saveState(ctx, state)
  log(
    `model ${reason}: ${key} until ${new Date(until).toISOString()} -> ` +
      `${modelLabel(fallback)}`,
  )
  await registerTransforms(ctx)
  return fallback
}

/** A free model's own pool refused it until the provider's reset. */
async function ensureFreeCapped(ctx, source, model, error) {
  const duration = capDuration(error)
  if (duration === null) return null
  return recordModelFallback(ctx, source, model, Date.now() + duration, "capped")
}

/**
 * The upstream behind a model is unavailable. The provider names no reset, so
 * the binding returns after a short window instead of a quota reset.
 */
async function ensureModelUnavailable(ctx, source, model) {
  return recordModelFallback(
    ctx,
    source,
    model,
    Date.now() + UPSTREAM_TTL,
    "upstream unavailable",
  )
}

/**
 * Live model-level windows: a free pool's cap or one model's upstream outage.
 * Returned as `[key, entry]` pairs, the shape `state.free` is stored in.
 */
function liveWindows(state) {
  return Object.entries(state.free ?? {}).filter(
    ([, entry]) => entry.until > Date.now() && entry.fallback,
  )
}

async function registerTransforms(ctx) {
  await loadFreeModels(ctx)
  if (registrations) {
    try {
      await registrations.agentRegistration.dispose()
      await registrations.modelRegistration.dispose()
    } catch {}
    registrations = null
  }
  if (restoreRegistration) {
    try {
      await restoreRegistration.dispose()
    } catch {}
    restoreRegistration = null
  }

  const state = await loadState(ctx)
  const degraded = new Set(
    Object.keys(state.sources).filter((source) => RULES.has(source)),
  )
  const windows = liveWindows(state)
  if (degraded.size === 0 && windows.length === 0) {
    stopProbes()
    await ctx.agent.reload()
    await ctx.model.reload()
    return null
  }

  const agentRegistration = await ctx.agent.transform((editor) => {
    for (const agent of editor.list()) {
      const source = agent?.model?.providerID
      if (!source) continue
      const target = targetFor(state, degraded, source, agent.model)
      if (!target) continue
      editor.update(agent.id, (draft) => {
        draft.model = target
      })
    }
  })
  const modelRegistration = await ctx.model.transform((editor) => {
    const current = editor.default.get()
    const target = targetFor(state, degraded, current?.providerID, current)
    if (target) editor.default.set(target.providerID, target.id)
  })
  registrations = { agentRegistration, modelRegistration }
  await ctx.agent.reload()
  await ctx.model.reload()
  const scope = [...degraded]
  if (windows.length > 0) scope.push(`model fallbacks: ${windows.map(([key]) => key).join(",")}`)
  log(`transforms registered for ${scope.join("; ")}`)
  if (DEBUG) {
    try {
      const agents = unwrap(await ctx.agent.list()) ?? []
      debug(
        `agents now: ${agents
          .filter((agent) => agent.model)
          .map((agent) => `${agent.id}=${agent.model.providerID}/${modelID(agent.model)}`)
          .join(",")}`,
      )
      const fallback = unwrap(await ctx.model.default())
      debug(`default now: ${fallback?.providerID}/${modelID(fallback)}`)
    } catch (error) {
      debug(`introspection failed: ${error?.message ?? error}`)
    }
  }
  return registrations
}

async function restoreSource(ctx, source, state) {
  const entry = state.sources[source]
  if (!entry) return
  for (const [id, original] of Object.entries(entry.sessions ?? {})) {
    try {
      await ctx.session.switchModel({ sessionID: id, model: original })
    } catch {}
  }
  delete state.sources[source]
  await saveState(ctx, state)
  log(`limits reset: ${source} available again`)
}

/**
 * Ask the degraded source itself whether it is back: a throwaway session on
 * one of its original models, one minimal generation, then remove it. A success
 * means the plan can serve requests again, a limit error means "still out".
 */
async function probeModel(ctx, source, entry) {
  const recorded = [
    ...Object.values(entry.agents ?? {}),
    ...Object.values(entry.sessions ?? {}),
  ].filter((model) => model.providerID === source && !isFreeModel(source, model))
  let catalog
  try {
    catalog = unwrap(await ctx.model.list())
  } catch (error) {
    debug(`probe ${source}: model catalog unavailable (${error?.message ?? error})`)
    return recorded[0]
  }

  // Recorded bindings can outlive their models. Probe an available paid chat
  // model on the same source so a retired model cannot mask a recovered plan.
  const sourceModels = (catalog ?? []).filter((model) => model.providerID === source)
  // Startup can run the probe before this location's provider catalog is ready.
  if (sourceModels.length === 0) return recorded[0]
  const available = sourceModels.filter((model) =>
    (model.type === "chat" || model.type == null) &&
    model.enabled !== false &&
    !isFreeModel(source, model) &&
    !(model.cost?.length > 0 && model.cost.every(zeroTier)),
  )
  const availableIDs = new Set(available.map(modelID))
  return recorded.find((model) => availableIDs.has(modelID(model))) ?? available[0]
}

async function probeSource(ctx, source, entry) {
  const original = await probeModel(ctx, source, entry)
  if (!original) {
    debug(`probe ${source}: no available paid chat model`)
    return false
  }
  let sessionID
  try {
    const created = unwrap(
      await ctx.session.create({
        title: "zen-failover probe",
        model: { providerID: source, id: modelID(original) },
      }),
    )
    sessionID = created?.id
    if (!sessionID) return false
    const result = unwrap(await ctx.session.generate({ sessionID, prompt: PROBE_PROMPT }))
    return typeof result?.text === "string"
  } catch (error) {
    debug(
      `probe ${source}: still unavailable ` +
        `(status=${error?.status ?? "-"} message=${error?.message ?? error})`,
    )
    return false
  } finally {
    if (sessionID) {
      try {
        // V2 host API takes an input object: `remove({ sessionID })`. A bare id
        // removes nothing and leaves an empty probe session behind on every probe.
        await ctx.session.remove({ sessionID })
      } catch (error) {
        log(`probe ${source}: could not remove session ${sessionID} (${error?.message ?? error})`)
      }
    }
  }
}

/** State shared by every copy of the module loaded in this process. */
function probeLoop() {
  return (globalThis[PROBE_LOOP_KEY] ??= {
    key: "",
    at: 0,
    verdicts: null,
    inFlight: null,
  })
}

/** Identity of the degraded set: a new degrade invalidates a cached verdict. */
function degradedKey(state) {
  return Object.entries(state.sources)
    .filter(([source]) => RULES.has(source))
    .map(([source, entry]) => `${source}:${entry.degradedAt}`)
    .sort()
    .join(",")
}

/**
 * Ask every degraded source at most once per PROBE_MS for the whole process.
 * A copy that arrives while a sweep is running awaits it instead of starting
 * its own; a copy that arrives later reuses the fresh verdict. Each copy then
 * applies the verdict to its own location, so the switch stays whole-server
 * while the plan sees one probe per interval instead of one per location.
 */
async function probeVerdicts(ctx, state) {
  const loop = probeLoop()
  const key = degradedKey(state)
  if (loop.inFlight) {
    const verdicts = await loop.inFlight
    if (loop.key === key) return verdicts
  } else if (loop.verdicts && loop.key === key && Date.now() - loop.at < PROBE_FRESH_MS) {
    // A copy whose timer sits at another phase reuses this verdict instead of
    // asking the plan a second time in the same interval.
    return loop.verdicts
  }
  const sweep = (async () => {
    // Anchor the interval at the moment the plan was asked, not at the moment
    // its (possibly slow) answer arrived: otherwise the next tick looks
    // "fresh" and the cadence doubles.
    const startedAt = Date.now()
    const current = await loadState(ctx)
    const verdicts = {}
    for (const [source, entry] of Object.entries(current.sources)) {
      if (!RULES.has(source)) continue
      verdicts[source] = await probeSource(ctx, source, entry)
    }
    loop.key = degradedKey(current)
    loop.at = startedAt
    loop.verdicts = verdicts
    return verdicts
  })()
  loop.inFlight = sweep
  try {
    return await sweep
  } finally {
    if (loop.inFlight === sweep) loop.inFlight = null
  }
}

async function probeDegraded(ctx) {
  if (probeInFlight) return
  probeInFlight = true
  try {
    const state = await loadState(ctx)
    const verdicts = await probeVerdicts(ctx, state)
    const restored = []
    for (const [source, available] of Object.entries(verdicts)) {
      if (!available || !state.sources[source]) continue
      await restoreSource(ctx, source, state)
      log(`probe ${source}: available, restored`)
      restored.push(source)
    }
    if (restored.length > 0) {
      await registerTransforms(ctx)
      await startProbes(ctx)
    }
  } catch (error) {
    debug(`probe failed: ${error?.message ?? error}`)
  } finally {
    probeInFlight = false
  }
}

function stopProbes() {
  if (probeTimer) {
    clearInterval(probeTimer)
    probeTimer = null
  }
}

/**
 * One timer per copy (the host loads the plugin once per location), so every
 * location notices a restore; the network probe itself is shared across copies
 * by `probeVerdicts`.
 */
async function startProbes(ctx, { immediate = false } = {}) {
  stopProbes()
  if (PROBE_MS <= 0) return
  const state = await loadState(ctx)
  const degraded = Object.keys(state.sources).filter((source) => RULES.has(source))
  if (degraded.length === 0) return
  probeTimer = setInterval(() => {
    void probeDegraded(ctx)
  }, PROBE_MS)
  probeTimer.unref?.()
  if (immediate) await probeDegraded(ctx)
}

async function resetIfExpired(ctx) {
  const state = await loadState(ctx)
  let changed = false
  for (const [source, entry] of Object.entries(state.sources)) {
    if (Date.now() < entry.resetAt) continue
    await restoreSource(ctx, source, state)
    changed = true
  }
  for (const [key, entry] of Object.entries(state.free ?? {})) {
    if (Date.now() < entry.until) continue
    delete state.free[key]
    log(`model fallback lifted: ${key} (${entry.reason ?? "capped"})`)
    changed = true
  }
  if (changed) {
    await saveState(ctx, state)
    await registerTransforms(ctx)
  }
  return changed
}

export default {
  id: "zen-failover",
  async setup(ctx) {
    log(`loaded (rules: ${[...RULES.keys()].join(",")})`)
    debug(`ctx keys: ${Object.keys(ctx).join(",")}`)
    debug(`ctx.session keys: ${Object.keys(ctx.session ?? {}).join(",")}`)
    await loadFreeModels(ctx)
    await resetIfExpired(ctx)
    const state = await loadState(ctx)
    const resumed = Object.keys(state.sources)
    const resumedWindows = liveWindows(state)
    if (resumed.length > 0 || resumedWindows.length > 0) {
      await registerTransforms(ctx)
      if (resumed.length > 0) {
        log(
          `resumed degraded state: ${Object.entries(state.sources)
            .map(([source, entry]) => `${source} until ${new Date(entry.resetAt).toISOString()}`)
            .join(", ")}`,
        )
      }
      if (resumedWindows.length > 0) {
        log(`resumed model fallbacks: ${resumedWindows.map(([key]) => key).join(",")}`)
      }
      await startProbes(ctx)
      if (resumed.length > 0 && PROBE_ON_START) {
        // Start probing right away, but never stall startup on a slow provider:
        // the probe keeps running in the background and the timer retries it.
        await Promise.race([
          probeDegraded(ctx),
          new Promise((resolve) => setTimeout(resolve, PROBE_START_WAIT_MS).unref?.()),
        ])
      }
    }

    let refreshed = false
    const refreshOnce = async () => {
      if (refreshed) return
      refreshed = true
      const current = await loadState(ctx)
      if (Object.keys(current.sources).length > 0 || liveWindows(current).length > 0) {
        await registerTransforms(ctx)
        log("refreshed transforms after config load")
      }
    }

    const controller = new AbortController()
    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
          if (event?.type !== "agent.updated" && event?.type !== "model.updated" && event?.type !== "config.updated") {
            continue
          }
          await refreshOnce()
          controller.abort()
          break
        }
      } catch {}
    })()

    void ctx.session.hook("retry", async (event) => {
      const model = event?.model
      const source = model?.providerID
      debug(
        `retry event model=${source}/${model?.id} status=${event?.error?.status} ` +
          `attempt=${event?.attempt} type=${event?.error?.type} message=${event?.error?.message}`,
      )
      if (!source) return
      const hasSourceRule = RULES.has(source)
      const hasOverride = hasModelOverride(source, model)
      if (!hasSourceRule && !hasOverride) return
      const free = isFreeModel(source, model)
      const upstream = isUpstreamError(event.error)
      if (free || (upstream && hasOverride)) {
        // A model's own cap or dead upstream must not take the paid plan down
        // with it: the source's allowance is untouched. Waiting out the
        // provider's retry-after (the runtime honours up to 15 minutes per
        // attempt) would stall the whole lane, so move just this session to
        // the model's fallback and continue the turn immediately.
        try {
          if (upstream) {
            if (!(Number.isFinite(UPSTREAM_TTL) && UPSTREAM_TTL > 0)) {
              debug(`upstream error ${source}/${model?.id}: outage fallback disabled`)
              return
            }
            // The upstream behind the model is down. Retrying it spends the
            // runtime's whole allowance and still fails, so a sustained run of
            // 5xx marks a short outage and moves the session at once.
            const key = modelKey(source, model)
            if (!key || !sustainedUpstream(key)) {
              debug(
                `upstream error ${source}/${model?.id}: ` +
                  `below ${MIN_HITS}/${HIT_WINDOW}ms; retrying`,
              )
              return
            }
            recentUpstream.delete(key)
            const target = await ensureModelUnavailable(ctx, source, model)
            if (!target) {
              debug(`upstream error ${key}: no per-model fallback`)
              return
            }
            await switchSession(ctx, event.sessionID, model, target)
            if (event.attempt <= 10) event.decision = { retry: true, delay: 0 }
            return
          }
          const target = await ensureFreeCapped(ctx, source, model, event.error)
          if (!target) {
            debug(`limit hit ${source}/${model?.id}: free model, no cap signal; not degrading`)
            return
          }
          await switchSession(ctx, event.sessionID, model, target)
          if (event.attempt <= 5) event.decision = { retry: true, delay: 0 }
        } catch (error) {
          log(`model failover failed: ${error?.stack ?? error}`)
        }
        return
      }
      if (upstream) {
        // A billed model without an override has no sane model-level target,
        // and one dead model is not an exhausted plan: leave the source alone.
        debug(`upstream error ${source}/${model?.id}: no per-model override; not switching`)
        return
      }
      if (!hasSourceRule || !isLimitError(source, event.error)) return
      try {
        if (!sustainedLimit(source, event.error)) {
          debug(`limit hit ${source}: below ${MIN_HITS}/${HIT_WINDOW}ms; retrying before switching`)
          if (event.attempt <= 3) event.decision = { retry: true, delay: 0 }
          return
        }
        await ensureDegraded(ctx, source, event.sessionID, model)
        refreshed = true
        if (event.attempt <= 5) event.decision = { retry: true, delay: 0 }
      } catch (error) {
        log(`switch failed: ${error?.stack ?? error}`)
      }
    })

    void ctx.session.hook("context", async () => {
      try {
        if (await resetIfExpired(ctx)) return
        await refreshOnce()
      } catch (error) {
        log(`reset check failed: ${error?.message ?? error}`)
      }
    })

    return () => {
      controller.abort()
      stopProbes()
    }
  },
}
