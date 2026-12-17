import { describe, it, expect } from "vitest"
import {
  formatK,
  formatKM,
  formatCost,
  formatSpeed,
  formatSeconds,
  formatTimestamp,
  formatFileSize,
  formatDate,
  formatDateTime,
  formatRelativeTime,
  formatDuration,
  truncate,
  capitalize,
  toTitleCase,
  formatPercentage,
} from "./formatting"

describe("formatK", () => {
  it("formats numbers less than 1000", () => {
    expect(formatK(0)).toBe("0")
    expect(formatK(500)).toBe("500")
    expect(formatK(999)).toBe("999")
  })

  it("formats thousands with K suffix", () => {
    expect(formatK(1000)).toBe("1K")
    expect(formatK(1500)).toBe("2K")
    expect(formatK(999999)).toBe("1000K")
  })

  it("formats millions with M suffix", () => {
    expect(formatK(1000000)).toBe("1M")
    expect(formatK(1500000)).toBe("1.5M")
    expect(formatK(2000000)).toBe("2M")
  })
})

describe("formatKM", () => {
  it("formats thousands with decimals", () => {
    expect(formatKM(1500)).toBe("1.5K")
    expect(formatKM(2000)).toBe("2K")
    expect(formatKM(2500)).toBe("2.5K")
  })

  it("formats millions with decimals", () => {
    expect(formatKM(1500000)).toBe("1.5M")
    expect(formatKM(2000000)).toBe("2M")
  })
})

describe("formatCost", () => {
  it("formats as currency with 2 decimals", () => {
    expect(formatCost(0)).toBe("$0.00")
    expect(formatCost(12.5)).toBe("$12.50")
    expect(formatCost(100)).toBe("$100.00")
    expect(formatCost(99.99)).toBe("$99.99")
  })
})

describe("formatTimestamp", () => {
  it("formats timestamp as YYYY-MM-DD HH:MM", () => {
    const timestamp = new Date("2023-12-31T23:59:00").getTime()
    const result = formatTimestamp(timestamp)
    expect(result).toMatch(/2023-12-31 23:59/)
  })
})

describe("formatSpeed", () => {
  it("formats tokens per second with one decimal", () => {
    expect(formatSpeed(42.34)).toBe("42.3 tok/s")
    expect(formatSpeed(0)).toBe("0.0 tok/s")
  })
})

describe("formatSeconds", () => {
  it("formats sub-second durations in milliseconds", () => {
    expect(formatSeconds(250)).toBe("250ms")
    expect(formatSeconds(0)).toBe("0ms")
  })

  it("formats durations in seconds with one decimal", () => {
    expect(formatSeconds(1200)).toBe("1.2s")
    expect(formatSeconds(8400)).toBe("8.4s")
  })
})

describe("formatFileSize", () => {
  it("formats bytes", () => {
    expect(formatFileSize(0)).toBe("0B")
    expect(formatFileSize(500)).toBe("500B")
    expect(formatFileSize(1023)).toBe("1023B")
  })

  it("formats kilobytes", () => {
    expect(formatFileSize(1024)).toBe("1.0KB")
    expect(formatFileSize(1536)).toBe("1.5KB")
    expect(formatFileSize(10240)).toBe("10.0KB")
  })

  it("formats megabytes", () => {
    expect(formatFileSize(1048576)).toBe("1.0MB")
    expect(formatFileSize(1572864)).toBe("1.5MB")
    expect(formatFileSize(10485760)).toBe("10.0MB")
  })
})

describe("formatDate", () => {
  it("formats Date object", () => {
    const date = new Date("2023-12-31")
    const result = formatDate(date)
    expect(result).toContain("2023")
    expect(result).toContain("12")
    expect(result).toContain("31")
  })

  it("formats timestamp", () => {
    const timestamp = new Date("2023-12-31").getTime()
    const result = formatDate(timestamp)
    expect(result).toContain("2023")
    expect(result).toContain("12")
    expect(result).toContain("31")
  })

  it("formats date string", () => {
    const result = formatDate("2023-12-31")
    expect(result).toContain("2023")
    expect(result).toContain("12")
    expect(result).toContain("31")
  })
})

