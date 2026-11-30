---
changelogVersion: 1
plugin: "sansenjian_opencode"
version: "0.1.3"
locale: "zh-CN"
---
# Changelog

## [0.1.3]

### Added

- 支持渠道余额查询：插件请求 `GET /v1/usage`，把 Go 的 5 小时、每周、每月额度窗口显示为余额窗口。

## [0.1.2]

### Added

- OpenCode Go 渠道：聊天补全走上游路径 `/openai/v1/chat/completions`，模型列表走 `/v1/models`，网关为 `https://opencode.ai/inference/go`。
- 自动填充 `x-opencode-session` 头：渠道开启 header 透传时按优先级复用客户端会话头，否则发送可配置的兜底会话 ID。

### Changed

- 对接当前的 OpenCode 网关。按量付费的 Console 网关及其免费模型不在范围内；这些免费模型在 OpenCode 客户端之外返回 HTTP 403。
