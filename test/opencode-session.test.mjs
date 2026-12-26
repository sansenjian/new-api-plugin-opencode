import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { meta, signRequest, prepareRequest, buildBalanceRequest, parseBalance, scheduled, checkKey } from "../plugin.js";

globalThis.utils = {
  sha256: (data) => createHash("sha256").update(String(data)).digest("hex"),
};

const GATEWAY = "https://opencode.ai/inference/go";
const CHAT_URL = `${GATEWAY}/openai/v1/chat/completions`;
const session = (headers, config, url = CHAT_URL) =>
  signRequest({config}, {headers, url}).headers["x-opencode-session"];
const userAgent = (headers, config) =>
  signRequest({config}, {headers, url: CHAT_URL}).headers["User-Agent"];

const derived = (body, config = {}) => {
  const prepared = prepareRequest({config}, {body, headers: {}});
  return prepared && prepared.effects[0].set["x-opencode-session"];
};

const secondsFromNow = (seconds) => new Date(Date.now() + seconds * 1000).toISOString();
const meter = (percent, resetIn, status = "ok") => ({status, percent, resetsAt: secondsFromNow(resetIn)});
const usage = (rolling, weekly, monthly) => ({usage: {rolling, weekly, monthly}});
const schedule = (response, ctx = {}) => {
  const requests = [];
  const previousFetch = globalThis.utils.fetch;
  globalThis.utils.fetch = (request) => {
    requests.push(request);
    return response;
  };
  try {
    const result = scheduled({
      baseUrl: GATEWAY,
      apiKey: "oc_sk_test",
      config: {},
      keyStatus: "enabled",
      ...ctx,
    });
    return {result, requests};
  } finally {
    globalThis.utils.fetch = previousFetch;
  }
};

test("declares the provider routes over the Go gateway", () => {
  assert.equal(meta.key, "sansenjian_opencode");
  assert.equal(meta.version, "0.2.3");
  assert.equal(meta.baseUrl, "https://opencode.ai/inference/go");
  assert.equal(meta.website, "https://github.com/sansenjian/new-api-plugin-opencode");
  assert.deepEqual(meta.models, ["deepseek-v4.1-flash"]);
  assert.deepEqual(
    meta.relay.map((route) => [route.incoming_path, route.upstream_path]),
    [
      ["/v1/chat/completions", "/openai/v1/chat/completions"],
      ["/v1/responses", "/openai/v1/responses"],
      ["/v1/messages", "/anthropic/v1/messages"],
      ["/v1/models", "/v1/models"],
    ],
  );
  assert.equal(meta.channelConfig.properties.perConversationSession.default, true);
  assert.equal(meta.channelConfig.properties.autoDisableOnLimit.default, true);
  assert.equal(meta.channelConfig.properties.userAgent.default, "new-api-opencode/0.2.3");
});

test("falls back to the configured session id", () => {
  assert.equal(session({}, {sessionId: "fallback"}), "fallback");
  assert.equal(session({}, undefined), "new-api-opencode");
});

test("reuses the client session header in priority order", () => {
  assert.equal(session({"x-opencode-session": "a", "Session-Id": "b", "x-conversation-id": "c"}, {sessionId: "f"}), "a");
  assert.equal(session({"Session-Id": "b", "x-conversation-id": "c"}, {sessionId: "f"}), "b");
  assert.equal(session({"x-conversation-id": "c"}, {sessionId: "f"}), "c");
});

test("matches session header names case-insensitively", () => {
  assert.equal(session({"Session-ID": "sid"}, {sessionId: "f"}), "sid");
  assert.equal(session({"X-OpenCode-Session": "xs"}, {sessionId: "f"}), "xs");
});

test("ignores empty session header values", () => {
  assert.equal(session({"x-opencode-session": "", "Session-Id": ""}, {sessionId: "f"}), "f");
});

