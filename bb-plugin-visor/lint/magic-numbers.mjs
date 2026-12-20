// The gate that holds new code to STANDARDS.md's No magic numbers: oxlint's no-magic-numbers rule (set in .oxlintrc.json)
// finds each bare number, and this gate fails on any file and value whose count rises above the baseline,
// lint/magic-numbers-baseline.json, the list of the numbers the plugin held when the rule came in. A count that falls
// below the baseline fails too, until `--prune` writes the lower count, so the list only shrinks (ESLint's bulk
// suppressions, `--prune-suppressions`, work the same way). A number inside a named constant made only of numbers
// (`const WAIT_MS = 5 * 60_000`, `const STEPS = [5, 10]`, `const LIMITS = { lines: 20 } as const`) is named, so the
// gate counts it as no finding, where the rule alone flags it.
//
// It guards against honest mistakes: a limit written as a bare number. It is not hardened against a number hidden
// on purpose, such as one moved into a file that already holds the same value.
//
// usage: node lint/magic-numbers.mjs [--prune]

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BASELINE = join(ROOT, "lint", "magic-numbers-baseline.json");
const RULE = "eslint(no-magic-numbers)";
/** The exit status for a gate that could not run, apart from 1 for a finding, as test/support/select.mjs uses. */
export const EXIT_NOT_RUN = 2;
/** The indent of the plugin's JSON files, so a pruned baseline diffs line by line. */
const JSON_INDENT = 2;
/** The nodes a constant made only of numbers is built from: arithmetic, a list, a record, `as const`. */
const NUMERIC_PARTS = new Set([
  ts.SyntaxKind.NumericLiteral,
  ts.SyntaxKind.PrefixUnaryExpression,
  ts.SyntaxKind.BinaryExpression,
  ts.SyntaxKind.ParenthesizedExpression,
  ts.SyntaxKind.ArrayLiteralExpression,
  ts.SyntaxKind.ObjectLiteralExpression,
  ts.SyntaxKind.PropertyAssignment,
  ts.SyntaxKind.AsExpression,
  ts.SyntaxKind.SatisfiesExpression,
  ts.SyntaxKind.TypeReference,
  ts.SyntaxKind.SyntaxList,
]);

/** Whether a node holds nothing but numbers, so its value is fixed where it is written. */
function onlyNumbers(node) {
  // A type, `as const` included, holds no value. A name passes only as a property's name: a variable is no number.
  if (ts.isTypeNode(node)) return true;
  if (ts.isIdentifier(node)) return ts.isPropertyAssignment(node.parent) && node.parent.name === node;
  if (!NUMERIC_PARTS.has(node.kind)) return false;
  return node.getChildren().every((child) => (child.kind < ts.SyntaxKind.FirstNode && !ts.isIdentifier(child)) || onlyNumbers(child));
}

/** Whether the number at a character position sits inside a `const` whose whole value is numbers. */
export function inNamedConstant(source, position) {
  let node = source;
  for (let next = node; next; ) {
    node = next;
    next = node.getChildren(source).find((child) => child.getStart(source) <= position && position < child.getEnd());
  }
  while (node.parent && !ts.isVariableDeclaration(node.parent)) node = node.parent;
  const declaration = node.parent;
  return Boolean(declaration && declaration.initializer === node && (declaration.parent.flags & ts.NodeFlags.Const) !== 0 && onlyNumbers(node));
}

