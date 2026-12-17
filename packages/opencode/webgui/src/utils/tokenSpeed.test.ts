import { describe, expect, it } from "vitest"
import type { Message } from "../types/messages"
import { computeAverageSpeed, computeMessageSpeed, computeTurnSpeedStats } from "./tokenSpeed"

function userMessage(id: string, created: number): Message {
  return {
    info: {
      id,
      sessionID: "session-1",
      role: "user",
      time: { created },
    },
    parts: [],
  } as unknown as Message
}

function assistantMessage(
  id: string,
  time: Record<string, number | undefined>,
  tokens?: { input?: number; output?: number; reasoning?: number },
  extra?: Record<string, unknown>,
): Message {
  return {
    info: {
      id,
      sessionID: "session-1",
      role: "assistant",
      time,
      tokens: tokens ? { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 }, ...tokens } : undefined,
      cost: 0,
      ...extra,
    },
    parts: [],
  } as unknown as Message
}

describe("computeMessageSpeed", () => {
  it("computes speed and TTFT from firstToken -> streamed", () => {
    const stats = computeMessageSpeed(
      assistantMessage(
        "a1",
        { created: 1000, firstToken: 1500, streamed: 3500, completed: 3600 },
        { output: 80, reasoning: 20 },
      ).info,
    )

    expect(stats).toEqual({
      outputTokens: 100,
      generationMs: 2000,
      ttftMs: 500,
      speed: 50,
    })
  })

  it("falls back to created when firstToken is missing", () => {
    const stats = computeMessageSpeed(
      assistantMessage("a1", { created: 1000, streamed: 3000, completed: 3100 }, { output: 40 }).info,
    )

    expect(stats.generationMs).toBe(2000)
    expect(stats.ttftMs).toBeUndefined()
    expect(stats.speed).toBe(20)
  })

  it("hides speed when streamed time or tokens are missing", () => {
    expect(computeMessageSpeed(assistantMessage("a1", { created: 1000, firstToken: 1200, completed: 2000 }).info)).toEqual(
      {
        outputTokens: 0,
        generationMs: undefined,
        ttftMs: 200,
        speed: undefined,
      },
    )

    expect(
      computeMessageSpeed(
        assistantMessage("a2", { created: 1000, firstToken: 1200, completed: 2000 }, { output: 50 }).info,
      ).speed,
    ).toBeUndefined()
  })
})

describe("computeTurnSpeedStats", () => {
  it("aggregates output + reasoning tokens across a user turn", () => {
    const messages = [
      userMessage("u1", 100),
      assistantMessage("a1", { created: 1000, firstToken: 1200, streamed: 2200, completed: 2300 }, { output: 50 }),
      assistantMessage(
        "a2",
        { created: 5000, firstToken: 5100, streamed: 6100, completed: 6200 },
        { output: 30, reasoning: 20 },
      ),
      userMessage("u2", 7000),
      assistantMessage("a3", { created: 8000, firstToken: 8200, completed: 9000 }, { output: 40 }),
    ]

    const turns = computeTurnSpeedStats(messages)

    expect(turns).toHaveLength(1)
    expect(turns[0]).toMatchObject({
      userMessageID: "u1",
      lastAssistantMessageID: "a2",
      assistantMessageIDs: ["a1", "a2"],
      outputTokens: 100,
      generationMs: 2000,
      ttftMs: 200,
      speed: 50,
    })
  })

  it("requires every assistant message in the turn to have streamed time", () => {
    const messages = [
      userMessage("u1", 100),
      assistantMessage("a1", { created: 1000, firstToken: 1200, streamed: 2200 }, { output: 50 }),
      assistantMessage("a2", { created: 3000, firstToken: 3200, completed: 4000 }, { output: 40 }),
    ]

    expect(computeTurnSpeedStats(messages)).toEqual([])
  })

  it("ignores projected shell messages", () => {
    const messages = [
      userMessage("u1", 100),
      assistantMessage("shell-1", { created: 200, firstToken: 300, completed: 400 }, undefined, {
        syntheticShell: true,
      }),
      assistantMessage("a1", { created: 1000, firstToken: 1200, streamed: 2200 }, { output: 50 }),
    ]

    expect(computeTurnSpeedStats(messages)[0]).toMatchObject({
      lastAssistantMessageID: "a1",
      speed: 50,
    })
  })
})

describe("computeAverageSpeed", () => {
  it("weights speed by generation duration and skips incomplete messages", () => {
    const messages = [
      assistantMessage("a1", { created: 1000, firstToken: 1200, streamed: 2200 }, { output: 50 }),
      assistantMessage("a2", { created: 3000, firstToken: 3100, streamed: 5100 }, { output: 30, reasoning: 10 }),
      assistantMessage("a3", { created: 6000, firstToken: 6200, completed: 7000 }, { output: 100 }),
      assistantMessage("shell-1", { created: 8000, firstToken: 8200, streamed: 9000 }, undefined, {
        syntheticShell: true,
      }),
    ]

    expect(computeAverageSpeed(messages)).toBeCloseTo(90 / 3, 5)
    expect(computeAverageSpeed([])).toBeUndefined()
  })
})
