// The files a TypeScript file of a plugin reaches through the imports it runs. The plugin's test run
// (bb-plugin-visor/test/support/select.mjs) and the gallery (ui-gallery/scenes.mjs) read which files a test or a
// surface depends on with it. It reads the import lines' text, so it guards against an honest edit, not against a
// path built at run time.
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

/** An import or export of types alone: it runs no code, so nothing is reached through it, and tsc checks the types. */
const TYPES_ONLY = /^(?:import|export) type [^;]*;/gm;
/** An import, a re-export or a lazy import() of a file of the plugin: relative, or `@/` from the plugin's root. */
const IMPORT = /(?:from|import)\s*\(?\s*["'](\.[^"']+|@\/[^"']+)["']/g;

/** An import's file: `./x.js` is `./x.ts` or `./x.tsx` when that exists, a folder its index.ts. */
function fileOf(root, from, specifier) {
  const path = specifier.startsWith("@/") ? join(root, specifier.slice(2)) : resolve(dirname(from), specifier);
  const stem = path.replace(/\.js$/, "");
  return [path, `${stem}.ts`, `${stem}.tsx`, join(path, "index.ts")].find((each) => existsSync(each) && statSync(each).isFile()) ?? null;
}

/** The files `file` imports itself. */
function importedBy(root, file) {
  const lines = readFileSync(file, "utf8").replace(TYPES_ONLY, "").matchAll(IMPORT);
  return [...lines].map(([, specifier]) => fileOf(root, file, specifier)).filter((next) => next !== null);
}

/**
 * The files `file` reaches, itself included, each by its path from `root`. `read` keeps what each file imports: a caller
 * that asks for many files of one root passes the same map, so each is read once. Its content is of the first read, so
 * the map must not outlive the run that made it: an edit after that read is not seen.
 */
export function importsOf(root, file, read = new Map()) {
  const seen = new Set();
  const visit = (each) => {
    seen.add(relative(root, each));
    if (!read.has(each)) read.set(each, importedBy(root, each));
    for (const next of read.get(each)) if (!seen.has(relative(root, next))) visit(next);
  };
  visit(file);
  return seen;
}
