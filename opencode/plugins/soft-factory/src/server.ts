import { Plugin } from "@opencode/plugin"
import { registerPdcaCommand } from "./adapters/opencode/pdca-command.js"
import { SoftFactoryRpc } from "./pdca-rpc.js"

export default Plugin.define({
  id: "soft-factory",
  async setup(ctx) {
    const notifications = await ctx.rpc.register(SoftFactoryRpc, {})
    return registerPdcaCommand(ctx, (event) => notifications.events.emit("pdcaPlanFinished", event))
  },
})
