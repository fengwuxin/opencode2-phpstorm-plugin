import type { Message } from "../types/messages"

export interface TokenSpeedStats {
  /** output + reasoning tokens counted for this range */
  outputTokens: number
  /** firstToken (or created) -> streamed, excluding time to first token */
  generationMs?: number
  /** created -> firstToken */
  ttftMs?: number
  /** outputTokens / generation time in tokens per second */
  speed?: number
}

export interface TurnSpeedStats extends TokenSpeedStats {
  userMessageID: string
  lastAssistantMessageID: string
  assistantMessageIDs: string[]
}

type Timing = {
  created?: number
  firstToken?: number
  streamed?: number
  completed?: number
}

type AssistantInfoLike = {
  time?: {
    created?: unknown
    firstToken?: unknown
    streamed?: unknown
    completed?: unknown
  }
  tokens?: {
    output?: unknown
    reasoning?: unknown
  }
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function readTiming(info: AssistantInfoLike): Timing {
  const time = info.time
  if (!time) return {}
  return {
    created: finiteNumber(time.created),
    firstToken: finiteNumber(time.firstToken),
    streamed: finiteNumber(time.streamed),
    completed: finiteNumber(time.completed),
  }
}

function readOutputTokens(info: AssistantInfoLike): number {
  const tokens = info.tokens
  if (!tokens) return 0
  const output = finiteNumber(tokens.output) ?? 0
  const reasoning = finiteNumber(tokens.reasoning) ?? 0
  return Math.max(0, output) + Math.max(0, reasoning)
}

function ttftOf(timing: Timing): number | undefined {
  if (timing.created === undefined || timing.firstToken === undefined) return undefined
  if (timing.firstToken < timing.created) return undefined
  return timing.firstToken - timing.created
}

function streamDurationOf(timing: Timing): number | undefined {
  const start = timing.firstToken ?? timing.created
  if (timing.streamed === undefined || start === undefined || timing.streamed < start) return undefined
  return timing.streamed - start
}

function speedOf(outputTokens: number, generationMs: number | undefined): number | undefined {
  if (outputTokens <= 0 || generationMs === undefined || generationMs <= 0) return undefined
  return outputTokens / (generationMs / 1000)
}

/** Computes timing/speed for a single assistant message. */
export function computeMessageSpeed(info: unknown): TokenSpeedStats {
  const assistant = (info ?? {}) as AssistantInfoLike
  const timing = readTiming(assistant)
  const outputTokens = readOutputTokens(assistant)
  const generationMs = streamDurationOf(timing)
  return {
    outputTokens,
    generationMs,
    ttftMs: ttftOf(timing),
    speed: speedOf(outputTokens, generationMs),
  }
}

/**
 * Mirrors the opencode TUI turn speed definition: sum(output + reasoning) divided by
 * the total time from first token to stream end across the assistant messages in a turn.
 * Like the TUI, the speed is unavailable unless every assistant message has streamed time.
 */
function aggregateAssistants(assistants: AssistantInfoLike[]): TokenSpeedStats {
  if (assistants.length === 0) return { outputTokens: 0 }
  let outputTokens = 0
  let generationMs = 0
  let ttftMs: number | undefined

  for (const assistant of assistants) {
    const timing = readTiming(assistant)
    const duration = streamDurationOf(timing)
    if (duration === undefined) return { outputTokens, speed: undefined }
    outputTokens += readOutputTokens(assistant)
    generationMs += duration
    if (ttftMs === undefined) ttftMs = ttftOf(timing)
  }

  return {
    outputTokens,
    generationMs,
    ttftMs,
    speed: speedOf(outputTokens, generationMs),
  }
}

/** Shell/summary messages are projected to assistant messages but are not model steps. */
function isSpeedAssistant(message: Message): boolean {
  if (message.info.role !== "assistant") return false
  const info = message.info as { syntheticShell?: boolean; summary?: boolean }
  return info.syntheticShell !== true && info.summary !== true
}

/** Groups assistant messages by user turn and returns stats for turns with a valid speed. */
export function computeTurnSpeedStats(messages: Message[]): TurnSpeedStats[] {
  const sorted = [...messages].sort((a, b) => a.info.time.created - b.info.time.created)
  const turns: TurnSpeedStats[] = []
  let userMessageID: string | undefined
  let assistants: Message[] = []

  const finishTurn = () => {
    if (!userMessageID || assistants.length === 0) return
    const stats = aggregateAssistants(assistants.map((message) => message.info as AssistantInfoLike))
    if (stats.speed === undefined) return
    turns.push({
      ...stats,
      userMessageID,
      lastAssistantMessageID: assistants[assistants.length - 1].info.id,
      assistantMessageIDs: assistants.map((message) => message.info.id),
    })
  }

  for (const message of sorted) {
    if (message.info.role === "user") {
      finishTurn()
      userMessageID = message.info.id
      assistants = []
      continue
    }
    if (isSpeedAssistant(message) && userMessageID) {
      assistants.push(message)
    }
  }
  finishTurn()

  return turns
}

/** Weighted session average across assistant messages that carry streaming timing. */
export function computeAverageSpeed(messages: Message[]): number | undefined {
  let outputTokens = 0
  let generationMs = 0

  for (const message of messages) {
    if (!isSpeedAssistant(message)) continue
    const info = message.info as AssistantInfoLike
    const timing = readTiming(info)
    const duration = streamDurationOf(timing)
    if (duration === undefined || duration <= 0) continue
    const tokens = readOutputTokens(info)
    if (tokens <= 0) continue
    outputTokens += tokens
    generationMs += duration
  }

  return speedOf(outputTokens, generationMs)
}
