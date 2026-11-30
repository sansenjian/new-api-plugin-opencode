---
changelogVersion: 1
plugin: "sansenjian_opencode"
version: "1.1.1"
locale: "en"
translations:
  zh-CN: CHANGELOG.zh-CN.md
---
# Changelog

## [1.1.1]

### Changed

- State the scope up front: this plugin serves the OpenCode Go subscription gateway only. The pay-as-you-go Console gateway is outside its intended use, and its free models return HTTP 403 from New API.

## [1.1.0]

### Changed

- Target the current OpenCode gateways: default Base URL `https://opencode.ai/inference/go`, chat completions at upstream path `/openai/v1/chat/completions`.
- Rename the display name to OpenCode Go and correct the docs: the pay-as-you-go gateway is `https://opencode.ai/inference`, and its free models return HTTP 403 outside the OpenCode client.
- Use `deepseek-v4.1-flash` from the Go pool in the example.

### Fixed

- The changelog `plugin` identifier now matches the plugin key `sansenjian_opencode`, as marketplace validation requires.

## [1.0.0]

### Added

- Serve `POST /v1/chat/completions` and `GET /v1/models` through OpenCode Zen, with the channel Base URL choosing the Go pool or the free pool.
- Send the `x-opencode-session` header the Zen Go endpoint requires, reusing a client session header when the channel passes one through and the configurable fallback session id otherwise.
