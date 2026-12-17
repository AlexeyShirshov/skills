#!/usr/bin/env bash
# End-to-end test for the zen-failover plugin.
#
# Two mock subscription providers (Go on 18081, ChatGPT on 18083) answer HTTP
# 429, a mock "direct" provider (18082) streams a valid completion. Scenarios:
#   1. fresh Go limit  -> two 429s, then agents/session/default switch, retry lands
#                         on the fallback
#   2. new process     -> persisted state routes the first request to the fallback
#   3. continued ses   -> the switched session stays on the fallback
#   4. fresh ChatGPT   -> the openai-style rule switches to its own fallback
#   5. transient 429   -> a quota-only source is retried, not switched
#   6. plan is back    -> the startup probe restores the original bindings
#   9. free model      -> survives a degraded plan; its own cap or a sustained
#                         upstream 5xx moves it to the fallback for a window
#  9f. billed + MAP    -> a sustained 5xx on one model with a per-model override
#                         moves just that model, the source is not degraded
#  9g. persisted window -> a new process puts a new session on the override
#  9h. cap body-only   -> retry-after only inside the JSON error body counts
set -euo pipefail

ROOT=$(cd "$(dirname "$0")" && pwd)
TEST=/tmp/opencode/zen-failover-test
PLUGIN="${ZEN_FAILOVER_PLUGIN:-$(cd "$ROOT/.." && pwd)}"

pkill -f "zen-failover/mock.py" 2>/dev/null || true
fuser -k 18081/tcp 18082/tcp 18083/tcp 2>/dev/null || true
rm -rf "$TEST"
mkdir -p "$TEST/config/opencode" "$TEST/data" "$TEST/state" "$TEST/cache"
sed "s|__PLUGIN__|$PLUGIN|g" "$ROOT/config.template.jsonc" > "$TEST/config/opencode/opencode.jsonc"

MOCK_LOG="$TEST/mock.jsonl" MOCK_FLIP="$TEST/flip" python3 "$ROOT/mock.py" &
MOCK_PID=$!
trap 'kill "$MOCK_PID" 2>/dev/null || true' EXIT
sleep 0.6

run() {
  local prompt="$1"
  shift
  ( cd "$TEST" && env \
      -u OPENCODE_CONFIG -u OPENCODE_CONFIG_CONTENT -u OPENCODE -u OPENCODE_SESSION_ID \
      -u AI_AGENT -u OPENCODE_TERMINAL \
      XDG_CONFIG_HOME="$TEST/config" XDG_DATA_HOME="$TEST/data" \
      XDG_STATE_HOME="$TEST/state" XDG_CACHE_HOME="$TEST/cache" \
      ZEN_FAILOVER_RULES="${TEST_ZEN_FAILOVER_RULES:-mockgo=mockds/deepseek-flash;mockai=mockds/<id>}" \
      ZEN_FAILOVER_MAP="${ZEN_FAILOVER_MAP:-}" \
      ZEN_FAILOVER_QUOTA_ONLY="mockai" \
      ZEN_FAILOVER_PROBE_MS="${ZEN_FAILOVER_PROBE_MS:-600000}" \
      ZEN_FAILOVER_PROBE_ON_START="${ZEN_FAILOVER_PROBE_ON_START:-0}" \
      ZEN_FAILOVER_FREE_CAP_MIN_MS="${ZEN_FAILOVER_FREE_CAP_MIN_MS:-500}" \
      ZEN_FAILOVER_LOG="$TEST/plugin.log" \
      timeout 120 opencode run --standalone --auto --format json "$@" "$prompt" )
}

hits() { grep -c "\"port\": $1," "$TEST/mock.jsonl" 2>/dev/null || true; }
# Per-model hits: the small_model (titles) also goes to the fallback port, so a
# bare port count cannot prove that *Sol* moved.
hits_model() {
  grep "\"port\": $1," "$TEST/mock.jsonl" 2>/dev/null | grep -c "\"model\": \"$2\"" || true
}

# Probe sessions are throwaways: every one the plugin creates must be removed.
probe_sessions() {
  local db="$TEST/data/opencode/opencode.db" table
  if [ ! -f "$db" ] || ! command -v sqlite3 >/dev/null; then echo 0; return; fi
  table=$(sqlite3 -readonly "$db" "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('session_v2','session') ORDER BY name='session_v2' DESC LIMIT 1;" 2>/dev/null || true)
  if [ -z "$table" ]; then echo 0; return; fi
  sqlite3 -readonly "$db" "SELECT count(*) FROM $table WHERE title='zen-failover probe';" 2>/dev/null || echo 0
}

