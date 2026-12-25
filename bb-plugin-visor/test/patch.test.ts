// What a file's patch says of the file: its names on both sides, and whether the change adds or removes it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bothSides, countsOf, isAdded, isRemoved, patchMark } from "../read/patch.js";

const patch = (was: string, now: string) => `diff --git a/x b/x\n--- ${was}\n+++ ${now}\n@@ -1 +1 @@\n-one\n+two\n`;

test("a renamed file has a name on each side", () => {
  assert.deepEqual(bothSides(patch("a/src/old name.ts\t", "b/src/new.ts")), { was: "src/old name.ts", now: "src/new.ts" });
});

test("a file the change adds or removes has one side", () => {
  const added = patch("/dev/null", "b/new.ts"), removed = patch("a/old.ts", "/dev/null");
  assert.deepEqual([bothSides(added), isAdded(added), isRemoved(added)], [null, true, false]);
  assert.deepEqual([bothSides(removed), isAdded(removed), isRemoved(removed)], [null, false, true]);
});

test("the counts leave the file names out", () => {
  assert.deepEqual(countsOf(patch("a/x", "b/x")), { added: 1, removed: 1 });
});

test("a file's mark is another once a line of its change is, and the same when the change only moved", () => {
  const one = patch("a/x", "b/x");
  assert.notEqual(patchMark(one.replace("+two", "+three")), patchMark(one));
  assert.equal(patchMark(one.replace("@@ -1 +1 @@", "@@ -9 +9 @@\n around")), patchMark(one));
});