/** Each finding of the rule outside a named constant as "file:line:col: message", and the count per file per number. */
export function tally(diagnostics, base = ROOT) {
  const counts = {};
  const places = [];
  const sources = new Map();
  for (const each of diagnostics.filter((diagnostic) => diagnostic.code === RULE)) {
    const path = resolve(base, each.filename);
    if (!sources.has(path)) {
      const bytes = readFileSync(path);
      sources.set(path, { bytes, tree: ts.createSourceFile(path, bytes.toString("utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX) });
    }
    const { bytes, tree } = sources.get(path);
    const { offset, line, column } = each.labels[0].span;
    // oxlint gives a byte offset, and TypeScript counts UTF-16 characters.
    if (inNamedConstant(tree, bytes.subarray(0, offset).toString("utf8").length)) continue;
    const value = each.message.replace(/^No magic number: /, "");
    counts[each.filename] ??= {};
    counts[each.filename][value] = (counts[each.filename][value] ?? 0) + 1;
    places.push({ file: each.filename, value, at: `${each.filename}:${line}:${column}: ${each.message}` });
  }
  return { counts, places };
}

/** The counts above the baseline (new numbers) and below it (numbers gone, so the baseline must shrink). */
export function compare(counts, baseline) {
  const added = [];
  const gone = [];
  const files = new Set([...Object.keys(counts), ...Object.keys(baseline)]);
  for (const file of files) {
    const now = counts[file] ?? {};
    const was = baseline[file] ?? {};
    for (const value of new Set([...Object.keys(now), ...Object.keys(was)])) {
      const difference = (now[value] ?? 0) - (was[value] ?? 0);
      if (difference > 0) added.push({ file, value, count: difference });
      if (difference < 0) gone.push({ file, value, count: -difference });
    }
  }
  return { added, gone };
}

/** The counts sorted by file and by value, so a baseline rewrite diffs line by line. */
function sorted(counts) {
  return Object.fromEntries(Object.keys(counts).sort().map((file) => [file, Object.fromEntries(Object.keys(counts[file]).sort().map((value) => [value, counts[file][value]]))]));
}

/**
 * What the gate does with a run's findings: its exit status, the lines it prints, and the baseline it writes (or null).
 * A run with no finding against a baseline that holds some fails closed, as the rule went silent (an upgrade renamed it,
 * or it was turned off), and a prune then would empty the list.
 */
export function verdict({ counts, places }, baseline, prune) {
  if (Object.keys(counts).length === 0 && Object.keys(baseline).length > 0) {
    return { exit: EXIT_NOT_RUN, lines: [`magic numbers: the rule ${RULE} reported nothing, against a baseline that holds numbers. Check .oxlintrc.json and the oxlint version.`], write: null };
  }
  const { added, gone } = compare(counts, baseline);
  if (added.length > 0) {
    const at = added.flatMap(({ file, value }) => places.filter((each) => each.file === file && each.value === value).map((each) => `  ${each.at}`));
    return { exit: 1, lines: ["magic numbers: a new bare number, at one of these places. Name it as a constant with its basis beside it (STANDARDS.md, No magic numbers):", ...at], write: null };
  }
  if (gone.length > 0 && !prune) {
    return { exit: 1, lines: ["magic numbers: numbers left the code. Run `node lint/magic-numbers.mjs --prune` to shrink the baseline:", ...gone.map(({ file, value, count }) => `  ${file}: ${value} (${count} fewer)`)], write: null };
  }
  if (gone.length > 0) return { exit: 0, lines: [`magic numbers: no new bare number, baseline pruned by ${gone.length} entr${gone.length === 1 ? "y" : "ies"}`], write: sorted(counts) };
  return { exit: 0, lines: ["magic numbers: no new bare number"], write: null };
}

function main() {
  const lint = spawnSync(join(ROOT, "node_modules", ".bin", "oxlint"), ["--format", "json"], { cwd: ROOT, encoding: "utf8" });
  if (lint.error || !lint.stdout) {
    console.error(`magic numbers: oxlint did not run: ${lint.error?.message ?? lint.stderr}`);
    process.exit(EXIT_NOT_RUN);
  }
  const { diagnostics } = JSON.parse(lint.stdout);
  // `npm run lint` runs oxlint --quiet to keep the baseline's warnings out of view: any other rule's warning shows here.
  for (const each of diagnostics.filter((diagnostic) => diagnostic.code !== RULE && diagnostic.severity === "warning")) {
    console.error(`warning ${each.code}: ${each.filename}:${each.labels[0]?.span.line ?? "?"}: ${each.message}`);
  }
  const result = verdict(tally(diagnostics), JSON.parse(readFileSync(BASELINE, "utf8")), process.argv.includes("--prune"));
  if (result.write) writeFileSync(BASELINE, `${JSON.stringify(result.write, null, JSON_INDENT)}\n`);
  (result.exit === 0 ? console.log : console.error)(result.lines.join("\n"));
  process.exit(result.exit);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
