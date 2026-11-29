export type SessionMessage = {
  id: string
  type: string
  outcome?: "succeeded" | "failed" | "interrupted"
  agent?: string
  text?: string
  content?: Array<{ type: string; text?: string }>
}
