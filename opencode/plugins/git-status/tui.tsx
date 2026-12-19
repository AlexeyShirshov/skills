/** @jsxImportSource @opentui/solid */
import { execFile } from "node:child_process"
import { createSignal } from "solid-js"
import { RGBA } from "@opentui/core"
import { Plugin } from "@opencode/plugin/tui"
import { firstLine, hookBlocked, parseOriginHead, pullPlan, pushPlan, type SyncDirection } from "./sync.ts"

type GitState = {
  repo: boolean
  branch: string
  detached: boolean
  upstream?: string
  ahead: number
  behind: number
  added: number
  deleted: number
  staged: number
  modified: number
  untracked: number
  conflict: number
  stash: number
}

const idle: GitState = {
  repo: false,
  branch: "",
  detached: false,
  ahead: 0,
  behind: 0,
  added: 0,
  deleted: 0,
  staged: 0,
  modified: 0,
  untracked: 0,
  conflict: 0,
  stash: 0,
}

function parse(text: string): GitState {
  const state: GitState = { ...idle, repo: true }
  for (const line of text.split("\n")) {
    if (!line) continue

    if (line.startsWith("# branch.head ")) {
      const head = line.slice("# branch.head ".length).trim()
      state.detached = head === "(detached)"
      state.branch = state.detached ? "detached" : head
      continue
    }
    if (line.startsWith("# branch.oid ")) {
      const oid = line.slice("# branch.oid ".length).trim()
      if (oid === "(initial)") state.branch = state.branch || "initial"
      else if (state.detached) state.branch = oid.slice(0, 7)
      continue
    }
    if (line.startsWith("# branch.upstream ")) {
      state.upstream = line.slice("# branch.upstream ".length).trim()
      continue
    }
    if (line.startsWith("# branch.ab ")) {
      const match = line.match(/\+(\d+)\s+-(\d+)/)
      if (match) {
        state.ahead = Number(match[1])
        state.behind = Number(match[2])
      }
      continue
    }
    if (line.startsWith("#")) continue

    const kind = line[0]
    const xy = line.slice(2, 4)
    if (kind === "1") {
      if (xy[0] === "A") state.added++
      else if (xy[0] === "D") state.deleted++
      else if (xy[0] !== ".") state.staged++
      if (xy[1] !== ".") state.modified++
    } else if (kind === "2") {
      state.staged++
      if (xy[1] !== ".") state.modified++
    } else if (kind === "u") {
      state.conflict++
    } else if (kind === "?") {
      state.untracked++
    }
  }
  return state
}

function read(dir: string, done: (state: GitState) => void) {
  const options = {
    cwd: dir,
    timeout: 5000,
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
  }

  const finish = (state: GitState, stash: number) => {
    // No upstream: fall back to counting commits that exist on no remote at all.
    if (!state.repo || state.upstream) {
      done({ ...state, stash })
      return
    }
    execFile("git", ["remote"], options, (remoteError, remoteOut) => {
      if (remoteError || !String(remoteOut).trim()) {
        done({ ...state, stash })
        return
      }
      execFile("git", ["rev-list", "--count", "HEAD", "--not", "--remotes"], options, (countError, countOut) => {
        const ahead = countError ? state.ahead : Number(String(countOut).trim()) || 0
        done({ ...state, stash, ahead })
      })
    })
  }

  execFile(
    "git",
    ["status", "--porcelain=v2", "--branch", "--untracked-files=normal"],
    options,
    (error, stdout) => {
      const state = error ? { ...idle } : parse(String(stdout))
      execFile("git", ["stash", "list", "--format=%gd"], options, (stashError, stashOut) => {
        const stash = stashError ? 0 : String(stashOut).split("\n").filter(Boolean).length
        finish(state, stash)
      })
    },
  )
}

function runGit(
  dir: string,
  args: string[],
  extraEnv?: Record<string, string>,
): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    execFile(
      "git",
      args,
      {
        cwd: dir,
        timeout: 120000,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
        env: { ...process.env, ...extraEnv },
      },
      (error, stdout, stderr) => {
        resolve({ ok: !error, output: `${String(stderr ?? "")}${String(stdout ?? "")}` })
      },
    )
  })
}

/** Hand/default terminal cursor for the clickable counters; hosts without pointer shaping ignore it. */
function setPointer(renderer: Plugin.Context["renderer"], style: "pointer" | "default") {
  try {
    renderer.setMousePointer(style)
  } catch {
    // No pointer shaping on this host; the buttons still click.
  }
}

