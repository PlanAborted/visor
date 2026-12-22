// What a session is handed besides its own instructions: the user's standing
// files.
//
// A standing file is handed whole only when a session needs it before it reads
// anything. Every other file is a pointer: its path, and when to read it. A
// session pays for a file's text only when its work calls for it.
import { z } from "zod";
import type { Source, Sources, TaskKind, TierLevel } from "../../model/index.js";
import { reviewAgents } from "../../read/tier.js";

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

/** The run-task skill's stage files a task reads, by its kind and tier, each when its stage starts (skills/run-task/SKILL.md). */
export function stageFiles(kind: TaskKind, level: TierLevel | null): { file: string; when: string }[] {
  // A mechanic task runs its ask at once: no intent, plan or hand-over.
  if (kind === "mechanic") return [{ file: "SKILL.md", when: "at its first turn" }, { file: "stages/mechanic.md", when: "at its first turn" }];
  // A quick change builds at once from its named edit: no plan stage or hand-over beyond its own.
  if (level === "quick") return [{ file: "SKILL.md", when: "at its first turn" }, { file: "stages/quick.md", when: "at its first turn" }];
  const plan =
    level === "light" ? [] : [{ file: "stages/plan.md", when: level === null ? "when it plans, on a medium or heavy task" : "when it plans" }];
  return [
    { file: "SKILL.md", when: "at its first turn" },
    { file: "stages/ground.md", when: "before it writes the brief" },
    { file: "stages/intent.md", when: "when it finds the intent" },
    ...plan,
    ...(kind === "answer"
      ? [{ file: "stages/answer.md", when: "when it works out its answer" }]
      : [
          { file: "stages/build.md", when: "when it builds" },
          { file: "stages/handover.md", when: "when it reviews and hands over" },
          { file: "stages/land.md", when: "when it lands" },
        ]),
  ];
}

/**
 * What a task's session receives, and each of the user's helper agents
 * (~/.claude/agents) its tier spawns, from the rules that hand each source: what Claude Code loads (found on the
 * machine), what the plugin hands, the run-task skill's stage files, and the
 * agents with what their brief points them at. A light task in the
 * user's own projects runs correctness-critic only when its change shows on a
 * screen, which its report says; before it, the agent shows with that condition.
 */
export function taskSources(on: {
  hostId: string;
  kind: TaskKind;
  level: TierLevel | null;
  visible: boolean | null;
  /** Whether the task's project is a work folder; null when the projects setting could not be read. */
  work: boolean | null;
  found: { start: readonly string[]; later: readonly { path: string; when: string }[]; skills: string; agents: string; home: string };
  handed: readonly ContextEntry[];
  records: readonly ContextEntry[];
}): Sources {
  const { found } = on;
  const pointer = (entry: ContextEntry): Source =>
    typeof entry === "string" ? { path: entry, how: "handed", when: null } : { path: entry.path, how: "pointer", when: entry.when };
  const session: Source[] = [
    ...found.start.map((path): Source => ({ path, how: "start", when: null })),
    ...found.later.map((each): Source => ({ path: each.path, how: "later", when: each.when })),
    ...on.handed.map(pointer),
    ...on.records.map(pointer),
    ...stageFiles(on.kind, on.level).map((stage): Source => ({ path: `${found.skills}/${stage.file}`, how: "skill", when: stage.when })),
  ];
  const level = on.level ?? "light";
  // Before the report says whether the change shows on a screen, the agents that would then join show with that condition.
  const always: string[] = on.kind !== "change" ? [] : reviewAgents(level, { visible: on.visible ?? false, work: on.work });
  const onScreen: string[] = on.kind !== "change" || on.visible !== null ? [] : reviewAgents(level, { visible: true, work: on.work }).filter((name) => !always.includes(name));
  const named = [...always, ...onScreen, ...(on.level === "heavy" ? ["doubt-pass"] : [])];
  const records = on.records.map((entry): Source => ({ path: entryPath(entry), how: "pointer", when: "when the brief carries the records line" }));
  return {
    hostId: on.hostId,
    session,
    agents: named.map((name) => ({
      name,
      when: name === "doubt-pass" ? "when it doubts the plan" : onScreen.includes(name) ? "when the change shows on a screen" : "when it reviews its diff",
      reads: [
        { path: `${found.agents}/${name}.md`, how: "agent", when: null },
        ...(name === "correctness-critic" ? [{ path: `${found.home}/.claude/STANDARDS.md`, how: "pointer" as const, when: "by its path, as its instructions say" }] : []),
        ...(name === "correctness-critic" || name === "doubt-pass" ? records : []),
      ],
    })),
  };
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
