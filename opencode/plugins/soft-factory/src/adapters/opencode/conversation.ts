import type { Plugin } from "@opencode/plugin"

export type OpenCodePluginContext = Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0]
export type NativeSession = Awaited<ReturnType<OpenCodePluginContext["session"]["get"]>>

// These releases keep automation child completion from waking the parent.
const supportedVersions = ["2.4.2", "2.4.3", "2.4.5"]

export async function requireConversation(ctx: OpenCodePluginContext, sessionID: NativeSession["id"]) {
  if (!supportedVersions.includes(ctx.app.version)) {
    throw new Error(`Soft Factory supports OpenCode ${supportedVersions.join(", ")} (found ${ctx.app.version})`)
  }
  const session = await ctx.session.get({ sessionID })
  if (session.parentID || session.projectID !== ctx.location.project.id ||
      session.location.directory !== ctx.location.directory ||
      ("workspaceID" in session.location ? session.location.workspaceID : undefined) !== ctx.location.workspaceID) {
    throw new Error("the initiating chat must be a top-level session at this location")
  }
  return session
}
