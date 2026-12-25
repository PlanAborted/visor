// The texts a session or the user reads name what a task's page shows: its stages, their sheets and On you. A guardrail
// against an old name typed by habit, so it reads the plain spellings only.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "../..");
const SOURCES = [
  ...["domains", "kernel", "read", "model", "skills", "GLOSSARY.md"].map((path) => `bb-plugin-visor/${path}`),
  "claude/guards/hooks/*.sh",
  "claude/skills",
  "docs/*.md",
  "WORKFLOW.md",
  "SETUP.md",
];
/** Files whose words are about the closable tabs of the thread view, or that keep the past. */
const LEFT = /^bb-plugin-visor\/read\/workflow\.ts$|^docs\/research\/|^claude\/guards\/hooks\/test\//;
const OLD_NAME =
  /\b(?:Intent|Plan|Task|Build|Evaluate|Land|Answer|Research)(?: (?:and|or) \w+)? (?:tabs?|panes?|panels?)\b|\$\{\w+\} tab\b|\btask's (?:own )?(?:panes?|panel)\b|\bside pane\b/g;

/** The text with each line break, and the comment mark after it, read as one space: a name may stand across two lines. */
const joined = (text: string) => text.replace(/\s*\n\s*(?:\/\/|\*(?!\*)|#+)?\s*/g, " ");

test("no text names a tab or a pane for a stage of the task's page", () => {
  const found = SOURCES.flatMap((source) => {
    const files = execFileSync("git", ["ls-files", "--", source], { cwd: ROOT, encoding: "utf8" })
      .split("\n")
      .filter((file) => /\.(?:tsx?|md|sh)$/.test(file) && !LEFT.test(file));
    assert.ok(files.length > 0, `${source} holds no text to read`);
    return files.flatMap((file) => [...joined(readFileSync(join(ROOT, file), "utf8")).matchAll(OLD_NAME)].map((hit) => `${file}: ${hit[0]}`));
  });
  assert.deepEqual(found, []);
});
