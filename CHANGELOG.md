---
changelogVersion: 1
plugin: "sansenjian_opencode"
version: "0.1.3"
locale: "en"
translations:
  zh-CN: CHANGELOG.zh-CN.md
---
# Changelog

## [0.1.3]

### Added

- Channel balance support: the plugin queries `GET /v1/usage` and reports the Go 5-hour, weekly and monthly allowance windows as balance windows.

## [0.1.2]

### Added

- OpenCode Go provider channel: chat completions at upstream path `/openai/v1/chat/completions` and the model list at `/v1/models`, served from `https://opencode.ai/inference/go`.
- Automatic `x-opencode-session` header: a client session header is reused in priority order when the channel passes headers through, otherwise the configurable fallback session id is sent.

### Changed

- Targets the current OpenCode gateways. The pay-as-you-go Console gateway and its free models are out of scope; those free models return HTTP 403 outside the OpenCode client.
