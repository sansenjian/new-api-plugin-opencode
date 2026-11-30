---
locale: zh-CN
---
# OpenCode Zen

**[English](README.md)** | 简体中文

把 OpenCode Zen 接入为一个渠道：提供聊天补全和模型列表，并自动补上 Go 端点要求的 `x-opencode-session` 头。

## 渠道设置

- 渠道类型选 Task Plugin（任务插件，type 61）。
- 绑定本插件（`sansenjian_opencode`），粘贴 OpenCode 控制台里的 API Key（`oc_sk_...`）。静态密钥以 `Authorization: Bearer` 发送。
- 默认 API 地址是 `https://opencode.ai/zen/go`，即 Go 订阅池。使用免费池时，把渠道 Base URL 改为 `https://opencode.ai/zen/v1`。

会话头会自动填充。默认发送渠道设置里的「兜底会话 ID」（`new-api-opencode`）。如果希望转发客户端自己的会话，请在渠道上开启 header 透传（header 覆盖设为 `{"*": true}`），此时客户端的 `x-opencode-session`、`Session-Id`、`x-conversation-id` 会按该顺序被优先复用。

## 模型与接口

| 接口 | 说明 |
| --- | --- |
| `POST /v1/chat/completions` | OpenAI 兼容的聊天补全，可用模型取决于上游账号与所选的池。 |
| `GET /v1/models` | 上游模型列表，同时用于填充渠道的模型。 |

插件不固定模型名，上游新增模型在刷新模型后即可看到。免费池已知的免费模型包括 `hy4-flash-free`、`longcat-2.5-free`、`beam-free`；可用性、每日额度和地区限制由 OpenCode Zen 决定。

## 计费

插件没有自己的价格表。网关按你为各模型设置的输入/输出 token 价格计费，用量以上游返回的 usage 为准。

## 示例

```bash
curl https://gateway.example.com/v1/chat/completions \
  -H "Authorization: Bearer sk-..." \
  -H "Content-Type: application/json" \
  -d '{"model":"hy4-flash-free","messages":[{"role":"user","content":"你好"}]}'
```

## 限制

- 需要支持 provider 插件的新版 New API，v1.0.0-rc.52 及以上。
- Go 端点缺少 `x-opencode-session` 会返回 `MissingSessionID` 错误；请保留兜底会话 ID。
- 免费模型有供应商侧限制，例如每日请求次数；部分模型有地区限制，`beam-free` 在中国大陆不可用。
- Go、Plus 套餐的付费模型按月度额度窗口计量，含 5 小时与每周上限；超限返回 429，由网关的重试设置决定降级渠道。
