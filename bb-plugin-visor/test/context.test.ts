// What a session is handed, and the budgets that keep it lean: pure functions and the files
// themselves, no bb. Run from the plugin's folder, as npm test does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { contextEntries, contextSchema, entryPath, inlinePaths, recordEntries, renderHanded } from "../domains/context/index.js";
import { CONNECTORS_ENV, providerEnv } from "../domains/settings/index.js";
import { CRUNCH_ENV } from "../model/index.js";

const lines = (path: string) => readFileSync(path, "utf8").trimEnd().split("\n").length;

test("a pointer is handed as its path and when to read it, never its text", () => {
  const handed = renderHanded(
    ["/w/CLAUDE.md", { path: "/w/CONTEXT.md", when: "a domain word is unclear" }],
    new Map([
      ["/w/CLAUDE.md", "the workspace rules"],
      ["/w/CONTEXT.md", "the whole glossary"],
    ]),
  );
  assert.match(handed, /===== \/w\/CLAUDE.md =====\nthe workspace rules/);
  assert.match(handed, /- `\/w\/CONTEXT.md`: a domain word is unclear/);
  assert.doesNotMatch(handed, /the whole glossary/);
});

test("the plugin reads only the files it hands whole", () => {
  const config = contextSchema.parse({
    review: ["/s/STANDARDS.md"],
    change: ["/s/SHAPE.md", { path: "/s/LATER.md", when: "later" }],
    folders: { "/w": ["/w/CLAUDE.md", { path: "/w/CONTEXT.md", when: "now and then" }] },
  });
  assert.deepEqual(inlinePaths(config).sort(), ["/s/SHAPE.md", "/s/STANDARDS.md", "/w/CLAUDE.md"]);
});

test("a change task holds the change files whatever its folder; an answer task, a routine and a review do not", () => {
  const config = contextSchema.parse({
    review: ["/s/REVIEW.md"],
    change: ["/s/STANDARDS.md"],
    folders: { "/w": ["/w/CLAUDE.md"], "/w/deep": ["/w/deep/CLAUDE.md"] },
  });
  const held = (thread: Parameters<typeof contextEntries>[1]) => contextEntries(config, thread).map(entryPath);
  assert.deepEqual(held({ projectPath: "/w/deep/repo", kind: "change", reviewing: false }), ["/w/deep/CLAUDE.md", "/s/STANDARDS.md"]);
  assert.deepEqual(held({ projectPath: "/elsewhere", kind: "change", reviewing: false }), ["/s/STANDARDS.md"]);
  assert.deepEqual(held({ projectPath: "/w/repo", kind: "answer", reviewing: false }), ["/w/CLAUDE.md"]);
  assert.deepEqual(held({ projectPath: "/w/repo", kind: null, reviewing: false }), ["/w/CLAUDE.md"]);
  assert.deepEqual(held({ projectPath: "/w/repo", kind: null, reviewing: true }), ["/w/CLAUDE.md", "/s/REVIEW.md"]);
  assert.deepEqual(held({ projectPath: null, kind: "change", reviewing: false }), ["/s/STANDARDS.md"]);
});

test("a repo's records are handed as pointers with their titles, never their text", () => {
  const records = recordEntries([{ path: "/r/docs/adr/0001-thin.md", title: "1. Keep handlers thin" }]);
  assert.deepEqual(records, [{ path: "/r/docs/adr/0001-thin.md", when: "when your work touches what it decides (1. Keep handlers thin)" }]);
  const handed = renderHanded(records, new Map([["/r/docs/adr/0001-thin.md", "the whole record"]]));
  assert.match(handed, /- `\/r\/docs\/adr\/0001-thin.md`: when your work touches what it decides \(1. Keep handlers thin\)/);
  assert.doesNotMatch(handed, /the whole record/);
});

test("a project that uses no connector starts its sessions with them off, and only that one", () => {
  assert.deepEqual(providerEnv({ connectors: false }).map((each) => [each.name, each.value]), [[CONNECTORS_ENV, "false"]]);
  assert.deepEqual(providerEnv({}), []);
  assert.deepEqual(providerEnv(null), []);
});

test("a crunch project starts its sessions with BB_CRUNCH=1, beside its connectors' env", () => {
  assert.deepEqual(providerEnv({ crunch: true }).map((each) => [each.name, each.value]), [[CRUNCH_ENV, "1"]]);
  assert.deepEqual(providerEnv({ connectors: false, crunch: true }).map((each) => [each.name, each.value]), [[CONNECTORS_ENV, "false"], [CRUNCH_ENV, "1"]]);
  assert.deepEqual(providerEnv({ crunch: false }), []);
});

test("the shared profile hands no file in every session's instructions, and the code standards to change tasks and reviews", () => {
  const profile = JSON.parse(readFileSync("../settings/default.json", "utf8")) as { contextFiles: unknown };
  const config = contextSchema.parse(profile.contextFiles);
  assert.deepEqual(config.always, []);
  // Handed whole: a pointer is prose a session can skip, and the plugin refuses a plan until the session holds its files.
  assert.deepEqual(config.change, ["{{CORE}}/claude/STANDARDS.md"]);
  assert.deepEqual(config.review, ["{{CORE}}/claude/STANDARDS.md"]);
});

test("the run-task skill stays a short router, and each stage file short", () => {
  assert.ok(lines("skills/run-task/SKILL.md") <= 80, "skills/run-task/SKILL.md is over 80 lines");
  const router = readFileSync("skills/run-task/SKILL.md", "utf8");
  for (const stage of readdirSync("skills/run-task/stages")) {
    assert.ok(lines(`skills/run-task/stages/${stage}`) <= 40, `stages/${stage} is over 40 lines`);
    assert.ok(router.includes(`stages/${stage}`), `the router does not name stages/${stage}`);
  }
});

test("the grilling skill is Matt Pocock's, byte for byte, with its licence beside it", () => {
  // VENDORED.md names the copy's source and its sha256: an edit of the skill here fails this.
  const named = /sha256 of `SKILL.md`: ([0-9a-f]{64})/.exec(readFileSync("skills/grilling/VENDORED.md", "utf8"))?.[1];
  assert.equal(createHash("sha256").update(readFileSync("skills/grilling/SKILL.md")).digest("hex"), named);
  assert.match(readFileSync("skills/grilling/LICENSE", "utf8"), /MIT License\n\nCopyright \(c\) 2026 Matt Pocock/);
});
