import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  isInstalled: vi.fn(() => true),
  updateSettings: vi.fn(async () => null),
}))

vi.mock("./ideBridge", () => ({
  ideBridge: mocks,
}))

async function loadI18n() {
  return import("./i18n")
}

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  localStorage.clear()
  mocks.isInstalled.mockReturnValue(true)
})

describe("i18n", () => {
  it("defaults to Chinese and translates in English", async () => {
    const i18n = await loadI18n()
    expect(i18n.getLanguage()).toBe("zh")
    expect(i18n.t("取消")).toBe("取消")

    i18n.hydrateLanguageFromSettings({ language: "en" })
    expect(i18n.getLanguage()).toBe("en")
    expect(i18n.t("取消")).toBe("Cancel")
  })

  it("hydrates language from persisted IDE bridge settings", async () => {
    const listener = vi.fn()
    window.addEventListener("opencode:language", listener)

    const i18n = await loadI18n()
    i18n.hydrateLanguageFromSettings({ language: "en" })

    expect(i18n.getLanguage()).toBe("en")
    expect(localStorage.getItem("opencode_language")).toBe("en")
    expect(listener).toHaveBeenCalledTimes(1)
    window.removeEventListener("opencode:language", listener)
  })

  it("persists language changes through the IDE bridge", async () => {
    const i18n = await loadI18n()
    i18n.setLanguage("en")

    expect(i18n.getLanguage()).toBe("en")
    expect(localStorage.getItem("opencode_language")).toBe("en")
    expect(mocks.updateSettings).toHaveBeenCalledWith({ language: "en" })
  })

  it("does not call the IDE bridge when it is not installed", async () => {
    mocks.isInstalled.mockReturnValue(false)
    const i18n = await loadI18n()
    i18n.setLanguage("en")

    expect(mocks.updateSettings).not.toHaveBeenCalled()
    expect(localStorage.getItem("opencode_language")).toBe("en")
  })

  it("ignores invalid language values from settings", async () => {
    const i18n = await loadI18n()
    i18n.hydrateLanguageFromSettings({ language: "fr" as any })
    expect(i18n.getLanguage()).toBe("zh")
  })
})
