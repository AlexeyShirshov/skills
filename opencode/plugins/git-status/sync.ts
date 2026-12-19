/**
 * Clickable ↑/↓ counters: turn the footer state into a concrete
 * `git push` / `git pull --ff-only` invocation, or a refusal.
 *
 * The footer only ever shows a counter that is > 0, so a plan is only
 * built for a real ahead/behind. Everything here is pure — the caller
 * runs `git` and reports through a toast — so the guards can be
 * exercised with plain fakes (`test/smoke.mjs`).
 */

export interface SyncState {
  branch: string
  detached: boolean
  upstream?: string
  ahead: number
  behind: number
  added: number
  deleted: number
  staged: number
  modified: number
  conflict: number
}

export type SyncPlan = { ok: true; args: string[]; command: string } | { ok: false; message: string }

export type SyncDirection = "push" | "pull"

/** Branch names a footer click must never push to, whatever the remote says. */
const PROTECTED_BRANCHES = ["main", "master"]

/** `origin/main` → `main`, `origin/feature/x` → `feature/x`, empty → undefined. */
export function parseOriginHead(text: string): string | undefined {
  const trimmed = text.trim()
  if (!trimmed) return undefined
  const slash = trimmed.indexOf("/")
  if (slash < 0) return trimmed
  return trimmed.slice(slash + 1) || undefined
}

function refuse(message: string): SyncPlan {
  return { ok: false, message }
}

export function pushPlan(state: SyncState, defaultBranch?: string): SyncPlan {
  if (!state.branch || state.detached) return refuse("Detached HEAD — nothing to push")

  const upstreamBranch = state.upstream ? parseOriginHead(state.upstream) : undefined
  const protectedBranch =
    PROTECTED_BRANCHES.includes(state.branch) ||
    state.branch === defaultBranch ||
    (upstreamBranch !== undefined &&
      (PROTECTED_BRANCHES.includes(upstreamBranch) || upstreamBranch === defaultBranch))
  if (protectedBranch) {
    return refuse(`Refusing to push ${state.branch} from the footer button`)
  }

  const args = state.upstream ? ["push"] : ["push", "-u", "origin", state.branch]
  return { ok: true, args, command: `git ${args.join(" ")}` }
}

export function pullPlan(state: SyncState): SyncPlan {
  if (!state.branch || state.detached) return refuse("Detached HEAD — nothing to pull")
  if (!state.upstream) return refuse("No upstream branch to pull from")

  // Only tracked changes block a pull; untracked files are left to git,
  // which refuses on its own if the merge would overwrite one.
  const tracked = state.added + state.deleted + state.staged + state.modified + state.conflict
  if (tracked > 0) return refuse("Uncommitted changes — commit or stash before pulling")

  return { ok: true, args: ["pull", "--ff-only"], command: "git pull --ff-only" }
}

/** True when git output shows a pre-push guard refused the push. */
export function hookBlocked(output: string): boolean {
  return output.includes("pre-push: BLOCKED")
}

/** First non-empty line of git output, capped for a one-line toast. */
export function firstLine(text: string): string {
  for (const line of text.split("\n")) {
    const trimmed = line.trim()
    if (trimmed) return trimmed.slice(0, 200)
  }
  return "no output from git"
}
