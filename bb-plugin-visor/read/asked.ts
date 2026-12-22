// What a task's list says of the task itself: at its head, what the task does (headOf); and what it was started on, the
// record of the ask (askedOf). The chief's summary, which heads a task until its intent is in force, states its limit here.
import type { Asked, Task } from "../model/index.js";
import { interviewRuns } from "./interview.js";
import { sentencesIn } from "./plain.js";

/** The longest summary, in characters: four lines of about 60 on a phone (390 wide), so the stages stay in view. */
export const SUMMARY_MAX = 240;
/** The most sentences of a summary: the user asked for one or two (2026-12-22). */
export const SUMMARY_SENTENCES = 2;
/** What the summary's description states, so the chief knows the limit before a refusal names it. */
export const SUMMARY_RULE = `One or two plain sentences, at most ${SUMMARY_MAX} characters in all.`;

/** Why a summary is refused, or null when it fits. */
export function summaryProblem(text: string): string | null {
  const sentences = sentencesIn(text);
  const over = [...(sentences > SUMMARY_SENTENCES ? [`${sentences} sentences`] : []), ...(text.length > SUMMARY_MAX ? [`${text.length} characters`] : [])];
  return over.length > 0 ? `summary holds ${over.join(" and ")}. ${SUMMARY_RULE} Put the rest in ask.` : null;
}

/**
 * What the task does, in a sentence or two, or null while nothing says it. The intent in force comes first, as it
 * follows each change the user agrees; while the user is asked for the intent, an older one is out of force and the
 * summary stands. A task with neither, such as one the user started, says what its brief builds. The user's words and
 * the chief's ask never head a task: the words are often a fragment, and the ask is written for the session.
 */
export function headOf(task: Pick<Task, "intent" | "interview" | "plan" | "asked" | "brief">): string | null {
  const intent = interviewRuns(task.interview) ? null : (task.intent ?? (task.plan?.status === "approved" ? task.plan.body.intent : null));
  return intent ?? task.asked?.summary ?? task.brief?.build ?? null;
}

/** The lines a folded text shows: enough for a sentence or two, so the steps stay in view on a phone. */
export const FOLD_LINES = 4;
/**
 * A text over this many characters folds: four lines of about 60 characters on a phone (390 wide), five or six in the
 * desk's 240 to 320 wide list. A list dragged wider can fold a text that fits, and Show all then adds nothing.
 */
const FOLD_CHARS = 240;

/** One name for the user's own words, in the list and in the Intent tab. */
export const YOUR_WORDS = "Your words";
export const CHIEF_STARTED = "The chief started it";

export interface AskedView {
  label: string;
  /** The words under the label: the user's quote, or the chief's ask when there is none. */
  words: string;
  /** Whether the words fold to FOLD_LINES until the user opens them. */
  folds: boolean;
  /** The chief's ask, one press away under the user's words; null when the words are the ask, or say the same. */
  ask: string | null;
}

/** Whether a text is too long to show whole at the top of the list. */
const foldsAt = (text: string): boolean => text.length > FOLD_CHARS || text.split("\n").length > FOLD_LINES;

/** What the list opens with; null for a task the chief did not start, or one started before the plugin kept it. */
export function askedOf(asked: Asked | null): AskedView | null {
  if (!asked) return null;
  const words = asked.quote ?? asked.ask;
  const ask = asked.quote && asked.ask.trim() !== asked.quote.trim() ? asked.ask : null;
  return { label: asked.quote ? YOUR_WORDS : CHIEF_STARTED, words, folds: foldsAt(words), ask };
}

/**
 * The user's own words, as the Intent tab shows them: the quote a task the chief started kept, or the session's record
 * of the ask for a task started another way. Null for a task the chief started on its own, whose ask is the chief's.
 */
export const userWordsOf = (task: Pick<Task, "asked" | "interview">): string | null => (task.asked ? task.asked.quote : (task.interview?.ask ?? null));
