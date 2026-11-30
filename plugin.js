// OpenCode Go provider plugin for New API.
// Go rejects requests without x-opencode-session; reuse the client's session
// header when the channel passes headers through, otherwise send the fallback.

const SESSION_HEADERS = ["x-opencode-session", "session-id", "x-conversation-id"];
const DEFAULT_SESSION_ID = "new-api-opencode";

const USAGE_METERS = [
  ["rolling", {en: "5-hour", zh: "5 小时"}],
  ["weekly", {en: "Weekly", zh: "每周"}],
  ["monthly", {en: "Monthly", zh: "每月"}],
];

export const meta = {
  apiVersion: 1,
  key: "sansenjian_opencode",
  name: {en: "OpenCode Go", zh: "OpenCode Go"},
  icon: "text",
  version: "0.1.3",
  author: {name: "sansenjian", url: "https://github.com/sansenjian"},
  description: {
    en: "Chat completions and model list through OpenCode Go, with its session header and usage meters.",
    zh: "通过 OpenCode Go 提供聊天补全与模型列表，自动补上会话头，并把额度窗口显示为渠道余额。",
  },
  baseUrl: "https://opencode.ai/inference/go",
  relay: [
    {incoming_path: "/v1/chat/completions", upstream_path: "/openai/v1/chat/completions"},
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
    en: "OpenCode API key (oc_sk_...)",
    zh: "OpenCode API Key（oc_sk_...）",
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

export function buildBalanceRequest(ctx) {
  return {method: "GET", path: "/v1/usage"};
}

export function parseBalance(ctx, response) {
  const status = response && response.status;
  if (status !== 200) {
    return {error: `usage request failed with HTTP ${status}`};
  }
  const body = response && typeof response.body === "string" ? response.body : "";
  let payload;
  try {
    payload = JSON.parse(body);
  } catch (err) {
    return {error: "usage response is not JSON"};
  }
  const usage = payload && payload.usage;
  if (!usage || typeof usage !== "object") {
    return {error: "usage response is missing usage"};
  }
  const windows = [];
  for (const [key, name] of USAGE_METERS) {
    const meter = usage[key];
    if (!meter || typeof meter !== "object") continue;
    const percent = Number(meter.percent);
    if (!Number.isFinite(percent)) continue;
    const window = {name, used: percent, limit: 100, unit: "%"};
    const resetAt = Date.parse(meter.resetsAt);
    if (Number.isFinite(resetAt)) window.resetAt = Math.floor(resetAt / 1000);
    windows.push(window);
  }
  if (windows.length === 0) {
    return {error: "usage response has no meters"};
  }
  return {windows};
}