describe("formatDateTime", () => {
  it("formats Date object with time", () => {
    const date = new Date("2023-12-31T23:59:59")
    const result = formatDateTime(date)
    expect(result).toContain("2023")
    // Time format varies by locale, just check it contains a time-like pattern
    expect(result.length).toBeGreaterThan(10)
  })
})

describe("formatRelativeTime", () => {
  const now = Date.now()

  it('returns "just now" for recent times', () => {
    expect(formatRelativeTime(now - 30000)).toBe("just now")
  })

  it("formats minutes ago", () => {
    expect(formatRelativeTime(now - 60000)).toBe("1 minute ago")
    expect(formatRelativeTime(now - 120000)).toBe("2 minutes ago")
  })

  it("formats hours ago", () => {
    expect(formatRelativeTime(now - 3600000)).toBe("1 hour ago")
    expect(formatRelativeTime(now - 7200000)).toBe("2 hours ago")
  })

  it("formats days ago", () => {
    expect(formatRelativeTime(now - 86400000)).toBe("1 day ago")
    expect(formatRelativeTime(now - 172800000)).toBe("2 days ago")
  })

  it("formats future times", () => {
    // Use a slightly larger offset to avoid timing issues
    const result1 = formatRelativeTime(now + 3610000) // 1 hour + 10 seconds
    const result2 = formatRelativeTime(now + 86500000) // 1 day + 100 seconds
    expect(result1).toContain("in")
    expect(result1).toContain("hour")
    expect(result2).toContain("in")
    expect(result2).toContain("day")
  })
})

describe("formatDuration", () => {
  it("formats milliseconds", () => {
    expect(formatDuration(500)).toBe("500ms")
    expect(formatDuration(999)).toBe("999ms")
  })

  it("formats seconds", () => {
    expect(formatDuration(1000)).toBe("1s")
    expect(formatDuration(5000)).toBe("5s")
  })

  it("formats minutes and seconds", () => {
    expect(formatDuration(65000)).toBe("1m 5s")
    expect(formatDuration(125000)).toBe("2m 5s")
  })

  it("formats hours and minutes", () => {
    expect(formatDuration(3665000)).toBe("1h 1m")
    expect(formatDuration(7265000)).toBe("2h 1m")
  })
})

describe("truncate", () => {
  it("returns string as-is if shorter than maxLength", () => {
    expect(truncate("Hello", 10)).toBe("Hello")
  })

  it("truncates long strings with ellipsis", () => {
    expect(truncate("Hello World", 8)).toBe("Hello...")
    expect(truncate("This is a long string", 10)).toBe("This is...")
  })

  it("handles exact length", () => {
    expect(truncate("12345", 5)).toBe("12345")
  })
})

describe("capitalize", () => {
  it("capitalizes first letter", () => {
    expect(capitalize("hello")).toBe("Hello")
    expect(capitalize("world")).toBe("World")
  })

  it("handles already capitalized strings", () => {
    expect(capitalize("Hello")).toBe("Hello")
  })

  it("handles empty string", () => {
    expect(capitalize("")).toBe("")
  })

  it("does not affect rest of string", () => {
    expect(capitalize("hELLO")).toBe("HELLO")
  })
})

describe("toTitleCase", () => {
  it("converts to title case", () => {
    expect(toTitleCase("hello world")).toBe("Hello World")
    expect(toTitleCase("the quick brown fox")).toBe("The Quick Brown Fox")
  })

  it("handles already title cased strings", () => {
    expect(toTitleCase("Hello World")).toBe("Hello World")
  })

  it("handles single word", () => {
    expect(toTitleCase("hello")).toBe("Hello")
  })
})

describe("formatPercentage", () => {
  it("formats percentage with default 1 decimal", () => {
    expect(formatPercentage(0.756)).toBe("75.6%")
    expect(formatPercentage(0.5)).toBe("50.0%")
    expect(formatPercentage(1)).toBe("100.0%")
  })

  it("formats percentage with custom decimals", () => {
    expect(formatPercentage(0.756, 0)).toBe("76%")
    expect(formatPercentage(0.756, 2)).toBe("75.60%")
  })

  it("handles zero", () => {
    expect(formatPercentage(0)).toBe("0.0%")
  })
})
