import { randomBytes } from "node:crypto"

function suffix(bytes = 8): string {
  return randomBytes(bytes).toString("hex")
}

export function newRunID(now = Date.now()): string {
  return `run_${now.toString(36).padStart(10, "0")}_${suffix(6)}`
}

export function newMessageID(now = Date.now()): string {
  return `msg_${now.toString(36)}_${suffix(8)}`
}
