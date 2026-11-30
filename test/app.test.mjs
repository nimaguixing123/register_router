import assert from "node:assert/strict";
import test from "node:test";
import { lookupEntry, parseInput, resolvePublicEmail } from "../app.mjs";

test("parses accounts, emails, and email-account rows while skipping blank lines", () => {
  assert.deepEqual(parseInput("octocat\n\npublic@example.com\npublic@example.com, octocat"), [
    { query: "octocat", type: "login" },
    { query: "public@example.com", type: "email" },
    { query: "octocat", type: "login" },
  ]);
});

test("rejects malformed rows and empty input", () => {
  assert.throws(() => parseInput("account, email@example.com"), /格式无效/);
  assert.throws(() => parseInput(" \n"), /至少一个/);
});

test("requires an exact public profile email match", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes("/search/users?")) {
      return Response.json({ items: [{ login: "near-match" }, { login: "exact-match" }] });
    }
    const login = String(url).split("/").at(-1);
    return Response.json({ login, email: login === "exact-match" ? "public@example.com" : "other@example.com" });
  };

  const profile = await resolvePublicEmail("public@example.com");
  assert.equal(profile.login, "exact-match");
  assert.equal(calls.length, 3);
});

test("sends an optional token only as an authorization header", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const authHeaders = [];
  globalThis.fetch = async (_url, options) => {
    authHeaders.push(options.headers.Authorization);
    return authHeaders.length === 1
      ? Response.json({ login: "octocat", created_at: "2011-01-25T18:44:36Z" })
      : Response.json([]);
  };

  await lookupEntry({ query: "octocat", type: "login" }, "test-token");
  assert.deepEqual(authHeaders, ["Bearer test-token", "Bearer test-token"]);
});

test("distinguishes no public events from an activity lookup failure", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/events/public")) return Response.json([]);
    return Response.json({ login: "octocat", created_at: "2011-01-25T18:44:36Z" });
  };
  const noEvents = await lookupEntry({ query: "octocat", type: "login" });
  assert.deepEqual(noEvents.activity, { kind: "no_public_events", text: "未返回公开事件" });
  assert.equal(noEvents.createdAt, "2011-01-25T18:44:36.000Z");

  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/events/public")) {
      return Response.json([
        { created_at: "2025-03-01T10:00:00-05:00" },
        { created_at: "2025-02-28T10:00:00Z" },
      ]);
    }
    return Response.json({ login: "octocat", created_at: "2011-01-25T18:44:36Z" });
  };
  const withEvents = await lookupEntry({ query: "octocat", type: "login" });
  assert.deepEqual(withEvents.activity, { kind: "available", text: "2025-03-01T15:00:00.000Z" });

  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/events/public")) {
      return new Response(null, { status: 403 });
    }
    return Response.json({ login: "octocat", created_at: "2011-01-25T18:44:36Z" });
  };
  const failed = await lookupEntry({ query: "octocat", type: "login" });
  assert.equal(failed.activity.kind, "activity_failed");
  assert.match(failed.activity.text, /公开活动查询失败/);
});