echo "== 1. fresh limit =="
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
run "t1: trigger the limit" > "$TEST/t1.out"
grep -q "switched " "$TEST/plugin.log" || { echo "FAIL: no switch"; exit 1; }
grep -q "switchModel " "$TEST/plugin.log" || { echo "FAIL: session not switched"; exit 1; }
[ "$(hits 18081)" -ge 1 ] || { echo "FAIL: no Go request"; exit 1; }
[ "$(hits 18082)" -ge 1 ] || { echo "FAIL: no fallback request"; exit 1; }
grep -q "OK-FALLBACK" "$TEST/t1.out" || { echo "FAIL: wrong answer"; exit 1; }
echo "   ok: Go 429 -> agents + session switched -> fallback answered"

echo "== 2. new process, degraded state =="
: > "$TEST/mock.jsonl"
run "t2: restart while degraded" > "$TEST/t2.out"
grep -q "resumed degraded state" "$TEST/plugin.log" || { echo "FAIL: state not resumed"; exit 1; }
[ "$(hits 18081)" -eq 0 ] || { echo "FAIL: hit Go after restart"; exit 1; }
[ "$(hits 18082)" -ge 1 ] || { echo "FAIL: no fallback request"; exit 1; }
echo "   ok: first request went straight to the fallback"

echo "== 3. continued session =="
: > "$TEST/mock.jsonl"
run "t3: continue the switched session" -c > "$TEST/t3.out"
[ "$(hits 18081)" -eq 0 ] || { echo "FAIL: continued session hit Go"; exit 1; }
[ "$(hits 18082)" -ge 1 ] || { echo "FAIL: no fallback request"; exit 1; }
echo "   ok: continued session stayed on the fallback"

echo "== 8. free model survives a degraded subscription =="
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
run "t8: free model while Go is degraded" --agent free-exec > "$TEST/t8.out"
[ "$(hits_model 18081 beam-free)" -ge 1 ] || { echo "FAIL: free model did not reach the subscription"; exit 1; }
[ "$(hits_model 18082 beam-free)" -eq 0 ] || { echo "FAIL: free model was switched off the subscription"; exit 1; }
grep -q "OK-FREE" "$TEST/t8.out" || { echo "FAIL: free model did not answer"; exit 1; }
if grep -q "switchModel .*beam-free" "$TEST/plugin.log"; then
  echo "FAIL: free model was switched by the transform"; exit 1
fi
echo "   ok: free model kept its binding while Go was degraded"

echo "== 9. free model capped -> its own fallback, source untouched =="
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
run "t9: freecap on the free model" --agent free-exec > "$TEST/t9.out"
grep -q "model capped: mockgo/beam-free" "$TEST/plugin.log" || { echo "FAIL: cap not recorded"; exit 1; }
grep -q "switchModel .*mockds/deepseek-flash" "$TEST/plugin.log" || { echo "FAIL: session not moved to the fallback"; exit 1; }
if grep -q "limit hit: mockgo degraded" "$TEST/plugin.log"; then
  echo "FAIL: a free model's cap degraded the paid source"; exit 1
fi
[ "$(hits_model 18082 deepseek-flash)" -ge 1 ] || { echo "FAIL: fallback did not serve the turn"; exit 1; }
grep -q "OK-FALLBACK" "$TEST/t9.out" || { echo "FAIL: capped turn did not finish on the fallback"; exit 1; }
echo "   ok: cap recorded, session served by the fallback, source not degraded"

sleep 3
echo "== 9b. the cap lifts on its own =="
: > "$TEST/mock.jsonl"
run "t9b: after the cap expired" --agent free-exec > "$TEST/t9b.out"
grep -q "model fallback lifted: mockgo/beam-free" "$TEST/plugin.log" || { echo "FAIL: fallback window not lifted"; exit 1; }
[ "$(hits_model 18081 beam-free)" -ge 1 ] || { echo "FAIL: free binding did not come back"; exit 1; }
grep -q "OK-FREE" "$TEST/t9b.out" || { echo "FAIL: free model did not answer after the cap"; exit 1; }
echo "   ok: free binding restored once the provider's reset passed"

echo "== 9c. per-model override wins for a capped free model =="
rm -rf "$TEST/data" "$TEST/state" "$TEST/cache"
mkdir -p "$TEST/data" "$TEST/state" "$TEST/cache"
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
ZEN_FAILOVER_MAP="mockgo/beam-free=mockds/sol#max" \
  run "t9c: freecap with a per-model override" --agent free-exec > "$TEST/t9c.out"
