// WORKFLOW.md's citations, the guide's (docs/how-it-works.md) and those of the UI rules (.claude/rules/plugin-ui.md), resolved in this checkout of visor: each names a file and a symbol in it
// (`path#symbol`), and a symbol that moves or is renamed fails here instead of rotting in the prose.
// In code, the symbol must be declared or named as a key or a string (a function, a tool's name, a handler);
// elsewhere (a hook, a profile, a principle) the words after # must stand in the file as written.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const PLUGIN = process.cwd();
const SETUP = resolve(PLUGIN, "..");
const WORKFLOW = readFileSync(resolve(PLUGIN, "../WORKFLOW.md"), "utf8");
const GUIDE = readFileSync(resolve(PLUGIN, "../docs/how-it-works.md"), "utf8");
const UI_RULES = readFileSync(resolve(PLUGIN, "../.claude/rules/plugin-ui.md"), "utf8");
const README = readFileSync(resolve(PLUGIN, "../README.md"), "utf8");
const CODE = /\.(?:ts|tsx|mjs|js)$/;

/** The file a citation's path names: `./` is this checkout of visor, a bare path is in the plugin. */
function fileOf(path: string): string | null {
  if (path.startsWith("./")) return resolve(SETUP, path.slice("./".length));
  if (path.startsWith("~/")) return null;
  return resolve(PLUGIN, path);
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Code without its comments: a line comment that follows no quote or colon (a URL keeps its //), and block comments. */
const uncommented = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

/** Whether code declares a symbol, or names it as a key or a string: a mention in a comment does not count. */
function declares(source: string, symbol: string): boolean {
  const code = uncommented(source);
  const name = escape(symbol);
  return [
    new RegExp(`\\b(?:function\\*?|const|let|var|class|interface|type|enum)\\s+${name}\\b`),
    new RegExp(`["'\`]${name}["'\`]`),
    new RegExp(`(?:^|[{,])\\s*(?:async\\s+)?${name}\\s*[(:<]`, "m"),
  ].some((pattern) => pattern.test(code));
}

/** Each citation that does not resolve, as one line; `#symbol` alone is in the file cited last. */
function unresolved(markdown: string): string[] {
  const found: string[] = [];
  let last: string | null = null;
  for (const [, named, symbol] of markdown.matchAll(/`((?:~\/)?[\w./-]+)?#([^`]+)`/g)) {
    const path: string | null = named ?? last;
    last = path;
    if (!path) {
      found.push(`#${symbol}: no file cited before it`);
      continue;
    }
    const file = fileOf(path);
    if (!file || !existsSync(file)) {
      found.push(`${path}#${symbol}: no such file in visor`);
      continue;
    }
    const text = readFileSync(file, "utf8");
    if (!(CODE.test(file) ? declares(text, symbol) : text.includes(symbol))) found.push(`${path}#${symbol}: not in the file`);
  }
  return found;
}

test("every citation in WORKFLOW.md names a file and a symbol that is in it", () => {
  assert.ok(unresolved(WORKFLOW).length === 0, unresolved(WORKFLOW).join("\n"));
  assert.ok([...WORKFLOW.matchAll(/`[^`]*#[^`]+`/g)].length > 50, "WORKFLOW.md cites the code");
});

test("every citation in the guide for people names a file and a symbol that is in it", () => {
  assert.ok(unresolved(GUIDE).length === 0, unresolved(GUIDE).join("\n"));
  assert.ok([...GUIDE.matchAll(/`[^`]*#[^`]+`/g)].length > 5, "the guide cites the code that holds its rules");
});

test("every citation in the rules of the plugin's UI names a file and a symbol that is in it", () => {
  assert.deepEqual(unresolved(UI_RULES), []);
  assert.ok([...UI_RULES.matchAll(/`[^`]*#[^`]+`/g)].length > 10, "the UI rules cite the code");
});

test("each diagram the README shows is one of the guide's, word for word, so the two copies cannot drift", () => {
  const diagrams = (markdown: string) => [...markdown.matchAll(/```mermaid\n([\s\S]*?)```/g)].map((match) => match[1]);
  const shown = diagrams(README);
  assert.ok(shown.length > 0, "the README shows the workflow's diagrams");
  for (const diagram of shown) assert.ok(diagrams(GUIDE).includes(diagram), `the README draws a diagram the guide does not hold:\n${diagram}`);
});

test("the README and the guide show each picture bin/ui-gallery --docs draws, and docs/img holds no other", async () => {
  const { PICTURES } = (await import(resolve(SETUP, "ui-gallery/docs.mjs"))) as { PICTURES: { file: string }[] };
  const drawn = PICTURES.map(({ file }) => file).sort();
  const shown = [...new Set([...`${README}\n${GUIDE}`.matchAll(/\bimg\/([\w-]+\.png)/g)].map(([, file]) => file!))].sort();
  assert.deepEqual(shown, drawn, "the pages show what the command draws");
  assert.deepEqual(readdirSync(resolve(SETUP, "docs/img")).sort(), drawn, "docs/img holds what the command draws");
});

test("WORKFLOW.md cites no line number, which rots when the code moves", () => {
  assert.deepEqual(WORKFLOW.match(/`[^`\s]*:\d+(?:-\d+)?`/g) ?? [], []);
});

test("a symbol is declared or named as a key or a string, and a mention in a comment is not one", () => {
  assert.ok(declares("export async function runGo(threadId: string) {}", "runGo"));
  assert.ok(declares(`    name: "visor_step",`, "visor_step"));
  assert.ok(declares("  task_close: async ({ threadId }) => {", "task_close"));
  assert.ok(declares("export const LAST_WORDS = 3;", "LAST_WORDS"));
  assert.ok(declares(`update({ threadId, parentNotifications: "stuck" });`, "parentNotifications"));
  assert.ok(!declares("// runGo was here once", "runGo"));
  assert.ok(!declares(`// see "runGo"\n/* name: "runGo" */`, "runGo"));
  assert.ok(declares(`const url = "https://x.test"; // a link\nname: "runGo",`, "runGo"));
  assert.ok(!declares("const runGoLater = 1;", "runGo"));
});

test("a citation with no file before it, a missing file or a missing symbol does not resolve", () => {
  assert.deepEqual(unresolved("`#runGo` then `domains/nowhere.ts#x` then `domains/decisions/index.ts#runGone` and `#runGo`"), [
    "#runGo: no file cited before it",
    "domains/nowhere.ts#x: no such file in visor",
    "domains/decisions/index.ts#runGone: not in the file",
  ]);
});
