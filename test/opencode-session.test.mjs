import assert from "node:assert/strict";
import { test } from "node:test";
import { meta, signRequest, buildBalanceRequest, parseBalance } from "../plugin.js";

const session = (headers, config) => signRequest({config}, {headers}).headers["x-opencode-session"];

test("declares the provider routes over the Go gateway", () => {
  assert.equal(meta.key, "sansenjian_opencode");
  assert.equal(meta.version, "0.1.3");
  assert.equal(meta.baseUrl, "https://opencode.ai/inference/go");
  assert.deepEqual(
    meta.relay.map((route) => [route.incoming_path, route.upstream_path]),
    [
      ["/v1/chat/completions", "/openai/v1/chat/completions"],
      ["/v1/models", "/v1/models"],
    ],
  );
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

test("requests the Go usage endpoint for the channel balance", () => {
  assert.deepEqual(buildBalanceRequest({}), {method: "GET", path: "/v1/usage"});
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