test("sends the session header only on inference paths", () => {
  assert.equal(session({}, {}, `${GATEWAY}/v1/models`), undefined);
  assert.equal(session({}, {}, `${GATEWAY}/v1/usage`), undefined);
  assert.equal(session({}, {}, `${GATEWAY}/openai/v1/chat/completions`), "new-api-opencode");
  assert.equal(session({}, {}, `${GATEWAY}/openai/v1/responses`), "new-api-opencode");
  assert.equal(session({}, {}, `${GATEWAY}/anthropic/v1/messages`), "new-api-opencode");
  assert.equal(session({}, {}, `${CHAT_URL}?stream=true`), "new-api-opencode");
});

test("sends its own User-Agent only when the request carries none", () => {
  assert.equal(userAgent({}, undefined), "new-api-opencode/0.2.3");
  assert.equal(userAgent({}, {userAgent: "my-agent/9"}), "my-agent/9");
  assert.equal(userAgent({}, {userAgent: "   "}), "new-api-opencode/0.2.3");
  assert.equal(userAgent({"user-agent": "client/1"}, undefined), undefined);
  assert.equal(userAgent({"User-Agent": "client/2"}, {userAgent: "my-agent/9"}), undefined);
});

test("derives a session id per conversation from the first user message", () => {
  const prepared = prepareRequest(
    {config: {}},
    {body: {messages: [{role: "system", content: "workspace C:/x"}, {role: "user", content: "hello"}]}, headers: {}},
  );
  assert.equal(prepared.effects.length, 1);
  assert.equal(prepared.effects[0].type, "header.patch");
  assert.match(prepared.effects[0].set["x-opencode-session"], /^new-api-opencode-[0-9a-f]{16}$/);
});

test("keeps the derived session id as the conversation grows", () => {
  const first = derived({messages: [{role: "user", content: "hello"}]});
  const later = derived({
    messages: [
      {role: "user", content: "hello"},
      {role: "assistant", content: "hi"},
      {role: "user", content: "again"},
    ],
  });
  assert.equal(later, first);
});

test("gives different conversations different session ids", () => {
  assert.notEqual(
    derived({messages: [{role: "user", content: "hello"}]}),
    derived({messages: [{role: "user", content: "goodbye"}]}),
  );
});

test("reads the text parts of multimodal user content", () => {
  const fromParts = derived({
    messages: [{role: "user", content: [{type: "image_url", image_url: {url: "[media:0]"}}, {type: "text", text: "describe"}]}],
  });
  assert.equal(fromParts, derived({messages: [{role: "user", content: "describe"}]}));
});

test("derives the same session id from a Messages body", () => {
  const fromMessages = derived({
    system: "workspace C:/x",
    messages: [{role: "user", content: [{type: "text", text: "hello"}]}],
    max_tokens: 64,
  });
  assert.equal(fromMessages, derived({messages: [{role: "user", content: "hello"}]}));
});

test("derives a session id from a Responses input string", () => {
  assert.match(derived({input: "hello"}), /^new-api-opencode-[0-9a-f]{16}$/);
  assert.equal(derived({input: "hello"}), derived({messages: [{role: "user", content: "hello"}]}));
});

test("derives the same session id from Responses input items", () => {
  const fromItems = derived({
    instructions: "be brief",
    input: [
      {type: "message", role: "user", content: [{type: "input_text", text: "hello"}]},
    ],
  });
  assert.equal(fromItems, derived({input: "hello"}));
});

test("keeps the Responses session id as the input grows", () => {
  const first = derived({input: "hello"});
  const later = derived({
    input: [
      {type: "message", role: "user", content: [{type: "input_text", text: "hello"}]},
      {type: "message", role: "assistant", content: [{type: "output_text", text: "hi"}]},
      {type: "message", role: "user", content: [{type: "input_text", text: "again"}]},
    ],
  });
  assert.equal(later, first);
});

test("leaves requests without a user message to the fallback", () => {
  assert.equal(derived({messages: [{role: "system", content: "sys"}]}), undefined);
  assert.equal(derived({messages: []}), undefined);
  assert.equal(derived({messages: "not a list"}), undefined);
  assert.equal(derived({input: []}), undefined);
  assert.equal(derived({}), undefined);
  assert.equal(derived(null), undefined);
});

test("sends the fallback session id on every request when derivation is off", () => {
  assert.equal(derived({messages: [{role: "user", content: "hello"}]}, {perConversationSession: false}), undefined);
});

