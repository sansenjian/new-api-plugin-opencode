---
changelogVersion: 1
plugin: "sansenjian_opencode"
version: "0.2.3"
locale: "zh-CN"
---
# Changelog

## [0.2.3]

### Added

- 定时额度自动禁用。插件的 `scheduled` 钩子每 5 分钟请求一次 `GET /v1/usage`；当 Go 的 5 小时、每周或每月窗口上报 `rate-limited` 或已用 100% 时，把该密钥标为自动禁用，并用本地化禁用原因列出已用尽的窗口与剩余额度。下一次检查排在最早用尽窗口的重置时间，没有任何窗口用尽后恢复密钥。查询失败会抛出，宿主在 15 分钟后重试，不改变密钥状态。
- 新增「额度窗口用尽时自动禁用」渠道设置，默认开启。关闭后不再定时请求用量，并会恢复此前由本插件自动禁用的密钥。宿主还需要开启自动禁用，并使用带 `scheduled` 钩子的 v1.0.0-rc.53 及以上构建。

### Changed

- 默认 `User-Agent` 现为 `new-api-opencode/0.2.3`。
- 用量响应解析同时接受宿主 `utils.fetch` 已从 JSON 解析好的响应体，供余额与定时钩子共用。

## [0.2.2]

### Added

- 新增 `User-Agent` 渠道设置。插件仅在请求本身未带 User-Agent 时发送；客户端自己的 agent 头始终优先。OpenCode 建议客户端用自己的 agent 标识而不是通用 SDK 或库名，并会监控滥用流量。
- 渠道保存时检查密钥形状：空密钥、含空白字符或短于 16 个字符的密钥会在发出任何请求之前被拒绝，并给出本地化提示。
- 余额失败信息会抹掉 `oc_sk_...` 密钥和 `Bearer` 令牌，并附带 160 字符的响应片段；上报 `status: "rate-limited"` 的额度窗口会标注「已限流」。

### Changed

- `x-opencode-session` 现在只发送到聊天、Responses 和 Messages 路径。模型列表与余额请求是只读的，Go 在那里不期望会话头。
- 构建提供宿主 `utils.sha256` 时用它派生会话 ID，原来的 32 位滚动哈希只作兜底。升级后同一对话派生的 ID 会改变一次，该对话的提示缓存因此冷启动；路由亲和性不受影响。
- `GET /v1/usage` 返回的百分比会被钳制到 0–100 并取整，越界的上游数值不会再渲染出异常的余额窗口。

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
