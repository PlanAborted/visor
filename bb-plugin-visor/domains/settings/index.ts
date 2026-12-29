// The settings domain: the plugin's settings as the user sets them, and what they name for each project
// folder (its tracker, landing, check, permission mode, connectors, takeTicket, work, reviewers) and each GitHub folder.
import type { BbPluginApi, PluginSettingDescriptors } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { FOLDER_REVIEWERS_MAX, githubLogin, landingSchema, landTitleRuleSchema, permissionModeSchema, SLACK_RETIRED, slackSettingSchema, trackerSchema, type PermissionMode, type RpcInput, type SlackSetting } from "../../model/index.js";
import { messageOf, push, untilAborted } from "../../kernel/index.js";
import { readSetting } from "../../read/setting.js";
import { connectorsOff, providerEnv } from "./env.js";
import { foldTurns } from "./tool-calls.js";

export { CONNECTORS_ENV, providerEnv } from "./env.js";

/**
 * How many of the chief's tasks work at once under Automatic by default: the cap the user's agreed intent named,
 * well under bb's 16 running turns, so one laptop's tests keep within their timeouts.
 */
const SESSION_CAP = 6;

/**
 * The share of a task session's window, in percent, at which its context is cleared by default: about 400k tokens of a
 * 1M window, near Claude Code's auto compaction point for 1M models (code.claude.com/docs/en/model-config), where the
 * research on context rot and cost puts the reset.
 */
const RESET_SHARE = 40;

/** The tokens at which the chief's context is cleared by default: the same 400k basis as RESET_SHARE. */
const CHIEF_RESET_TOKENS = 400_000;

/** The background service that has bb fold finished turns by the setting at load. */
export const FOLD_SERVICE = "fold-turns";

/** Where the plugin finds the setup's own tools on each machine, "~" for the home folder there. */
export const toolsSchema = z
  .object({
    /** The real-system hook a Go card asks first (gate-real-systems.sh). */
    realSystemHook: z.string().min(1),
    /** heavy-suite, whose slots the plugin reads and orders. */
    heavySuite: z.string().min(1),
    /** show-tell's built binary, which records a show. */
    showTell: z.string().min(1),
  })
  .strict();
export type Tools = z.infer<typeof toolsSchema>;

export const projectSchema = z
  .object({
    tracker: trackerSchema.optional(),
    landing: landingSchema.optional(),
    /** The command that checks the project's work, run in a login shell at its root, or "none" on purpose. */
    check: z.string().trim().min(1).optional(),
    /** The command a quick task runs in place of check: the part of the check its change reaches. A project with none runs check. */
    quickCheck: z.string().trim().min(1).optional(),
    /** The project's own land command, run in the task's worktree instead of the plugin's rebase, recheck and fast-forward. */
    land: z.string().trim().min(1).optional(),
    /** A short command that says whether main itself passes, run on each new main commit in a scratch worktree (domains/mainhealth/). */
    mainCheck: z.string().trim().min(1).optional(),
    /** The minutes its check, its main check and its land command may run: each runs as a host job, so no host call cap limits it. */
    timeoutMinutes: z.number().int().min(1).optional(),
    /** How the sessions the plugin starts there run: Full Access by default. */
    permissionMode: permissionModeSchema.optional(),
    /** False when the project's sessions use no claude.ai connector, so none is loaded (env.ts). */
    connectors: z.boolean().optional(),
    /** True when a change task that starts on a ticket assigns it to the user and moves it to in progress (domains/tickets/). */
    takeTicket: z.boolean().optional(),
    /** True when a change task that starts on no ticket offers a Go that creates its card and takes it as its ticket (domains/tickets/). */
    createTicket: z.boolean().optional(),
    /** True for a work folder: every decision of its tasks is the user's, Automatic or not, and wakes the chief only to bring a Built report (read/asks.ts). */
    work: z.boolean().optional(),
    /** The live folder of a frozen repo, whose work moved there: no task begins in the frozen one (domains/tasks/). */
    frozen: z.string().trim().min(1).optional(),
    /** True in crunch time, on the user's word only: no check runs at hand-over or landing, the land command gets BB_CRUNCH=1, and so do sessions (env.ts). */
    crunch: z.boolean().optional(),
    /** The squash title a task's Built report must give, for a land command that lands each branch as one titled commit (read/title.ts). */
    landTitle: landTitleRuleSchema.optional(),
    /** The epics whose tickets ground on the live Figma frames their linked tickets name (read/figma.ts). */
    figmaEpics: z.array(z.string().trim().min(1)).min(1).optional(),
    /** The GitHub logins every pull request drafted under the folder asks for review, beside the session's own (domains/pulls/drafts.ts). */
    reviewers: z.array(githubLogin).min(1).max(FOLDER_REVIEWERS_MAX).optional(),
  })
  .strict()
  .superRefine((project, context) => {
    if (project.createTicket && (project.tracker?.kind !== "trello" || !project.tracker.prefix)) {
      context.addIssue({ code: "custom", path: ["createTicket"], message: "createTicket needs a Trello tracker with a prefix" });
    }
    if (project.landTitle && (!project.land || project.tracker?.kind !== "trello" || !project.tracker.prefix)) {
      context.addIssue({ code: "custom", path: ["landTitle"], message: "landTitle needs a land command and a Trello tracker with a prefix" });
    }
  });
