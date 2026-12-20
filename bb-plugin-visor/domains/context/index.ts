// The context domain: the user's standing files, handed to sessions, and each bb project's folder on this machine.
//
// A worktree lives outside the user's workspace folder, so the files that
// folder's CLAUDE.md would load never reach a task's session by themselves.
// The plugin reads them from the machine and hands them over through
// visor_begin and visor_context, which the planning and building tools
// require: a file a session needs at once whole, the rest as a pointer
// (rules.ts).
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { messageOf, type Command } from "../../kernel/index.js";
import { z } from "zod";
import { warnAwake, type HostClient, type Task } from "../../model/index.js";
import { parseGlossary, wordsRefusal, type Glossary } from "../../read/glossary.js";
import { readSetting } from "../../read/setting.js";
import { contextEntries, contextSchema, entryPath, inlinePaths, recordEntries, renderHanded, taskSources, type ContextEntry } from "./rules.js";

export { contextEntries, contextSchema, entryPath, inlinePaths, recordEntries, renderHanded, stageFiles, taskSources, type ContextEntry } from "./rules.js";

export interface ContextDeps {
  host: HostClient;
  /** The contextFiles setting, as the user set it. */
  contextFiles: () => Promise<string>;
  /** Tell the user of keys a JSON setting holds that the plugin no longer reads (the settings domain). */
  ignored(name: string, unknown: readonly string[]): void;
  readTask: (threadId: string) => Promise<Task | null>;
  /** Whether a thread drafts a review of a colleague's pull request (the reviews domain). */
  isReviewing: (threadId: string) => Promise<boolean>;
  /** Where a thread's environment is: its host and its folder. */
  placeOf: (threadId: string) => Promise<{ hostId: string; path: string }>;
  /** Call back on each change of the plugin's settings (the settings domain). */
  onSettingsChange(listener: () => void): void;
  /** Whether the project of a thread's own repo is in crunch mode (the settings domain). */
  inCrunch: (threadId: string) => Promise<boolean>;
}

/** What a session in a crunch project is told with its standing context. */
export const CRUNCH_NOTE =
  "This project is in crunch mode, on the user's word: its commit gate and its landing run no check, and main's own check catches what slips. Run no full suite by hand: run only the test of the rule you changed, and say in your report which one you ran. Run no review agent: a Built report whose every repo is in crunch needs none.";

/** The file a workspace keeps its domain's words in (global CLAUDE.md, CONTEXT.md). */
const GLOSSARY_FILE = "CONTEXT.md";

