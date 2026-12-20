// The description the plugin writes on a change task's own card, from the task's record, in the board's own shape:
// what the card builds, the problem it solves, then a bold Done when sentence and the cards it starts after.
import type { Task } from "../model/index.js";
import { isAgreed, provenLines } from "./interview.js";

/** Parts in one phrase, as the board's cards join them: "a", "a and b", "a, b and c". */
const listed = (parts: readonly string[]) => (parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

/** The words a done line opens on that are no name, so they lose their capital inside the sentence. */
const OPENERS = new Set(["A", "An", "The", "Each", "Every", "All", "Any", "No", "One", "Only", "Both", "It", "Its", "This", "That", "These", "Those", "Their"]);

/** A done line as a clause inside one sentence: no closing stop, and a lower first letter only on a common opening word. */
function clause(line: string): string {
  const bare = line.trim().replace(/\.$/, "");
  return OPENERS.has(bare.split(/\s/)[0] ?? "") ? bare[0]!.toLowerCase() + bare.slice(1) : bare;
}

/** The done lines as one sentence. */
const doneSentence = (lines: readonly string[]) => `**Done when** ${listed(lines.map(clause))}.`;

/** A paragraph ends on a stop. */
const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/**
 * The card's description: the agreed purpose (or, before the user agreed it, what the brief builds), the brief's
 * problem, the Done when sentence from the lines a Built report proves (the agreed done lines, else the task's
 * intent), and the cards it starts after. Empty with no brief.
 */
export function cardTextOf(task: Pick<Task, "brief" | "interview" | "intent">): string {
  const { brief } = task;
  if (!brief) return "";
  const purpose = isAgreed(task.interview) ? (task.interview?.understanding?.purpose ?? null) : null;
  const done = provenLines(task);
  const before = brief.where.before.map((each) => each.key);
  return [
    sentence(purpose ?? brief.build),
    sentence(brief.problem),
    ...(done.length > 0 ? [doneSentence(done)] : []),
    ...(before.length > 0 ? [`Starts after ${listed(before)}.`] : []),
  ].join("\n\n");
}
