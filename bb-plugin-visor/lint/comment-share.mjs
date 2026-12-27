// The gate that holds the plugin to STANDARDS.md's No comment by default: it fails when the share of comment lines in
// the plugin's TypeScript, its tests aside, rises above CEILING.
//
// It guards against honest growth: sessions that each copy the habit of a doc on every symbol. It cannot tell a comment
// that repeats the code from one that holds a reason: the correctness-critic review judges that. One ceiling covers the
// whole plugin, because a limit per file pushes a session to delete the reasons of a file that needs many, and a list
// per file conflicts between sessions that work at once.
//
// usage: node lint/comment-share.mjs [folder]

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { EXIT_NOT_RUN } from "./magic-numbers.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/** About 140 comment lines above the 17.3% measured on 2026-12-27. */
export const CEILING = 0.175;
const OUTSIDE = new Set(["node_modules", "test"]);

/** A line is a comment line when it holds text and no token of the code: `{/* … *\/}` in JSX counts as a comment. */
export function countLines(path, text) {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const coded = new Set();
  const visit = (node) => {
    if (ts.isJSDoc(node) || (ts.isJsxExpression(node) && !node.expression)) return;
    const children = node.getChildren(source);
    if (children.length > 0) return children.forEach(visit);
    if (node.getWidth(source) === 0) return;
    // JSX text runs on to the next token, over the start of the line where a comment in braces stands.
    const end = ts.isJsxText(node) ? node.getStart(source) + node.getText(source).trimEnd().length : node.getEnd();
    const last = source.getLineAndCharacterOfPosition(end).line;
    for (let line = source.getLineAndCharacterOfPosition(node.getStart(source)).line; line <= last; line += 1) coded.add(line);
  };
  visit(source);
  const filled = text.split("\n").flatMap((line, index) => (line.trim() ? [index] : []));
  return { lines: filled.length, comments: filled.filter((index) => !coded.has(index)).length };
}

export function sourceFiles(root) {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name);
    if (entry.isDirectory()) return OUTSIDE.has(entry.name) ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** Two decimals show a first failure as above the ceiling, where one rounds both to the same figure. */
const DECIMALS = 2;
const percent = (share) => share.toLocaleString("en-US", { style: "percent", maximumFractionDigits: DECIMALS });

/** What the gate prints and its exit status, for each file's counts. No line read is a gate that did not run. */
export function verdict(files, ceiling = CEILING) {
  const lines = files.reduce((sum, file) => sum + file.lines, 0);
  const comments = files.reduce((sum, file) => sum + file.comments, 0);
  if (lines === 0) return { exit: EXIT_NOT_RUN, text: "comment share: found no TypeScript to read" };
  const share = comments / lines;
  if (share <= ceiling) return { exit: 0, text: `comment share: ${percent(share)} of lines, at most ${percent(ceiling)}` };
  return {
    exit: 1,
    text:
      `comment share: ${percent(share)} of lines are comments (${comments} of ${lines}), above ${percent(ceiling)}. ` +
      `Delete at least ${Math.ceil((comments - ceiling * lines) / (1 - ceiling))} comment lines: first those your change adds that repeat a name, a type or the next lines, ` +
      "then such lines anywhere in the plugin. Never delete a reason, a trap or a contract to pass, and never raise the ceiling (STANDARDS.md, No comment by default).",
  };
}

function main() {
  const root = resolve(process.argv[2] ?? ROOT);
  const { exit, text } = verdict(sourceFiles(root).map((path) => countLines(relative(root, path), readFileSync(path, "utf8"))));
  (exit === 0 ? console.log : console.error)(text);
  process.exit(exit);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
