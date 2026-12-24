import { useState } from "react"
import { t } from "../../lib/i18n"
import type { Message } from "../../state/MessagesContext"
import { isAssistantMessage, type AssistantMessage } from "../../types/messages"
import { MessagePart } from "./MessagePart"
import { SessionErrorPart } from "./SessionErrorPart"
import { ActionButtons } from "./ActionButtons"
import { getPartStart, getPartEnd } from "./utils"
import { cn } from "../../utils/classNames"
import { formatSpeed, formatSeconds } from "../../utils/formatting"
import { resolveMessageCost } from "../../utils/modelCost"
import { computeMessageSpeed, type TurnSpeedStats } from "../../utils/tokenSpeed"

interface MessageRowProps {
  message: Message
  onFork: (messageId: string) => void
  onRevert: (messageId: string) => void
  revertBusy: boolean
  sessionID?: string
  isLast?: boolean
  turnStats?: TurnSpeedStats
  pricing?: ReadonlyMap<string, unknown>
}

const EMPTY_PRICING: ReadonlyMap<string, unknown> = new Map()

export function MessageRow({
  message,
  onFork,
  onRevert,
  revertBusy,
  sessionID,
  isLast,
  turnStats,
  pricing = EMPTY_PRICING,
}: MessageRowProps) {
  const [isHovered, setIsHovered] = useState(false)
  const isUser = message.info.role === "user"
  const isAssistant = isAssistantMessage(message.info)
  const skipPartIds = new Set<string>()

  const copyText = message.parts
    .flatMap((p) => {
      if (p.type !== "text") return []
      const synthetic = (p as { synthetic?: boolean }).synthetic
      if (synthetic) return []
      const text = p.text || ""
      return text.length > 0 ? [text] : []
    })
    .join("")

  const canCopy = copyText.length > 0

  const assistantInfo = isAssistant ? (message.info as AssistantMessage) : null
  const tokens = assistantInfo?.tokens
  const cost = assistantInfo ? resolveMessageCost(assistantInfo, pricing) : undefined
  const speedStats = assistantInfo ? computeMessageSpeed(assistantInfo) : undefined
  const turnSpeedTitle =
    turnStats?.speed !== undefined
      ? [
          turnStats.ttftMs !== undefined ? `${t("首字延迟")} ${formatSeconds(turnStats.ttftMs)}` : null,
          turnStats.generationMs !== undefined ? `${t("生成耗时")} ${formatSeconds(turnStats.generationMs)}` : null,
        ]
          .filter((item): item is string => Boolean(item))
          .join(" · ")
      : undefined

  const hasTokens =
    tokens &&
    (tokens.input > 0 || tokens.output > 0 || tokens.reasoning > 0 || tokens.cache.read > 0 || tokens.cache.write > 0)

  const error = (message.info as any)?.error as
    | { name?: string; data?: { message?: string }; message?: string }
    | undefined
  const errorMessage =
    typeof error?.data?.message === "string"
      ? error.data.message
      : typeof error?.message === "string"
        ? error.message
        : undefined

  const showMessageLevelError = Boolean(
    isLast && !isUser && error?.name && errorMessage && !message.parts.some((p) => p.type === "session-error"),
  )

  // Calculate durations for reasoning parts using timestamps when available
  const partsWithDurations = message.parts.map((part) => {
    let durationMs: number | undefined

    if (part.type === "reasoning") {
      const start = getPartStart(part)
      const end = getPartEnd(part)

      if (typeof start === "number" && typeof end === "number" && start > 0 && end >= start) {
        durationMs = end - start
      }
    }

    return { part, durationMs }
  })

  return (
    <div
      key={message.info.id}
      className={cn("group relative", isUser && "flex justify-end")}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Action buttons (visible on hover) */}
      {isHovered && (isUser || hasTokens || canCopy) && (
        <ActionButtons
          onFork={() => onFork(message.info.id)}
          onRevert={() => onRevert(message.info.id)}
          revertBusy={revertBusy}
          tokens={tokens}
          cost={cost}
          speedStats={speedStats}
          isUser={isUser}
          copyText={copyText}
        />
      )}

      {/* Render all parts */}
      <div className="space-y-1">
        {partsWithDurations.map(({ part, durationMs }) => (
          <MessagePart
            key={part.id}
            part={part}
            isUser={isUser}
            allParts={message.parts}
            durationMs={durationMs}
            sessionID={sessionID}
            messageID={message.info.id}
            skipPartIds={skipPartIds}
          />
        ))}

        {/* Message-level errors (e.g. MessageAbortedError) */}
        {showMessageLevelError && (
          <SessionErrorPart
            part={{
              id: `message-error-${message.info.id}`,
              type: "session-error",
              sessionID: message.info.sessionID,
              messageID: message.info.id,
              message: errorMessage!,
            }}
          />
        )}

        {/* Show placeholder if no parts yet (streaming start) */}
        {message.parts.length === 0 && !isUser && (
          <div className="relative inline-flex items-center gap-1 pr-4 text-xs text-gray-500 dark:text-gray-400">
            <span className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 flex h-3 w-3 items-center justify-center text-gray-400 opacity-0">
              <svg
                viewBox="0 0 24 24"
                className="w-3 h-3"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M9 5l7 7-7 7" />
              </svg>
            </span>
          </div>
        )}

        {/* Turn token speed, shown on the last assistant message of each turn */}
        {!isUser && turnStats?.speed !== undefined && (
          <div
            className="inline-flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 select-none"
            title={turnSpeedTitle}
            data-tip={turnSpeedTitle}
          >
            <svg
              className="w-3 h-3"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />
            </svg>
            <span className="tabular-nums">{formatSpeed(turnStats.speed)}</span>
          </div>
        )}
      </div>
    </div>
  )
}
