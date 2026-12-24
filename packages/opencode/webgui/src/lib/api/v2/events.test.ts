import { describe, expect, it } from "vitest"
import type { ServerEvent } from "../events"
import { V2EventStream } from "./events"
import { projectMessage } from "./project"
import type { V2Event } from "./types"

function createStream() {
  const events: ServerEvent[] = []
  const stream = new V2EventStream((event) => events.push(event))
  const internals = stream as unknown as { handleEvent(event: V2Event): void }
  return { events, handleEvent: (event: V2Event) => internals.handleEvent(event) }
}

describe("V2EventStream step timing", () => {
  it("keeps firstToken/streamed/completed timestamps through step events", () => {
    const { events, handleEvent } = createStream()

    handleEvent({
      id: "e1",
      type: "session.step.started",
      created: 1000,
      data: {
        sessionID: "session-1",
        assistantMessageID: "message-1",
        agent: "build",
        model: { id: "model-1", providerID: "provider-1" },
        started: 900,
      },
    })
    handleEvent({
      id: "e2",
      type: "session.step.first-token",
      created: 1400,
      data: { sessionID: "session-1", assistantMessageID: "message-1" },
    })
    handleEvent({
      id: "e3",
      type: "session.step.streamed",
      created: 3400,
      data: { sessionID: "session-1", assistantMessageID: "message-1" },
    })
    handleEvent({
      id: "e4",
      type: "session.step.ended",
      created: 3600,
      data: {
        sessionID: "session-1",
        assistantMessageID: "message-1",
        cost: 0.01,
        tokens: { input: 10, output: 80, reasoning: 20, cache: { read: 0, write: 0 } },
      },
    })

    expect(events).toHaveLength(2)
    expect(events[0]).toMatchObject({
      type: "message.updated",
      properties: { info: { id: "message-1", time: { created: 900 } } },
    })
    expect(events[1]).toMatchObject({
      type: "message.updated",
      properties: {
        info: {
          id: "message-1",
          cost: 0.01,
          tokens: { output: 80, reasoning: 20 },
          time: { created: 900, firstToken: 1400, streamed: 3400, completed: 3600 },
        },
      },
    })
  })

  it("keeps timing fields isolated between concurrent steps", () => {
    const { events, handleEvent } = createStream()

    handleEvent({
      id: "e1",
      type: "session.step.started",
      created: 1000,
      data: { sessionID: "session-1", assistantMessageID: "m1", agent: "build", model: {}, started: 1000 },
    })
    handleEvent({
      id: "e2",
      type: "session.step.started",
      created: 1100,
      data: { sessionID: "session-1", assistantMessageID: "m2", agent: "build", model: {}, started: 1100 },
    })
    handleEvent({
      id: "e3",
      type: "session.step.first-token",
      created: 1200,
      data: { sessionID: "session-1", assistantMessageID: "m1" },
    })
    handleEvent({
      id: "e4",
      type: "session.step.streamed",
      created: 1500,
      data: { sessionID: "session-1", assistantMessageID: "m1" },
    })
    handleEvent({
      id: "e5",
      type: "session.step.ended",
      created: 1600,
      data: {
        sessionID: "session-1",
        assistantMessageID: "m1",
        cost: 0,
        tokens: { input: 0, output: 10, reasoning: 0, cache: { read: 0, write: 0 } },
      },
    })

    const ended = events.at(-1) as Extract<ServerEvent, { type: "message.updated" }>
    expect(ended.properties.info.time).toEqual({
      created: 1000,
      firstToken: 1200,
      streamed: 1500,
      completed: 1600,
    })
  })

  it("keeps the model and agent on the ended message", () => {
    const { events, handleEvent } = createStream()

    handleEvent({
      id: "e1",
      type: "session.step.started",
      created: 1000,
      data: {
        sessionID: "session-1",
        assistantMessageID: "message-1",
        agent: "build",
        model: { id: "model-1", providerID: "provider-1" },
        started: 1000,
      },
    })
    handleEvent({
      id: "e2",
      type: "session.step.ended",
      created: 2000,
      data: {
        sessionID: "session-1",
        assistantMessageID: "message-1",
        cost: 0,
        tokens: { input: 10, output: 20, reasoning: 0, cache: { read: 0, write: 0 } },
      },
    })

    const ended = events.at(-1) as Extract<ServerEvent, { type: "message.updated" }>
    expect(ended.properties.info).toMatchObject({
      agent: "build",
      modelID: "model-1",
      providerID: "provider-1",
    })
  })
})

describe("projectMessage assistant timing", () => {
  it("forwards firstToken and streamed from the history API", () => {
    const packed = projectMessage(
      {
        id: "message-1",
        type: "assistant",
        time: { created: 1000, firstToken: 1400, streamed: 3400, completed: 3600 },
        model: { id: "model-1", providerID: "provider-1" },
        content: [],
        cost: 0.01,
        tokens: { input: 10, output: 80, reasoning: 20, cache: { read: 0, write: 0 } },
      },
      "session-1",
    )

    expect(packed?.info.time).toEqual({
      created: 1000,
      firstToken: 1400,
      streamed: 3400,
      completed: 3600,
    })
  })
})