test("reuses the derived session id that reaches the final headers", () => {
  const id = derived({messages: [{role: "user", content: "hello"}]});
  assert.equal(session({"x-opencode-session": id}, {}), id);
});

test("requests the Go usage endpoint for the channel balance", () => {
  assert.deepEqual(buildBalanceRequest({apiKey: "oc_sk_test"}), {
    method: "GET",
    path: "/v1/usage",
    headers: {Authorization: "Bearer oc_sk_test"},
  });
  assert.deepEqual(buildBalanceRequest({}), {method: "GET", path: "/v1/usage", headers: {}});
});

test("maps the usage meters to balance windows", () => {
  const body = JSON.stringify({
    usage: {
      rolling: {status: "ok", percent: 30, resetsAt: "2026-11-21T15:00:00.000Z"},
      weekly: {status: "rate-limited", percent: 100, resetsAt: "2026-11-23T00:00:00.000Z"},
      monthly: {status: "ok", percent: 50, resetsAt: "2026-12-01T00:00:00.000Z"},
    },
  });
  const result = parseBalance({}, {status: 200, body});
  assert.equal(result.error, undefined);
  assert.deepEqual(result.windows.map((window) => [window.used, window.limit, window.unit]), [
    [30, 100, "%"],
    [100, 100, "%"],
    [50, 100, "%"],
  ]);
  assert.deepEqual(result.windows[0].name, {en: "5-hour", zh: "5 小时"});
  assert.deepEqual(result.windows[1].name, {en: "Weekly (rate limited)", zh: "每周（已限流）"});
  assert.equal(result.windows[2].resetAt, Math.floor(Date.parse("2026-12-01T00:00:00.000Z") / 1000));
});

test("clamps and rounds the usage percentages", () => {
  const body = JSON.stringify({
    usage: {
      rolling: {status: "ok", percent: 130},
      weekly: {status: "ok", percent: -5},
      monthly: {status: "ok", percent: 42.6},
    },
  });
  const result = parseBalance({}, {status: 200, body});
  assert.deepEqual(result.windows.map((window) => window.used), [100, 0, 43]);
});

test("reports the upstream failure instead of a balance", () => {
  assert.deepEqual(parseBalance({}, {status: 403, body: ""}), {error: "usage request failed with HTTP 403"});
  const notJson = parseBalance({}, {status: 200, body: "not json"});
  assert.match(notJson.error, /usage response is not JSON \(HTTP 200\): not json/);
});

test("redacts credentials in the failure snippet", () => {
  const result = parseBalance(
    {},
    {status: 200, body: "<html>key oc_sk_secret123 header Bearer abc.def</html>"},
  );
  assert.match(result.error, /not JSON/);
  assert.ok(!result.error.includes("oc_sk_secret123"));
  assert.ok(!result.error.includes("abc.def"));
  assert.match(result.error, /\[REDACTED\]/);
});

test("checks the key shape at channel save time", () => {
  assert.equal(checkKey({}, "oc_sk_0123456789abcdef"), undefined);
  assert.ok(checkKey({}, "").error);
  assert.ok(checkKey({}, "   ").error);
  assert.ok(checkKey({}, "oc_sk_abc def").error);
  assert.ok(checkKey({}, "short").error);
  assert.equal(checkKey({}, 42).error.zh, "API 密钥为空");
});

test("scheduled disables the key when the 5-hour window is rate limited", () => {
  const body = usage(
    meter(100, 300, "rate-limited"),
    meter(20, 3 * 86400),
    meter(50, 30 * 86400),
  );
  const {result, requests} = schedule({status: 200, body});
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, `${GATEWAY}/v1/usage`);
  assert.equal(requests[0].headers.Authorization, "Bearer oc_sk_test");
  assert.equal(result.keyStatus, "auto_disabled");
  assert.ok(result.notify.en.includes("5-hour exhausted"));
  assert.ok(result.notify.en.includes("Weekly 80% left"));
  assert.ok(result.notify.zh.includes("5 小时已用尽"));
  assert.ok(result.notify.zh.includes("每周剩 80%"));
  assert.ok(result.next >= 60 && result.next <= 310);
});

