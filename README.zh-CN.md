---
locale: zh-CN
---
# OpenCode Go

**[English](README.md)** | 简体中文

本插件把 **OpenCode Go**（OpenCode 的订阅网关）接入为一个 New API 渠道：提供聊天补全、Responses、Messages 和模型列表，并自动补上 Go 要求的 `x-opencode-session` 头。

它不是按量付费的 Console（Zen）网关。那边的免费模型只允许 OpenCode 客户端使用，从 New API 或其他客户端调用会返回 HTTP 403。

## 渠道设置

- 渠道类型选 Task Plugin（任务插件，type 61）。
- 绑定本插件（`sansenjian_opencode`），粘贴 **Go 订阅**对应的 API Key（`oc_sk_...`）。静态密钥以 `Authorization: Bearer` 发送。保存渠道时会检查密钥，空密钥、含空白字符或过短的密钥会直接被拒绝。
- API 地址为 `https://opencode.ai/inference/go`，保持该 Base URL；Go 网关就是本插件的目标。
- 可选 User-Agent：OpenCode 建议客户端用自己的 agent 标识而不是通用 SDK 或库名，因此请求本身未带 User-Agent 时插件会发送 `new-api-opencode/<版本>`。客户端自己的 agent 头始终优先，渠道设置可替换默认字符串。

会话头会自动填充，且只发往聊天、Responses 和 Messages 路径；模型列表与余额请求不带会话头。默认按对话从聊天、Responses 或 Messages 请求体的首条用户消息派生会话 ID，使每个对话各自拥有路由与提示缓存的亲和性；没有用户消息的请求发送渠道设置里的「兜底会话 ID」（`new-api-opencode`），关闭「按对话区分会话 ID」后则每个请求都发送该兜底 ID。如果希望转发客户端自己的会话，请在渠道上开启 header 透传（header 覆盖设为 `{"*": true}`），此时客户端的 `x-opencode-session`、`Session-Id`、`x-conversation-id` 会按该顺序被优先复用；静态 `x-opencode-session` header 覆盖同样会取代派生值。

## 模型与接口

| 接口 | 上游路径 | 说明 |
| --- | --- | --- |
| `POST /v1/chat/completions` | `POST /openai/v1/chat/completions` | OpenAI 兼容的聊天补全。 |
| `POST /v1/responses` | `POST /openai/v1/responses` | OpenAI Responses，上游原生支持；开启 Responses WebSocket 设置后渠道也可服务该协议。 |
| `POST /v1/messages` | `POST /anthropic/v1/messages` | Anthropic Messages，上游原生支持；渠道密钥以 `Authorization: Bearer` 发送，`anthropic-version` 由宿主补齐。 |
| `GET /v1/models` | `GET /v1/models` | 上游模型列表，同时用于填充渠道的模型。 |

每个文本模型都可以通过这三种 API 调用；以模型非原生格式发来的请求由网关自动转换。

插件在选中时会预填 `deepseek-v4.1-flash`，上游新增模型在刷新模型后即可看到。Go 池包含 `deepseek-v4.1-flash`、Kimi K3、GLM 5.3、Qwen3.8、MiniMax M3 等开源编码模型，以及部分 Claude、GPT、Gemini 模型。

## 计费

插件没有自己的价格表。网关按你为各模型设置的输入/输出 token 价格计费，用量以上游返回的 usage 为准。

## 余额

New API 的渠道余额查询会用渠道密钥请求 `GET /v1/usage`，把 Go 的三档计量显示为余额窗口：5 小时、每周、每月，各自带已用百分比和重置时间。Go 只提供百分比、不提供美元金额，因此渠道没有美元余额，也不会触发按零余额自动禁用。百分比会被钳制到 0–100 并取整，上报 `rate-limited` 的窗口会标注「已限流」，查询失败时的错误片段会抹掉密钥和令牌。

插件还导出了 New API 的 `scheduled` 定时钩子（需 v1.0.0-rc.53 及以上）。渠道与密钥启用期间，它每 5 分钟请求一次 `GET /v1/usage`。当 5 小时、每周或每月任一窗口上报 `rate-limited` 或已用 100% 时，钩子把该密钥标为自动禁用；本地化的禁用原因会列出已用尽的窗口以及每周/每月的剩余百分比，并把下一次检查排在最早用尽窗口的重置时间（宿主会钳制到最多 24 小时）。当没有任何窗口用尽时，钩子会恢复被自动禁用的密钥，并回到 5 分钟一次的检查。查询失败或用量响应异常时会抛出，宿主在 15 分钟后重试，不改变密钥状态。渠道设置**额度窗口用尽时自动禁用**（默认开启）可关闭该行为；关闭后钩子不再请求用量，并会恢复此前由本插件自动禁用的密钥。宿主还需要在渠道上开启自动禁用才会应用该密钥状态。

![渠道余额弹窗，显示 5 小时、每周、每月三档 Go 额度](docs/balance.png)

## 示例

```bash
curl https://gateway.example.com/v1/chat/completions \
  -H "Authorization: Bearer sk-..." \
  -H "Content-Type: application/json" \
  -d '{"model":"deepseek-v4.1-flash","messages":[{"role":"user","content":"你好"}]}'
```

## 限制

- 需要支持 provider 插件的新版 New API，v1.0.0-rc.52 及以上；定时额度自动禁用钩子需要 v1.0.0-rc.53 及以上。
- 仅适用于 Go 订阅：没有有效 Go 订阅的密钥会返回 403 及授权错误。
- Go 缺少 `x-opencode-session` 会被拒绝；请保留兜底会话 ID。Go 还建议客户端以自己的 agent User-Agent 标识身份，且会监控滥用。
- Go 的付费模型共享一份额度：5 小时窗口上限为月额度的 20%，每周窗口上限为 50%，每周一 00:00 UTC 重置。响应携带 `opencode.allowance`；超限返回 429，除非开启 Extra Usage 回落到工作区 credits。
- 免费模型只能在 OpenCode 客户端内使用，从 New API 调用返回 403；免费模型另有供应商侧每日限额与地区限制，例如 `beam-free` 在中国大陆不可用。
- 工作区隐私设置对 Go 生效。来自中国的请求默认允许，但启用 DeepSeek V4.1 或 LongCat 需要在 Settings › Privacy 里选择 Global。

## 范围说明

本插件只对接 Go 网关。如果把渠道 Base URL 改为 `https://opencode.ai/inference`，也能访问按量付费网关，但那不属于本插件的预期用法，且免费模型从 New API 依旧不可用。