export function createContext(bb: BbPluginApi, deps: ContextDeps) {
  const { host } = deps;
  const standing = {
    loaded: false,
    /** Why the contextFiles setting could not be read; null when it was. A check fails closed: no task plans on a guess. */
    broken: null as string | null,
    /** The text of the always files, ready for instructions. */
    always: "",
    config: contextSchema.parse({}),
    texts: new Map<string, string>(),
    /** Each bb project's folder on this machine. */
    projects: new Map<string, string>(),
  };
  const fileBlock = (path: string) =>
    standing.texts.has(path) ? `===== ${path} =====\n${standing.texts.get(path)}` : `===== ${path} =====\n(This file could not be read.)`;

  async function load(): Promise<void> {
    let config = contextSchema.parse({});
    let broken: string | null = null;
    try {
      const read = readSetting(await deps.contextFiles(), contextSchema);
      deps.ignored("contextFiles", read.unknown);
      config = read.value;
    } catch (cause) {
      broken = `The visor plugin's contextFiles setting cannot be read (${messageOf(cause).split("\n")[0]}), so this session's standing context is unknown. Tell the user: \`bb plugin config visor\` shows it, and settings/README.md says its shape. The plugin reads it again when the setting changes.`;
      bb.log.warn(broken);
    }
    standing.broken = broken;
    const projects = await bb.sdk.projects.list();
    const machine = projects.flatMap((project) => project.sources).find((source) => source.type === "local_path")?.hostId;
    const paths = inlinePaths(config);
    const texts = new Map<string, string>();
    if (machine && paths.length > 0) {
      const { files } = await host.call("readFiles", { paths }, { hostId: machine });
      for (const file of files) {
        if (file.text !== null) texts.set(file.path, file.text);
        else bb.log.warn(`context file not read: ${file.path}`);
      }
    }
    standing.config = config;
    standing.loaded = true;
    standing.texts = texts;
    standing.projects = new Map(
      projects.flatMap((project) => {
        const source = project.sources.find((each) => each.type === "local_path");
        return source && "path" in source ? [[project.id, source.path] as [string, string]] : [];
      }),
    );
    const always = config.always.filter((path) => texts.has(path)).map(fileBlock).join("\n\n");
    // bb cuts instructions at 32768 characters: what does not fit is said, not dropped in silence.
    standing.always =
      always.length > 26_000
        ? `${always.slice(0, 26_000)}\n(Cut here: the always files are too long for a session's instructions. Read the rest from the files named above.)`
        : always;
    // A watch that fails leaves what was read in place: it is tried again at the next reading.
    if (machine) await watch(machine, paths).catch((cause) => warnAwake(bb.log, "the standing context files are not watched, so their changes wait for the next reading", cause));
  }

  /** The files the host watches now, by machine and paths; null when it watches none, as after its worker exited. */
  let watched: string | null = null;
  /** Have the host watch the files read, when they differ from those it watches: a change of one reads them again. */
  async function watch(machine: string, paths: readonly string[]): Promise<void> {
    const key = paths.length === 0 ? null : JSON.stringify([machine, paths]);
    if (key === watched) return;
    const { unwatched } = await host.call("watchContext", { paths: [...paths] }, { hostId: machine });
    watched = key;
    for (const dir of unwatched) bb.log.warn(`context folder not watched, as it does not exist: ${dir}`);
  }
  const reload = (why: string) => void load().catch((cause) => warnAwake(bb.log, `standing context not loaded on ${why}`, cause));
  host.experimental_onSignal("contextChanged", ({ payload }) => {
    if (!payload.failed) return reload("a file's change");
    // The next reading watches again: a settings change or the host worker's exit.
    watched = null;
    bb.log.warn(`a standing context folder's watch failed, so its changes reach no session until the next reading: ${payload.failed}`);
  });
  // The watches end with the host's worker: the next reading watches again.
  host.experimental_onWorkerExit(() => {
    watched = null;
    reload("the host worker's exit");
  });
  deps.onSettingsChange(() => reload("a settings change"));

  /** A bb project's folder on this machine. A project added to bb since the last reading is read now. */
  async function folderOf(projectId: string): Promise<string | undefined> {
    if (!standing.loaded || !standing.projects.has(projectId)) await load();
    return standing.projects.get(projectId);
  }

  /** The machine this bb's projects live on: where the first local project's folder is. Host calls that read this laptop run there. */
  async function localHostId(): Promise<string> {
    for (const project of await bb.sdk.projects.list()) {
      const source = project.sources.find((each) => each.type === "local_path");
      if (source) return source.hostId;
    }
    throw new Error("No bb project on this machine");
  }

  const heldKey = (threadId: string) => `context:${threadId}`;
  /** What a thread must hold: its project's files, the change files for a change task, and the review files when it reviews. */
  async function contextFor(threadId: string): Promise<ContextEntry[]> {
    if (!standing.loaded) await load();
    const thread = await bb.sdk.threads.get({ threadId });
    return contextEntries(standing.config, {
      projectPath: standing.projects.get(thread.projectId) ?? null,
      kind: (await deps.readTask(threadId))?.kind ?? null,
      reviewing: await deps.isReviewing(threadId),
    });
  }
  /**
   * The records of decision of a task's or a review's folder and of each repo
   * the task linked, as pointers. They are read when they are handed, never on
   * each step: a record added later reaches the session at its next visor_context.
   */
  async function recordsOf(threadId: string): Promise<ContextEntry[]> {
    const task = await deps.readTask(threadId);
    if (!task && !(await deps.isReviewing(threadId))) return [];
    const place = await deps.placeOf(threadId);
    const { folders } = await host.call("records", { folders: [place.path, ...(task?.repos.map((repo) => repo.path) ?? [])] }, { hostId: place.hostId });
    return recordEntries(folders.flatMap((folder) => folder.records));
  }
  /** Hand a thread its context files and its repos' records, and remember that its session holds the files. */
  async function handContext(threadId: string): Promise<string | null> {
    const crunch = (await deps.inCrunch(threadId)) ? [CRUNCH_NOTE] : [];
    const files = await contextFor(threadId);
    const records = await recordsOf(threadId);
    if (files.length === 0 && records.length === 0) return crunch[0] ?? null;
    // A file handed with no text is not held: once it can be read, the session is sent to visor_context again.
    const handed = files.filter((entry) => typeof entry !== "string" || standing.texts.has(entry));
    await bb.storage.kv.set(heldKey(threadId), handed.map(entryPath).join("|"));
    return [...crunch, renderHanded([...files, ...records], standing.texts)].join("\n\n");
  }
  /** Why a tool is refused until the session holds its context; null when it does. */
  async function missingContext(threadId: string): Promise<string | null> {
    const files = await contextFor(threadId);
    if (standing.broken) return standing.broken;
    const inline = files.filter((entry): entry is string => typeof entry === "string");
    const unread = [...new Set([...standing.config.always, ...inline])].filter((path) => !standing.texts.has(path));
    if (unread.length > 0) {
      return `The user's standing context for this work cannot be read: ${unread.join(", ")}. Nothing plans or builds on part of it. Tell the user which file it is; the plugin reads it again once the file changes.`;
    }
    if (files.length === 0) return null;
    if ((await bb.storage.kv.get<string>(heldKey(threadId))) === files.map(entryPath).join("|")) return null;
    return "Call visor_context first. It gives you the user's standing context for this work (their domain vocabulary, workspace rules or code standards), which this session does not hold yet.";
  }
  /**
   * The glossary of a thread's workspace: the CONTEXT.md among its project's standing files, read now, whole or
   * pointer alike, so the words a session writes meet it as it stands. Null when the workspace keeps none; a
   * glossary the machine cannot read fails, as no word is checked against a guess.
   */
  async function glossaryOf(threadId: string): Promise<Glossary | null> {
    const path = (await contextFor(threadId)).map(entryPath).find((each) => each.split("/").pop() === GLOSSARY_FILE);
    if (!path) return null;
    const { hostId } = await deps.placeOf(threadId);
    const [file] = (await host.call("readFiles", { paths: [path] }, { hostId })).files;
    if (!file || file.text === null) throw new Error(`The workspace's glossary ${path} cannot be read, so no word can be checked against it.`);
    return parseGlossary(path, file.text);
  }
  /** Why the words a session writes to the user do not hold to its workspace's glossary, or null when they do or it keeps none. */
  async function wordsRefusalFor(threadId: string, given: Parameters<typeof wordsRefusal>[1]): Promise<string | null> {
    try {
      const glossary = await glossaryOf(threadId);
      return glossary ? wordsRefusal(glossary, given) : null;
    } catch (cause) {
      return messageOf(cause);
    }
  }
  /** A session whose context was cleared holds none of its files any more. */
  async function forget(threadId: string): Promise<void> {
    await bb.storage.kv.set(heldKey(threadId), "");
  }
  /** Why the standing context cannot be read, once it was read, or null. */
  async function brokenNow(): Promise<string | null> {
    if (!standing.loaded) await load().catch(() => undefined);
    return standing.broken;
  }
  /** What a thread's session must hold, and whether it was handed over since its last reset. */
  async function describe(threadId: string) {
    const files = await contextFor(threadId);
    return {
      always: standing.config.always.map((path) => ({ path, characters: standing.texts.get(path)?.length ?? null })),
      mustHold: files.map((entry) => {
        const path = entryPath(entry);
        return typeof entry === "string" ? { path, characters: standing.texts.get(path)?.length ?? null } : { path, pointer: entry.when };
      }),
      held: files.length > 0 && (await bb.storage.kv.get<string>(heldKey(threadId))) === files.map(entryPath).join("|"),
    };
  }

  /** The files and folders a task's session reads, for the Build tab's sources. */
  async function task_sources({ threadId }: { threadId: string }) {
    const task = await deps.readTask(threadId);
    if (!task) throw new Error("This thread carries no task");
    const place = await deps.placeOf(threadId);
    // The host runs a copy of the plugin's code: only bb names the folder the plugin, and its run-task skill, is installed from.
    const source = (await bb.sdk.plugins.getSource({ pluginId: bb.pluginId })).resolved;
    if (!source.startsWith("path:")) throw new Error(`The visor plugin is installed from ${source}, not a folder: its run-task skill's files cannot be opened`);
    return taskSources({
      hostId: place.hostId,
      kind: task.kind,
      level: task.tier?.level ?? null,
      visible: task.built?.body.visible ?? null,
      found: { ...(await host.call("sources", { folder: place.path }, { hostId: place.hostId })), skills: `${source.slice("path:".length)}/skills/run-task` },
      handed: await contextFor(threadId),
      records: await recordsOf(threadId),
    });
  }

  bb.agents.registerTool({
    name: "visor_context",
    description:
      "Get the user's standing context for this work: the files they keep for the project (domain vocabulary, workspace rules) and, for a change task or a review, their code standards. Call it when a tool asks for it, and after your context was cleared.",
    presentation: { label: { pending: "Reading the standing context", completed: "Read the standing context" } },
    parameters: z.object({}),
    async execute(_input, { threadId }) {
      return (await handContext(threadId)) ?? "No standing context is set for this project.";
    },
  });

  // The machine cannot be read while the plugin loads: the first reading follows it by a moment.
  const firstReading = setTimeout(() => {
    void load().catch((cause) => bb.log.warn(`standing context not loaded: ${String(cause)}`));
  }, 1500);
  bb.onDispose(() => clearTimeout(firstReading));

  const commands: Command[] = [
    {
      // What a thread's session must hold, and whether it was handed over since its last reset.
      name: "context",
      usage: [["bb visor context <thread-id>", "Print the standing context a thread's session must hold"]],
      reads: true,
      thread: true,
      run: async ([threadId]) => ({ exitCode: 0, stdout: JSON.stringify(await describe(threadId!), null, 2) }),
    },
  ];

  return {
    folderOf,
    localHostId,
    /** The always files, ready for a session's or the chief's instructions; empty when none. */
    always: () => standing.always,
    contextFor,
    glossaryOf,
    wordsRefusalFor,
    recordsOf,
    handContext,
    missingContext,
    forget,
    brokenNow,
    describe,
    handlers: { task_sources },
    commands,
  };
}

export type Context = ReturnType<typeof createContext>;
