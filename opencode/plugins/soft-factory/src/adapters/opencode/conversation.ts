import type { Plugin } from "@opencode/plugin"

export type OpenCodePluginContext = Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0]
export type NativeSession = Awaited<ReturnType<OpenCodePluginContext["session"]["get"]>>

export async function requireConversation(ctx: OpenCodePluginContext, sessionID: NativeSession["id"]) {
  // This OpenCode release keeps automation child completion from waking the parent.
  if (ctx.app.version !== "2.4.2") {
    throw new Error(`Soft Factory requires OpenCode 2.4.2 (found ${ctx.app.version})`)
  }
  const session = await ctx.session.get({ sessionID })
  if (session.parentID || session.projectID !== ctx.location.project.id ||
      session.location.directory !== ctx.location.directory ||
      ("workspaceID" in session.location ? session.location.workspaceID : undefined) !== ctx.location.workspaceID) {
    throw new Error("the initiating chat must be a top-level session at this location")
  }
  return session
}
