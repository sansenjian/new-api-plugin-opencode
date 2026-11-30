---
translations:
  zh-CN: README.zh-CN.md
---
# OpenCode Go

**English** | [简体中文](README.zh-CN.md)

Adds an OpenCode Go subscription channel: chat completions and the model list, with the `x-opencode-session` header Go requires.

## Gateways

OpenCode runs two separate gateways. This plugin defaults to Go.

| Plan | Base URL | Billing |
| --- | --- | --- |
| Go (default) | `https://opencode.ai/inference/go` | Monthly subscription. Paid models share one allowance: 5-hour cap 20%, weekly cap 50% of the monthly allowance. |
| Pay-as-you-go | `https://opencode.ai/inference` | Credits per request. Free models only work inside the OpenCode client; other clients get HTTP 403. |

Both gateways use the same `oc_sk_...` keys and the same request paths, so switching plans only means changing the channel Base URL.

## Channel setup

- Channel type: Task Plugin (type 61).
- Bind this plugin (`sansenjian_opencode`) and paste an OpenCode API key (`oc_sk_...`). Static keys are sent as `Authorization: Bearer`.
- Keep the Base URL at `https://opencode.ai/inference/go` for a Go subscription.

The session header is filled in automatically. By default the plugin sends the channel's Fallback session id (`new-api-opencode`). To forward the client's own session instead, turn on header passthrough for the channel (header override `{"*": true}`); a client's `x-opencode-session`, `Session-Id` or `x-conversation-id` header is then reused, checked in that order.

## Models and endpoints

| Endpoint | Upstream | Notes |
| --- | --- | --- |
| `POST /v1/chat/completions` | `POST /openai/v1/chat/completions` | OpenAI-compatible chat completions. |
| `GET /v1/models` | `GET /v1/models` | The upstream model list, also used to fill the channel's models. |

The plugin pins no model names, so new upstream models appear after a model refresh. The Go pool includes open coding models such as `deepseek-v4.1-flash`, Kimi K3, GLM 5.3, Qwen3.8 and MiniMax M3, plus some Claude, GPT and Gemini models.

## Billing

The plugin has no price table. The gateway bills chat requests with your normal per-model prices for input and output tokens, using the usage the upstream reports.

## Example

```bash
curl https://gateway.example.com/v1/chat/completions \
  -H "Authorization: Bearer sk-..." \
  -H "Content-Type: application/json" \
  -d '{"model":"deepseek-v4.1-flash","messages":[{"role":"user","content":"Hello"}]}'
```

## Limits

- Requires a New API build with provider plugin support, v1.0.0-rc.52 or later.
- Go rejects requests without `x-opencode-session`; keep the fallback session id set. Go also expects coding-agent traffic that identifies itself with its own user agent, and monitors traffic for abuse.
- Paid models on Go share one allowance: a 5-hour window capped at 20% and a weekly window capped at 50% of the monthly allowance, resetting Monday 00:00 UTC. Responses carry `opencode.allowance`; over-limit requests return 429 unless Extra Usage falls back to the workspace credits.
- A key without an active Go subscription returns 403 with an entitlement error.
- Free models are limited to the OpenCode client and return 403 from other clients; they also have vendor-side daily limits and region restrictions, for example `beam-free` is not available in mainland China.
- Workspace privacy settings apply to Go. Requests from China are allowed by default, but enabling DeepSeek V4.1 or LongCat requires selecting Global under Settings › Privacy.
