// A ticket's acceptance criteria as the session restates them in the ask, held to the ticket's own words.
// Each criterion quotes the ticket sentence it comes from, and the plugin finds that quote in the ticket as
// read. A field a criterion asks for that the rest of the ticket (the lines no criterion quotes: its payload,
// its scope paragraph) leaves out, while it names the criterion's other fields, is the ticket disagreeing with
// itself: the user decides it, through a question of theirs that stays mapped as long as the criteria hold. The check matches text and judges nothing: it
// guards against a session's honest merge of sources, not against a session set on evading it.
import { QUOTE_WORDS, type Branch, type Criterion, type Ticket } from "../../model/index.js";

/** Lower-case words in any script, with a camelCase name split into its words, so taxAmount reads as tax amount. */
const words = (text: string): string[] =>
  text
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** Text as the quote check reads it: its words, one space apart, with a space at each end so a match is whole words. */
const normalized = (text: string) => ` ${words(text).join(" ")} `;

/** The id of the question that settles a conflict on a term: conflict-description, conflict-tax-amount. */
export const conflictId = (term: string) => `conflict-${words(term).join("-")}`.slice(0, 40);

/**
 * The ticket's lines that no criterion quotes: what the ticket says besides its criteria. A line is quoted when it
 * holds a quote, or when a quote holds it and it is a sentence: a one-word line of a payload stays.
 */
function remainderOf(text: string, quotes: readonly string[]): string[] {
  const quoted = quotes.map(normalized);
  const isQuoted = (each: string) =>
    quoted.some((quote) => each.includes(quote) || (quote.includes(each) && words(each).length >= QUOTE_WORDS));
  return text
    .split("\n")
    .map(normalized)
    .filter((each) => each.trim() !== "" && !isQuoted(each));
}

/** A term the remainder holds: each of its words starts a word there, so tax finds taxAmount. */
function holds(remainder: readonly string[], term: string): boolean {
  const there = remainder.flatMap((each) => words(each));
  return words(term).every((word) => there.some((each) => each.startsWith(word)));
}

/** A criterion's term that the rest of its ticket leaves out while it names a sibling term: the ticket disagrees with itself. */
export interface Conflict {
  key: string;
  term: string;
  line: string;
}

/** The criteria's conflicts with the rest of their own ticket. */
export function conflictsOf(criteria: readonly Criterion[], tickets: readonly Ticket[]): Conflict[] {
  return criteria.flatMap((criterion) => {
    const ticket = tickets.find((each) => each.key === criterion.key);
    if (!ticket) return [];
    const remainder = remainderOf(
      ticket.text,
      criteria.filter((each) => each.key === criterion.key).map((each) => each.quote),
    );
    const held = criterion.terms.filter((term) => holds(remainder, term));
    if (held.length === 0) return [];
    return criterion.terms.filter((term) => !held.includes(term)).map((term) => ({ key: criterion.key, term, line: criterion.line }));
  });
}

/**
 * Why the criteria cannot stand, or null. Each quotes the ticket it names, as read; each conflict has its
 * question of the user's mapped (conflict-<term>), open or answered.
 */
export function criteriaRefusal(criteria: readonly Criterion[], tickets: readonly Ticket[], branches: readonly Branch[]): string | null {
  for (const criterion of criteria) {
    if (words(criterion.quote).length < QUOTE_WORDS) {
      return `The quote of "${criterion.line}" must hold at least ${QUOTE_WORDS} words: quote the ticket's whole sentence.`;
    }
    const blank = criterion.terms.find((term) => words(term).length === 0);
    if (blank !== undefined) return `The term "${blank}" of "${criterion.line}" holds no word: name the field it asks for.`;
    const ticket = tickets.find((each) => each.key === criterion.key);
    if (!ticket) return `Criterion "${criterion.line}" names ${criterion.key}, which is not a ticket of this task.`;
    if (!normalized(ticket.text).includes(normalized(criterion.quote))) {
      return `The quote of "${criterion.line}" is not in ${criterion.key} as read. Quote the ticket's own sentence; a line from grooming, Figma or another ticket is no criterion: map it as a question of the user's.`;
    }
  }
  const unasked = conflictsOf(criteria, tickets).filter(
    (conflict) => !branches.some((branch) => branch.id === conflictId(conflict.term) && branch.whose === "user" && branch.state !== "dropped"),
  );
  if (unasked.length === 0) return null;
  return `${unasked
    .map((conflict) => `${conflict.key} asks for "${conflict.term}" in "${conflict.line}", while the rest of the ticket names its siblings and not it`)
    .join("; ")}. Map each as a question of the user's, with id ${unasked.map((conflict) => conflictId(conflict.term)).join(", ")}.`;
}
