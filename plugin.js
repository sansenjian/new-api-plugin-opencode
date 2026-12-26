// OpenCode Go provider plugin for New API.
// Go rejects requests without x-opencode-session; reuse the client's session
// header when the channel passes headers through, derive one per conversation
// otherwise, and fall back to the configured id for stateless requests.
// OpenCode also asks clients to identify themselves with their own agent
// user agent, so the plugin sends one when the request carries none.

const SESSION_HEADERS = ["x-opencode-session", "session-id", "x-conversation-id"];
const DEFAULT_SESSION_ID = "new-api-opencode";
const DERIVED_SESSION_PREFIX = "new-api-opencode-";
const DEFAULT_USER_AGENT = "new-api-opencode/0.2.3";

// Only inference calls carry a conversation session. The model list and the
// balance request are read-only, and Go does not expect a session there.
const SESSION_PATH_SUFFIXES = ["/v1/chat/completions", "/v1/messages", "/v1/responses"];

const USAGE_METERS = [
  ["rolling", {en: "5-hour", zh: "5 小时"}],
  ["weekly", {en: "Weekly", zh: "每周"}],
  ["monthly", {en: "Monthly", zh: "每月"}],
];
const USAGE_CHECK_INTERVAL = 300;
const USAGE_MIN_WAIT = 60;
const USAGE_MAX_WAIT = 86400;
const USAGE_RESTORED_NOTIFY = {
  en: "Go usage window available again; channel enabled",
  zh: "Go 额度窗口已恢复；渠道已启用",
};

export const meta = {
  apiVersion: 1,
  key: "sansenjian_opencode",
  name: {en: "OpenCode Go", zh: "OpenCode Go"},
  icon: "text",
  version: "0.2.3",
  author: {name: "sansenjian", url: "https://github.com/sansenjian"},
  website: "https://github.com/sansenjian/new-api-plugin-opencode",
  description: {
    en: "Chat completions, Responses and Messages through OpenCode Go, with its session header, usage meters and quota auto-disable.",
    zh: "通过 OpenCode Go 提供聊天补全、Responses 与 Messages，自动补上会话头，显示额度窗口，并在额度用尽时自动禁用渠道。",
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
      autoDisableOnLimit: {
        type: "boolean",
        title: {en: "Disable when a usage window is exhausted", zh: "额度窗口用尽时自动禁用"},
        description: {
          en: "The scheduled hook checks the Go 5-hour, weekly and monthly usage windows and disables the key when any window is rate-limited or 100% used, restoring it after the window resets. Requires automatic disabling on the channel and a host with the scheduled plugin hook.",
          zh: "定时钩子检查 Go 的 5 小时、每周、每月额度窗口；任一窗口被限流或用尽 100% 时禁用该密钥，窗口重置后恢复。需要渠道开启自动禁用，且宿主支持插件定时钩子。",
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

function usageFromResponse(response) {
  const status = response && response.status;
  if (status !== 200) {
    return {error: `usage request failed with HTTP ${status}`};
  }
  let payload = response && response.body;
  if (payload === null || payload === undefined) payload = "";
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch (err) {
      return {error: `usage response is not JSON (HTTP ${status}): ${snippet(payload)}`};
    }
  }
  const usage = payload && payload.usage;
  if (!usage || typeof usage !== "object") {
    return {error: `usage response is missing usage (HTTP ${status}): ${snippet(payload)}`};
  }
  return {usage, payload};
}

export function parseBalance(ctx, response) {
  const parsed = usageFromResponse(response);
  if (parsed.error) return {error: parsed.error};
  const status = response && response.status;
  const usage = parsed.usage;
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
    return {error: `usage response has no meters: ${snippet(parsed.payload)}`};
  }
  return {windows};
}

function usageStates(usage) {
  const states = [];
  for (const [key, base] of USAGE_METERS) {
    const meter = usage[key];
    if (!meter || typeof meter !== "object") continue;
    const percent = clampPercent(meter.percent);
    const status = String(meter.status || "");
    const resetAt = Date.parse(meter.resetsAt);
    states.push({
      key,
      base,
      percent,
      limited: status === "rate-limited" || (percent !== null && percent >= 100),
      resetAt: Number.isFinite(resetAt) ? Math.floor(resetAt / 1000) : null,
    });
  }
  return states;
}

function quotaDetails(states, locale) {
  const parts = [];
  for (const state of states) {
    const name = state.base[locale] || state.base.en;
    if (state.limited) {
      parts.push(locale === "zh" ? `${name}已用尽` : `${name} exhausted`);
    } else if (state.percent !== null) {
      const left = 100 - state.percent;
      parts.push(locale === "zh" ? `${name}剩 ${left}%` : `${name} ${left}% left`);
    }
  }
  return parts.join(locale === "zh" ? "，" : ", ");
}

function limitNotify(states) {
  return {
    en: `Go usage limit reached (${quotaDetails(states, "en")}); channel disables until a window resets.`,
    zh: `Go 额度已达上限（${quotaDetails(states, "zh")}）；渠道禁用至窗口重置。`,
  };
}

function nextAfterLimit(states) {
  const now = Date.now() / 1000;
  let soonest = null;
  for (const state of states) {
    if (!state.limited || !Number.isFinite(state.resetAt) || state.resetAt <= now) continue;
    let wait = Math.round(state.resetAt - now + 5);
    if (wait < USAGE_MIN_WAIT) wait = USAGE_MIN_WAIT;
    if (wait > USAGE_MAX_WAIT) wait = USAGE_MAX_WAIT;
    if (soonest === null || wait < soonest) soonest = wait;
  }
  return soonest === null ? USAGE_CHECK_INTERVAL : soonest;
}

export function scheduled(ctx) {
  const config = ctx && ctx.config ? ctx.config : {};
  if (config.autoDisableOnLimit === false) {
    if (ctx && ctx.keyStatus === "auto_disabled") {
      return {next: 3600, keyStatus: "enabled", notify: USAGE_RESTORED_NOTIFY};
    }
    return {next: 3600};
  }
  const apiKey = ctx && typeof ctx.apiKey === "string" ? ctx.apiKey.trim() : "";
  if (apiKey === "") throw new Error("OpenCode API key is missing");
  const baseUrl = ctx && typeof ctx.baseUrl === "string" && ctx.baseUrl !== "" ? ctx.baseUrl : meta.baseUrl;
  const response = utils.fetch({
    url: baseUrl + "/v1/usage",
    headers: {Authorization: `Bearer ${apiKey}`},
  });
  const parsed = usageFromResponse(response);
  if (parsed.error) throw new Error(parsed.error);
  const states = usageStates(parsed.usage);
  if (states.length === 0) {
    throw new Error(`usage response has no meters: ${snippet(parsed.payload)}`);
  }
  const limited = [];
  for (const state of states) {
    if (state.limited) limited.push(state);
  }
  if (limited.length > 0) {
    const result = {next: nextAfterLimit(states)};
    if (ctx.keyStatus !== "auto_disabled") {
      result.keyStatus = "auto_disabled";
      result.notify = limitNotify(states);
    }
    return result;
  }
  if (ctx.keyStatus === "auto_disabled") {
    return {next: USAGE_CHECK_INTERVAL, keyStatus: "enabled", notify: USAGE_RESTORED_NOTIFY};
  }
  return {next: USAGE_CHECK_INTERVAL};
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
