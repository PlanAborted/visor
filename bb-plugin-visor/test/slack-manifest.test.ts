// The Slack app's manifest grants what the user read before the install, and no more: a scope or an
// event added here is a new grant, so it fails until this list and ADR 0002 name it too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const manifest = JSON.parse(readFileSync(resolve(process.cwd(), "domains/slack/app-manifest.json"), "utf8"));

test("the Slack manifest asks only the user scopes ADR 0002 names, and no bot", () => {
  assert.deepEqual(manifest.oauth_config.scopes.user, [
    "channels:history",
    "chat:write",
    "groups:history",
    "im:history",
    "im:write",
    "mpim:history",
    "search:read",
    "usergroups:read",
    "users:read",
  ]);
  assert.equal(manifest.oauth_config.scopes.bot, undefined);
  assert.equal(manifest.features?.bot_user, undefined);
});

test("the Slack manifest takes the four message events as the user, over Socket Mode only", () => {
  assert.deepEqual(manifest.settings.event_subscriptions.user_events, ["message.channels", "message.groups", "message.im", "message.mpim"]);
  assert.equal(manifest.settings.event_subscriptions.bot_events, undefined);
  assert.equal(manifest.settings.event_subscriptions.request_url, undefined);
  assert.equal(manifest.settings.socket_mode_enabled, true);
  assert.equal(manifest.settings.interactivity.is_enabled, false);
});
