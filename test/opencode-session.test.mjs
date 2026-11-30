import assert from "node:assert/strict";
import { test } from "node:test";
import { meta, signRequest } from "../plugin.js";

const session = (headers, config) => signRequest({config}, {headers}).headers["x-opencode-session"];

test("declares the provider routes over the Go gateway", () => {
  assert.equal(meta.key, "sansenjian_opencode");
  assert.equal(meta.version, "1.1.1");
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
