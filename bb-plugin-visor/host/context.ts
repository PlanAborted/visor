// The standing context read from the machine: a folder's instruction files, its decision records, and files by path.
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { ExperimentalHostWatchSubscription } from "@get-bb/plugin-sdk/host";
import type { HostHandlers } from "../model/index.js";

/**
 * The records of decision in a folder's docs/adr/ (STANDARDS.md, Where per-project rules live):
 * each numbered Markdown file, in order, by its first heading. Only a missing folder means none:
 * any other failure to read throws, so a session is never told a repo has no records it could not read.
 */
async function recordsIn(folder: string): Promise<{ path: string; title: string }[]> {
  const dir = join(folder, "docs", "adr");
  const names = await readdir(dir).catch((cause: NodeJS.ErrnoException) => {
    if (cause.code === "ENOENT") return [];
    throw cause;
  });
  return Promise.all(
    names
      .filter((name) => /^\d{4}-.+\.md$/.test(name))
      .sort()
      .map(async (name) => {
        const text = await readFile(join(dir, name), "utf8");
        return { path: join(dir, name), title: /^#\s+(.+)$/m.exec(text)?.[1]?.trim() ?? name };
      }),
  );
}

/** The watches of the standing context files: one per folder, replaced whole by each watchContext call. */
let watching: ExperimentalHostWatchSubscription[] = [];

/** A folder's subfolders, by their names: a standing context file sits at its folder's top level, so they are not watched. */
async function subfolders(dir: string): Promise<string[]> {
  return (await readdir(dir, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

export const contextHandlers: Pick<HostHandlers, "readFiles" | "watchContext" | "records"> = {
  readFiles: async ({ paths }) => ({
    files: await Promise.all(
      paths.map(async (path) => ({ path, text: await readFile(path, "utf8").catch(() => null) })),
    ),
  }),

  watchContext: async ({ paths }, context) => {
    const before = watching;
    watching = [];
    await Promise.all(before.map((each) => each.dispose()));
    const wanted = new Set(paths);
    const unwatched: string[] = [];
    for (const dir of new Set(paths.map((path) => dirname(path)))) {
      const ignored = await subfolders(dir).catch(() => null);
      if (!ignored) {
        unwatched.push(dir);
        continue;
      }
      const watch = await context.experimental_watch({ rootPath: dir, ignoredPaths: ignored }, async (event) => {
        if (event.kind === "watch-error") return context.experimental_emitSignal("contextChanged", { failed: `${dir}: ${event.message}` });
        // A change path reads the same whether the watcher gives it whole or from the folder.
        if (event.kind === "changed" && !event.changes.some((change) => wanted.has(resolve(dir, change.path)))) return;
        await context.experimental_emitSignal("contextChanged", {});
      });
      watching.push(watch);
    }
    return { unwatched };
  },

  records: async ({ folders }) => ({
    folders: await Promise.all(folders.map(async (folder) => ({ folder, records: await recordsIn(folder) }))),
  }),
};
