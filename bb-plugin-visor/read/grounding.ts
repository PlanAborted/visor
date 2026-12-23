// A task's grounding, checked as a record: every id it cites is its own, every consumer and the end
// person rest on more than the task's own tickets, and every ticket linked to them is cited or dismissed.
// What lives outside the record (a file on the machine, a ticket in the tracker) the intent domain checks.
import type { Grounding, GroundingInput, GroundingSource, MappedBranch, Ticket } from "../model/index.js";

/** A path whose extension names a picture a browser draws. */
const PICTURE_FILE = /\.(png|jpe?g|gif|webp)$/i;

/** The picture a source shows, as an absolute path: a page's screenshot, or a file that is itself a picture; else null. */
export function pictureOf(source: Pick<GroundingSource, "kind" | "ref" | "image">): string | null {
  return source.image ?? (source.kind === "file" && PICTURE_FILE.test(source.ref) ? source.ref : null);
}

/** One thing a question rests on, and the sources that show it. A source named by itself is its own proof. */
export interface Rest {
  id: string;
  claim: string;
  /** Each source, and whether a line above already showed it. */
  sources: (GroundingSource & { again: boolean })[];
}

/**
 * What a question rests on, by the ids it names, each once: a fact or a consumer with the sources it cites, then each
 * source no line before it cites. Empty when it names nothing the grounding holds.
 */
export function restsOf(grounding: Grounding | null, rests: readonly string[]): Rest[] {
  if (!grounding) return [];
  const ids = [...new Set(rests)];
  const cited = (sources: readonly string[]) => grounding.sources.filter((source) => sources.includes(source.id));
  const claims = ids.flatMap((id): { id: string; claim: string; sources: GroundingSource[] }[] => {
    const fact = grounding.facts.find((each) => each.id === id);
    if (fact) return [{ id, claim: fact.text, sources: cited(fact.sources) }];
    const consumer = grounding.consumers.find((each) => each.id === id);
    return consumer ? [{ id, claim: `Who uses it: ${consumer.who}, through ${consumer.via}`, sources: cited(consumer.sources) }] : [];
  });
  const shown = new Set(claims.flatMap((claim) => claim.sources.map((source) => source.id)));
  const alone = grounding.sources.filter((source) => ids.includes(source.id) && !shown.has(source.id));
  const above = new Set<string>();
  return [...claims, ...alone.map((source) => ({ id: source.id, claim: source.seen, sources: [source] }))].map((rest) => {
    const sources = rest.sources.map((source) => ({ ...source, again: above.has(source.id) }));
    for (const source of sources) above.add(source.id);
    return { ...rest, sources };
  });
}

/** The ids a question names that the grounding does not hold. */
export function unknownIn(grounding: Grounding | null, rests: readonly string[]): string[] {
  const known = new Set([...(grounding?.sources ?? []), ...(grounding?.consumers ?? []), ...(grounding?.facts ?? [])].map((each) => each.id));
  return [...new Set(rests)].filter((id) => !known.has(id));
}

/** The order of a task's records, which each refusal of a missing one names, so a session does not call them in parallel. */
export const RECORD_ORDER =
  "Record them one call at a time, each after the one before it answered: visor_ground, then visor_brief, then visor_intent.";

export const NO_GROUNDING =
  `Record the grounding with visor_ground first: who uses the task's outcome, the sources you opened for each, how it works today, and what the end person sees today and after. ${RECORD_ORDER}`;

/**
 * Why a question of the user's on a grounded task cannot be asked, or null when it can: it names the facts,
 * consumers or sources it rests on, each one the grounding holds. A task grounded before questions named
 * their facts, or never grounded, asks as before.
 */
export function restsRefusal(grounding: Grounding | null, rests: readonly string[], name: string): string | null {
  if (!grounding) return null;
  if (rests.length === 0) {
    return `${name} names nothing it rests on: give rests, the ids of the grounding's facts, consumers or sources the user needs to answer it. A question those facts answer is no question: settle it yourself.`;
  }
  const unknown = unknownIn(grounding, rests);
  return unknown.length > 0 ? `${name} rests on ${unknown.join(", ")}, which the grounding does not hold. Name its ids, or record what you found with visor_ground first.` : null;
}

