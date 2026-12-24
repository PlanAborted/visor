// What the chief's tools share: the check that the caller is the chief, the user's words checked against
// what they wrote, the chief's word to a task, and the wait for bb to set a new thread up.
import { z } from "zod";
import { quoted, typedSince, userSaid } from "../../../kernel/said.js";
import { refuse, type Notice } from "../../../kernel/index.js";
import { GOAL_FIT, goalFitSchema, HoldHow, line, type Hold, type Task } from "../../../model/index.js";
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

/** Why the chief takes nothing on a swarm's part, the user's words for it included, or null for any other task: its lead does. */
export const partRefusal = (task: Pick<Task, "part"> | null | undefined): string | null =>
  task?.part ? `That task is the part ${task.part.name} of a swarm: its lead (${task.part.lead}) decides on it. Pass the user's words or your steer to the lead with visor_chief_tell.` : null;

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

/**
 * Words with which the chief claims a standing rule of the user's, a few words between allowed ("the user's one-task
 * rule"), or names a file of theirs as the rule. Such a claim cites the rule (ruleSchema), as a one-task line or the
 * chief's own reading is no rule of theirs, and the user's quoted words back no standing rule.
 */
const CLAIMS_STANDING =
  /\buser['’]s (?:[\w-]+ ){0,3}(?:rule|principle|policy|preference|standard)s?\b|\b(?:rule|principle|policy|preference|standard)s? of the user['’]s\b|\buser['’]s [\w./-]*\.md\b/i;
/** Words with which the chief says what the user said or wants: the user's own quoted words beside them back these. */
const CLAIMS_WORDS = /\bthe user (?:has |had )?(?:said|says|wants|wanted|asked|requires|required|prefers|preferred|ruled|decided|always|never)\b/i;

/** The files that hold the user's rules: their instructions, principles, standing yeses, policy, rules and records. */
const RULE_FILE = /(?:^|\/)(?:CLAUDE\.md|AGENTS\.md|ENGINEERING\.md|STANDARDS\.md|chief\.md|(?:bb-)?policy\.json)$|\/rules\/[^/]+$|\/docs\/adr\/[^/]+$/;
/** The fewest words a cited rule holds: one or two words match nearly any file, and prove no rule. */
const RULE_MIN_WORDS = 3;

/** Where a rule of the user's is written: a decision they took (visor_decisions), or a file that holds its words. */
export const ruleSchema = z.union([
  z.object({ decision: z.string().trim().min(1) }).strict(),
  z.object({ file: z.string().trim().min(1), text: z.string().trim().min(1) }).strict(),
]);
export type Rule = z.infer<typeof ruleSchema>;
export const RULE_DESCRIPTION =
  "rule cites a rule of the user's that your words claim (the user's rule, the user said or wants): {decision} with the id of a decision they took themselves (visor_decisions), or {file, text} with the absolute path of the user's rule file (CLAUDE.md, AGENTS.md, ENGINEERING.md, STANDARDS.md, chief.md, a policy, rules/, docs/adr/) and the rule's whole sentence, as written there. Words that claim one with no rule are refused, and the user's quoted words beside a steer back what they said, never a standing rule of theirs.";

/** Text read as written, whatever its line breaks and runs of spaces. */
const flat = (text: string) => text.replace(/\s+/g, " ").trim();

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

  /**
   * The rule the chief's words cite, as the line its words carry, or the refusal: a claim of a rule of the user's
   * with no rule (beside the user's quoted words, only a claim of a standing rule), a decision that is not the user's own, or a file that does not hold the rule's words.
   */
  async function citedRule(words: string, rule: Rule | null, quoted = false): Promise<{ line: string | null } | string> {
    if (!rule) {
      const claim = CLAIMS_STANDING.exec(words) ?? (quoted ? null : CLAIMS_WORDS.exec(words));
      return claim
        ? `Your words claim a rule of the user's ("${claim[0]}"): cite it in rule, {decision} with the id of a decision they took (visor_decisions), or {file, text} with the file that holds its words. A rule you cannot cite is not theirs: drop the claim.`
        : { line: null };
    }
    if ("decision" in rule) {
      const taken = (await deps.records.all()).find((each) => each.id === rule.decision);
      if (!taken) return `No decision ${rule.decision} in the record. Search with visor_decisions.`;
      if (taken.by !== "user" || taken.overruled) return `Decision ${rule.decision} is not one the user took themselves: only their own decisions are their rules.`;
      return { line: `The user's decision ${taken.id}: ${taken.question} ${taken.choice}.` };
    }
    if (!rule.file.startsWith("/")) return `Give the rule's file as an absolute path, not ${rule.file}.`;
    if (!RULE_FILE.test(rule.file)) return `${rule.file} holds no rule of the user's: cite their CLAUDE.md, AGENTS.md, ENGINEERING.md, STANDARDS.md, chief.md, policy, a file of a rules/ folder or a record of docs/adr/.`;
    if (flat(rule.text).split(" ").length < RULE_MIN_WORDS) return `Quote the rule's whole sentence in text, not "${rule.text}".`;
    const text = await deps.readFile(rule.file).catch(() => null);
    if (text === null) return `${rule.file} cannot be read: cite a file that holds the rule.`;
    if (!flat(text).includes(flat(rule.text))) return `${rule.file} does not hold "${rule.text}": quote the rule as written there.`;
    return { line: `The user's rule in ${rule.file}: "${rule.text}"` };
  }

  return { deps, store, notify, forgetWake, notChief, saidByUser, saidByUserSince, afterSetUp, readGoal, citedRule };
}
