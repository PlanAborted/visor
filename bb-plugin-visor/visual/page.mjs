// Builds the visual page a session shows in its chat reply: pictures side by side, one column per label (a before and
// an after, or the options of a mockup choice), and chips that switch between cases. The page is template.html with
// the spec filled in, its pictures inside it: Chrome and the desktop app send bb's sign-in with nothing a frame loads, so bb's own
// frame in the chat shows no picture that stands beside the page.
//
// usage: node <the visor plugin's folder>/visual/page.mjs <spec.json> <out-dir>
// spec: { "columns": ["Before", "After"], "cases": [{ "chip": "Phone", "note": "optional", "shots": ["/abs/a.png", "/abs/b.png"] }], "start": 0 }
// The out-dir must sit inside $BB_THREAD_STORAGE. The last line printed is the directive to put in the reply.

import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** At most three pictures side by side: bb's frame is about 710 px wide on a laptop, so a fourth column is too narrow to read. */
export const MAX_COLUMNS = 3;
const TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), "template.html");
const SLOT = "/*DATA*/";
const SHOTS = "shots";
const PAGE = "index.html";
/** Bytes of pictures a page takes: bb draws none over 5 MiB (its inline-vis 0.52.1), and base64 makes them a third larger. */
const MOST_INSIDE = 3_600_000;
const TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml" };
/** The exit status for a refused spec or folder, as a check that ran and failed. */
const EXIT_REFUSED = 1;
/** Where the script's own arguments start in process.argv, after node and the script's path. */
const FIRST_ARG = 2;

/** Why a spec cannot make a page, or null when it can. */
export function specRefusal(spec) {
  const columns = spec?.columns;
  if (!Array.isArray(columns) || columns.length === 0 || columns.length > MAX_COLUMNS) return `give 1 to ${MAX_COLUMNS} column labels`;
  if (!columns.every((label) => typeof label === "string" && label.trim())) return "give each column a label";
  const cases = spec.cases;
  if (!Array.isArray(cases) || cases.length === 0) return "give at least one case";
  for (const [index, each] of cases.entries()) {
    if (typeof each?.chip !== "string" || !each.chip.trim()) return `case ${index + 1} has no chip label`;
    if (!Array.isArray(each.shots) || each.shots.length !== columns.length) return `case "${each.chip}" has ${each.shots?.length ?? 0} picture(s) for ${columns.length} column(s)`;
    const missing = each.shots.find((shot) => typeof shot !== "string" || !isAbsolute(shot) || !existsSync(shot) || !statSync(shot).isFile());
    if (missing !== undefined) return `case "${each.chip}": no picture at ${missing}, give an absolute path to a file`;
  }
  if (spec.start !== undefined && !(Number.isInteger(spec.start) && spec.start >= 0 && spec.start < cases.length)) return `start must be a case index below ${cases.length}`;
  return null;
}

/** Why a folder cannot hold the page, or null when it sits inside the thread storage. */
export function folderRefusal(outDir, storage) {
  if (!storage) return "BB_THREAD_STORAGE is not set: run this from a bb thread";
  const root = realpathSync(storage);
  const inside = relative(root, realPath(resolve(outDir)));
  if (inside === "" || inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) return `${outDir} is not inside the thread storage ${root}`;
  return null;
}

/** A path with its links resolved, for a folder that may not exist yet: its nearest existing parent is resolved. */
function realPath(path) {
  if (existsSync(path)) return realpathSync(path);
  const parent = dirname(path);
  return parent === path ? path : join(realPath(parent), basename(path));
}

const typeOf = (shot) => TYPES[extname(shot).toLowerCase()];
const asData = (shot) => `data:${typeOf(shot)};base64,${readFileSync(shot, "base64")}`;

/** Whether every picture can stand in the page: past that, they stand beside it. */
function fitInside(shots) {
  const bytes = shots.reduce((sum, shot) => sum + statSync(shot).size, 0);
  return shots.every(typeOf) && bytes < MOST_INSIDE;
}

/** Writes the page and its pictures into outDir, and returns the inline-vis directive for it. */
export function buildPage(spec, outDir, storage) {
  const refusal = specRefusal(spec) ?? folderRefusal(outDir, storage);
  if (refusal) throw new Error(refusal);
  const inside = fitInside(spec.cases.flatMap((each) => each.shots));
  mkdirSync(inside ? outDir : join(outDir, SHOTS), { recursive: true });
  const cases = spec.cases.map((each, row) => ({
    chip: each.chip,
    ...(each.note ? { note: each.note } : {}),
    shots: each.shots.map((shot, column) => {
      if (inside) return asData(shot);
      const name = `${row + 1}-${column + 1}${extname(shot)}`;
      copyFileSync(shot, join(outDir, SHOTS, name));
      return `${SHOTS}/${name}`;
    }),
  }));
  const data = JSON.stringify({ columns: spec.columns, cases, start: spec.start ?? 0 }).replaceAll("<", "\\u003c");
  writeFileSync(join(outDir, PAGE), readFileSync(TEMPLATE, "utf8").replace(SLOT, () => data));
  const file = relative(realpathSync(storage), join(realPath(resolve(outDir)), PAGE)).split(sep).join("/");
  return `::inline-vis{source="thread-storage" file="${file}"}`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [specPath, outDir] = process.argv.slice(FIRST_ARG);
  if (!specPath || !outDir) {
    console.error("usage: page.mjs <spec.json> <out-dir>");
    process.exit(EXIT_REFUSED);
  }
  try {
    console.log(buildPage(JSON.parse(readFileSync(specPath, "utf8")), resolve(outDir), process.env.BB_THREAD_STORAGE));
  } catch (error) {
    console.error(`page.mjs: ${error.message}`);
    process.exit(EXIT_REFUSED);
  }
}
