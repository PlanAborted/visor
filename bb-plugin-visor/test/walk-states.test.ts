// The walk of the states (ui-gallery/walk/states.mjs) reads every state a real bb can be put in: a state the model gains
// has its page's words there, or this fails before a night's walk would leave it out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

test("the walk holds the words of each state's page, and of no other", async () => {
  const out = mkdtempSync(join(tmpdir(), "walk-states-"));
  try {
    execFileSync(process.execPath, ["--import", at("./support/ts-resolve.mjs"), at("../../ui-gallery/practice/seeds.mjs"), at(".."), out]);
    const { seeds } = JSON.parse(readFileSync(join(out, "states.json"), "utf8")) as { seeds: Record<string, { state: string }> };
    const { PAGES } = (await import(at("../../ui-gallery/walk/states.mjs"))) as { PAGES: Record<string, unknown[]> };
    assert.deepEqual(Object.keys(PAGES).sort(), Object.values(seeds).map(({ state }) => state).sort());
    assert.deepEqual(Object.entries(PAGES).filter(([, words]) => words.length === 0), []);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
