import { describe, expect, it } from "vitest"
import { errorMessage } from "../../src/util/redact.js"

describe("errorMessage", () => {
  it("reads Error messages", () => {
    expect(errorMessage(new Error("boom"))).toBe("boom")
  })

  it("reads plain error objects", () => {
    expect(errorMessage({ message: "session not found" })).toBe("session not found")
  })

  it("falls back for unknown values", () => {
    expect(errorMessage({}, "fallback")).toBe("fallback")
  })
})
