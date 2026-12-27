// The gate that holds new code to No magic numbers (lint/magic-numbers.mjs), run through the pinned oxlint and the
// plugin's .oxlintrc.json on fixture files: what the rule finds, and how the gate weighs it against the baseline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
// @ts-expect-error: a plain .mjs lint script, with no types of its own.
import { EXIT_NOT_RUN, compare, tally, verdict } from "../lint/magic-numbers.mjs";

const ROOT = process.cwd();
type Counts = Record<string, Record<string, number>>;

/** The gate's count per file per number for fixtures written under a temporary folder, keyed by their path in it. */
function counts(files: Record<string, string>): Counts {
  const dir = mkdtempSync(join(tmpdir(), "magic-numbers-"));
  try {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    const oxlint = spawnSync(resolve(ROOT, "node_modules/.bin/oxlint"), ["-c", resolve(ROOT, ".oxlintrc.json"), "--format", "json", dir], { encoding: "utf8" });
    const found: Counts = tally(JSON.parse(oxlint.stdout).diagnostics).counts;
    return Object.fromEntries(Object.entries(found).map(([file, values]) => [relative(dir, resolve(ROOT, file)), values]));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a limit written as a bare number is found, in a condition, an object, a default and a let", () => {
  const found = counts({
    "domains/x/index.ts": "export const cut = (lines: string[], most = 30) => (lines.length > 20 ? { text: lines.slice(0, most), max: 1500 } : null);\nexport let wait = 5 * 60_000;\n",
  });
  assert.deepEqual(found["domains/x/index.ts"], { "20": 1, "30": 1, "1500": 1, "5": 1, "60_000": 1 });
});

test("a number past a non-ASCII text is found at its own place", () => {
  // Twelve two-byte letters put the byte offset of 37 twelve characters on, inside N: a byte read as a character hides 37.
  assert.deepEqual(counts({ "domains/x/index.ts": "export const f = (s: string) => [\"éééééééééééé\" + s, 37];const N=[50, 60];export { N };\n" })["domains/x/index.ts"], { "37": 1 });
});

test("0, 1, -1, an array index and each shape of a named constant pass", () => {
  const found = counts({
    "domains/x/index.ts": [
      "/** The lines a reader takes in at a glance. */",
      "const DETAIL_LINES = 20;",
      "const WAIT_MS = 5 * 60_000;",
      "const STEPS = [5, 10, 15];",
      "const KIB = 2 ** 10;",
      "const LIMITS = { detail: 20, timeoutMs: 1500 } as const;",
      "class Cap { private readonly max = 40; public get most(): number { return this.max; } }",
      "export const cut = (lines: string[]) => [lines[2], lines.slice(0, DETAIL_LINES), lines.length - 1, lines.indexOf(\"\") === -1, WAIT_MS, STEPS, KIB, LIMITS, Cap];",
      "",
    ].join("\n"),
  });
  assert.deepEqual(found, {});
});

test("a const whose value calls or reads more than numbers is no named constant", () => {
  const found = counts({
    "domains/x/index.ts": [
      "export const first = (lines: string[], size: number, given: number | undefined, start: number) => {",
      "  const head = lines.slice(0, 20);",
      "  const tooBig = size > 1500;",
      "  const most = given ?? 30;",
      "  const end = start + 25;",
      "  const pair = [start, 45];",
      "  return [head, tooBig, most, end, pair];",
      "};",
      "",
    ].join("\n"),
  });
  assert.deepEqual(found["domains/x/index.ts"], { "20": 1, "1500": 1, "30": 1, "25": 1, "45": 1 });
});

test("compare names a number the baseline does not hold, a count above it, and a count below it", () => {
  const baseline = { "domains/x/index.ts": { "20": 1 } };
  assert.deepEqual(compare({ "domains/x/index.ts": { "20": 2 } }, baseline).added, [{ file: "domains/x/index.ts", value: "20", count: 1 }]);
  assert.deepEqual(compare({ "domains/y/index.ts": { "20": 1 } }, baseline).added, [{ file: "domains/y/index.ts", value: "20", count: 1 }]);
  assert.deepEqual(compare({}, baseline).gone, [{ file: "domains/x/index.ts", value: "20", count: 1 }]);
});

const place = (file: string, value: string, line: number) => ({ file, value, at: `${file}:${line}:1: No magic number: ${value}` });

test("the gate fails on a new number and prints each place that holds its value", () => {
  const run = { counts: { "domains/x/index.ts": { "20": 2 } }, places: [place("domains/x/index.ts", "20", 3), place("domains/x/index.ts", "20", 9)] };
  const result = verdict(run, { "domains/x/index.ts": { "20": 1 } }, true);
  assert.equal(result.exit, 1);
  assert.equal(result.write, null);
  assert.deepEqual(result.lines.slice(1), ["  domains/x/index.ts:3:1: No magic number: 20", "  domains/x/index.ts:9:1: No magic number: 20"]);
});

test("the gate passes the baseline's own numbers and writes nothing", () => {
  const run = { counts: { "domains/x/index.ts": { "20": 1 } }, places: [place("domains/x/index.ts", "20", 3)] };
  assert.deepEqual(verdict(run, { "domains/x/index.ts": { "20": 1 } }, false), { exit: 0, lines: ["magic numbers: no new bare number"], write: null });
});

test("the gate fails when numbers left the code, until a prune writes the lower counts", () => {
  const run = { counts: { "domains/x/index.ts": { "20": 1 } }, places: [place("domains/x/index.ts", "20", 3)] };
  const baseline = { "domains/x/index.ts": { "20": 1, "6": 1 }, "domains/y/index.ts": { "7": 1 } };
  const held = verdict(run, baseline, false);
  assert.equal(held.exit, 1);
  assert.equal(held.write, null);
  const pruned = verdict(run, baseline, true);
  assert.equal(pruned.exit, 0);
  assert.deepEqual(pruned.write, { "domains/x/index.ts": { "20": 1 } });
});

test("the gate fails closed when the rule reports nothing against a baseline that holds numbers, prune or not", () => {
  for (const prune of [false, true]) {
    const result = verdict({ counts: {}, places: [] }, { "domains/x/index.ts": { "20": 1 } }, prune);
    assert.equal(result.exit, EXIT_NOT_RUN);
    assert.equal(result.write, null);
  }
});

test("npm run lint runs the gate after oxlint", () => {
  const { scripts } = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
  assert.match(scripts.lint, /&& node lint\/magic-numbers\.mjs( &&|$)/);
});
