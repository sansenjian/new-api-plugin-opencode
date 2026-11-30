import assert from "node:assert/strict";
import { test } from "node:test";
import { meta, signRequest, prepareRequest, buildBalanceRequest, parseBalance } from "../plugin.js";

const session = (headers, config) => signRequest({config}, {headers}).headers["x-opencode-session"];

const derived = (body, config = {}) => {
  const prepared = prepareRequest({config}, {body, headers: {}});
  return prepared && prepared.effects[0].set["x-opencode-session"];
};

test("declares the provider routes over the Go gateway", () => {
  assert.equal(meta.key, "sansenjian_opencode");
  assert.equal(meta.version, "0.2.0");
  assert.equal(meta.baseUrl, "https://opencode.ai/inference/go");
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
  assert.deepEqual(result.windows[1].name, {en: "Weekly", zh: "每周"});
  assert.equal(result.windows[2].resetAt, Math.floor(Date.parse("2026-12-01T00:00:00.000Z") / 1000));
});

test("reports the upstream failure instead of a balance", () => {
  assert.deepEqual(parseBalance({}, {status: 403, body: ""}), {error: "usage request failed with HTTP 403"});
  assert.deepEqual(parseBalance({}, {status: 200, body: "not json"}), {error: "usage response is not JSON"});
});
