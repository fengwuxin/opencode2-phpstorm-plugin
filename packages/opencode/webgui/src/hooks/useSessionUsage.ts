import { useMemo } from "react"
import { useMessages } from "../state/MessagesContext"
import { useSession } from "../state/SessionContext"
import { findContextLimit, useModelCatalog } from "./useModelCatalog"
import { computeAverageSpeed, computeTurnSpeedStats } from "../utils/tokenSpeed"
import { modelKey, resolveMessageCost } from "../utils/modelCost"
import { isAssistantMessage, type Message } from "../types/messages"

interface UsageBreakdown {
  input: number
  output: number
  reasoning: number
  cacheRead: number
  cacheWrite: number
}

export interface SessionUsage {
  tokens: number
  cost: number
  contextUsed: number
  contextLimit: number
  percentage: number
  breakdown: UsageBreakdown
  latestTurnSpeed?: number
  averageSpeed?: number
}

type ModelRef = { providerId: string; modelId: string }

interface MessageInfoRecord {
  providerID?: unknown
  modelID?: unknown
  time?: { created?: unknown; completed?: unknown }
  tokens?: {
    input?: number
    output?: number
    reasoning?: number
    cache?: { read?: number; write?: number }
  }
  cost?: unknown
  [key: string]: unknown
}

function createdTime(info: MessageInfoRecord): number {
  const created = info.time?.created
  return typeof created === "number" && Number.isFinite(created) ? created : 0
}

/** Latest assistant model used in the session, used as fallback when the selection is stale. */
function latestSessionModel(messages: Message[], sessionID: string): ModelRef | undefined {
  const assistants = messages
    .filter((m) => m.info.sessionID === sessionID && isAssistantMessage(m.info))
    .map((m) => m.info as unknown as MessageInfoRecord)
    .sort((a, b) => createdTime(a) - createdTime(b))

  for (let i = assistants.length - 1; i >= 0; i--) {
    const info = assistants[i]
    const providerId = typeof info.providerID === "string" ? info.providerID : undefined
    const modelId = typeof info.modelID === "string" ? info.modelID : undefined
    if (providerId && modelId) return { providerId, modelId }
  }
  return undefined
}

function sumUsage(
  messages: Message[],
  sessionID: string,
  pricing: ReadonlyMap<string, unknown>,
  fallbackKey?: string,
): { tokens: number; cost: number; breakdown: UsageBreakdown; contextUsed: number } {
  let cost = 0
  let input = 0
  let output = 0
  let reasoning = 0
  let cacheRead = 0
  let cacheWrite = 0
  let contextUsed = 0

  // Consider only assistant messages from this session
  const assistants = messages
    .filter((m) => m.info.sessionID === sessionID && isAssistantMessage(m.info))
    .map((m) => m.info as unknown as MessageInfoRecord)

  // Sort by time.created if available
  assistants.sort((a, b) => createdTime(a) - createdTime(b))

  for (const info of assistants) {
    const usage = info.tokens
    cost += resolveMessageCost(info, pricing, fallbackKey)
    if (!usage || !info.time || !info.time.completed) continue

    const uInput = Number(usage.input || 0)
    const uOutput = Number(usage.output || 0)
    const uReasoning = Number(usage.reasoning || 0)
    const uCacheRead = Number(usage.cache?.read || 0)
    const uCacheWrite = Number(usage.cache?.write || 0)

    if (uInput + uOutput + uReasoning + uCacheRead + uCacheWrite <= 0) continue

    // contextUsed is the latest input value
    contextUsed = uInput + uCacheRead + uCacheWrite + uOutput

    input += uInput
    output += uOutput
    reasoning += uReasoning
    cacheRead += uCacheRead
    cacheWrite += uCacheWrite
  }

  // Total tokens = new input + cache.read + cache.write + output + reasoning
  const tokens = input + cacheRead + cacheWrite + output + reasoning

  return { tokens, cost, contextUsed, breakdown: { input, output, reasoning, cacheRead, cacheWrite } }
}

export function useSessionUsage(targetSessionID?: string): SessionUsage {
  const { messages } = useMessages()
  const { currentSession, selectedProviderId, selectedModelId } = useSession()
  const sessionID = targetSessionID || currentSession?.id || ""
  const catalog = useModelCatalog()

  const sessionModel = useMemo(() => latestSessionModel(messages, sessionID), [messages, sessionID])

  const selectedModel = useMemo<ModelRef | undefined>(() => {
    if (selectedProviderId && selectedModelId) {
      return { providerId: selectedProviderId, modelId: selectedModelId }
    }
    const providerId = catalog?.default?.provider
    const modelId = catalog?.default?.model
    return providerId && modelId ? { providerId, modelId } : undefined
  }, [selectedProviderId, selectedModelId, catalog?.default?.provider, catalog?.default?.model])

  const pricing = catalog?.pricing ?? EMPTY_PRICING
  const fallbackKey =
    modelKey(sessionModel?.providerId, sessionModel?.modelId) ??
    modelKey(selectedModel?.providerId, selectedModel?.modelId)

  const { tokens, cost, contextUsed, breakdown, latestTurnSpeed, averageSpeed } = useMemo(() => {
    const summary = sumUsage(messages, sessionID, pricing, fallbackKey)
    const sessionMessages = messages.filter((m) => m.info.sessionID === sessionID)
    return {
      ...summary,
      latestTurnSpeed: computeTurnSpeedStats(sessionMessages).at(-1)?.speed,
      averageSpeed: computeAverageSpeed(sessionMessages),
    }
  }, [messages, sessionID, pricing, fallbackKey])

  // Prefer the model that produced the session's messages; fall back to the selection
  // when the session has no recorded model yet (new/virtual session).
  const contextLimit = findContextLimit(catalog, [sessionModel, selectedModel])

  const percentage = contextLimit > 0 ? (contextUsed / contextLimit) * 100 : 0

  return {
    tokens,
    cost,
    contextUsed,
    contextLimit,
    percentage,
    breakdown,
    latestTurnSpeed,
    averageSpeed,
  }
}

const EMPTY_PRICING: ReadonlyMap<string, unknown> = new Map()
