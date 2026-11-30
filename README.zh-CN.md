---
locale: zh-CN
---
# OpenCode Go

**[English](README.md)** | 简体中文

把 OpenCode Go 订阅接入为一个渠道：提供聊天补全和模型列表，并自动补上 Go 要求的 `x-opencode-session` 头。

## 两套网关

OpenCode 有两套独立的网关，本插件默认对接 Go。

| 套餐 | Base URL | 计费 |
| --- | --- | --- |
| Go（默认） | `https://opencode.ai/inference/go` | 月度订阅。付费模型共享一份额度：5 小时窗口上限为月额度的 20%，每周窗口上限为 50%。 |
| 按量付费 | `https://opencode.ai/inference` | 按请求扣 credits。免费模型仅在 OpenCode 客户端内可用，其他客户端返回 HTTP 403。 |

两套网关使用同一种 `oc_sk_...` 密钥和相同的请求路径，切换套餐只需修改渠道 Base URL。

## 渠道设置

- 渠道类型选 Task Plugin（任务插件，type 61）。
- 绑定本插件（`sansenjian_opencode`），粘贴 OpenCode 控制台里的 API Key（`oc_sk_...`）。静态密钥以 `Authorization: Bearer` 发送。
- 订阅 Go 时保持 Base URL 为 `https://opencode.ai/inference/go`。

会话头会自动填充。默认发送渠道设置里的「兜底会话 ID」（`new-api-opencode`）。如果希望转发客户端自己的会话，请在渠道上开启 header 透传（header 覆盖设为 `{"*": true}`），此时客户端的 `x-opencode-session`、`Session-Id`、`x-conversation-id` 会按该顺序被优先复用。

## 模型与接口

| 接口 | 上游路径 | 说明 |
| --- | --- | --- |
| `POST /v1/chat/completions` | `POST /openai/v1/chat/completions` | OpenAI 兼容的聊天补全。 |
| `GET /v1/models` | `GET /v1/models` | 上游模型列表，同时用于填充渠道的模型。 |

插件不固定模型名，上游新增模型在刷新模型后即可看到。Go 池包含 `deepseek-v4.1-flash`、Kimi K3、GLM 5.3、Qwen3.8、MiniMax M3 等开源编码模型，以及部分 Claude、GPT、Gemini 模型。

## 计费

插件没有自己的价格表。网关按你为各模型设置的输入/输出 token 价格计费，用量以上游返回的 usage 为准。

## 示例

```bash
curl https://gateway.example.com/v1/chat/completions \
  -H "Authorization: Bearer sk-..." \
  -H "Content-Type: application/json" \
  -d '{"model":"deepseek-v4.1-flash","messages":[{"role":"user","content":"你好"}]}'
```

## 限制

- 需要支持 provider 插件的新版 New API，v1.0.0-rc.52 及以上。
- Go 缺少 `x-opencode-session` 会被拒绝；请保留兜底会话 ID。Go 还要求流量看起来像编码 agent，并以自己的 User-Agent 标识身份，且会监控滥用。
- Go 的付费模型共享一份额度：5 小时窗口上限为月额度的 20%，每周窗口上限为 50%，每周一 00:00 UTC 重置。响应携带 `opencode.allowance`；超限返回 429，除非开启 Extra Usage 回落到工作区 credits。
- 未订阅 Go 的密钥会返回 403 及授权错误。
- 免费模型只能在 OpenCode 客户端内使用，其他客户端返回 403；免费模型另有供应商侧每日限额与地区限制，例如 `beam-free` 在中国大陆不可用。
- 工作区隐私设置对 Go 生效。来自中国的请求默认允许，但启用 DeepSeek V4.1 或 LongCat 需要在 Settings › Privacy 里选择 Global。
