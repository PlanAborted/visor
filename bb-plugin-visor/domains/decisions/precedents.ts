// The earlier decision a question names, checked before the question reaches the user. A session seldom searches the
// record before it asks, so the tool that takes a question hands back the closest earlier decisions first: the
// session names the one that matters, or says that none does, and only then is the question put.
import type { DecisionRecord } from "../../model/index.js";
import { isGo } from "../../read/decided.js";
import { stands } from "../../read/stands.js";
import { isoDay } from "../../read/time.js";
import { closestTo } from "./closest.js";
import type { Records } from "./records.js";

/** What a session gives as precedent once it read the closest decisions and none matters. */
export const NO_PRECEDENT = "none";

/**
 * How many earlier decisions a question comes back with. On real questions judged one by one, the first 15 held the
 * one that mattered almost as often as the first 20 (2026-12-26).
 */
export const CLOSEST_SHOWN = 15;

/** How a tool's description explains the field, for a card and for a question of the interview alike. */
export const PRECEDENT_RULE = `the id of the one earlier decision, whoever took it, that the user must know of to answer: it settles the question, or gives a rule or a fact the answer needs. The question shows it to the user in its own words. Leave it out on the first call, unless you hold the id already: the tool answers with the ${CLOSEST_SHOWN} closest earlier decisions, when any shares its words, and puts nothing on the page. Then call again with the id, or with "${NO_PRECEDENT}" when none matters. An earlier decision is never leave to skip the question.`;

export interface Asked {
  question: string;
  /** The answers it offers, by their labels. */
  options: readonly string[];
  precedent: string | null;
}

/** The precedent as the task keeps it: the decision's id, or null when none matters. */
export const keptPrecedent = (precedent: string | null) => (precedent === NO_PRECEDENT ? null : precedent);

/** A decision as a session reads it. */
export const shownToSession = (record: DecisionRecord) => ({
  id: record.id,
  date: isoDay(record.at),
  task: record.task,
  kind: record.kind,
  question: record.question,
  options: record.options,
  choice: record.choice,
  note: record.note,
  by: record.by,
  reversible: record.reversible,
});

export function createPrecedents(records: Pick<Records, "all">) {
  /** Each question a thread was handed the closest decisions for. A plugin restart forgets them, and hands them back once more. */
  const handed = new Set<string>();

  /**
   * Why the questions are not put yet, or null when each names its earlier decision or none. The refusal holds the
   * closest earlier decisions of other tasks for each question that names nothing.
   */
  async function refusal(threadId: string, asked: readonly Asked[]): Promise<string | null> {
    if (asked.length === 0) return null;
    const all = await records.all();
    for (const { precedent } of asked) {
      if (precedent === null || precedent === NO_PRECEDENT) continue;
      const named = all.find((record) => record.id === precedent);
      if (!named) return `No decision ${precedent} in the record. Give the id of one visor_decisions finds, or "${NO_PRECEDENT}".`;
      if (!stands(named, all)) return `Decision ${precedent} no longer stands: it was taken back, answered again, or went with its plan. Name the one in force (visor_decisions), or "${NO_PRECEDENT}".`;
    }
    // A yes to one command decides nothing for a later question.
    const others = all.filter((record) => record.threadId !== threadId && !isGo(record) && stands(record, all));
    const keyOf = (question: string) => `${threadId}\n${question}`;
    const unread = asked
      .filter(({ question, precedent }) => precedent === null || (precedent === NO_PRECEDENT && !handed.has(keyOf(question))))
      .map((each) => ({ ...each, closest: closestTo([each.question, ...each.options].join(" "), others).slice(0, CLOSEST_SHOWN) }))
      .filter(({ closest }) => closest.length > 0);
    if (unread.length === 0) return null;
    for (const { question } of unread) handed.add(keyOf(question));
    const decisions = new Map(unread.flatMap(({ closest }) => closest.map((record) => [record.id, record] as const)));
    return [
      `Nothing is on the page yet. Read the closest earlier decisions of other tasks first, then make the same call again with precedent on each question named here: the id of the one the user must know of to answer (it settles the question, or gives a rule or a fact the answer needs), or "${NO_PRECEDENT}". One about the same part of the product that changes nothing in the answer is "${NO_PRECEDENT}", and most questions have none. When one changes the question, write the question again.`,
      ...unread.map(({ question, closest }) => `- ${question}\n  closest first: ${closest.map((record) => record.id).join(", ")}`),
      ...[...decisions.values()].map((record) => JSON.stringify(shownToSession(record))),
    ].join("\n");
  }

  return { refusal };
}
export type Precedents = ReturnType<typeof createPrecedents>;
