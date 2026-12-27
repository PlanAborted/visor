// The gate that holds the share of comment lines (lint/comment-share.mjs): what it counts, and when it fails.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
// @ts-expect-error: a plain .mjs lint script, with no types of its own.
import { countLines, sourceFiles, verdict } from "../lint/comment-share.mjs";
// @ts-expect-error: a plain .mjs lint script, with no types of its own.
import { EXIT_NOT_RUN } from "../lint/magic-numbers.mjs";

test("each kind of comment line counts, and a line that holds code beside its comment does not", () => {
  const text = ["/** A doc. */", "export const a = 1; // beside code", "", "/*", " * Two", "", " */", "// last", "function f() {", "  // inside", "}", ""].join("\n");
  assert.deepEqual(countLines("a.ts", text), { lines: 9, comments: 6 });
});

test("text that only looks like a comment is code: in a string, a template and JSX text", () => {
  assert.deepEqual(countLines("a.ts", 'const url = "https://x";\nconst t = `\n// not one\n/* nor this */\n`;\n'), { lines: 5, comments: 0 });
  assert.deepEqual(countLines("a.tsx", "const a = (\n  <p>\n    // shown to the user\n  </p>\n);\n"), { lines: 5, comments: 0 });
});

test("a comment in JSX braces counts, over one line or more", () => {
  assert.deepEqual(countLines("a.tsx", "const a = (\n  <p>\n    {/* one */}\n    {/* two\n        lines */}\n    <b />\n  </p>\n);\n"), { lines: 8, comments: 3 });
  assert.deepEqual(countLines("a.tsx", "const a = (\n  <p>\n    words\n    {/* after words */}\n  </p>\n);\n"), { lines: 6, comments: 1 });
});

test("the gate reads .ts and .tsx files at any depth, outside test and node_modules", () => {
  const dir = mkdtempSync(join(tmpdir(), "comment-share-"));
  try {
    for (const folder of ["read/deep", "test", "node_modules/x"]) mkdirSync(join(dir, folder), { recursive: true });
    for (const path of ["app.tsx", "read/deep/a.ts", "read/notes.md", "test/a.test.ts", "node_modules/x/index.ts"]) writeFileSync(join(dir, path), "");
    assert.deepEqual(sourceFiles(dir).map((path: string) => relative(dir, path)).sort(), ["app.tsx", "read/deep/a.ts"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the gate passes at the ceiling, fails above it, and names the lines to delete to come back to it", () => {
  assert.equal(verdict([{ lines: 60, comments: 10 }, { lines: 40, comments: 10 }], 0.2).exit, 0);
  const over = verdict([{ lines: 100, comments: 28 }], 0.2);
  assert.equal(over.exit, 1);
  assert.match(over.text, /Delete at least 10 comment lines/);
  assert.equal(verdict([{ lines: 90, comments: 18 }], 0.2).exit, 0);
});

test("a share just above the ceiling reads as above it", () => {
  assert.match(verdict([{ lines: 100_000, comments: 17_510 }], 0.175).text, /17\.51% of lines are comments .* above 17\.5%/);
});

test("the command exits 1 on a folder above the ceiling, 0 on one below it and not run on an empty one", () => {
  const dir = mkdtempSync(join(tmpdir(), "comment-share-"));
  const run = () => spawnSync(process.execPath, [resolve("lint/comment-share.mjs"), dir], { encoding: "utf8" }).status;
  try {
    assert.equal(run(), EXIT_NOT_RUN);
    writeFileSync(join(dir, "a.ts"), "export const a = 1;\n");
    assert.equal(run(), 0);
    writeFileSync(join(dir, "a.ts"), "/** A. */\nexport const a = 1;\n");
    assert.equal(run(), 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the gate fails closed when it read no line", () => {
  assert.equal(verdict([], 0.2).exit, EXIT_NOT_RUN);
});

test("npm run lint runs the gate", () => {
  const { scripts } = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8"));
  assert.match(scripts.lint, /&& node lint\/comment-share\.mjs( &&|$)/);
});
