// What the task page says the chief started a task on: the user's own words, or, for a fault the chief found under
// Automatic, that the chief started it and its ask. A long text folds to its first lines, with a press to read it all.
import type { Asked, Task } from "../model/index.js";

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
