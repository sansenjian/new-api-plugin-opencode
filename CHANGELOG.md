---
changelogVersion: 1
plugin: "sansenjian_opencode"
version: "0.2.0"
locale: "en"
translations:
  zh-CN: CHANGELOG.zh-CN.md
---
# Changelog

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