/**
 * Why a question's answers cannot stand as given, or null when they can: an answer names only pictures its question
 * rests on (the pane draws each beside it), and at most one answer is the take.
 */
export function answersRefusal(grounding: Grounding | null, branch: Pick<MappedBranch, "id" | "rests" | "changes">): string | null {
  const rows = Array.isArray(branch.changes) ? branch.changes : [];
  const rests = new Set(branch.rests);
  const named = [...new Set(rows.flatMap((row) => row.rests))];
  const outside = named.filter((id) => !rests.has(id));
  if (outside.length > 0) return `An answer of question ${branch.id} rests on ${outside.join(", ")}, which the question does not: name each in the question's rests too.`;
  const unpictured = named.filter((id) => {
    const source = grounding?.sources.find((each) => each.id === id);
    return !source || pictureOf(source) === null;
  });
  if (unpictured.length > 0) return `An answer of question ${branch.id} rests on ${unpictured.join(", ")}, which shows no picture: an answer names only the picture files or page screenshots that show it.`;
  if (rows.filter((row) => row.isTake).length > 1) return `Question ${branch.id} marks more than one answer isTake: mark only the answer your take gives.`;
  return null;
}

/** The keys linked to a task's own tickets, both ways and their parents, that are not its own. */
export function linkedKeys(own: readonly Pick<Ticket, "key" | "links">[]): string[] {
  const keys = new Set(own.map((ticket) => ticket.key));
  return [...new Set(own.flatMap((ticket) => ticket.links.map((link) => link.key)))].filter((key) => !keys.has(key));
}

/** Why a grounding cannot stand, each problem on its line, or null when it holds as a record. */
export function groundingRefusal(input: GroundingInput, own: readonly Pick<Ticket, "key" | "links">[]): string | null {
  const problems: string[] = [];
  const ids = [...input.sources, ...input.consumers, ...input.facts].map((each) => each.id);
  const twice = [...new Set(ids.filter((id, at) => ids.indexOf(id) !== at))];
  if (twice.length > 0) problems.push(`Each id names one thing; given twice: ${twice.join(", ")}.`);

  const sources = new Map(input.sources.map((source) => [source.id, source]));
  const ownKeys = new Set(own.map((ticket) => ticket.key));
  const isOwnTicket = (id: string) => sources.get(id)?.kind === "ticket" && ownKeys.has(sources.get(id)!.ref);
  const citers = [
    ...input.consumers.map((consumer) => ({ name: `consumer ${consumer.id}`, sources: consumer.sources, beyondOwn: true })),
    ...input.facts.map((fact) => ({ name: `fact ${fact.id}`, sources: fact.sources, beyondOwn: false })),
    { name: "the end person", sources: input.end.sources, beyondOwn: true },
  ];
  for (const citer of citers) {
    const unknown = citer.sources.filter((id) => !sources.has(id));
    if (unknown.length > 0) problems.push(`${citer.name} cites no source named ${unknown.join(", ")}.`);
    else if (citer.beyondOwn && citer.sources.every(isOwnTicket)) {
      problems.push(`${citer.name} rests on the task's own ticket alone: open what it uses (its design, its code, its ticket, its docs) and cite it.`);
    }
  }

  const cited = new Set(input.sources.filter((source) => source.kind === "ticket").map((source) => source.ref));
  const dismissed = new Set(input.dismissed.map((each) => each.key));
  const missed = linkedKeys(own).filter((key) => !cited.has(key) && !dismissed.has(key));
  if (missed.length > 0) {
    problems.push(`The task's tickets link to ${missed.join(", ")}: open each and cite it as a ticket source, or dismiss it with why it uses none of the outcome.`);
  }
  return problems.length > 0 ? problems.join("\n") : null;
}
