import { describe, expect, it } from "vitest"
import { estimateCost, resolveMessageCost } from "./modelCost"

const TOKENS = {
  input: 1_000_000,
  output: 500_000,
  reasoning: 500_000,
  cache: { read: 2_000_000, write: 1_000_000 },
}

describe("estimateCost", () => {
  it("computes cost from the legacy single-rate object", () => {
    const cost = estimateCost(TOKENS, {
      input: 0.15,
      output: 0.6,
      cache: { read: 0.003, write: 0.01 },
    })

    // 1M * 0.15 + 1M * 0.6 + 2M * 0.003 + 1M * 0.01
    expect(cost).toBeCloseTo(0.766, 6)
  })

  it("supports v2 context tiers and picks the highest exceeded threshold", () => {
    const pricing = [
      { input: 0.15, output: 0.6, cache: { read: 0.003, write: 0 } },
      { tier: { type: "context", size: 100_000 }, input: 0.5, output: 2, cache: { read: 0.05, write: 0 } },
      { tier: { type: "context", size: 200_000 }, input: 1, output: 4, cache: { read: 0.1, write: 0 } },
    ]
    const tokens = { input: 300_000, output: 100_000, cache: { read: 200_000, write: 0 } }

    // Context total (500k) exceeds both tiers, so the largest tier applies.
    expect(estimateCost(tokens, pricing)).toBeCloseTo((300_000 * 1 + 100_000 * 4 + 200_000 * 0.1) / 1_000_000, 6)
  })

  it("uses the base rate below every context tier threshold", () => {
    const pricing = [
      { input: 0.15, output: 0.6, cache: { read: 0.003, write: 0 } },
      { tier: { type: "context", size: 200_000 }, input: 1, output: 4, cache: { read: 0.1, write: 0 } },
    ]
    const tokens = { input: 100_000, output: 50_000, cache: { read: 0, write: 0 } }

    expect(estimateCost(tokens, pricing)).toBeCloseTo((100_000 * 0.15 + 50_000 * 0.6) / 1_000_000, 6)
  })

  it("returns 0 when pricing or tokens are missing", () => {
    expect(estimateCost(TOKENS, undefined)).toBe(0)
    expect(estimateCost(null, { input: 1 })).toBe(0)
    expect(estimateCost({ output: 100 }, [{ tier: { type: "context", size: 1_000 }, input: 1, output: 1 }])).toBe(0)
  })
})

describe("resolveMessageCost", () => {
  const pricing = new Map<string, unknown>([
    ["provider-1/model-1", { input: 0.15, output: 0.6, cache: { read: 0.003, write: 0 } }],
  ])

  it("keeps the server-reported cost when it is positive", () => {
    const info = {
      cost: 0.42,
      tokens: TOKENS,
      providerID: "provider-1",
      modelID: "model-1",
    }
    expect(resolveMessageCost(info, pricing)).toBe(0.42)
  })

  it("estimates cost when the server reports 0 for a subscription provider", () => {
    const info = {
      cost: 0,
      tokens: { input: 1_000_000, output: 0, cache: { read: 0, write: 0 } },
      providerID: "provider-1",
      modelID: "model-1",
    }
    expect(resolveMessageCost(info, pricing)).toBeCloseTo(0.15, 6)
  })

  it("falls back to the given model key when the message has no model fields", () => {
    const info = { cost: 0, tokens: { input: 1_000_000, output: 0 } }
    expect(resolveMessageCost(info, pricing, "provider-1/model-1")).toBeCloseTo(0.15, 6)
  })

  it("returns the reported cost when tokens or pricing are unavailable", () => {
    expect(resolveMessageCost({ cost: 0 }, pricing)).toBe(0)
    expect(resolveMessageCost({ cost: 0, tokens: TOKENS, providerID: "missing", modelID: "model" }, pricing)).toBe(0)
  })
})