grep -q "model capped: mockgo/beam-free" "$TEST/plugin.log" || { echo "FAIL: cap not recorded"; exit 1; }
grep -q "switchModel .*mockds/sol#max" "$TEST/plugin.log" || { echo "FAIL: override target or variant not used"; exit 1; }
if grep -q "switchModel .*mockds/deepseek-flash" "$TEST/plugin.log"; then
  echo "FAIL: rule fallback used instead of the per-model override"; exit 1
fi
[ "$(hits_model 18082 sol)" -ge 1 ] || { echo "FAIL: override target did not serve the turn"; exit 1; }
grep -q "OK-FALLBACK" "$TEST/t9c.out" || { echo "FAIL: capped turn did not finish on the override target"; exit 1; }
echo "   ok: capped free model moved to its per-model override"

echo "== 9m. capped free model has an override but no provider rule =="
rm -rf "$TEST/data" "$TEST/state" "$TEST/cache"
mkdir -p "$TEST/data" "$TEST/state" "$TEST/cache"
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
TEST_ZEN_FAILOVER_RULES="mockai=mockds/<id>" \
  ZEN_FAILOVER_MAP="mockgo/beam-free=mockds/sol#max" \
  run "t9m: freecap with only a per-model override" --agent free-exec > "$TEST/t9m.out"
grep -q "switchModel .*mockds/sol#max" "$TEST/plugin.log" || { echo "FAIL: override did not switch"; exit 1; }
grep -q "OK-FALLBACK" "$TEST/t9m.out" || { echo "FAIL: fallback did not answer"; exit 1; }
echo "   ok: free model switched without a provider-wide rule"

echo "== 9h. cap retry-after only in the JSON body -> still recorded =="
rm -rf "$TEST/data" "$TEST/state" "$TEST/cache"
mkdir -p "$TEST/data" "$TEST/state" "$TEST/cache"
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
run "t9h: freecap-body on the free model" --agent free-exec > "$TEST/t9h.out"
grep -q "model capped: mockgo/beam-free" "$TEST/plugin.log" || {
  echo "FAIL: body retry-after was not parsed as a cap"; exit 1
}
grep -q "switchModel .*mockds/deepseek-flash" "$TEST/plugin.log" || {
  echo "FAIL: session not moved to the fallback"; exit 1
}
if grep -q "limit hit: mockgo degraded" "$TEST/plugin.log"; then
  echo "FAIL: a free model's cap degraded the paid source"; exit 1
fi
[ "$(hits_model 18082 deepseek-flash)" -ge 1 ] || { echo "FAIL: fallback did not serve the turn"; exit 1; }
grep -q "OK-FALLBACK" "$TEST/t9h.out" || { echo "FAIL: capped turn did not finish on the fallback"; exit 1; }
echo "   ok: retry-after from the JSON body recorded the cap and moved the session"

echo "== 9d. free model upstream unavailable -> its own fallback, source untouched =="
rm -rf "$TEST/data" "$TEST/state" "$TEST/cache"
mkdir -p "$TEST/data" "$TEST/state" "$TEST/cache"
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
run "t9d: upstream outage on the free model" --agent free-exec > "$TEST/t9d.out"
grep -q "model upstream unavailable: mockgo/beam-free" "$TEST/plugin.log" || { echo "FAIL: outage not recorded"; exit 1; }
grep -q "switchModel .*mockds/deepseek-flash" "$TEST/plugin.log" || { echo "FAIL: session not moved to the fallback"; exit 1; }
if grep -q "model capped: mockgo/beam-free" "$TEST/plugin.log"; then
  echo "FAIL: an upstream outage was recorded as a quota cap"; exit 1
fi
if grep -q "limit hit: mockgo degraded" "$TEST/plugin.log"; then
  echo "FAIL: an upstream outage degraded the paid source"; exit 1
fi
[ "$(hits_model 18081 beam-free)" -ge 2 ] || { echo "FAIL: the outage was not retried on the free model"; exit 1; }
[ "$(hits_model 18082 deepseek-flash)" -ge 1 ] || { echo "FAIL: fallback did not serve the turn"; exit 1; }
grep -q "OK-FALLBACK" "$TEST/t9d.out" || { echo "FAIL: outage turn did not finish on the fallback"; exit 1; }
echo "   ok: sustained 5xx moved the free model to its fallback, source untouched"

