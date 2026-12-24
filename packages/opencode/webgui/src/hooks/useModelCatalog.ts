import { useEffect, useState } from "react"
import type { Provider } from "@opencode-ai/sdk/client"
import { sdk } from "../lib/api/sdkClient"
import { modelKey } from "../utils/modelCost"

export interface ModelCatalog {
  providers: Provider[]
  default: Record<string, string>
  /** Model pricing keyed by `providerID/modelID`, in the raw v2 (array or object) shape. */
  pricing: Map<string, unknown>
}

const MAX_RETRIES = 8

type ProviderWithModels = Omit<Provider, "models"> & {
  models?: Record<string, { cost?: unknown; limit?: { context?: number } }>
}

/**
 * Fetches providers and their models, retrying transient failures. The backend
 * boots its location services asynchronously, so requests fired right after the
 * panel opens can fail once and would otherwise leave derived data (like the
 * context window limit) stuck at 0 for the whole session.
 */
export function useModelCatalog(): ModelCatalog | null {
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null)

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let attempts = 0

    async function load() {
      try {
        const res = await sdk.config.providers()
        if (cancelled) return
        if (!res.data) throw new Error(res.error?.message ?? "providers unavailable")

        const pricing = new Map<string, unknown>()
        const providers = (res.data.providers ?? []) as ProviderWithModels[]
        for (const provider of providers) {
          for (const [id, model] of Object.entries(provider.models ?? {})) {
            const key = modelKey(provider.id, id)
            if (key && model && typeof model === "object" && "cost" in model) pricing.set(key, model.cost)
          }
        }

        setCatalog({
          providers: res.data.providers ?? [],
          default: res.data.default ?? {},
          pricing,
        })
        if (pricing.size === 0) scheduleRetry()
      } catch {
        scheduleRetry()
      }
    }

    function scheduleRetry() {
      if (cancelled || attempts >= MAX_RETRIES) return
      const delay = Math.min(500 * 2 ** attempts, 4000)
      attempts += 1
      timer = setTimeout(() => {
        timer = undefined
        void load()
      }, delay)
    }

    void load()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [])

  return catalog
}

/** Looks up the context window size for the first candidate model present in the catalog. */
export function findContextLimit(
  catalog: ModelCatalog | null,
  candidates: Array<{ providerId?: string; modelId?: string } | undefined>,
): number {
  if (!catalog) return 0
  for (const candidate of candidates) {
    if (!candidate?.providerId || !candidate.modelId) continue
    const provider = catalog.providers.find((item) => item.id === candidate.providerId) as ProviderWithModels | undefined
    const limit = Number(provider?.models?.[candidate.modelId]?.limit?.context || 0)
    if (limit > 0) return limit
  }
  return 0
}
