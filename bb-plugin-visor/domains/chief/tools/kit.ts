// What the chief's tools share: the check that the caller is the chief, the user's words checked against
// what they wrote, the chief's word to a task, and the wait for bb to set a new thread up.
import { z } from "zod";
import { quoted, typedSince, userSaid } from "../../../kernel/said.js";
import { refuse, type Notice } from "../../../kernel/index.js";
import { versionsOf } from "../../../read/asks.js";
import { GOAL_FIT, goalFitSchema, HoldHow, itemKey, line, parseItem, type DecisionRecord, type Hold, type RecordKind, type Task } from "../../../model/index.js";
import { GO_LABEL, PLAN_APPROVED, SWITCH_LABEL } from "../../../read/presses.js";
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
  "That quote is not in what the user wrote to you or to a session that wrote to you. Quote their own words exactly, or ask them with visor_chief_ask. Your own words, a session's words and a notice are not theirs. An option they pressed on a card is no quote: name it in press, with its decision id (visor_decisions), which visor_chief_start, visor_chief_tell and visor_chief_goal take.";

/** How the chief names a press of the user's: the one source of the rule, in the description of each tool that takes one. */
export const PRESS_DESCRIPTION =
  "press, in place of quote, when the user pressed an option or wrote an answer on a card instead of writing to you: the id of that decision (visor_decisions, or the question's id in visor_chief_tasks with full true). The plugin finds it in the decision record and checks that the user took it on the card and that it stands. It covers what its question and its choice say, and no other act. A Go, a plan's or a report's approval, an answer passed on from typed words and a decision taken back are no press.";
export const PRESS_OR_QUOTE = "Give quote or press, not both: quote for words the user wrote, press for an option they pressed on a card.";
/** The decision id of a press of the user's a chief tool takes in place of a quote. */
export const pressSchema = z.string().trim().min(1);

/** The kinds of record whose choice can name work: an answered question, an interview's answer and a plan's choice. */
const PRESS_KINDS: readonly RecordKind[] = ["question", "intent", "plan-choice"];

/**
 * Whether a plan's choice went with its plan: the choice's own record names no item, so it stands only while the plan
 * recorded just before it stands and no later plan of the task was approved.
 */
function planGone(choice: DecisionRecord, records: readonly DecisionRecord[]): boolean {
  const plans = records.filter((each) => each.kind === "plan" && each.threadId === choice.threadId);
  const own = plans.filter((each) => each.at <= choice.at).at(-1);
  return !own || own.overruled || plans.some((each) => each.at > choice.at && !each.overruled && each.choice === PLAN_APPROVED);
}

/** What the user chose on a card, as the plugin writes it to a session and keeps it: the chief never words it. */
export const pressLine = ({ id, question, choice, note }: Press): string =>
  `On the card "${question}" the user chose "${choice}"${note && note !== choice ? `, with the note "${note}"` : ""} (decision ${id}).`;
export type Press = Pick<DecisionRecord, "id" | "question" | "choice" | "options" | "note">;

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

  /** What the chief last read of each task with visor_chief_tasks, by the version of each item (versionsOf). */
  const read = new Map<string, ReadonlySet<string>>();
  /** Keep what the chief reads of a task now. */
  const keepRead = (threadId: string, task: Task): void => void read.set(threadId, new Set(versionsOf(task)));
  /** The refusal of a decision on an item the session wrote again since the chief read the task, or that it did not read, or null. The reads are kept in memory: after the plugin's load, the chief reads the task again first. */
  const unreadRefusal = (threadId: string, item: string) =>
    read.get(threadId)?.has(item) ? null : refuse("You did not read this version, or the session wrote it again since: read it with visor_chief_tasks and its task, then decide.");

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

  /**
   * The press of the user's a decision id names, or the refusal that says why it is not one. The id is the record's,
   * or the question's own on its task, as visor_chief_tasks shows it.
   */
  async function pressedByUser(id: string): Promise<Press | string> {
    const records = await deps.records.all();
    // The latest answer under a question's id is the one that can stand.
    const found = records.find((each) => each.id === id) ?? records.filter((each) => each.item === itemKey("question", id)).at(-1);
    if (!found) return `No decision ${id} in the record. Search with visor_decisions.`;
    if (found.by !== "user") return `Decision ${id} is the ${found.by}'s, not a press of the user's: only what the user chose themselves counts as their word.`;
    if (found.overruled) return `The user took decision ${id} back: it no longer stands.`;
    if (found.source !== null || found.threadId === null) return `Decision ${id} was recorded from words, not pressed on a card: give the user's own words as quote.`;
    const branchOnly = found.kind !== "intent" || parseItem(found.item ?? "").kind === "branch";
    if (!PRESS_KINDS.includes(found.kind) || !branchOnly) return `Decision ${id} approves or sends back what a task proposed: it names no work to start or pass on.`;
    if (found.options[0] === GO_LABEL) return `Decision ${id} is on a Go card: it covers that one command, which the plugin runs itself.`;
    if (found.options[0] === SWITCH_LABEL) return `Decision ${id} is on a switch card: the plugin makes that switch itself.`;
    const later = found.item !== null && records.some((each) => each.threadId === found.threadId && each.item === found.item && each.at > found.at);
    if (later) return `Decision ${id} was answered again since: name the latest answer (visor_decisions).`;
    if (found.kind === "plan-choice" && planGone(found, records)) return `Decision ${id} went with its plan, which the user took back or a later plan replaced: name a choice of the plan in force (visor_decisions).`;
    return found;
  }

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
   * with no rule (beside the user's quoted words or their press, only a claim of a standing rule), a decision that is not the user's own, or a file that does not hold the rule's words.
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

  return { deps, store, notify, forgetWake, notChief, keepRead, unreadRefusal, saidByUser, saidByUserSince, pressedByUser, afterSetUp, readGoal, citedRule };
}
