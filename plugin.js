// OpenCode Go provider plugin for New API.
// Go rejects requests without x-opencode-session; reuse the client's session
// header when the channel passes headers through, derive one per conversation
// otherwise, and fall back to the configured id for stateless requests.
// OpenCode also asks clients to identify themselves with their own agent
// user agent, so the plugin sends one when the request carries none.

const SESSION_HEADERS = ["x-opencode-session", "session-id", "x-conversation-id"];
const DEFAULT_SESSION_ID = "new-api-opencode";
const DERIVED_SESSION_PREFIX = "new-api-opencode-";
const DEFAULT_USER_AGENT = "new-api-opencode/0.2.2";

// Only inference calls carry a conversation session. The model list and the
// balance request are read-only, and Go does not expect a session there.
const SESSION_PATH_SUFFIXES = ["/v1/chat/completions", "/v1/messages", "/v1/responses"];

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
  version: "0.2.2",
  author: {name: "sansenjian", url: "https://github.com/sansenjian"},
  website: "https://github.com/sansenjian/new-api-plugin-opencode",
  description: {
    en: "Chat completions, Responses and Messages through OpenCode Go, with its session header and usage meters.",
    zh: "通过 OpenCode Go 提供聊天补全、Responses 与 Messages，自动补上会话头，并把额度窗口显示为渠道余额。",
  },
  baseUrl: "https://opencode.ai/inference/go",
  models: ["deepseek-v4.1-flash"],
  relay: [
    {incoming_path: "/v1/chat/completions", upstream_path: "/openai/v1/chat/completions"},
    {incoming_path: "/v1/responses", upstream_path: "/openai/v1/responses"},
    {incoming_path: "/v1/messages", upstream_path: "/anthropic/v1/messages"},
    {incoming_path: "/v1/models", upstream_path: "/v1/models"},
  ],
  channelConfig: {
    type: "object",
    properties: {
      sessionId: {
        type: "string",
        title: {en: "Fallback session id", zh: "兜底会话 ID"},
        description: {
          en: "Sent when a request has no user message to derive a session id from.",
          zh: "请求没有可派生会话 ID 的用户消息时发送。",
        },
        default: DEFAULT_SESSION_ID,
      },
      perConversationSession: {
        type: "boolean",
        title: {en: "Session id per conversation", zh: "按对话区分会话 ID"},
        description: {
          en: "Derive a session id from the first user message so each conversation has its own. Turn off to always send the fallback session id.",
          zh: "根据首条用户消息派生会话 ID，使每个对话各自一个。关闭后始终发送兜底会话 ID。",
        },
        default: true,
      },
      userAgent: {
        type: "string",
        title: {en: "User-Agent", zh: "User-Agent"},
        description: {
          en: "Sent only when the request carries no User-Agent of its own. OpenCode asks clients to identify themselves with their own agent identity rather than a generic library name.",
          zh: "仅在请求本身未带 User-Agent 时发送。OpenCode 建议客户端用自己的 agent 标识，而不是通用库名。",
        },
        default: DEFAULT_USER_AGENT,
        maxLength: 128,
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

function hasHeader(headers, name) {
  for (const key of Object.keys(headers || {})) {
    if (key.toLowerCase() === name) return true;
  }
  return false;
}

function requestPath(url) {
  return String(url || "")
    .replace(/^[a-zA-Z][a-zA-Z0-9+.\-]*:\/\/[^/?#]*/, "")
    .split(/[?#]/)[0];
}

function isSessionPath(path) {
  for (const suffix of SESSION_PATH_SUFFIXES) {
    if (path.endsWith(suffix)) return true;
  }
  return false;
}

export function signRequest(ctx, request) {
  const headers = {};
  const requestHeaders = request && request.headers;
  if (!hasHeader(requestHeaders, "user-agent")) {
    const configured = ctx && ctx.config && typeof ctx.config.userAgent === "string" && ctx.config.userAgent.trim() !== ""
      ? ctx.config.userAgent.trim()
      : DEFAULT_USER_AGENT;
    headers["User-Agent"] = configured;
  }
  if (isSessionPath(requestPath(request && request.url))) {
    const configured = ctx && ctx.config && typeof ctx.config.sessionId === "string" && ctx.config.sessionId !== ""
      ? ctx.config.sessionId
      : DEFAULT_SESSION_ID;
    headers["x-opencode-session"] = forwardedSessionId(requestHeaders) || configured;
  }
  return {headers};
}

function partsText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts = [];
  for (const part of content) {
    if (part && typeof part.text === "string" && part.text !== "") parts.push(part.text);
  }
  return parts.join("\n");
}

function firstUserText(items) {
  if (!Array.isArray(items)) return "";
  for (const item of items) {
    if (!item || item.role !== "user") continue;
    const text = partsText(item.content);
    if (text !== "") return text;
  }
  return "";
}

// Chat and Messages bodies carry the conversation in messages; a Responses
// body carries it in input, a string or a list of items of the same shape.
function requestSeed(body) {
  if (!body || typeof body !== "object") return "";
  const fromMessages = firstUserText(body.messages);
  if (fromMessages !== "") return fromMessages;
  if (typeof body.input === "string") return body.input;
  return firstUserText(body.input);
}

// The host utils expose sha256 on every build this plugin targets; the rolling
// 32-bit hash stays as a fallback so the id stays defined without it. Both stay
// exact in doubles: (hash * factor) stays below 2^53, and >>> 0 folds it to
// 32 bits.
function hash32(text, seed, factor) {
  let hash = seed >>> 0;
  for (let index = 0; index < text.length; index++) {
    hash = ((hash * factor) ^ text.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function hex8(value) {
  return ("0000000" + value.toString(16)).slice(-8);
}

function sessionDigest(text) {
  if (typeof utils !== "undefined" && utils && typeof utils.sha256 === "function") {
    return String(utils.sha256(text)).slice(0, 16);
  }
  return hex8(hash32(text, 5381, 33)) + hex8(hash32(text, 2166136261, 131));
}

// The first user message is the part of a conversation that stays the same
// from turn to turn, so it names the conversation.
function conversationSessionId(text) {
  return DERIVED_SESSION_PREFIX + sessionDigest(text);
}

// prepareRequest runs before the channel's header overrides, so a client
// session header passed through by them, or a static override, replaces this
// derived one.
export function prepareRequest(ctx, request) {
  if (!ctx || !ctx.config || ctx.config.perConversationSession === false) return undefined;
  const text = requestSeed(request && request.body);
  if (text === "") return undefined;
  return {effects: [{type: "header.patch", set: {"x-opencode-session": conversationSessionId(text)}}]};
}

// The host sends balance requests without the channel key: its header override
// only pass-throughs client headers, and a balance query has no client request.
export function buildBalanceRequest(ctx) {
  const headers = {};
  const apiKey = ctx && typeof ctx.apiKey === "string" ? ctx.apiKey.trim() : "";
  if (apiKey !== "") headers.Authorization = `Bearer ${apiKey}`;
  return {method: "GET", path: "/v1/usage", headers};
}

function redact(text) {
  return String(text)
    .replace(/oc_sk_[A-Za-z0-9_\-]+/g, "[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9_\-\.]+/gi, "Bearer [REDACTED]");
}

function snippet(value) {
  let text;
  try {
    text = typeof value === "string" ? value : JSON.stringify(value);
  } catch (err) {
    text = String(value);
  }
  if (!text) return "(empty body)";
  text = redact(text);
  return text.length > 160 ? text.slice(0, 160) + "…" : text;
}

function clampPercent(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  if (number <= 0) return 0;
  if (number >= 100) return 100;
  return Math.round(number);
}

function meterName(base, meter) {
  if (String((meter && meter.status) || "") === "rate-limited") {
    return {en: base.en + " (rate limited)", zh: base.zh + "（已限流）"};
  }
  return base;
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
    return {error: `usage response is not JSON (HTTP ${status}): ${snippet(body)}`};
  }
  const usage = payload && payload.usage;
  if (!usage || typeof usage !== "object") {
    return {error: `usage response is missing usage (HTTP ${status}): ${snippet(payload)}`};
  }
  const windows = [];
  for (const [key, base] of USAGE_METERS) {
    const meter = usage[key];
    if (!meter || typeof meter !== "object") continue;
    const percent = clampPercent(meter.percent);
    if (percent === null) continue;
    const window = {name: meterName(base, meter), used: percent, limit: 100, unit: "%"};
    const resetAt = Date.parse(meter.resetsAt);
    if (Number.isFinite(resetAt)) window.resetAt = Math.floor(resetAt / 1000);
    windows.push(window);
  }
  if (windows.length === 0) {
    return {error: `usage response has no meters: ${snippet(payload)}`};
  }
  return {windows};
}

export function checkKey(ctx, key) {
  const value = typeof key === "string" ? key.trim() : "";
  if (value === "") {
    return {error: {en: "API key is empty", zh: "API 密钥为空"}};
  }
  if (/\s/.test(value)) {
    return {error: {en: "API key must not contain spaces or line breaks", zh: "API 密钥不能包含空格或换行"}};
  }
  if (value.length < 16) {
    return {error: {en: "This does not look like an OpenCode API key (too short)", zh: "这不像 OpenCode API 密钥（太短）"}};
  }
  return undefined;
}
