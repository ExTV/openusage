(function () {
  // OpenUsage plugin: OpenRouter (openrouter.ai)
  // Modeled on the bundled "zai" plugin. Key-based API provider.
  const CREDITS_URL = "https://openrouter.ai/api/v1/credits"
  const KEY_URL = "https://openrouter.ai/api/v1/key"

  // Fallback config files (GUI apps don't inherit your shell env, so a file
  // is the reliable way to supply the key). First match wins.
  const CONFIG_PATHS = [
    "~/.config/openusage/openrouter.json",
    "~/.config/openrouter/key.json",
  ]
  const ENV_NAMES = ["OPENROUTER_API_KEY", "OPENROUTER_KEY", "OPEN_ROUTER_API_KEY"]

  function trimOrNull(v) {
    if (typeof v !== "string") return null
    const t = v.trim()
    return t ? t : null
  }

  function num(v) {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }

  function round2(n) {
    return Math.round(n * 100) / 100
  }

  function loadApiKeyFromEnv(ctx) {
    for (let i = 0; i < ENV_NAMES.length; i += 1) {
      const t = trimOrNull(ctx.host.env.get(ENV_NAMES[i]))
      if (t) return t
    }
    return null
  }

  function loadApiKeyFromFile(ctx) {
    for (let i = 0; i < CONFIG_PATHS.length; i += 1) {
      const path = CONFIG_PATHS[i]
      try {
        if (!ctx.host.fs.exists(path)) continue
        const text = ctx.host.fs.readText(path)
        const parsed = ctx.util.tryParseJson(text)
        if (parsed && typeof parsed === "object") {
          const k =
            trimOrNull(parsed.apiKey) || trimOrNull(parsed.api_key) || trimOrNull(parsed.key)
          if (k) return k
        }
        // Also accept a plain-text key file (no JSON braces).
        const raw = trimOrNull(text)
        if (raw && raw.indexOf("{") === -1) return raw
      } catch (e) {
        ctx.host.log.warn("openrouter: failed reading " + path + ": " + String(e))
      }
    }
    return null
  }

  function loadApiKey(ctx) {
    return loadApiKeyFromEnv(ctx) || loadApiKeyFromFile(ctx)
  }

  function getJson(ctx, url, apiKey) {
    let resp
    try {
      resp = ctx.util.request({
        method: "GET",
        url: url,
        headers: {
          Authorization: "Bearer " + apiKey,
          Accept: "application/json",
          "User-Agent": "OpenUsage",
        },
        timeoutMs: 10000,
      })
    } catch (e) {
      ctx.host.log.error("openrouter: request exception (" + url + "): " + String(e))
      throw "Request failed. Check your connection."
    }
    if (ctx.util.isAuthStatus(resp.status)) {
      throw "API key invalid. Check your OpenRouter key."
    }
    if (resp.status < 200 || resp.status >= 300) {
      ctx.host.log.warn("openrouter: HTTP " + String(resp.status) + " (" + url + ")")
      return null
    }
    const parsed = ctx.util.tryParseJson(resp.bodyText)
    if (!parsed || typeof parsed !== "object") {
      ctx.host.log.warn("openrouter: invalid JSON (" + url + ")")
      return null
    }
    // OpenRouter wraps payloads in { data: {...} }.
    return parsed.data && typeof parsed.data === "object" ? parsed.data : parsed
  }

  function probe(ctx) {
    const apiKey = loadApiKey(ctx)
    if (!apiKey) {
      throw "No API key. Set OPENROUTER_API_KEY or add it to ~/.config/openusage/openrouter.json"
    }

    const credits = getJson(ctx, CREDITS_URL, apiKey)
    if (!credits) throw "Unable to load credits. Try again later."

    const totalCredits = num(credits.total_credits)
    const totalUsage = num(credits.total_usage)
    if (totalUsage === null) throw "Usage data unavailable. Try again later."

    // Best-effort key metadata (tier, label, per-key cap). Auth errors already
    // thrown above; ignore secondary non-auth failures.
    let keyData = null
    try {
      keyData = getJson(ctx, KEY_URL, apiKey)
    } catch (e) {
      keyData = null
    }

    const used = Math.max(0, totalUsage)
    const lines = []
    let plan = null

    if (totalCredits !== null && totalCredits > 0) {
      lines.push(
        ctx.line.progress({
          label: "Credits",
          used: round2(used),
          limit: round2(totalCredits),
          format: { kind: "dollars" },
        }),
      )
      const remaining = Math.max(0, round2(totalCredits - used))
      lines.push(ctx.line.text({ label: "Remaining", value: "$" + remaining.toFixed(2) }))
    }

    lines.push(ctx.line.text({ label: "Spent", value: "$" + round2(used).toFixed(2) }))

    if (keyData) {
      const isFree = keyData.is_free_tier === true
      plan = isFree ? "Free tier" : "Pay as you go"
      lines.push(
        ctx.line.badge({
          label: "Tier",
          text: isFree ? "Free" : "Paid",
          color: isFree ? "#a3a3a3" : "#22c55e",
        }),
      )
      const label = trimOrNull(keyData.label)
      if (label) lines.push(ctx.line.text({ label: "Key", value: label }))

      // Per-key spend cap, if this key has one configured.
      const keyLimit = num(keyData.limit)
      const keyUsage = num(keyData.usage)
      if (keyLimit !== null && keyLimit > 0 && keyUsage !== null) {
        lines.push(
          ctx.line.progress({
            label: "Key limit",
            used: round2(Math.max(0, keyUsage)),
            limit: round2(keyLimit),
            format: { kind: "dollars" },
          }),
        )
      }
    }

    if (lines.length === 0) throw "No usage data available."

    return plan ? { plan: plan, lines: lines } : { lines: lines }
  }

  globalThis.__openusage_plugin = { id: "openrouter", probe: probe }
})()
