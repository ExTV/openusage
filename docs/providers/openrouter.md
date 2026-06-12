# OpenRouter

Tracks OpenRouter credit balance and spend from your account API key.

## Overview

- **Protocol:** REST (plain JSON)
- **Base URL:** `https://openrouter.ai/api/v1`
- **Auth:** OpenRouter API key (`Bearer`)
- **Usage unit:** US dollars (credits)
- **Plan source:** `GET /key` (`is_free_tier`)
- **Reset period:** none — credits are a prepaid balance, not a recurring quota

## Setup

OpenRouter is an API-key provider, so OpenUsage needs a key. Because the macOS
app does not inherit your shell environment, supply the key in either of these
ways:

1. **Config file (recommended):** create `~/.config/openusage/openrouter.json`:

   ```json
   { "apiKey": "sk-or-v1-..." }
   ```

2. **Environment variable:** set `OPENROUTER_API_KEY` so the app process can see
   it (e.g. `launchctl setenv OPENROUTER_API_KEY sk-or-v1-...`).

Then enable the OpenRouter plugin in OpenUsage settings. Create or manage keys at
[openrouter.ai/keys](https://openrouter.ai/keys).

## Endpoints

### GET /credits

Returns the account-wide credit balance and lifetime spend.

#### Headers

| Header | Required | Value |
|--------|----------|-------|
| Authorization | yes | `Bearer <OpenRouter API key>` |
| Accept | yes | `application/json` |

#### Response

```json
{
  "data": {
    "total_credits": 20.0,
    "total_usage": 7.5
  }
}
```

The credits gauge shows `total_usage` against `total_credits`; remaining is the
difference.

### GET /key

Best-effort metadata about the key itself: tier, label, and an optional per-key
spend cap.

#### Response

```json
{
  "data": {
    "label": "my-key",
    "usage": 7.5,
    "limit": null,
    "is_free_tier": false
  }
}
```

When `limit` is set, a "Key limit" gauge shows `usage` against it. If the `/key`
call fails the plugin still renders the credit balance from `/credits`.
