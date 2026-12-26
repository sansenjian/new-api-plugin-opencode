---
translations:
  zh-CN: README.zh-CN.md
---
# OpenCode Go

**English** | [简体中文](README.zh-CN.md)

This plugin adds **OpenCode Go**, the OpenCode subscription gateway, as a New API channel: chat completions, Responses, Messages and the model list, with the `x-opencode-session` header Go requires.

It is not the pay-as-you-go Console (Zen) gateway. The free models published there are limited to the OpenCode client and return HTTP 403 from New API and other clients.

## Channel setup

- Channel type: Task Plugin (type 61).
- Bind this plugin (`sansenjian_opencode`) and paste an OpenCode **Go subscription** API key (`oc_sk_...`). Static keys are sent as `Authorization: Bearer`. The key is checked when the channel is saved, so an empty, whitespace-containing or very short key is rejected up front.
- API address: `https://opencode.ai/inference/go`. Keep this Base URL; the Go gateway is this plugin's target.
- Optional User-Agent: OpenCode asks clients to identify themselves with their own agent identity rather than a generic SDK or library name, so the plugin sends `new-api-opencode/<version>` when the request carries no User-Agent of its own. A client's own agent header always wins, and the channel setting replaces the default string.

The session header is filled in automatically, only on the chat, Responses and Messages paths; the model list and balance requests carry none. By default the plugin derives one session id per conversation from the first user message of a chat, Responses or Messages body, so each conversation gets its own routing and prompt-cache affinity; a request without a user message sends the channel's Fallback session id (`new-api-opencode`), and turning off Session id per conversation sends that id on every request. To forward the client's own session instead, turn on header passthrough for the channel (header override `{"*": true}`); a client's `x-opencode-session`, `Session-Id` or `x-conversation-id` header is then reused, checked in that order. A static `x-opencode-session` header override also replaces the derived id.

## Models and endpoints

| Endpoint | Upstream | Notes |
| --- | --- | --- |
| `POST /v1/chat/completions` | `POST /openai/v1/chat/completions` | OpenAI-compatible chat completions. |
| `POST /v1/responses` | `POST /openai/v1/responses` | OpenAI Responses, native upstream. Also serves the channel's Responses WebSocket setting. |
| `POST /v1/messages` | `POST /anthropic/v1/messages` | Anthropic Messages, native upstream. The channel key goes as `Authorization: Bearer`, and the host sets `anthropic-version`. |
| `GET /v1/models` | `GET /v1/models` | The upstream model list, also used to fill the channel's models. |

Every text model works through all three APIs; the gateway translates a request sent in a model's non-native format.

The plugin seeds `deepseek-v4.1-flash` when a channel picks it, so new upstream models appear after a model refresh. The Go pool includes open coding models such as `deepseek-v4.1-flash`, Kimi K3, GLM 5.3, Qwen3.8 and MiniMax M3, plus some Claude, GPT and Gemini models.

## Billing

The plugin has no price table. The gateway bills chat requests with your normal per-model prices for input and output tokens, using the usage the upstream reports.

## Balance

New API's channel balance query calls `GET /v1/usage` with the channel key and shows the three Go meters as balance windows: 5-hour, weekly and monthly, each with the used percentage and its reset time. Go reports percentages rather than a USD amount, so the channel shows no USD balance and zero-balance auto-disable does not apply to it. Percentages are clamped to 0–100 and rounded, a meter that reports `rate-limited` is labeled as such, and a failed query redacts keys and tokens from the error snippet it shows.

The plugin also exports New API's `scheduled` maintenance hook (v1.0.0-rc.53 or later). While the channel and key are enabled, it queries `GET /v1/usage` every 5 minutes. When the 5-hour, weekly or monthly meter reports `rate-limited` or 100% used, the hook marks the key as automatically disabled; the localized disable reason names the exhausted windows and the remaining weekly/monthly percentages, and the next check is scheduled at the earliest exhausted window's reset time (clamped to 24 hours by the host). Once no meter is exhausted, the hook restores an automatically disabled key and returns to the 5-minute check. A failed query or malformed usage body throws, so the host retries in 15 minutes without changing the key status. The channel setting **Disable when a usage window is exhausted** (on by default) turns this off; when off, the hook makes no request and restores a key this plugin had automatically disabled. Channel automatic disabling must also be on for the host to apply the key status.

![The channel balance dialog showing the 5-hour, weekly and monthly Go meters](docs/balance.png)

## Example

```bash
curl https://gateway.example.com/v1/chat/completions \
  -H "Authorization: Bearer sk-..." \
  -H "Content-Type: application/json" \
  -d '{"model":"deepseek-v4.1-flash","messages":[{"role":"user","content":"Hello"}]}'
```

## Limits

- Requires a New API build with provider plugin support, v1.0.0-rc.52 or later; the scheduled quota auto-disable hook needs v1.0.0-rc.53 or later.
- Go subscription only: a key without an active Go subscription returns 403 with an entitlement error.
- Go rejects requests without `x-opencode-session`; keep the fallback session id set. Go also asks clients to identify themselves with their own agent user agent and monitors traffic for abuse.
- Paid models on Go share one allowance: a 5-hour window capped at 20% and a weekly window capped at 50% of the monthly allowance, resetting Monday 00:00 UTC. Responses carry `opencode.allowance`; over-limit requests return 429 unless Extra Usage falls back to the workspace credits.
- Free models are limited to the OpenCode client and return 403 from New API; they also have vendor-side daily limits and region restrictions, for example `beam-free` is not available in mainland China.
- Workspace privacy settings apply to Go. Requests from China are allowed by default, but enabling DeepSeek V4.1 or LongCat requires selecting Global under Settings › Privacy.

## Scope

The plugin relays the Go gateway only. It can also reach the pay-as-you-go gateway if the channel Base URL is changed to `https://opencode.ai/inference`, but that is outside this plugin's intended use and the free models still do not work from New API.
