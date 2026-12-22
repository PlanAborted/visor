// A plain line: what the user reads on a task's page to judge the work, in one short sentence with no log in it.
// The raw detail (commit ids, paths, test totals, runner flags) goes to its own field, a press away. This is a
// guardrail against honest habit, the session pasting its log where a plain line belongs: it is no limit on what a
// session can write, and it refuses some plain text too (a hex colour, "12/16", "e.g. The"), which a session rewords.

/**
 * The longest plain line, in characters: the plain proofs and outcomes of 13 real Built reports (2026-12) ran 89 to
 * 217, while the log sentences ran 250 to 550.
 */
export const PLAIN_MAX = 220;

/** What a log holds and a plain line does not, each with the words a refusal names it by. */
const LOG_MARKS: readonly { what: string; pattern: RegExp }[] = [
  // A short or full commit id: hex with a digit and a letter, so a number or a word is no commit.
  { what: "a commit id", pattern: /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/ },
  // A path: a slash, then a file with its extension. A bare file name passes.
  { what: "a path", pattern: /[\w.-]*\/[\w./-]*\.[a-z]{1,5}\b/i },
  { what: "a test total", pattern: /\b\d+\s*\/\s*\d+\b|\b(pass(ed|es)?|ran) \d+ of \d+\b|\b\d+ (pass(ed|es)?|fail(ed|s|ures)?|ok|tests?)\b/i },
  { what: "a runner flag", pattern: /(^|\s)--?[a-z]\b|(^|\s)--[a-z]/i },
];

/** Where a sentence ends and another starts: a stop, then a capital. */
const SENTENCE_BREAK = /(?<=[.!?])\s+(?=[A-Z])/;

/** How many sentences a text holds. */
export const sentencesIn = (text: string): number => text.split(SENTENCE_BREAK).length;

/** What makes this text no plain line, as the refusal says it, or null when it is one. */
export function logProse(text: string): string | null {
  const marks = LOG_MARKS.flatMap(({ what, pattern }) => {
    const found = text.match(pattern);
    return found ? [`${what} (${found[0].trim()})`] : [];
  });
  if (sentencesIn(text) > 1) marks.push("more than one sentence");
  if (text.length > PLAIN_MAX) marks.push(`${text.length} characters, where it holds at most ${PLAIN_MAX} characters`);
  return marks.length > 0 ? marks.join(", ") : null;
}

/** What a plain field's description states, so a session knows the limit before a refusal names it. */
export const PLAIN_RULE = `One short plain sentence of at most ${PLAIN_MAX} characters, with no commit id, path, test total or runner flag.`;

/** Whether a stored line reads as a plain line: an old record's line that does not is shown as raw detail. */
export const isPlain = (text: string): boolean => logProse(text) === null;

/** Why these plain fields are refused, one line per field with log prose in it, or none; `raw` names where the raw detail goes. */
export function plainProblems(fields: readonly { name: string; text: string }[], raw: string): string[] {
  return fields.flatMap(({ name, text }) => {
    const found = logProse(text);
    return found ? [`${name} holds ${found}: say in one short plain sentence what was shown, and put the commands, paths, ids and totals in ${raw}.`] : [];
  });
}
