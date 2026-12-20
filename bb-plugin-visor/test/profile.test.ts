// A laptop's settings profile against the plugin's settings (domains/settings/profile.ts): the faults bin/settings-check
// prints, the layering it shares with bb-setup, and the keys it leaves to bb-setup.
import { test } from "node:test";
import assert from "node:assert/strict";
import { layered, profileFaults } from "../domains/settings/profile.js";

const HOME = "/Users/me";
const SHARED = { ghLogins: { "{{HOME}}/code/perso": "me" }, sessions: { chief: { model: "claude-opus-5-5" } } };

test("a profile whose project names a timeout under a minute fails, naming the setting, the folder's key and the reason", () => {
  const own = { projects: { "{{HOME}}/code/perso/app": { check: "true", timeoutMinutes: 0 } } };
  assert.deepEqual(profileFaults(layered([SHARED, own]), HOME), ["projects: at /Users/me/code/perso/app.timeoutMinutes: Too small: expected number to be >=1"]);
});

test("a profile that passes every setting, with a project timeout past half an hour, has no fault", () => {
  const own = { projects: { "{{HOME}}/code/perso/app": { check: "true", timeoutMinutes: 60 } }, resetAt: 70, slack: { enabled: false, mute: [] } };
  assert.deepEqual(profileFaults(layered([SHARED, own]), HOME), []);
});

test("a later profile's value replaces an earlier one whole, as bb-setup lays it over", () => {
  assert.deepEqual(layered([SHARED, { ghLogins: { "/w": "work" } }, {}]).ghLogins, { "/w": "work" });
  const shared = { ...SHARED, sessions: { chief: { model: "x" } } };
  assert.deepEqual(layered([shared, { sessions: { light: { model: "y" } } }]).sessions, { light: { model: "y" } });
});

test("projects merge by folder across the profiles, a later folder's entry replacing an earlier one whole", () => {
  const core = { projects: { "/a": { check: "a" }, "/b": { check: "b", timeoutMinutes: 5 } } };
  const layer = { projects: '{"/b":{"check":"b2"},"/c":{"check":"c"}}' };
  const own = { projects: { "/d": { check: "d" } } };
  assert.deepEqual(layered([core, layer, own]).projects, { "/a": { check: "a" }, "/b": { check: "b2" }, "/c": { check: "c" }, "/d": { check: "d" } });
  assert.equal(profileFaults(layered([{ projects: { "/a": { timeoutMinutes: 0 } } }, { projects: { "/b": { check: "true" } } }]), HOME).length, 1);
  assert.equal(layered([core, { projects: "{" }]).projects, "{");
  assert.deepEqual(profileFaults(layered([core, { projects: "{" }]), HOME), ["projects: not JSON"]);
});

test("an unknown key inside a setting fails, a retired one passes, and a number setting must be a number", () => {
  assert.deepEqual(profileFaults(layered([{}, { projects: { "/a": { chek: "true" } } }]), HOME), ['projects: at /a: Unrecognized key: "chek"']);
  assert.deepEqual(profileFaults(layered([{}, { slack: { enabled: false, mute: [], people: [] } }]), HOME), []);
  assert.deepEqual(profileFaults(layered([{}, { sessionCap: "6" }]), HOME), ["sessionCap: Invalid input: expected number, received string"]);
});

test("a setting given as JSON text is read as the plugin reads it, and text that is not JSON fails", () => {
  assert.deepEqual(profileFaults(layered([{}, { projects: '{"/a":{"timeoutMinutes":1.5}}' }]), HOME), ["projects: at /a.timeoutMinutes: Invalid input: expected int, received number"]);
  assert.deepEqual(profileFaults(layered([{}, { ghLogins: "{" }]), HOME), ["ghLogins: not JSON"]);
});

test("bb-setup's own keys and a key the plugin does not declare are left to bb-setup", () => {
  assert.deepEqual(profileFaults(layered([{ pinnedLabel: "x", routines: [1] }, { retiredSetting: { any: 1 } }]), HOME), []);
});
