// The standing context read from the machine: a folder's instruction files, its decision records, and files by path.
import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import type { ExperimentalHostWatchSubscription } from "@get-bb/plugin-sdk/host";
import type { HostHandlers } from "../model/index.js";
import { git } from "./run.js";

/** A file's text, or null when it does not exist. Any other failure to read throws: a check fails closed. */
async function textIfAny(path: string): Promise<string | null> {
  return readFile(path, "utf8").catch((cause: NodeJS.ErrnoException) => {
    if (cause.code === "ENOENT" || cause.code === "ENOTDIR") return null;
    throw cause;
  });
}

/** The files an instruction file imports: each `@path` outside code, from the file's folder or the home folder, when it exists. */
export function importedPaths(text: string, file: string): string[] {
  const prose = text.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
  return [...prose.matchAll(/(?:^|\s)@((?:~\/|\.{1,2}\/|\/)?[\w.-][^\s)\]]*)/g)].map((match) => {
    // A sentence's own punctuation after the path is not part of it.
    const target = (match[1] ?? "").replace(/[.,;:!?]+$/, "");
    return target.startsWith("~/") ? join(homedir(), target.slice(2)) : resolve(dirname(file), target);
  });
}

/**
 * How Claude Code loads AGENTS.md, from the user's settings file: its memory doc
 * (AGENTS.md) says it reads the entry there, from --settings or managed
 * settings, and ignores it in a project's settings.
 */
async function agentsMode(): Promise<string> {
  const text = await textIfAny(join(homedir(), ".claude", "settings.json"));
  const settings = (text ? JSON.parse(text) : {}) as { pluginConfigs?: Record<string, { options?: { instructionFiles?: string } }> };
  return settings.pluginConfigs?.["cc-plugin-agents-md@builtin"]?.options?.instructionFiles ?? "claude-md-or-agents-md";
}

/** A rules folder's Markdown files, each with the globs of its `paths:` front matter; none when the folder does not exist. */
async function rulesIn(dir: string): Promise<{ path: string; paths: string[] }[]> {
  const names = await readdir(dir, { recursive: true }).catch((cause: NodeJS.ErrnoException) => {
    if (cause.code === "ENOENT") return [];
    throw cause;
  });
  const files = names.filter((name) => name.endsWith(".md")).sort();
  return Promise.all(
    files.map(async (name) => {
      const path = join(dir, name);
      const front = /^---\n([\s\S]*?)\n---/.exec((await textIfAny(path)) ?? "")?.[1] ?? "";
      const block = /^paths:\s*\n((?:\s+-.*\n?)+)/m.exec(front)?.[1] ?? "";
      const inline = /^paths:\s*(\S.*)$/m.exec(front)?.[1] ?? "";
      const globs = [...block.matchAll(/-\s*['"]?([^'"\n]+?)['"]?\s*$/gm)].map((match) => match[1] ?? "");
      return { path, paths: globs.length > 0 ? globs : inline ? inline.split(",").map((glob) => glob.trim().replace(/^['"]|['"]$/g, "")) : [] };
    }),
  );
}

/**
 * What Claude Code loads for a session that starts in a folder, by the rules
 * of its memory doc (https://code.claude.com/docs/en/memory): the user's
 * CLAUDE.md and rules, then from the top folder down to this one each
 * CLAUDE.md, .claude/CLAUDE.md, AGENTS.md (by the user's setting) and
 * CLAUDE.local.md, each with the files it imports, five hops deep, and the
 * folder's own rules. A rule with paths, and a CLAUDE.md or AGENTS.md deeper
 * that the git repo tracks, load once the session reads a file they cover: a
 * worktree holds only tracked files. A folder that is not a git repo lists
 * none deeper, as only git names its files without a walk of the whole tree.
 */
async function instructionFiles(folder: string): Promise<{ start: string[]; later: { path: string; when: string }[] }> {
  const start: string[] = [];
  const later: { path: string; when: string }[] = [];
  const add = async (path: string, depth = 0): Promise<boolean> => {
    if (start.includes(path)) return true;
    const text = await textIfAny(path);
    if (text === null) return false;
    start.push(path);
    if (depth < 5) for (const imported of importedPaths(text, path)) await add(imported, depth + 1);
    return true;
  };
  const rules = async (dir: string) => {
    for (const rule of await rulesIn(dir)) {
      if (rule.paths.length === 0) await add(rule.path);
      else later.push({ path: rule.path, when: `when it reads a file matching ${rule.paths.join(", ")}` });
    }
  };
  const mode = await agentsMode();
  const home = homedir();
  await add(join(home, ".claude", "CLAUDE.md"));
  await rules(join(home, ".claude", "rules"));
  const chain: string[] = [];
  for (let dir = resolve(folder); ; dir = dirname(dir)) {
    chain.unshift(dir);
    if (dirname(dir) === dir) break;
  }
  let claudeAbove = false;
  for (const dir of chain) {
    let here = false;
    for (const name of ["CLAUDE.md", join(".claude", "CLAUDE.md")]) {
      if (dir === home && name !== "CLAUDE.md") continue;
      here = (await add(join(dir, name))) || here;
    }
    claudeAbove ||= here;
    if (mode === "claude-md-and-agents-md" || (mode === "claude-md-or-agents-md" && !claudeAbove)) await add(join(dir, "AGENTS.md"));
    await add(join(dir, "CLAUDE.local.md"));
  }
  if (resolve(folder) !== home) await rules(join(folder, ".claude", "rules"));
  const inRepo = await git(folder, "rev-parse", "--is-inside-work-tree").then(
    () => true,
    () => false,
  );
  const tracked = (inRepo ? await git(folder, "ls-files", "-z", "--", "*CLAUDE.md", "*AGENTS.md", "*.claude/rules/*.md") : "").split("\0").filter(Boolean).sort();
  // A part's folder, for a CLAUDE.md it holds directly or in its .claude folder. By default a part's
  // AGENTS.md loads only when the part has no CLAUDE.md of its own (Claude Code's memory doc, AGENTS.md).
  const claudeIn = new Set(tracked.filter((file) => basename(file) === "CLAUDE.md").map((file) => dirname(file).replace(/\/?\.claude$/, "")));
  for (const file of tracked) {
    const path = join(folder, file);
    const name = basename(file);
    // The folder's own files and rules are read above; a rule deeper sits in a .claude folder of the part it covers.
    const under = dirname(file).replace(/\/?\.claude(\/rules.*)?$/, "");
    if (start.includes(path) || under === "" || under === ".") continue;
    if (!file.includes(".claude/rules/") && name !== "CLAUDE.md" && name !== "AGENTS.md") continue;
    if (name === "AGENTS.md" && (mode === "claude-md" || (mode === "claude-md-or-agents-md" && claudeIn.has(under)))) continue;
    later.push({ path, when: `when it reads a file under ${under}/` });
  }
  return { start, later };
}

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

export const contextHandlers: Pick<HostHandlers, "readFiles" | "watchContext" | "sources" | "records"> = {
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

  sources: async ({ folder }) => ({
    ...(await instructionFiles(folder)),
    agents: join(homedir(), ".claude", "agents"),
    home: homedir(),
  }),

  records: async ({ folders }) => ({
    folders: await Promise.all(folders.map(async (folder) => ({ folder, records: await recordsIn(folder) }))),
  }),
};
