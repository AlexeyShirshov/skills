export type SessionMessage = {
  id: string
  type: string
  outcome?: "succeeded" | "failed" | "interrupted"
  agent?: string
  text?: string
  metadata?: { source?: string; childID?: string; state?: string }
  content?: Array<{
    type: string
    text?: string
    name?: string
    state?: { metadata?: { sessionID?: string; status?: string } }
  }>
}
