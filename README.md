---
translations:
  zh-CN: README.zh-CN.md
---
# OpenCode Zen

**English** | [简体中文](README.zh-CN.md)

Adds OpenCode Zen as a provider channel: chat completions and the model list, with the `x-opencode-session` header its Go endpoint requires.

## Channel setup

- Channel type: Task Plugin (type 61).
- Bind this plugin (`sansenjian_opencode`) and paste an OpenCode Zen API key (`oc_sk_...`) from the OpenCode console. Static keys are sent as `Authorization: Bearer`.
- Default API address: `https://opencode.ai/zen/go`, the Go subscription pool. For the free pool, set the channel Base URL to `https://opencode.ai/zen/v1`.

The session header is filled in automatically. By default the plugin sends the channel's Fallback session id (`new-api-opencode`). To forward the client's own session instead, turn on header passthrough for the channel (header override `{"*": true}`); a client's `x-opencode-session`, `Session-Id` or `x-conversation-id` header is then reused, checked in that order.

## Models and endpoints

| Endpoint | Notes |
| --- | --- |
| `POST /v1/chat/completions` | OpenAI-compatible chat completions. Available models follow the upstream account and pool. |
| `GET /v1/models` | The upstream model list, also used to fill the channel's models. |

The plugin pins no model names, so new upstream models appear after a model refresh. On the free pool the known free models include `hy4-flash-free`, `longcat-2.5-free` and `beam-free`; availability, daily limits and regions are decided by OpenCode Zen.

## Billing

The plugin has no price table. The gateway bills chat requests with your normal per-model prices for input and output tokens, using the usage the upstream reports.

## Example

```bash
curl https://gateway.example.com/v1/chat/completions \
  -H "Authorization: Bearer sk-..." \
  -H "Content-Type: application/json" \
  -d '{"model":"hy4-flash-free","messages":[{"role":"user","content":"Hello"}]}'
```

## Limits

- Requires a New API build with provider plugin support, v1.0.0-rc.52 or later.
- The Go endpoint rejects requests without `x-opencode-session` with a `MissingSessionID` error; keep the fallback session id set.
- Free models carry vendor-side limits, such as a daily request count, and some are region-restricted: `beam-free` is not available from mainland China.
- Go and Plus plans meter paid models in monthly allowance windows with 5-hour and weekly caps; over-limit requests return 429 and the gateway's retry settings decide the fallback channel.
