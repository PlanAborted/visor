// What a task's list says of the task itself: at its head, what the task does (headOf); and what it was started on, the
// record of the ask (recordOf). The chief's summary, which heads a task until its intent is in force, states its limit here.
import type { Task } from "../model/index.js";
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
 * What the task does, in a sentence or two, or null while nothing says it. The task's intent comes first, as it follows
 * each change of it; while the user is asked for the intent, an older one is out of force and the summary stands. A
 * summary of the research a change task came from (replaced) says nothing of the change. A task with neither, such as
 * one the user started, says what its brief builds. The user's words and the chief's ask never head a task: the words
 * are often a fragment, and the ask is written for the session.
 */
export function headOf({ intent, interview, asked, replaced, brief }: Pick<Task, "intent" | "interview" | "asked" | "replaced" | "brief">): string | null {
  const stands = interviewRuns(interview) ? null : intent;
  const summary = replaced ? null : asked?.summary;
  return stands ?? summary ?? brief?.build ?? null;
}

/** The fold at the foot of the list that holds the record of the ask. */
export const WHAT_WAS_ASKED = "What was asked";
export const YOUR_WORDS = "Your words";
export const CHIEFS_ASK = "The chief's ask";
export const CHIEF_STARTED = "The chief started it on its own";

/** The record of what a task was started on. */
export interface AskedRecord {
  /** The user's words, as they typed them; null for a task the chief started on its own. */
  words: string | null;
  /** The chief's ask, written for the session; null when no chief started the task, or when it says the same as the words. */
  ask: string | null;
}

/** What the task was started on, or null while nothing keeps it. A task the user started keeps their words in its interview. */
export function recordOf({ asked, interview }: Pick<Task, "asked" | "interview">): AskedRecord | null {
  if (!asked) return interview?.ask ? { words: interview.ask, ask: null } : null;
  return { words: asked.quote, ask: asked.ask.trim() === asked.quote?.trim() ? null : asked.ask };
}
