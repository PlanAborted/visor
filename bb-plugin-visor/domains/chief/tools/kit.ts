// What the chief's tools share: the check that the caller is the chief, the user's words checked against
// what they wrote, the chief's word to a task, and the wait for bb to set a new thread up.
import { z } from "zod";
import { quoted, typedSince, userSaid } from "../../../kernel/said.js";
import { refuse, type Notice } from "../../../kernel/index.js";
import { GOAL_FIT, goalFitSchema, HoldHow, line, type Hold } from "../../../model/index.js";
import type { ChiefDeps } from "../index.js";
import type { ChiefStore } from "../state.js";

/** bb is still setting the thread up: its first prompt has not reached the session, and a stop now drops it for good. */
export const SETTING_UP: readonly string[] = ["pending", "starting"];
const SETUP_LIMIT_MS = 120_000;
const SETUP_POLL_MS = 250;

export async function anyAsync<T>(items: readonly T[], test: (item: T) => Promise<boolean>): Promise<boolean> {
  for (const item of items) if (await test(item)) return true;
  return false;
}

export const HELD =
  "This task is held: stopped or paused. It stays so until the user's word resumes it: their message in its thread, their decision, or their words you pass on with visor_chief_tell quote.";
const DEFERRED_REFUSAL =
  "The user deferred this task. It stays so until their word brings it back: their message or press in its thread, or words they wrote to you since they deferred it, passed on with visor_chief_tell quote. Your steer, an older quote of theirs, a pause or a decision does not.";

/** Why the chief may not act on a held task: a deferral is the user's alone to end. */
export const heldRefusal = (how: Hold["how"]): string => (how === HoldHow.deferred ? DEFERRED_REFUSAL : HELD);
export const NOT_SAID =
  "That quote is not in what the user wrote to you or to a session that wrote to you. Quote their own words exactly, or ask them. Your own words, a session's words and a notice are not theirs.";

/** The user's words a chief tool takes as a quote, at any length: a short one ("yes", "ok") counts as their whole latest message (said.ts, userSaid). */
export const quoteSchema = z.string().trim().min(1);

/**
 * The goal an act of the chief serves: the bb project whose goal it serves (a setup task can serve another project's),
 * and its fit; why says why an act off the goal is taken anyway.
 */
const GOAL_NEEDED =
  "Name the goal the act serves in goal: serves, the bb project whose goal it serves, and fit (limit, goal, none or off with why). If your tool shows no goal parameter, pass it anyway; if it is still refused, tell the user your session must restart.";
export const goalNamedSchema = z.object(
  {
    serves: z.string().trim().min(1).nullable().default(null),
    fit: goalFitSchema,
    why: line.nullable().default(null),
  },
  { error: GOAL_NEEDED },
);
export type GoalNamed = z.infer<typeof goalNamedSchema>;
export const GOAL_DESCRIPTION =
  "goal names the goal the act serves: serves, the bb project whose goal it serves, and fit, limit when it removes what limits that goal today, goal when it serves the goal, none when no goal covers it, off when it goes against a goal, with why.";

/** A goal named, read against the projects and their goals. */
export type GoalRead = { projectId: string | null; fit: GoalNamed["fit"]; label: string };

export type ChiefToolKit = ReturnType<typeof toolKit>;

/** `notify` sends the chief the plugin's notice about a task, and `forgetWake` forgets the item it was last woken for on one (wake.ts). */
export function toolKit(deps: ChiefDeps, store: ChiefStore, notify: (threadId: string, content: Notice) => Promise<void>, forgetWake: (threadId: string) => Promise<void>) {
  const { bb } = deps;
  const notChief = (threadId: string) =>
    threadId === store.id() ? null : refuse("Only the chief's thread has this tool.");

  const saidByUser = async (quote: string) => {
    const chiefId = store.id();
    return chiefId ? userSaid(bb, chiefId, quote) : false;
  };
  /**
   * Whether the user wrote the quote to the chief after a moment: words from before it do not count. A short quote
   * counts as a whole message written since, as saidByUser counts it as their whole latest one.
   */
  const saidByUserSince = async (quote: string, since: number) => {
    const chiefId = store.id();
    return chiefId ? quoted(await typedSince(bb, chiefId, since), quote, true) : false;
  };

  /** The thread's status once bb has set it up, or still setting up after SETUP_LIMIT_MS. */
  async function afterSetUp(threadId: string): Promise<string> {
    const deadline = Date.now() + SETUP_LIMIT_MS;
    for (;;) {
      const { status } = await bb.sdk.threads.get({ threadId });
      if (!SETTING_UP.includes(status) || Date.now() >= deadline) return status;
      await new Promise((resolve) => setTimeout(resolve, SETUP_POLL_MS));
    }
  }

  /** The goal an act names, read against the projects and their goals, or the refusal that says what is wrong with it. */
  async function readGoal({ serves, fit, why }: GoalNamed): Promise<GoalRead | string> {
    const projects = await bb.sdk.projects.list();
    const project = serves === null ? null : projects.find((each) => each.name.toLowerCase() === serves.toLowerCase());
    if (serves !== null && !project) return `No bb project ${serves}: name one of ${projects.map((each) => each.name).join(", ")}.`;
    if ((fit === GOAL_FIT.limit || fit === GOAL_FIT.goal) && !(project && (await deps.goals.find(project.id)))) {
      return `A ${fit} fit is read against a project that has a goal: name it in serves, or set its goal with visor_chief_goal first.`;
    }
    if (fit === GOAL_FIT.off && !why) return "An act off the goal says why it is taken anyway, in why.";
    const name = project?.name ?? "";
    const label = { limit: `removes ${name}'s limit`, goal: `serves ${name}'s goal`, none: "no goal covers it", off: `off the goal: ${why}` }[fit];
    return { projectId: project?.id ?? null, fit, label };
  }

  return { deps, store, notify, forgetWake, notChief, saidByUser, saidByUserSince, afterSetUp, readGoal };
}
