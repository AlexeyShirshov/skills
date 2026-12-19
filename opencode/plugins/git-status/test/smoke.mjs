// Smoke test for the clickable ↑/↓ guards: what a footer click may run.
//
//   npm test         (node --experimental-strip-types test/smoke.mjs)
//   bun test/smoke.mjs

import { firstLine, hookBlocked, parseOriginHead, pullPlan, pushPlan } from "../sync.ts"

let failures = 0

function check(name, condition, extra = "") {
  if (condition) {
    console.log(`  ok   ${name}`)
  } else {
    failures += 1
    console.log(`  FAIL ${name}${extra ? ` — ${extra}` : ""}`)
  }
}

const base = {
  branch: "feature/x",
  detached: false,
  upstream: "origin/feature/x",
  ahead: 2,
  behind: 1,
  added: 0,
  deleted: 0,
  staged: 0,
  modified: 0,
  conflict: 0,
}

console.log("push")
check("tracks upstream: plain git push", JSON.stringify(pushPlan(base).args) === '["push"]')
check(
  "no upstream: push -u origin <branch>",
  JSON.stringify(pushPlan({ ...base, upstream: undefined }).args) === '["push","-u","origin","feature/x"]',
)
check("command renders the argv", pushPlan(base).command === "git push")
check("refuses main", pushPlan({ ...base, branch: "main" }).ok === false)
check("refuses master", pushPlan({ ...base, branch: "master" }).ok === false)
check(
  "refuses the remote default branch under a feature name",
  pushPlan({ ...base, branch: "trunk" }, "trunk").ok === false,
)
check(
  "refuses when the upstream itself is protected",
  pushPlan({ ...base, upstream: "origin/main" }).ok === false,
)
check("refuses detached HEAD", pushPlan({ ...base, detached: true }).ok === false)
check("refuses an empty branch", pushPlan({ ...base, branch: "" }).ok === false)
check(
  "nested upstream branch is not protected",
  pushPlan({ ...base, upstream: "origin/feature/main-x" }).ok === true,
)

console.log("pull")
check("clean tree: pull --ff-only", JSON.stringify(pullPlan(base).args) === '["pull","--ff-only"]')
check("command renders the argv", pullPlan(base).command === "git pull --ff-only")
check("untracked-only tree still pulls", pullPlan(base).ok === true)
for (const key of ["added", "deleted", "staged", "modified", "conflict"]) {
  check(`refuses with ${key} changes`, pullPlan({ ...base, [key]: 1 }).ok === false)
}
check("refuses without upstream", pullPlan({ ...base, upstream: undefined }).ok === false)
check("refuses detached HEAD", pullPlan({ ...base, detached: true }).ok === false)

console.log("helpers")
check("origin/main → main", parseOriginHead("origin/main\n") === "main")
check("nested heads keep the tail", parseOriginHead("origin/feature/x") === "feature/x")
check("bare name passes through", parseOriginHead("main") === "main")
check("empty head is undefined", parseOriginHead("  \n") === undefined)
check("firstLine skips blanks", firstLine("\n  boom  \nsecond") === "boom")
check("firstLine falls back", firstLine("\n\n") === "no output from git")
check(
  "hookBlocked detects the guard",
  hookBlocked("pre-push: BLOCKED — non-interactive push (agent/cycle context).") === true,
)
check("hookBlocked ignores other failures", hookBlocked("remote: Permission denied") === false)
check("hookBlocked on empty output", hookBlocked("") === false)

if (failures > 0) {
  console.log(`\n${failures} failure(s)`)
  process.exit(1)
}
console.log("\nall checks passed")