test("scheduled disables when the weekly or monthly window reaches 100 percent", () => {
  const body = usage(
    meter(40, 3600),
    meter(100, 5 * 86400),
    meter(10, 20 * 86400),
  );
  const {result} = schedule({status: 200, body});
  assert.equal(result.keyStatus, "auto_disabled");
  assert.match(result.notify.en, /Weekly exhausted/);
  assert.ok(result.notify.en.includes("5-hour 60% left"));
  assert.equal(result.next, 86400);
});

test("scheduled leaves an enabled key enabled and checks again later", () => {
  const body = JSON.stringify(usage(
    meter(10, 3600),
    meter(20, 86400),
    meter(30, 30 * 86400),
  ));
  const {result} = schedule({status: 200, body});
  assert.equal(result.keyStatus, undefined);
  assert.equal(result.notify, undefined);
  assert.equal(result.next, 300);
});

test("scheduled restores an automatically disabled key when no window is exhausted", () => {
  const body = usage(
    meter(0, 3600),
    meter(20, 86400),
    meter(30, 30 * 86400),
  );
  const {result} = schedule({status: 200, body}, {keyStatus: "auto_disabled"});
  assert.equal(result.keyStatus, "enabled");
  assert.ok(result.notify);
  assert.equal(result.next, 300);
});

test("scheduled keeps an automatically disabled key disabled while a window is still exhausted", () => {
  const body = usage(
    meter(100, 600, "rate-limited"),
    meter(20, 86400),
    meter(30, 30 * 86400),
  );
  const {result} = schedule({status: 200, body}, {keyStatus: "auto_disabled"});
  assert.equal(result.keyStatus, undefined);
  assert.equal(result.notify, undefined);
  assert.ok(result.next >= 60 && result.next <= 610);
});

test("scheduled waits for the earliest exhausted window reset", () => {
  const body = usage(
    meter(100, 120, "rate-limited"),
    meter(100, 4 * 86400),
    meter(10, 20 * 86400),
  );
  const {result} = schedule({status: 200, body});
  assert.ok(result.next >= 60 && result.next <= 130);
});

test("scheduled polls normally when the reset time has passed", () => {
  const body = usage(
    meter(100, -600, "rate-limited"),
    meter(20, 3 * 86400),
    meter(30, 30 * 86400),
  );
  const {result} = schedule({status: 200, body});
  assert.equal(result.next, 300);
});

test("scheduled does not fetch or disable when the setting is off", () => {
  const body = usage(
    meter(100, 300, "rate-limited"),
    meter(20, 3 * 86400),
    meter(50, 30 * 86400),
  );
  const {result, requests} = schedule({status: 200, body}, {config: {autoDisableOnLimit: false}});
  assert.equal(requests.length, 0);
  assert.equal(result.keyStatus, undefined);
  assert.equal(result.next, 3600);
});

test("scheduled restores a key after the setting is turned off", () => {
  const {result, requests} = schedule(
    {status: 200, body: usage(meter(10, 3600), meter(20, 86400), meter(30, 30 * 86400))},
    {config: {autoDisableOnLimit: false}, keyStatus: "auto_disabled"},
  );
  assert.equal(requests.length, 0);
  assert.equal(result.keyStatus, "enabled");
  assert.ok(result.notify);
});

test("scheduled throws on a failed usage query instead of changing the key", () => {
  let failed = null;
  try {
    schedule({status: 503, body: ""});
  } catch (err) {
    failed = err;
  }
  assert.ok(failed);
  assert.match(String(failed.message), /usage request failed with HTTP 503/);
  let empty = null;
  try {
    schedule({status: 200, body: {usage: {}}});
  } catch (err) {
    empty = err;
  }
  assert.ok(empty);
  assert.match(String(empty.message), /usage response has no meters/);
});

test("scheduled throws when the channel key is missing", () => {
  let failed = null;
  try {
    schedule({status: 200, body: usage(meter(10, 3600), meter(20, 86400), meter(30, 30 * 86400))}, {apiKey: ""});
  } catch (err) {
    failed = err;
  }
  assert.ok(failed);
  assert.match(String(failed.message), /API key is missing/);
});
