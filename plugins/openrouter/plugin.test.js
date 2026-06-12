import { beforeEach, describe, expect, it, vi } from "vitest"
import { makeCtx } from "../test-helpers.js"

const loadPlugin = async () => {
  await import("./plugin.js")
  return globalThis.__openusage_plugin
}

const mockEnvWithKey = (ctx, key, varName = "OPENROUTER_API_KEY") => {
  ctx.host.env.get.mockImplementation((name) => (name === varName ? key : null))
}

const CREDITS_RESPONSE = { data: { total_credits: 20, total_usage: 7.5 } }
const KEY_RESPONSE = {
  data: { label: "openusage-key", usage: 7.5, limit: null, is_free_tier: false },
}

const mockHttp = (ctx, { credits = CREDITS_RESPONSE, key = KEY_RESPONSE } = {}) => {
  ctx.host.http.request.mockImplementation((opts) => {
    if (opts.url.indexOf("/credits") !== -1) {
      return { status: 200, bodyText: JSON.stringify(credits) }
    }
    if (opts.url.indexOf("/key") !== -1) {
      return { status: 200, bodyText: JSON.stringify(key) }
    }
    return { status: 404, bodyText: "" }
  })
}

const findLine = (result, label) => result.lines.find((line) => line.label === label)

const probeError = (plugin, ctx) => {
  try {
    plugin.probe(ctx)
    return null
  } catch (e) {
    return String(e)
  }
}

describe("openrouter plugin", () => {
  beforeEach(() => {
    delete globalThis.__openusage_plugin
    vi.resetModules()
  })

  it("builds credits gauge, remaining, spent, and tier from the API", async () => {
    const ctx = makeCtx()
    mockEnvWithKey(ctx, "sk-or-test")
    mockHttp(ctx)

    const plugin = await loadPlugin()
    const result = plugin.probe(ctx)

    expect(result.plan).toBe("Pay as you go")

    const credits = findLine(result, "Credits")
    expect(credits).toMatchObject({ type: "progress", used: 7.5, limit: 20 })
    expect(credits.format).toMatchObject({ kind: "dollars" })

    expect(findLine(result, "Remaining")).toMatchObject({ type: "text", value: "$12.50" })
    expect(findLine(result, "Spent")).toMatchObject({ type: "text", value: "$7.50" })
    expect(findLine(result, "Tier")).toMatchObject({ type: "badge", text: "Paid" })
    expect(findLine(result, "Key")).toMatchObject({ type: "text", value: "openusage-key" })
  })

  it("reads the key from the config file when no env var is set", async () => {
    const ctx = makeCtx()
    ctx.host.fs.exists = (path) => path === "~/.config/openusage/openrouter.json"
    ctx.host.fs.readText = () => JSON.stringify({ apiKey: "sk-or-from-file" })
    mockHttp(ctx)

    const plugin = await loadPlugin()
    const result = plugin.probe(ctx)

    expect(findLine(result, "Credits")).toMatchObject({ used: 7.5, limit: 20 })
  })

  it("surfaces a free-tier badge", async () => {
    const ctx = makeCtx()
    mockEnvWithKey(ctx, "sk-or-test")
    mockHttp(ctx, { key: { data: { is_free_tier: true, label: "free-key" } } })

    const plugin = await loadPlugin()
    const result = plugin.probe(ctx)

    expect(result.plan).toBe("Free tier")
    expect(findLine(result, "Tier")).toMatchObject({ type: "badge", text: "Free" })
  })

  it("throws when no API key is configured", async () => {
    const ctx = makeCtx()
    const plugin = await loadPlugin()
    expect(probeError(plugin, ctx)).toContain("No API key")
  })

  it("throws on an invalid key (auth status)", async () => {
    const ctx = makeCtx()
    mockEnvWithKey(ctx, "sk-or-bad")
    ctx.host.http.request.mockReturnValue({ status: 401, bodyText: "" })

    const plugin = await loadPlugin()
    expect(probeError(plugin, ctx)).toContain("API key invalid")
  })
})
