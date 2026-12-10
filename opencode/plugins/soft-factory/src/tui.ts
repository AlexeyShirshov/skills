import { Plugin } from "@opencode/plugin/tui"
import { SoftFactoryRpc } from "./pdca-rpc.js"

export default Plugin.define({
  id: "soft-factory.tui",
  setup(ctx) {
    return ctx.client.rpc(SoftFactoryRpc).events.on("pdcaPlanFinished", ({ data, location }) => {
      const route = ctx.ui.router.current()
      if (route.type !== "session" || route.sessionID !== data.sessionID) return
      let directory: string | undefined
      try {
        directory = ctx.data.session.get(route.sessionID)?.location.directory
      } catch {
        // The active chat may not be loaded in the TUI cache yet.
      }
      if (location.directory !== (directory ?? (ctx.location ?? ctx.data.location.default()).directory)) return
      ctx.ui.toast.show(data.reportID ? {
        message: `Soft Factory: PLAN report ready.\n${data.workerID}/${data.reportID}`,
        variant: "success",
      } : {
        message: `Soft Factory ${data.runID}: no completed PLAN report. DO was not dispatched.`,
        variant: "warning",
      })
    })
  },
})
