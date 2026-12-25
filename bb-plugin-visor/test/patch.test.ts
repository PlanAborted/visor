// What a file's patch says of the file: its names on both sides, and whether the change adds or removes it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bothSides, countsOf, isAdded, isRemoved, patchMark, pathOf } from "../model/patch.js";

const patch = (was: string, now: string, mode = "") => `diff --git a/x b/x\n${mode}--- ${was}\n+++ ${now}\n@@ -1 +1 @@\n-one\n+two\n`;

test("a renamed file has a name on each side", () => {
  assert.deepEqual(bothSides(patch("a/src/old name.ts\t", "b/src/new.ts")), { was: "src/old name.ts", now: "src/new.ts" });
});

test("a file the change adds or removes has one side", () => {
  const added = patch("/dev/null", "b/new.ts", "new file mode 100644\n"), removed = patch("a/old.ts", "/dev/null", "deleted file mode 100644\n");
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

test("a changed line that starts as a header does is counted and marked, and names no file", () => {
  const one = "diff --git a/q.sql b/q.sql\n--- a/q.sql\n+++ b/q.sql\n@@ -1,2 +1,2 @@\n--- a/was one comment\n+++ b/is another\n";
  assert.deepEqual([countsOf(one), pathOf(one), bothSides(one)], [{ added: 1, removed: 1 }, "q.sql", { was: "q.sql", now: "q.sql" }]);
  assert.notEqual(patchMark(one.replace("another", "a third")), patchMark(one));
});

test("a binary file has a mark of what it holds, and a new one is no edit", () => {
  const picture = (sum: string) => `diff --git a/a b/logo.png b/a b/logo.png\nnew file mode 100644\nindex 0000000..${sum}\nBinary files /dev/null and b/a b/logo.png differ\n`;
  assert.notEqual(patchMark(picture("1111111")), patchMark(picture("2222222")));
  assert.deepEqual([pathOf(picture("1111111")), isAdded(picture("1111111"))], ["a b/logo.png", true]);
});

test("a patch that names no file is refused", () => {
  assert.throws(() => pathOf("diff --git a/x b/y\nindex 1..2\n"), /No file name/);
});