echo "== 9e. one upstream blip -> retried, not switched =="
rm -rf "$TEST/data" "$TEST/state" "$TEST/cache"
mkdir -p "$TEST/data" "$TEST/state" "$TEST/cache"
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
run "t9e: upstream-blip on the free model" --agent free-exec > "$TEST/t9e.out"
if grep -q "model upstream unavailable: mockgo/beam-free" "$TEST/plugin.log"; then
  echo "FAIL: a single blip recorded an outage"; exit 1
fi
if grep -q "switchModel .*beam-free" "$TEST/plugin.log"; then
  echo "FAIL: a single blip switched the free model"; exit 1
fi
[ "$(hits_model 18081 beam-free)" -ge 2 ] || { echo "FAIL: the blip was not retried"; exit 1; }
grep -q "OK-FREE" "$TEST/t9e.out" || { echo "FAIL: retried turn did not finish on the free model"; exit 1; }
echo "   ok: a single 5xx was retried without switching"

echo "== 9f. billed model with a per-model override -> only it moves =="
rm -rf "$TEST/data" "$TEST/state" "$TEST/cache"
mkdir -p "$TEST/data" "$TEST/state" "$TEST/cache"
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
ZEN_FAILOVER_MAP="mockgo/spark=mockds/sol#max" \
  run "t9f: upstream outage on the mapped billed model" --agent spark-exec > "$TEST/t9f.out"
grep -q "model upstream unavailable: mockgo/spark" "$TEST/plugin.log" || {
  echo "FAIL: outage not recorded for the billed model"; exit 1
}
grep -q "switchModel .*mockds/sol#max" "$TEST/plugin.log" || {
  echo "FAIL: session not moved to the per-model override"; exit 1
}
if grep -q "limit hit: mockgo degraded" "$TEST/plugin.log"; then
  echo "FAIL: one unavailable billed model degraded the whole source"; exit 1
fi
[ "$(hits_model 18081 spark)" -ge 2 ] || { echo "FAIL: the outage was not retried on the billed model"; exit 1; }
[ "$(hits_model 18082 sol)" -ge 1 ] || { echo "FAIL: override target did not serve the turn"; exit 1; }
grep -q "OK-FALLBACK" "$TEST/t9f.out" || { echo "FAIL: outage turn did not finish on the override target"; exit 1; }
echo "   ok: sustained 5xx moved only the mapped billed model, source untouched"

echo "== 9g. a new process keeps the billed model on its override =="
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
ZEN_FAILOVER_MAP="mockgo/spark=mockds/sol#max" \
  run "t9g: new session while the billed model is out" --agent spark-exec > "$TEST/t9g.out"
grep -q "model fallbacks: mockgo/spark" "$TEST/plugin.log" || {
  echo "FAIL: persisted model window not applied at startup"; exit 1
}
[ "$(hits_model 18081 spark)" -eq 0 ] || {
  echo "FAIL: the agent binding was not moved off the billed model"; exit 1
}
[ "$(hits_model 18082 sol)" -ge 1 ] || { echo "FAIL: override target did not serve the new session"; exit 1; }
grep -q "OK-FALLBACK" "$TEST/t9g.out" || { echo "FAIL: new session did not finish on the override target"; exit 1; }
echo "   ok: the persisted window moved the agent binding for new sessions"

echo "== 4. fresh ChatGPT-style limit =="
rm -rf "$TEST/data" "$TEST/state" "$TEST/cache"
mkdir -p "$TEST/data" "$TEST/state" "$TEST/cache"
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
run "t4: chatgpt quota" --model mockai/sol > "$TEST/t4.out"
grep -q "limit hit: mockai" "$TEST/plugin.log" || { echo "FAIL: mockai not degraded"; exit 1; }
grep -q "switchModel " "$TEST/plugin.log" || { echo "FAIL: chatgpt session not switched"; exit 1; }
[ "$(hits 18083)" -ge 1 ] || { echo "FAIL: no ChatGPT request"; exit 1; }
[ "$(hits_model 18082 sol)" -ge 1 ] || { echo "FAIL: no fallback request for Sol"; exit 1; }
[ "$(hits 18081)" -eq 0 ] || { echo "FAIL: Go hit during ChatGPT scenario"; exit 1; }
grep -q "OK-FALLBACK" "$TEST/t4.out" || { echo "FAIL: wrong answer"; exit 1; }
echo "   ok: ChatGPT 429 -> switched to its fallback, Go untouched"