export type Project = z.infer<typeof projectSchema>;

export function frozenRefusal(folder: string, live: string): string {
  return `${folder} is frozen: its work moved to ${live}. No task begins here: start it in the bb project whose folder holds ${live}.`;
}

/** The value a JSON folder map gives a path: the longest listed folder that holds it wins. */
function byFolder<Value>(setting: string, name: string, path: string, value: z.ZodType<Value>, ignored: Ignored): Value | null {
  const map = folderMap(setting, name, value, ignored);
  const folder = Object.keys(map)
    .filter((prefix) => path === prefix || path.startsWith(`${prefix}/`))
    .sort((a, b) => b.length - a.length)[0];
  return folder ? (map[folder] ?? null) : null;
}

/** A JSON setting of folder to value, read whole; it throws when the value is not JSON or holds an invalid entry. */
function folderMap<Value>(setting: string, name: string, value: z.ZodType<Value>, ignored: Ignored): Record<string, Value> {
  try {
    JSON.parse(setting);
  } catch {
    throw new Error(`The visor plugin's ${name} setting is not JSON`);
  }
  try {
    const read = readSetting(setting, z.record(z.string(), value));
    ignored(name, read.unknown);
    return read.value;
  } catch (cause) {
    const issue = cause instanceof z.ZodError ? cause.issues[0] : undefined;
    const where = issue?.path.length ? ` at ${issue.path.map(String).join(".")}` : "";
    throw new Error(`The visor plugin's ${name} setting is invalid${where}: ${issue?.message ?? "not a JSON map of folder to value"}`);
  }
}

/** Tell the user, once per setting and keys, of keys a JSON setting holds that the plugin no longer reads. */
export type Ignored = (name: string, unknown: readonly string[]) => void;

export interface SettingsDeps {
  /** A bb project's folder on this machine, read again when the project is not known yet (the context domain). */
  folderOf: (projectId: string) => Promise<string | undefined>;
  /**
   * Add a folder's entry to this laptop's own settings profile (settings/local.json), so the next apply keeps it:
   * false when the profile holds an entry for the folder already, which it leaves as it is.
   */
  keepProject: (folder: string, entry: Record<string, unknown>) => Promise<boolean>;
}

