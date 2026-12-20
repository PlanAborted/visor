// A cited path resolved to the file it names on the thread's machine: absolute, under the own repo, under a linked one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { citedFileOf } from "../read/paths.js";

const OWN = { name: "dotfiles", path: "/w/dotfiles" };
const LINKED = [{ name: "api", path: "/w/api" }];

test("an absolute path opens as given, at the line it names", () => {
  assert.deepEqual(citedFileOf("/a/docs/spec.md:12", OWN, LINKED), { path: "/a/docs/spec.md", location: { kind: "line", line: 12, column: null } });
});

test("a relative path opens under the thread's own repo, at its line range", () => {
  assert.deepEqual(citedFileOf("app/Grounding.tsx:3-9", OWN, LINKED), { path: "/w/dotfiles/app/Grounding.tsx", location: { kind: "range", startLine: 3, endLine: 9 } });
  assert.deepEqual(citedFileOf("fees.md", OWN, LINKED), { path: "/w/dotfiles/fees.md", location: null });
});

test("a relative path whose first part names a linked repo opens in that repo, wherever the own repo is", () => {
  assert.deepEqual(citedFileOf("api/x.ts", OWN, LINKED), { path: "/w/api/x.ts", location: null });
  assert.deepEqual(citedFileOf("api/x.ts", null, LINKED), { path: "/w/api/x.ts", location: null });
});

test("what names no file opens nothing", () => {
  for (const cited of ["Slack", "the chief's message", "v1.2", "bb.sdk.threads.storageLocation", "github.com/a/b", "STANDARDS.md#tests", "app/ui/", "~/.claude/STANDARDS.md"]) {
    assert.equal(citedFileOf(cited, OWN, LINKED), null, cited);
  }
  assert.equal(citedFileOf("src/plans.ts", null, []), null);
});
