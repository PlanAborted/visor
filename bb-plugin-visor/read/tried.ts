// A fact a session could look up is the session's to find, never a person's to answer: not the user's, nor a
// colleague's, the PO's or a partner's. A question that routes a fact to a person (a drafted message that asks, an
// interview question or a card that proposes asking someone) carries what the session tried to settle it, and why that
// cannot settle it. This guards against honest routing, the session asking before it looked, not against a session
// that writes tries it never ran: their account is kept beside the question, where the user reads it.

/** A proposal to ask a person: a verb of asking within a few words of who would be asked. */
const ASKS_A_PERSON = /\b(ask|asks|asking|check with|confirm with|verify with|message|messages|email|ping|reach out to|write to)\b[^.?!]{0,40}\b(PO|product owner|partner|partners|colleague|colleagues|client|clients|vendor|team|support|customer|stakeholder|the user)\b/i;

/** Whether any of these lines proposes asking a person. */
export const proposesAsking = (texts: readonly (string | null)[]): boolean => texts.some((text) => text !== null && ASKS_A_PERSON.test(text));

/** Whether a message's text asks its reader something. */
export const asksSomething = (text: string): boolean => text.includes("?");

/** What to try before asking a person, named in every refusal. */
const TRY = "the partner's or the tool's API reference and docs, a read-only read of staging or production (on a Go when it needs one), the logs, the code and the tickets";

/**
 * Why a question to a person is refused, or null: it needs what the session tried, with why that cannot settle it, or
 * why it asks no fact. `what` names the question as the refusal says it.
 */
export function triedRefusal(what: string, tried: readonly { did: string; found: string }[], whyNot: string | null): string | null {
  if (whyNot !== null) return null;
  return tried.length === 0
    ? `${what} asks a person. A fact you could look up is yours to find, never a person's to answer: try ${TRY} first, and give each try in tried with what it showed, and in whyNot why they cannot settle it. When it asks no fact (their decision, their preference, their agreement), say so in whyNot.`
    : `${what} asks a person after ${tried.length === 1 ? "one try" : `${tried.length} tries`}: say in whyNot why they cannot settle it.`;
}
