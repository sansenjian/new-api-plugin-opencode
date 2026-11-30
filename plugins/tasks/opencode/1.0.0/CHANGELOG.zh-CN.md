---
changelogVersion: 1
plugin: "opencode"
version: "1.0.0"
locale: "zh-CN"
---
# Changelog

## [1.0.0]

### Added

- 通过 OpenCode Zen 提供 `POST /v1/chat/completions` 与 `GET /v1/models`，渠道 Base URL 决定使用 Go 池还是免费池。
- 自动发送 Zen Go 端点要求的 `x-opencode-session` 头：渠道开启 header 透传时复用客户端的会话头，否则使用可配置的兜底会话 ID。
