---
changelogVersion: 1
plugin: "opencode"
version: "1.0.0"
locale: "en"
translations:
  zh-CN: CHANGELOG.zh-CN.md
---
# Changelog

## [1.0.0]

### Added

- Serve `POST /v1/chat/completions` and `GET /v1/models` through OpenCode Zen, with the channel Base URL choosing the Go pool or the free pool.
- Send the `x-opencode-session` header the Zen Go endpoint requires, reusing a client session header when the channel passes one through and the configurable fallback session id otherwise.
