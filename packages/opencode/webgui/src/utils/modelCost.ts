/**
 * Estimates message cost from token usage and model pricing.
 *
 * The opencode v2 API returns model pricing as a list of context tiers, while the
 * legacy SDK shape is a single object. It also reports per-message cost, but for
 * subscription providers (e.g. opencode-go) that value is 0, so the web UI falls
 * back to the same tiered calculation the server uses when it reports a real cost.
 */

export interface UsageTokens {
  input?: number
  output?: number
  reasoning?: number
  cache?: { read?: number; write?: number } | null
}

export interface CostRate {
  input?: number
  output?: number
  cache?: { read?: number; write?: number } | null
  tier?: { type?: string; size?: number } | null
}

export type ModelCost = CostRate | CostRate[] | null | undefined

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0
}

/** Returns the model rates list unwrapped from either the v1 object or v2 array shape. */
export function costRates(pricing: unknown): Record<string, unknown>[] {
  if (Array.isArray(pricing)) {
    return pricing.map(record).filter((rate): rate is Record<string, unknown> => rate !== undefined)
  }
  const single = record(pricing)
  return single ? [single] : []
}

/** Computes the list-price cost of a single message from its token breakdown. */
export function estimateCost(tokens: UsageTokens | null | undefined, pricing: unknown): number {
  if (!tokens) return 0

  const input = num(tokens.input)
  const output = num(tokens.output)
  const reasoning = num(tokens.reasoning)
  const cache = record(tokens.cache) ?? {}
  const cacheRead = num(cache.read)
  const cacheWrite = num(cache.write)

  const rates = costRates(pricing)
  if (rates.length === 0) return 0

  // Context tiers only change the price above their size threshold; pick the
  // highest threshold the prompt exceeds, falling back to the base (untiered) rate.
  const contextTokens = input + cacheRead + cacheWrite
  const tiered = rates
    .filter((rate) => {
      const tier = record(rate.tier)
      return tier?.type === "context" && typeof tier.size === "number" && contextTokens > tier.size
    })
    .sort((a, b) => num(record(b.tier)?.size) - num(record(a.tier)?.size))[0]
  const rate = tiered ?? rates.find((item) => record(item.tier) === undefined)
  if (!rate) return 0

  const rateCache = record(rate.cache) ?? {}
  return (
    (input * num(rate.input) +
      (output + reasoning) * num(rate.output) +
      cacheRead * num(rateCache.read) +
      cacheWrite * num(rateCache.write)) /
    1_000_000
  )
}

export function modelKey(providerID: string | undefined, modelID: string | undefined): string | undefined {
  if (!providerID || !modelID) return undefined
  return `${providerID}/${modelID}`
}

/**
 * Uses the cost reported by the server when it is positive, otherwise estimates
 * it from the message model's pricing. `fallbackKey` covers live messages that
 * have not been re-projected with their model yet.
 */
export function resolveMessageCost(
  info: unknown,
  pricing: ReadonlyMap<string, unknown>,
  fallbackKey?: string,
): number {
  const data = record(info)
  if (!data) return 0

  const reported = num(data.cost)
  if (reported > 0) return reported

  const tokens = record(data.tokens) as UsageTokens | undefined
  if (!tokens) return reported

  const providerID = typeof data.providerID === "string" ? data.providerID : undefined
  const modelID = typeof data.modelID === "string" ? data.modelID : undefined
  const key = modelKey(providerID, modelID) ?? fallbackKey
  if (!key) return reported

  const estimated = estimateCost(tokens, pricing.get(key))
  return estimated > 0 ? estimated : reported
}
