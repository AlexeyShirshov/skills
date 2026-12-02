export type SessionMessage = {
  id: string
  type: string
  outcome?: "succeeded" | "failed" | "interrupted"
  error?: { type?: string; status?: number }
  agent?: string
  text?: string
  metadata?: { source?: string; childID?: string; shellID?: string; state?: string }
  content?: Array<{
    type: string
    text?: string
    name?: string
    state?: { metadata?: { sessionID?: string; shellID?: string; status?: string } }
  }>
}
