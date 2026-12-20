// What the task page says the chief started a task on: the user's own words, or, for a fault the chief found under
// Automatic, that the chief started it and its ask. A long text folds to its first lines, with a press to read it all.
import type { Asked } from "../model/index.js";

/** The lines a folded text shows: enough for a sentence or two, so the steps stay in view on a phone. */
export const FOLD_LINES = 4;
/** A text over this many characters folds: four lines hold about 60 characters each in the 390-wide column. */
const FOLD_CHARS = 240;

export const YOU_ASKED = "You asked";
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
export const foldsAt = (text: string): boolean => text.length > FOLD_CHARS || text.split("\n").length > FOLD_LINES;

/** What the list opens with; null for a task the chief did not start, or one started before the plugin kept it. */
export function askedOf(asked: Asked | null): AskedView | null {
  if (!asked) return null;
  const words = asked.quote ?? asked.ask;
  const ask = asked.quote && asked.ask.trim() !== asked.quote.trim() ? asked.ask : null;
  return { label: asked.quote ? YOU_ASKED : CHIEF_STARTED, words, folds: foldsAt(words), ask };
}