echo "== 5. transient 429 on a quota-only source =="
rm -rf "$TEST/data" "$TEST/state" "$TEST/cache"
mkdir -p "$TEST/data" "$TEST/state" "$TEST/cache"
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
set +e
run "t5: transient rate limit" --model mockai/sol > "$TEST/t5.out" 2>&1
set -e
if grep -q "limit hit: mockai" "$TEST/plugin.log"; then
  echo "FAIL: transient 429 degraded a quota-only source"; exit 1
fi
[ "$(hits 18083)" -ge 1 ] || { echo "FAIL: no ChatGPT request"; exit 1; }
[ "$(hits_model 18082 sol)" -eq 0 ] || { echo "FAIL: fallback used on a transient 429"; exit 1; }
echo "   ok: transient 429 retried without switching"

echo "== 6. probe restores once the subscription is back =="
rm -rf "$TEST/data" "$TEST/state" "$TEST/cache"
mkdir -p "$TEST/data" "$TEST/state" "$TEST/cache"
rm -f "$TEST/flip"
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
run "t6a: exhaust chatgpt" --model mockai/sol > "$TEST/t6a.out"
grep -q "limit hit: mockai" "$TEST/plugin.log" || { echo "FAIL: mockai not degraded"; exit 1; }
touch "$TEST/flip"
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
ZEN_FAILOVER_PROBE_ON_START=1 run "t6b: restart while degraded" -c > "$TEST/t6b.out"
grep -q "probe mockai: available, restored" "$TEST/plugin.log" || {
  echo "FAIL: the startup probe did not restore mockai"; exit 1
}
left=$(probe_sessions)
[ "$left" -eq 0 ] || {
  echo "FAIL: the probe left $left throwaway session(s) behind"; exit 1
}
echo "   ok: probe session removed after the probe"
# The turn already in flight may still finish on the fallback; the next one must
# be served by the subscription again.
: > "$TEST/mock.jsonl"
run "t6c: next turn after the restore" -c > "$TEST/t6c.out"
[ "$(hits_model 18083 sol)" -ge 1 ] || { echo "FAIL: restored session never reached the subscription"; exit 1; }
[ "$(hits_model 18082 sol)" -eq 0 ] || { echo "FAIL: still routed to the fallback"; exit 1; }
grep -q "OK-PRIMARY" "$TEST/t6c.out" || { echo "FAIL: wrong answer after restore"; exit 1; }
echo "   ok: probe found the plan available and restored the bindings"

echo "== 7. probe deduplication and recovery from retired probe models =="
if command -v node >/dev/null; then
  ZEN_FAILOVER_PROBE_MS=600000 ZEN_FAILOVER_LOG="$TEST/plugin-dedupe.log" \
    node "$ROOT/dedupe.mjs" start
  ZEN_FAILOVER_PROBE_MS=200 ZEN_FAILOVER_LOG="$TEST/plugin-dedupe.log" \
    node "$ROOT/dedupe.mjs" ticks
  ZEN_FAILOVER_LOG="$TEST/plugin-dedupe.log" node "$ROOT/dedupe.mjs" recovery
else
  echo "   skip: node not installed"
fi

echo "== 10. same-provider override also hits the plan limit =="
rm -rf "$TEST/data" "$TEST/state" "$TEST/cache"
mkdir -p "$TEST/data" "$TEST/state" "$TEST/cache"
: > "$TEST/mock.jsonl"
: > "$TEST/plugin.log"
TEST_ZEN_FAILOVER_RULES="mockgo=mockds/sol#max" \
  ZEN_FAILOVER_MAP="mockgo/spark=mockgo/deepseek-v4.1-flash" \
  run "t10: try both Go models before the reserve" --model mockgo/spark > "$TEST/t10.out"
[ "$(hits_model 18081 spark)" -ge 1 ] || { echo "FAIL: did not try the original model"; exit 1; }
[ "$(hits_model 18081 deepseek-v4.1-flash)" -ge 1 ] || { echo "FAIL: did not try the same-provider override"; exit 1; }
[ "$(hits_model 18082 sol)" -ge 1 ] || { echo "FAIL: did not try the external reserve"; exit 1; }
grep -q "OK-FALLBACK" "$TEST/t10.out" || { echo "FAIL: external reserve did not answer"; exit 1; }
echo "   ok: original model -> same-provider override -> external reserve"

echo
echo "PASS: zen-failover end-to-end"