/** The plugin's settings as bb declares them; profile.ts holds each one's shape. */
export const SETTING_DEFINITIONS = {
  ghCommands: {
    type: "string",
    label: "GitHub CLI per folder",
    description:
      'JSON: a folder and the gh command to run for the repos under it. Folders not listed run "gh". It exists so a practice folder can run a stand-in.',
    default: "{}",
  },
  ghLogins: {
    type: "string",
    label: "GitHub login per folder",
    description:
      'JSON: a folder and the GitHub login its repos\' writes must run as, such as {"/Users/me/code/work":"work-login"}. A write under a listed folder runs with the token gh holds for that login, whichever account gh has active.',
    default: "{}",
  },
  ticketStatuses: {
    type: "string",
    label: "Ticket statuses",
    description:
      'JSON: the status a ticket moves to when its pull requests open and when the last one merges, such as {"opened":"In Review","merged":"MERGED"}. An empty value leaves the ticket where it is. A ticket moves only forward along To Do, In Progress, In Review, MERGED, Ready for QA and Done; a status outside that list moves nothing.',
    default: '{"opened":"In Review","merged":"MERGED"}',
  },
  reviewSources: {
    type: "string",
    label: "Where review requests are read",
    description:
      'JSON list: for each GitHub account, the gh command, the folder it runs in, and the login its reviews are written as, such as [{"gh":"gh","cwd":"","login":"work-login"}]. A review runs with the token gh holds for that login, whichever account gh has active.',
    default: '[{"gh":"gh","cwd":"","login":""}]',
  },
  contextFiles: {
    type: "string",
    label: "Standing context given to sessions",
    experimental_multiline: true,
    description:
      'JSON with four lists of files on this machine. "always": given to every session and to the chief in their instructions (keep them short). "folders": for each folder, the files a session working on a project under it must hold before it plans or builds; the plugin hands them over when the task begins. "change": the files the session of every change task must hold before it plans or builds, whatever its folder, such as the code standards. "review": the files a reviewing session must hold before it reports. A file is a path, given whole, or {"path", "when"}, given as a pointer the session reads at that moment.',
    default: '{"always":[],"review":[],"change":[],"folders":{}}',
  },
  resetAt: {
    type: "number",
    label: "Reset a session's context at this share, in percent",
    description:
      "When a task's session ends a turn with its context this full, it saves a few notes, its context is cleared, and it goes on from the task's record. 0 turns resets off.",
    default: RESET_SHARE,
  },
  sessionCap: {
    type: "number",
    label: "Task sessions that work at once under Automatic",
    description:
      "Under Automatic, at most this many of the chief's tasks work at once, a swarm as one until its parts are in, in the order of their priority: a working task past it pauses at a safe point, last in the order first, and resumes when a place frees. 0 sets no cap. A swarm is not paused while its parts are out, and runs at most five of them at once, outside this cap. bb's own limit on running threads stays as it is.",
    default: SESSION_CAP,
  },
  chiefResetTokens: {
    type: "number",
    label: "Reset the chief's context at this many tokens",
    description:
      "When the chief ends a turn with its context holding this many tokens, or the share in resetAt, it saves its notes and its context is cleared. 0 leaves the chief on the share alone, and resetAt at 0 turns this off too.",
    default: CHIEF_RESET_TOKENS,
  },
  sessions: {
    type: "string",
    label: "Model and effort per kind of session",
    experimental_multiline: true,
    description:
      'JSON: the model and the reasoning level each kind of session runs on, such as {"chief":{"model":"claude-opus-5-6","reasoningLevel":"high"}}. The kinds are "chief", "lead" (the session that leads a swarm, whatever its tier), "light", "medium" and "heavy" (a change task by its tier, light until it has one, and a quick one on light\'s), and "answer" (an answer or mechanic task). A task takes its kind\'s values when it starts, unless the user named a model or effort for it, which it keeps, and again from its next turn when its tier rises or an answer task becomes a change task. A model or effort the user picks for a thread in bb stays on it: the plugin never writes over it, and a change of this setting reaches only the threads still on the plugin\'s values. A kind the setting does not name keeps what bb gives it.',
    default: "{}",
  },
  showToolCalls: {
    type: "boolean",
    label: "Always show tool calls",
    description:
      "Off, a chat hides the tool calls while a turn runs, with what Claude said between them, and bb folds them into one row once it is over: a press on that row opens them. On, every tool call stays shown. The plugin sets bb's own setting for finished turns to match, for every provider.",
    default: false,
  },
  slack: {
    type: "string",
    label: "Slack",
    experimental_multiline: true,
    description:
      'JSON: {"enabled": true} on the one laptop whose plugin holds the link to the user\'s Slack app, whose tokens the login keychain holds (docs/adr/0002-slack-bridge.md); "mute" lists the channel ids whose messages never count; the people list, which labels each author of a Slack thread, is kept on the Messages page. Set it only in that laptop\'s own profile.',
    default: '{"enabled":false,"mute":[]}',
  },
  tools: {
    type: "string",
    label: "The setup's own tools",
    description:
      'JSON: where the plugin finds the setup\'s tools on each machine, "~" standing for the home folder there: "realSystemHook", the real-system hook a Go card asks first, "heavySuite", the heavy-suite whose slots the plugin reads and orders, and "showTell", the built show-tell that records a show.',
    default: '{"realSystemHook":"~/visor/claude/guards/hooks/gate-real-systems.sh","heavySuite":"~/visor/bin/heavy-suite","showTell":"~/.local/share/show-tell/.build/release/show-tell"}',
  },
  projects: {
    type: "string",
    label: "Each project's own setup",
    experimental_multiline: true,
    description:
      'JSON: a folder and the setup of the projects under it. "tracker" names where their tickets live: {"kind":"jira","site":"example.atlassian.net"}, read through acli, or {"kind":"trello","board":"<board id>"}, read through trelly. A project with no tracker reads no ticket. "command" in a tracker names a stand-in for its CLI, for practice tickets. "landing" names how their work lands: "pull-request", or "main" once the user says yes, which the plugin also sets itself on a new repo it makes with no GitHub; a project with none drafts no pull request and lands nothing. "check" names the command that checks their work, run in a login shell at the root of the repo, on the reported commit, before a report reaches the user, or "none" on purpose; a project with neither cannot hand work over until its session picks one and sets it here. "quickCheck" names the command a Built report runs in place of check: the part of the check its change reaches; the landing runs the whole check, and a project with no quickCheck runs check at both. "land" names a land command of the project, run in a login shell in the worktree of the task, instead of the rebase, recheck and fast-forward of the plugin, on a project that lands on main. "mainCheck" names a short command that says whether main itself passes, run on each new main commit, and while it fails on each open task\'s last commit, in a scratch worktree beside the main checkout, never in it; the task whose commit passes ranks above the others there. "timeoutMinutes" names how long its check, its main check and its land command may run, with no cap: each runs as a host job, never inside one host call; with none, a check and a land command get 20 minutes and a main check 10. "permissionMode" names how the sessions the plugin starts there run: "full" (Full Access, the default), or "auto", whose checker reads the user\'s go in the chat. "connectors": false starts its sessions with no claude.ai connector. "takeTicket": true makes each ticket a change task starts on the user\'s and moves it to in progress, unless someone else holds it; an answer task takes none until it becomes a change task. "prefix" in a Trello tracker names the letters of its keys, such as "BAKE". "done" in a Trello tracker names the board\'s list for finished work, in any case: once a change or mechanic task in a project that sets createTicket ended (landed, merged, no repo changed, finished as a mechanic task, or every step done), its own card moves forward to that list, when no other open task still works on it; a tracker with no done list, or a name the board lacks, fails the move and tells the chief. "createTicket": true, on a Trello tracker with a prefix, makes a change task that starts on no ticket create its card at start, with no Go, named "[<prefix>-<number>] <title>", whose key becomes the task\'s ticket, and lets its session comment on, attach files to and move that card with no Go; an answer task gets none, and creates it when it becomes a change task. A session there also creates further cards on the board with bb visor card --new, with no Go. "work": true marks a work folder: what its tasks ask (a question, the interview, a plan, a report) goes to the user, Automatic or not, and wakes the chief only to bring a Built report with its guess; each entry under a work folder sets it, as the longest folder wins whole. "frozen" marks an old repo whose work moved, and names the live folder: no task begins in a repo whose main checkout is under it. "figmaEpics" names epic keys, such as ["SHOP-1303"]: a task on a ticket under one of them records its grounding only once it cites, as a page with a screenshot in the thread\'s storage, each Figma frame its tickets and their linked tickets link to. "crunch": true, set only on the user\'s word, turns crunch mode on: a Built report and a landing run no check, the land command runs with BB_CRUNCH=1 so the project\'s own script can skip its recheck, and its sessions start with BB_CRUNCH=1 so its commit gate can skip its heavy part; its mainCheck still runs on each new main commit. "landTitle", such as {"types":["feat","fix"],"maxLength":72}, on a project with a land command and a Trello tracker with a prefix, makes each Built report give landTitle, the squash title "[<prefix>-<number>] <type>(<scope>): <description>" with the task\'s card key (<prefix>-0 when it has none), one of the types, a lowercase scope and a description that starts in lowercase, at most maxLength characters; the plugin refuses a broken one at report time, and sets it as git config branch.<branch>.landTitle in the worktree before the land command runs. "reviewers", such as ["ana","bo"], names the GitHub logins every pull request drafted under the folder asks for review, beside the session\'s own; the folder\'s GitHub login (ghLogins), its author, is never asked. While the value is not JSON or holds an invalid entry, every session starts with no claude.ai connector and the user is notified.',
    default: "{}",
  },
} satisfies PluginSettingDescriptors;

