// What the sheets of a question, the intent and an answer read from the record: the facts a question lacks, the answers the user can pick, what the interview
// decided and who decided it, and the user's own ask as one question.
import { effectSaid } from "./decided.js";
import { count, type Branch, type ChangeRow, type Grounding, type Interview, type Task } from "../model/index.js";
import { unknownIn } from "./grounding.js";
import { interviewCounts } from "./interview.js";

/** What a question leaves unchecked: it names no fact, or one the record no longer holds. Null when neither is so. */
export function uncheckedRests(grounding: Grounding | null, rests: readonly string[]): string | null {
  if (rests.length === 0) return "Not checked: Claude named no fact behind this question.";
  const gone = unknownIn(grounding, rests).length;
  return gone > 0 ? `Not checked: ${count(gone, "fact")} behind this question left the task's record.` : null;
}

export interface AnswerPick {
  label: string;
  effect: string;
  /** The grounding ids of what this answer shows. */
  rests: readonly string[];
  /** The answer as a sentence of its own: a kept pick is found by it, and details are sent under it. */
  answer: string;
  /** What the pick alone sends; null is a yes to Claude's take. */
  words: string | null;
}

/** The pick that stands for Claude's take when no answer of the question gives it. */
export const TAKE_LABEL = "Claude's own answer";

/** A question's answers to pick, in the order given, with Claude's take always one of them. */
export function picksOf(branch: Pick<Branch, "changes" | "take">): AnswerPick[] {
  const rows = Array.isArray(branch.changes) ? branch.changes : [];
  const picks = rows.map((row): AnswerPick => ({ label: row.answer, effect: effectSaid(row), rests: row.rests, answer: row.answer, words: row.isTake ? null : row.answer }));
  if (!rows.some((row) => row.isTake)) picks.push({ label: TAKE_LABEL, effect: branch.take, rests: [], answer: branch.take, words: null });
  return picks;
}

/** The row an answer picked: the take's own when no words were sent, else the one its first line names, as details follow a pick on their own lines. */
export function rowOf({ changes }: Pick<Branch, "changes">, words: string | null): ChangeRow | undefined {
  const [first] = words?.split("\n") ?? [];
  return Array.isArray(changes) ? changes.find((row) => (words === null ? row.isTake : row.answer === first)) : undefined;
}

/** Whether words name no row of a question where one row changes an earlier decision: nobody can then tell whether they change it. */
export const offRows = (branch: Pick<Branch, "changes">, words: string | null): boolean =>
  Array.isArray(branch.changes) && branch.changes.some((row) => row.replaces) && rowOf(branch, words) === undefined;

export const rowsSaid = ({ changes }: Pick<Branch, "changes">): string => (Array.isArray(changes) ? changes.map((row) => `"${row.answer}"`).join(" or ") : "");

/** Why Claude's take is the recommended one, without the answer's own words before it ("B: it reads at a glance"); null when the take is the answer alone. */
export function takeReason(branch: Pick<Branch, "take">, picks: readonly AnswerPick[]): string | null {
  const pick = picks.find((each) => each.words === null);
  if (!pick || pick.answer === branch.take) return null;
  const [name, ...rest] = branch.take.split(": ");
  const named = rest.length > 0 && name !== undefined && (pick.answer === name || pick.answer.startsWith(`${name}: `));
  return named ? rest.join(": ") : branch.take;
}

export const DecidedBy = { user: "user", chief: "chief", code: "code", dropped: "dropped" } as const;
export type DecidedBy = (typeof DecidedBy)[keyof typeof DecidedBy];

export interface Decided {
  id: string;
  title: string;
  answer: string;
  by: DecidedBy;
}

function decidedBy(branch: Branch): DecidedBy | null {
  if (branch.state === "answered") return branch.answeredBy === "chief" ? DecidedBy.chief : DecidedBy.user;
  if (branch.state === "settled") return DecidedBy.code;
  // A fact Claude no longer needs is no decision; a question taken from the user is.
  return branch.state === "dropped" && branch.whose === "user" ? DecidedBy.dropped : null;
}

export function decidedOf(interview: Pick<Interview, "branches">): Decided[] {
  return interview.branches.flatMap((branch) => {
    const by = decidedBy(branch);
    return by ? [{ id: branch.id, title: branch.title ?? branch.plain ?? branch.question, answer: branch.answer ?? "", by }] : [];
  });
}

export function questionPosition(interview: Interview): string {
  const { answered, ready, waiting } = interviewCounts(interview);
  return `Question ${answered + 1} of ${answered + ready + waiting}`;
}

/** The longest ask drawn as a sheet's question: about two lines of its 20 px type in a 700 px pane. */
const ASK_MAX = 140;

const SENTENCE_END = /(?<=[.!?])\s+|\n+/;

/**
 * What an answer answers, as a sheet's question: the user's whole ask when it is short, else its first short question,
 * else what they agreed they want to know. `whole` is the ask word for word when the question does not say all of it.
 */
export function askedOf(task: Pick<Task, "interview" | "intent">): { question: string; whole: string | null } {
  const ask = task.interview?.ask.trim() ?? "";
  const isShort = (text: string) => text !== "" && text.length <= ASK_MAX && !text.includes("\n");
  if (isShort(ask)) return { question: ask, whole: null };
  const asked = ask.split(SENTENCE_END).map((each) => each.trim()).find((each) => each.endsWith("?") && isShort(each));
  const question = asked ?? task.interview?.understanding?.purpose ?? task.intent ?? "What Claude found";
  return { question, whole: ask === "" ? null : ask };
}

/** A statement as the middle of a sentence: with no capital at its start, unless its first word is a name or an acronym, and no stop at its end. */
export const sentence = (text: string): string => text.trim().replace(/\.$/, "").replace(/^(A|An|The|No|Each|Every|It|You|One|Staff|Nobody|Nothing|When|Two|Three)\b/, (word) => word.toLowerCase());
