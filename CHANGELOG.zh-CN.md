---
changelogVersion: 1
plugin: "sansenjian_opencode"
version: "1.1.1"
locale: "zh-CN"
---
# Changelog

## [1.1.1]

### Changed

- 开篇明确范围：本插件只对接 OpenCode Go 订阅网关。按量付费的 Console 网关不在预期用法内，其免费模型从 New API 调用返回 HTTP 403。

## [1.1.0]

### Changed

- 对接当前的 OpenCode 网关：默认 Base URL 改为 `https://opencode.ai/inference/go`，聊天补全上游路径改为 `/openai/v1/chat/completions`。
- 显示名改为 OpenCode Go，并修正文档：按量付费网关是 `https://opencode.ai/inference`，其免费模型在 OpenCode 客户端之外返回 HTTP 403。
- 示例改用 Go 池的 `deepseek-v4.1-flash`。

### Fixed

- CHANGELOG 的 `plugin` 标识改为与插件 key `sansenjian_opencode` 一致，满足市场校验。

## [1.0.0]

### Added

- 通过 OpenCode Zen 提供 `POST /v1/chat/completions` 与 `GET /v1/models`，渠道 Base URL 决定使用 Go 池还是免费池。
- 自动发送 Zen Go 端点要求的 `x-opencode-session` 头：渠道开启 header 透传时复用客户端的会话头，否则使用可配置的兜底会话 ID。
