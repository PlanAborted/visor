// What a session is handed besides its own instructions: the user's standing
// files.
//
// A standing file is handed whole only when a session needs it before it reads
// anything. Every other file is a pointer: its path, and when to read it. A
// session pays for a file's text only when its work calls for it.
import { z } from "zod";
import type { TaskKind } from "../../model/index.js";

/** A standing file: its path, handed whole, or a pointer with when to read it. */
export const contextEntrySchema = z.union([
  z.string().min(1),
  z.object({ path: z.string().min(1), when: z.string().min(1) }).strict(),
]);
export type ContextEntry = z.infer<typeof contextEntrySchema>;

export const contextSchema = z.object({
  /** Handed in every session's instructions. */
  always: z.array(z.string()).default([]),
  /** Handed to a session that reviews a colleague's pull request. */
  review: z.array(contextEntrySchema).default([]),
  /** Handed to every change task's session, whatever its folder: what shapes the code it writes. */
  change: z.array(contextEntrySchema).default([]),
  /** Handed to a task's session, by the longest listed folder that holds its project. */
  folders: z.record(z.string(), z.array(contextEntrySchema)).default({}),
});
export type ContextConfig = z.infer<typeof contextSchema>;

export const entryPath = (entry: ContextEntry): string => (typeof entry === "string" ? entry : entry.path);

/** The paths whose text the plugin reads: the files handed whole, never the pointers. */
export function inlinePaths(config: ContextConfig): string[] {
  const entries = [...config.review, ...config.change, ...Object.values(config.folders).flat()];
  const inline = entries.filter((entry): entry is string => typeof entry === "string");
  return [...new Set([...config.always, ...inline])];
}

/** The files of a project's folder: the longest listed folder that holds it wins. */
export function folderEntries(config: ContextConfig, projectPath: string | null): ContextEntry[] {
  if (!projectPath) return [];
  const folder = Object.keys(config.folders)
    .filter((prefix) => projectPath === prefix || projectPath.startsWith(`${prefix}/`))
    .sort((a, b) => b.length - a.length)[0];
  return folder ? (config.folders[folder] ?? []) : [];
}

/** A repo's records of decision, each a pointer with its title: the session reads the ones its work touches. */
export function recordEntries(records: readonly { path: string; title: string }[]): ContextEntry[] {
  return records.map((record) => ({ path: record.path, when: `when your work touches what it decides (${record.title})` }));
}

/**
 * What a thread must hold before it plans, builds or reports: its project's
 * folder files, the change files when it is a change task, and the review
 * files when it reviews a colleague's pull request. A thread with no task
 * (a routine run, a review) has no kind.
 */
export function contextEntries(
  config: ContextConfig,
  thread: { projectPath: string | null; kind: TaskKind | null; reviewing: boolean },
): ContextEntry[] {
  return [
    ...folderEntries(config, thread.projectPath),
    ...(thread.kind === "change" ? config.change : []),
    ...(thread.reviewing ? config.review : []),
  ];
}

/** The standing context a session is handed: each inline file whole, then each pointer on one line. */
export function renderHanded(entries: readonly ContextEntry[], texts: ReadonlyMap<string, string>): string {
  const inline = entries.filter((entry): entry is string => typeof entry === "string");
  const pointers = entries.filter((entry): entry is { path: string; when: string } => typeof entry !== "string");
  return [
    "The user's standing context for this work follows. It is theirs: follow it, and where it and the task disagree, ask.",
    ...inline.map((path) =>
      texts.has(path) ? `===== ${path} =====\n${texts.get(path)}` : `===== ${path} =====\n(This file could not be read.)`,
    ),
    ...(pointers.length > 0
      ? ["Read each of these files when its moment comes, and not before:", ...pointers.map((each) => `- \`${each.path}\`: ${each.when}`)]
      : []),
  ].join("\n\n");
}
