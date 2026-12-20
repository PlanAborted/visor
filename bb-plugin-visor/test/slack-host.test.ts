// The host's Slack calls, on a stand-in keychain (a `security` script first on PATH) and Slack's Web API answered in
// process: what each call asks Slack, and what it gives back, with no token in it.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import entry from "../host.js";

const TOKEN = "xoxp-test-token";

/** A keychain that holds the user token, and Slack answering each method from the map. */
function slackAnswering(t: TestContext, answers: Record<string, Record<string, unknown>>): { asked: { method: string; params: URLSearchParams; auth: string | null }[]; answers: Record<string, Record<string, unknown>> } {
  const bin = mkdtempSync(join(tmpdir(), "slack-host-"));
  writeFileSync(join(bin, "security"), `#!/bin/sh\necho ${TOKEN}\n`);
  chmodSync(join(bin, "security"), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  const asked: { method: string; params: URLSearchParams; auth: string | null }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const method = String(url).split("/").pop()!;
    asked.push({ method, params: new URLSearchParams(String(init.body)), auth: new Headers(init.headers).get("Authorization") });
    return new Response(JSON.stringify(answers[method] ?? { ok: false, error: "unknown_method" }));
  }) as typeof fetch;
  t.after(() => {
    process.env.PATH = path;
    globalThis.fetch = realFetch;
  });
  return { asked, answers };
}

const slackOpen = entry.handlers.slackOpen as unknown as (input: { user: string }) => Promise<{ channel: string }>;
const slackPerson = entry.handlers.slackPerson as unknown as (input: { user: string }) => Promise<{ id: string; name: string; handle: string; realName: string }>;
const slackPeople = entry.handlers.slackPeople as unknown as (input: object) => Promise<{ id: string; name: string }[]>;
const slackBot = entry.handlers.slackBot as unknown as (input: { user: string }) => Promise<{ bot: boolean }>;
const slackHistory = entry.handlers.slackHistory as unknown as (input: { channel: string; before: string; after?: string; limit?: number }) => Promise<{ user: string; ts: string; bot?: boolean }[]>;
const SAM = { id: "U0SAM", name: "sam", team_id: "T1", real_name: "Samuel T", profile: { display_name: "Sam" } };

test("slackOpen opens the user's DM with a person, with no token in the answer", async (t) => {
  const { asked } = slackAnswering(t, { "conversations.open": { ok: true, channel: { id: "D0SAM" } } });
  const opened = await slackOpen({ user: "U0SAM" });
  assert.deepEqual(opened, { channel: "D0SAM" });
  assert.deepEqual(asked.map((each) => [each.method, each.params.get("users")]), [["conversations.open", "U0SAM"]]);
  assert.ok(asked.every((each) => each.auth === `Bearer ${TOKEN}`));
});

test("slackPerson names a colleague by shown name, handle and real name, and only reads", async (t) => {
  const { asked } = slackAnswering(t, { "users.info": { ok: true, user: SAM }, "auth.test": { ok: true, team_id: "T1" } });
  assert.deepEqual(await slackPerson({ user: "U0SAM" }), { id: "U0SAM", name: "Sam", handle: "sam", realName: "Samuel T" });
  assert.ok(!asked.some((each) => each.method === "conversations.open"));
});

test("slackPerson refuses a bot, a deleted account and someone outside the workspace", async (t) => {
  const { answers } = slackAnswering(t, { "auth.test": { ok: true, team_id: "T1" } });
  for (const [user, why] of [[{ ...SAM, is_bot: true }, /not an active person/], [{ ...SAM, deleted: true }, /not an active person/], [{ ...SAM, team_id: "T_OTHER" }, /not in the user's workspace/]] as const) {
    answers["users.info"] = { ok: true, user };
    await assert.rejects(slackPerson({ user: "U0SAM" }), why);
  }
});

test("slackBot says whether an author's Slack profile is a bot or Slackbot, and a person's is not", async (t) => {
  const { answers } = slackAnswering(t, {});
  for (const [user, bot] of [[{ ...SAM, is_bot: true }, true], [{ ...SAM, id: "USLACKBOT" }, true], [SAM, false]] as const) {
    answers["users.info"] = { ok: true, user };
    assert.deepEqual(await slackBot({ user: user.id }), { bot });
  }
});

test("slackPeople reads every page of the workspace, leaving out bots, deleted accounts and Slackbot", async (t) => {
  slackAnswering(t, {});
  let page = 0;
  // The stand-in's own restore runs after the test: this page-aware answer replaces it for this test alone.
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    const cursor = new URLSearchParams(String(init.body)).get("cursor");
    page += 1;
    const body = cursor
      ? { ok: true, members: [{ id: "U2", name: "ana", real_name: "Ana B" }, { id: "USLACKBOT", name: "slackbot" }], response_metadata: { next_cursor: "" } }
      : { ok: true, members: [SAM, { id: "U3", name: "bot", is_bot: true }, { id: "U4", name: "gone", deleted: true }], response_metadata: { next_cursor: "next" } };
    return new Response(JSON.stringify(body));
  }) as typeof fetch;
  assert.deepEqual((await slackPeople({})).map((each) => each.id), ["U0SAM", "U2"]);
  assert.equal(page, 2);
});

test("slackOpen fails with Slack's own refusal when the grant is missing", async (t) => {
  slackAnswering(t, { "conversations.open": { ok: false, error: "missing_scope" } });
  await assert.rejects(slackOpen({ user: "U0SAM" }), /conversations.open refused by Slack: missing_scope/);
});

test("slackHistory reads the posts between two ts, as many as asked, oldest first, with a bot's post marked", async (t) => {
  const messages = [{ bot_id: "B0BOT", text: "deployed", ts: "3.0" }, { user: "U0SAM", text: "hi", ts: "2.0" }];
  const { asked } = slackAnswering(t, { "conversations.history": { ok: true, messages }, "users.info": { ok: true, user: SAM } });
  const read = await slackHistory({ channel: "D1", before: "4.0", after: "1.0", limit: 40 });
  assert.deepEqual(read.map((each) => [each.ts, each.bot ?? false]), [["2.0", false], ["3.0", true]]);
  const call = asked.find((each) => each.method === "conversations.history")!.params;
  assert.deepEqual([call.get("latest"), call.get("oldest"), call.get("limit"), call.get("inclusive")], ["4.0", "1.0", "40", "false"]);
  await slackHistory({ channel: "D1", before: "4.0" });
  const plain = asked.filter((each) => each.method === "conversations.history").at(-1)!.params;
  assert.deepEqual([plain.get("oldest"), plain.get("limit")], [null, "20"]);
});
