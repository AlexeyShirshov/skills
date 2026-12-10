import { Rpc } from "@opencode/plugin/rpc"
import { z } from "zod"

const planFinished = z.object({
  runID: z.string().min(1).max(64),
  sessionID: z.string().min(1).max(128),
  workerID: z.string().min(1).max(128),
  reportID: z.string().min(1).max(128).optional(),
}).strict()

export type PdcaPlanFinishedEvent = z.infer<typeof planFinished>

export const SoftFactoryRpc = Rpc.define({
  id: "soft-factory",
  methods: {},
  events: { pdcaPlanFinished: { schema: planFinished } },
})