/** The remote's default branch (`origin/main` → `main`), if origin/HEAD is set. */
async function originDefaultBranch(dir: string): Promise<string | undefined> {
  const result = await runGit(dir, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"])
  return result.ok ? parseOriginHead(result.output) : undefined
}

function sessionDirectory(context: Plugin.Context, sessionID?: string) {
  const session = sessionID ? context.data.session.get(sessionID) : undefined
  return (
    session?.location?.directory ||
    context.location?.directory ||
    context.data.location.default()?.directory ||
    ""
  )
}

function pathInfo(context: Plugin.Context, sessionID?: string) {
  const dir = sessionDirectory(context, sessionID)
  if (!dir) return { parent: "", name: "" }
  const shown = context.ui.format.path(dir)
  const parts = shown.split("/")
  return { parent: parts.slice(0, -1).join("/"), name: parts.at(-1) ?? "" }
}

// Replaces the built-in `opencode.sidebar.footer` so path, branch and working-tree
// counters stay on one line, the way the V1 plugin rendered them. The ↑/↓ counters
// are buttons: a click pushes/pulls (see `sync.ts` for the guards).
function View(props: {
  context: Plugin.Context
  state: () => GitState
  sessionID?: string
  syncing: () => boolean
  onSync: (direction: SyncDirection, sessionID?: string) => void
}) {
  const theme = () => props.context.theme
  const s = () => props.state()
  const p = () => pathInfo(props.context, props.sessionID)
  const muted = () => theme().text.muted
  const base = () => theme().text.base
  const accent = () => theme().hue.accent[500]
  const info = () => theme().text.feedback.info.base
  const liftedInfo = () => {
    const [r, g, b, a] = info().toInts()
    const lift = (v: number) => Math.round(v + (255 - v) * 0.3)
    return RGBA.fromInts(lift(r), lift(g), lift(b), a)
  }
  const error = () => theme().text.feedback.error.base
  const success = () => theme().text.feedback.success.base
  const warning = () => theme().text.feedback.warning.base
  const clean = () =>
    s().added === 0 &&
    s().deleted === 0 &&
    s().staged === 0 &&
    s().modified === 0 &&
    s().untracked === 0 &&
    s().conflict === 0 &&
    s().ahead === 0 &&
    s().behind === 0

  const counter = (fg: () => string, text: string) => (
    <text flexShrink={0} wrapMode="none" style={{ fg: fg() }}>
      {text}
    </text>
  )
  // Hover affordance: brightened counter color (a cell attribute, visible through
  // multiplexers that drop the OSC 22 pointer shape) plus the pointer cursor where supported.
  const [hovered, setHovered] = createSignal<SyncDirection | null>(null)
  const syncButton = (direction: SyncDirection, count: number) => (
    <box
      flexShrink={0}
      onMouseDown={() => {
        setHovered(null)
        props.onSync(direction, props.sessionID)
      }}
      onMouseOver={() => {
        setHovered(direction)
        setPointer(props.context.renderer, "pointer")
      }}
      onMouseOut={() => {
        setHovered(null)
        setPointer(props.context.renderer, "default")
      }}
    >
      <text flexShrink={0} wrapMode="none">
        {hovered() === direction ? (
          <span style={{ fg: props.syncing() ? muted() : liftedInfo() }}>
            {direction === "push" ? ` ↑${count}` : ` ↓${count}`}
          </span>
        ) : (
          <span style={{ fg: props.syncing() ? muted() : info() }}>
            {direction === "push" ? ` ↑${count}` : ` ↓${count}`}
          </span>
        )}
      </text>
    </box>
  )

  return (
    <box flexDirection="row" flexWrap="wrap">
      <text flexShrink={1} minWidth={0} style={{ fg: muted() }}>
        {p().parent}/
      </text>
      <text flexShrink={1} minWidth={0} style={{ fg: base() }}>
        {p().name}
      </text>
      <text flexShrink={0} wrapMode="none" style={{ fg: muted() }}>
        {s().repo && s().branch ? ":" : ""}
      </text>
      <text flexShrink={1} minWidth={0} wrapMode="word" style={{ fg: accent() }}>
        {s().repo ? s().branch : ""}
      </text>
      {s().repo && s().ahead > 0 ? syncButton("push", s().ahead) : null}
      {s().repo && s().behind > 0 ? syncButton("pull", s().behind) : null}
      {s().repo && s().conflict > 0 ? counter(error, ` !${s().conflict}`) : null}
      {s().repo && s().deleted > 0 ? counter(error, ` -${s().deleted}`) : null}
      {s().repo && s().added > 0 ? counter(success, ` +${s().added}`) : null}
      {s().repo && s().staged > 0 ? counter(warning, ` ±${s().staged}`) : null}
      {s().repo && s().modified > 0 ? counter(warning, ` ~${s().modified}`) : null}
      {s().repo && s().untracked > 0 ? counter(muted, ` ?${s().untracked}`) : null}
      {s().repo && s().stash > 0 ? counter(muted, ` ⚑${s().stash}`) : null}
      {s().repo && clean() ? counter(success, " ✓") : null}
    </box>
  )
}

export default Plugin.define({
  id: "alexeyshirshov.git-status",
  setup(context) {
    if (context.options.enabled === false) return

    const configured = typeof context.options.interval === "number" ? context.options.interval : 0
    const interval = configured >= 500 ? configured : 2500

    const [state, setState] = createSignal<GitState>(idle)
    const [syncing, setSyncing] = createSignal(false)
    let pending = false

    const refresh = () => {
      if (pending) return
      const dir = context.location?.directory || context.data.location.default()?.directory || ""
      if (!dir) return
      pending = true
      read(dir, (next) => {
        pending = false
        setState(next)
      })
    }

    const toast = (title: string, message: string, variant: "success" | "error" | "warning") => {
      try {
        context.ui.toast.show({ title, message, variant })
      } catch {
        // A host without toasts still gets the push/pull; the refresh shows the result.
      }
    }

    const onSync = async (direction: SyncDirection, sessionID?: string) => {
      if (syncing()) return
      const dir =
        sessionDirectory(context, sessionID) ||
        context.location?.directory ||
        context.data.location.default()?.directory ||
        ""
      if (!dir) return

      const current = state()
      const plan =
        direction === "push"
          ? pushPlan(current, await originDefaultBranch(dir))
          : pullPlan(current)
      const label = direction === "push" ? "Git push" : "Git pull"
      if (!plan.ok) {
        toast(label, plan.message, "warning")
        return
      }

      setSyncing(true)
      try {
        let result = await runGit(dir, plan.args)
        if (direction === "push" && !result.ok && hookBlocked(result.output)) {
          // A repo pre-push guard refused this non-interactive push. Ask the
          // human; only an approval retries, with the guard's documented
          // single-push override. No hook, no prompt.
          let approved = false
          try {
            approved =
              (await context.ui.dialog.confirm({
                title: "Git push",
                message: `Pre-push hook blocked this push:\n${firstLine(result.output)}\nPush anyway?`,
                label: { confirm: "Push anyway", cancel: "Cancel" },
              })) === true
          } catch {
            approved = false
          }
          if (!approved) return
          result = await runGit(dir, plan.args, { GIT_ALLOW_PUSH: "1" })
        }
        if (result.ok) {
          const count = direction === "push" ? current.ahead : current.behind
          const commits = `${count} commit${count === 1 ? "" : "s"}`
          toast(
            label,
            direction === "push"
              ? `Pushed ${commits} from ${current.branch}`
              : `Pulled ${commits} into ${current.branch}`,
            "success",
          )
        } else {
          toast(label, firstLine(result.output), "error")
        }
      } finally {
        // The counter may vanish under the cursor once refreshed; don't leave a stuck hand.
        setPointer(context.renderer, "default")
        setSyncing(false)
        refresh()
      }
    }

    refresh()
    const timer = setInterval(refresh, interval)

    const offs: (() => void)[] = []
    for (const type of ["filesystem.changed", "git", "vcs.branch.updated", "session.idle", "worktree.resolved"] as const) {
      try {
        offs.push(context.data.on(type, refresh))
      } catch {
        // Event type unavailable on this host version; polling still covers it.
      }
    }

    context.ui.slot({
      replace: "sidebar.footer",
      render: (input) => (
        <View context={context} state={state} sessionID={input.sessionID} syncing={syncing} onSync={onSync} />
      ),
    })

    return () => {
      clearInterval(timer)
      for (const off of offs) off()
    }
  },
})