export function createSettings(bb: BbPluginApi, deps: SettingsDeps) {
  const settings = bb.settings.define(SETTING_DEFINITIONS);

  /** What the projects setting holds for a bb project, or null when no listed folder holds it. */
  async function projectById(projectId: string): Promise<Project | null> {
    const folder = await deps.folderOf(projectId);
    return folder ? byFolder((await settings.get()).projects, "projects", folder, projectSchema, ignored) : null;
  }
  /**
   * Each thread's project, asked of bb once: bb moves no thread to another project. Every read of a task needs it,
   * and bb spent 41% of its CPU on such thread reads while pages read the order of 114 tasks (a practice bb, 2026-12-28).
   */
  const projectIds = new Map<string, string>();
  /** What the projects setting holds for a thread's project, or null when no listed folder holds it. */
  async function projectOf(threadId: string): Promise<Project | null> {
    const projectId = projectIds.get(threadId) ?? (await bb.sdk.threads.get({ threadId })).projectId;
    projectIds.set(threadId, projectId);
    return projectById(projectId);
  }
  /** What the projects setting holds for a folder, or null when no listed folder holds it. */
  async function projectAt(folder: string): Promise<Project | null> {
    return byFolder((await settings.get()).projects, "projects", folder, projectSchema, ignored);
  }
  async function crunchFolders(): Promise<string[]> {
    const map = folderMap((await settings.get()).projects, "projects", projectSchema, ignored);
    return Object.keys(map).filter((folder) => map[folder]?.crunch === true).sort();
  }
  async function modeOf(projectId: string): Promise<PermissionMode> {
    return (await projectById(projectId))?.permissionMode ?? "full";
  }
  const loginFor = async (path: string) => byFolder((await settings.get()).ghLogins, "ghLogins", path, z.string(), ignored) ?? "";
  const ghFor = async (path: string) => byFolder((await settings.get()).ghCommands, "ghCommands", path, z.string(), ignored) ?? "gh";
  /** The setup's own tools; a value that is not JSON of their shape throws. */
  const tools = async (): Promise<Tools> => readSetting((await settings.get()).tools, toolsSchema).value;

  /** The ignored keys the user was told of, by setting: each is told once while the plugin runs. */
  const toldIgnored = new Set<string>();
  const ignored: Ignored = (name, unknown) => {
    if (unknown.length === 0) return;
    const text = `The visor plugin's ${name} setting holds keys it no longer reads, and ignores them: ${unknown.join(", ")}. The rest of the setting applies; the keys do nothing, and can leave the laptop's local.json.`;
    if (toldIgnored.has(text)) return;
    toldIgnored.add(text);
    push(bb, { title: "A setting holds keys the plugin ignores", body: text })
      .then((channels) => bb.log.warn(`${text} (told on ${channels.join(", ") || "no channel"})`))
      .catch((cause) => bb.log.warn(`${text} (not told: ${String(cause)})`));
  };

  // bb folds a finished turn by its own setting, which follows the plugin's from the load on, whichever page changed it.
  // bb refuses SDK calls while the factory runs, so the first match runs as a service.
  const matchFold = async (): Promise<void> => foldTurns(bb, (await settings.get()).showToolCalls);
  settings.onChange((next, prev) => {
    if (next.showToolCalls !== prev.showToolCalls) void matchFold().catch(foldFailed);
  });
  const foldFailed = (cause: unknown) => bb.log.warn(`bb's fold of finished turns does not follow showToolCalls: ${messageOf(cause)}`);
  bb.background.service(FOLD_SERVICE, {
    start: (signal) => {
      void matchFold().catch(foldFailed);
      return untilAborted(signal);
    },
  });

  const handlers = {
    /** The user's press on the tool calls switch. It ends once bb folds by it, and a fold bb refuses leaves the switch as it was. */
    tool_calls_set: async ({ shown }: RpcInput<"tool_calls_set">) => {
      await foldTurns(bb, shown);
      try {
        await settings.experimental_set({ showToolCalls: shown });
      } catch (cause) {
        await matchFold();
        throw cause;
      }
      return { shown };
    },
  };

  /** The projects setting's fault the user was last told of, so a broken value notifies once. */
  let noticed: string | null = null;
  /** Tell the user, once per fault, that the projects setting fails and sessions load no connector. */
  function notice(fault: string): void {
    if (noticed === fault) return;
    noticed = fault;
    push(bb, { title: "Projects setting broken: sessions load no claude.ai connector", body: fault })
      .then((channels) => bb.log.warn(`${fault} (told on ${channels.join(", ") || "no channel"})`))
      .catch((cause) => bb.log.warn(`${fault} (not told: ${String(cause)})`));
  }

  // A project's sessions start with its env: no claude.ai connectors where it uses none. The check
  // fails closed: while the projects setting cannot give a project's setup, its sessions load no
  // connector, and the user is told. The resolver returns that env itself, as bb drops the env of
  // a resolver that throws.
  bb.providers.experimental_contributeEnv("claude-code", async ({ projectId }) => {
    if (!projectId) return providerEnv(null);
    try {
      const folder = await deps.folderOf(projectId);
      if (!folder) return providerEnv(null);
      const project = await projectAt(folder);
      noticed = null;
      return providerEnv(project);
    } catch (error) {
      const fault = messageOf(error);
      notice(fault);
      return connectorsOff(`${fault}, so no claude.ai connector loads until it is fixed.`);
    }
  });

  /**
   * The slack setting; a value that is not valid JSON of its shape fails here, never reads as off. A key it no longer
   * reads, as the people list a laptop's profile may still hold, is ignored and told (legacyPeople carries that list).
   */
  async function slack(): Promise<SlackSetting> {
    const value = (await settings.get()).slack;
    try {
      const read = readSetting(value, slackSettingSchema, SLACK_RETIRED);
      ignored("slack", read.unknown);
      return read.value;
    } catch (cause) {
      throw new Error(`The visor plugin's slack setting is invalid: ${messageOf(cause)}`);
    }
  }

  /** The people list the slack setting held before the Messages page kept it, as written, or null when it holds none. */
  async function legacyPeople(): Promise<unknown[] | null> {
    const json: unknown = JSON.parse((await settings.get()).slack);
    const people = (json as { people?: unknown } | null)?.people;
    return Array.isArray(people) ? people : null;
  }

  /**
   * Give a new repo with no GitHub its own entry that lands on main: it takes every key of the folder that holds it
   * but how that folder lands, as a pull request there has nowhere to go. Kept in this laptop's profile, then set live.
   */
  async function landOnMain(folder: string): Promise<void> {
    const projects = folderMap((await settings.get()).projects, "projects", z.record(z.string(), z.unknown()), ignored);
    const holder = Object.keys(projects)
      .filter((prefix) => folder.startsWith(`${prefix}/`))
      .sort((a, b) => b.length - a.length)[0];
    const { landing: _landing, land: _land, landTitle: _landTitle, ...kept } = holder ? (projects[holder] ?? {}) : {};
    const entry = { ...kept, landing: "main" };
    // A live entry the profile does not hold would be taken back, unsaid, by the next apply.
    if (!(await deps.keepProject(folder, entry))) throw new Error(`settings/local.json holds an entry for ${folder} already, and the next apply sets it`);
    await settings.experimental_set({ projects: JSON.stringify({ ...JSON.parse((await settings.get()).projects), [folder]: entry }) });
  }

  return { handlers, get: () => settings.get(), onChange: (listener: () => void) => settings.onChange(() => listener()), slack, legacyPeople, ignored, projectOf, projectAt, crunchFolders, modeOf, loginFor, ghFor, tools, landOnMain };
}

export type Settings = ReturnType<typeof createSettings>;
