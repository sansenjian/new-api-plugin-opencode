---
changelogVersion: 1
plugin: "sansenjian_opencode"
version: "0.2.0"
locale: "zh-CN"
---
# Changelog

## [0.2.0]

### Added

- 在 `POST /openai/v1/responses` 提供 `POST /v1/responses`，在 `POST /anthropic/v1/messages` 提供 `POST /v1/messages`，均使用转换器 `none`：网关原生支持这两种格式并按模型自动转换，宿主负责解析、流式与计费。`/v1/responses` 路由同时使渠道在开启 Responses WebSocket 设置后可直接服务该协议。

### Changed

- 按对话从聊天、Responses 或 Messages 请求体的首条用户消息派生 `x-opencode-session`，默认让每个对话各自拥有路由与提示缓存的亲和性。没有用户消息的请求，或关闭「按对话区分会话 ID」的渠道，发送兜底会话 ID；渠道 header 覆盖透传的客户端会话头、以及静态 header 覆盖，仍然优先。

## [0.1.5]

### Fixed

- 余额请求带上 `Authorization: Bearer <key>`。宿主发出余额请求时 header 是空的，而渠道的 header 覆盖只做客户端头透传，余额查询又没有客户端请求可透传，导致 `GET /v1/usage` 未带鉴权、返回 HTTP 401。

## [0.1.4]

### Fixed

- 在插件元数据中声明初始模型 `deepseek-v4.1-flash`。渠道表单在选中插件的瞬间就读取模型列表，缺失该字段会导致页面崩溃；其余 Go 模型在刷新模型后照常出现。

## [0.1.3]

### Added

- 支持渠道余额查询：插件请求 `GET /v1/usage`，把 Go 的 5 小时、每周、每月额度窗口显示为余额窗口。

## [0.1.2]

### Added

- OpenCode Go 渠道：聊天补全走上游路径 `/openai/v1/chat/completions`，模型列表走 `/v1/models`，网关为 `https://opencode.ai/inference/go`。
- 自动填充 `x-opencode-session` 头：渠道开启 header 透传时按优先级复用客户端会话头，否则发送可配置的兜底会话 ID。

### Changed

- 对接当前的 OpenCode 网关。按量付费的 Console 网关及其免费模型不在范围内；这些免费模型在 OpenCode 客户端之外返回 HTTP 403。
