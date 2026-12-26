---
changelogVersion: 1
plugin: "sansenjian_opencode"
version: "0.2.3"
locale: "en"
translations:
  zh-CN: CHANGELOG.zh-CN.md
---
# Changelog

## [0.2.3]

### Added

- Scheduled quota auto-disable. The plugin's `scheduled` hook queries `GET /v1/usage` every 5 minutes and marks the key automatically disabled when the 5-hour, weekly or monthly Go meter reports `rate-limited` or 100% used, with a localized disable reason naming the exhausted windows and remaining allowance. It schedules the next check at the earliest exhausted window's reset time and restores the key once no window is exhausted. Query failures throw, so the host retries in 15 minutes without changing the key status.
- The `Disable when a usage window is exhausted` channel setting, on by default. Turn it off to skip scheduled usage queries and restore a key the plugin had automatically disabled. The host must also have automatic disabling on and a v1.0.0-rc.53 build with the `scheduled` hook.

### Changed

- The default `User-Agent` is now `new-api-opencode/0.2.3`.
- The usage response parser also accepts a body already parsed from JSON by the host `utils.fetch`, so the balance and scheduled hooks share it.

## [0.2.2]

### Added

- A `User-Agent` channel setting. The plugin sends it only when the request carries no User-Agent of its own; a client's own agent header keeps winning. OpenCode asks clients to identify themselves with their own agent identity rather than a generic SDK or library name, and monitors traffic for abuse.
- A key shape check when a channel is saved: an empty key, a key containing whitespace or a key shorter than 16 characters is rejected with a localized message before any request is made.
- Balance failure messages now redact `oc_sk_...` keys and `Bearer` tokens and show a 160-character body snippet, and a meter that reports `status: "rate-limited"` is labeled as rate limited.

### Changed

- `x-opencode-session` is now sent only on the chat, Responses and Messages paths. The model list and the balance request are read-only, and Go does not expect a session there.
- Session ids are derived with the host `utils.sha256` when the build provides it, keeping the previous 32-bit rolling hash only as a fallback. Derived ids for the same conversation therefore change once on upgrade, so a conversation's prompt cache starts cold; routing affinity is unaffected.
- Usage percentages from `GET /v1/usage` are clamped to 0–100 and rounded, so an out-of-range upstream value can no longer render a broken balance window.

## [0.2.0]

### Added

- Serve `POST /v1/responses` at `POST /openai/v1/responses` and `POST /v1/messages` at `POST /anthropic/v1/messages`, both with converter `none`: the gateway speaks both formats natively and translates per model, and the host parses, streams and bills both. The `/v1/responses` route also lets the channel serve Responses WebSocket when that setting is on.

### Changed

- Derive `x-opencode-session` per conversation from the first user message of a chat, Responses or Messages body, so each conversation keeps its own routing and prompt-cache affinity by default. A request without a user message, or a channel with Session id per conversation turned off, sends the fallback session id. A client session header passed through by the channel header override, and a static header override, still win.

## [0.1.5]

### Fixed

- Send the channel key as `Authorization: Bearer <key>` on the balance request. The host starts a balance request from empty headers, and a channel whose header override only pass-throughs client headers has no client request to copy from, so `GET /v1/usage` went out unauthenticated and failed with HTTP 401.

## [0.1.4]

### Fixed

- Seed `deepseek-v4.1-flash` in the plugin metadata. The channel form reads the model list as soon as the plugin is selected, so an absent list crashed the page; other Go models still appear after a model refresh.

## [0.1.3]

### Added

- Channel balance support: the plugin queries `GET /v1/usage` and reports the Go 5-hour, weekly and monthly allowance windows as balance windows.

## [0.1.2]

### Added

- OpenCode Go provider channel: chat completions at upstream path `/openai/v1/chat/completions` and the model list at `/v1/models`, served from `https://opencode.ai/inference/go`.
- Automatic `x-opencode-session` header: a client session header is reused in priority order when the channel passes headers through, otherwise the configurable fallback session id is sent.

### Changed

- Targets the current OpenCode gateways. The pay-as-you-go Console gateway and its free models are out of scope; those free models return HTTP 403 outside the OpenCode client.
