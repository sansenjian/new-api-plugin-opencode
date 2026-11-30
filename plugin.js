// OpenCode Zen provider plugin for New API.
// The Zen Go endpoint rejects requests without x-opencode-session; reuse the
// client's session header when the channel passes headers through, otherwise
// send the configured fallback value.

const SESSION_HEADERS = ["x-opencode-session", "session-id", "x-conversation-id"];
const DEFAULT_SESSION_ID = "new-api-opencode";

export const meta = {
  apiVersion: 1,
  key: "sansenjian_opencode",
  name: {en: "OpenCode Zen", zh: "OpenCode Zen"},
  icon: "text",
  version: "1.0.0",
  author: {name: "sansenjian", url: "https://github.com/sansenjian"},
  description: {
    en: "Chat completions and model list through OpenCode Zen, with the session header its Go endpoint requires.",
    zh: "通过 OpenCode Zen 提供聊天补全与模型列表，自动补上 Go 端点要求的会话头。",
  },
  baseUrl: "https://opencode.ai/zen/go",
  relay: [
    {incoming_path: "/v1/chat/completions", upstream_path: "/v1/chat/completions"},
    {incoming_path: "/v1/models", upstream_path: "/v1/models"},
  ],
  channelConfig: {
    type: "object",
    properties: {
      sessionId: {
        type: "string",
        title: {en: "Fallback session id", zh: "兜底会话 ID"},
        default: DEFAULT_SESSION_ID,
      },
    },
  },
  keyHint: {
    en: "OpenCode Zen API key (oc_sk_...)",
    zh: "OpenCode Zen API Key（oc_sk_...）",
  },
};

function forwardedSessionId(headers) {
  const byLowerName = {};
  for (const [name, value] of Object.entries(headers || {})) {
    if (typeof value !== "string" || value === "") continue;
    const lower = name.toLowerCase();
    if (!(lower in byLowerName)) byLowerName[lower] = value;
  }
  for (const name of SESSION_HEADERS) {
    if (byLowerName[name]) return byLowerName[name];
  }
  return null;
}

export function signRequest(ctx, request) {
  const configured = ctx && ctx.config && typeof ctx.config.sessionId === "string" && ctx.config.sessionId !== ""
    ? ctx.config.sessionId
    : DEFAULT_SESSION_ID;
  const sessionId = forwardedSessionId(request && request.headers) || configured;
  return {headers: {"x-opencode-session": sessionId}};
}
