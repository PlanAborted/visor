// What the head of a task's list says: what the task does (headOf). The chief's summary, which heads a task until its
// intent is in force, states its limit here.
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
