// The earlier decision a question names, checked before the question reaches the user. A session seldom searches the
// record before it asks, so the tool that takes a question hands back the closest earlier decisions first: the
// session names the one that matters, or says that none does, and only then is the question put.
import { z } from "zod";
import type { Actor, DecisionRecord } from "../../model/index.js";
import { isRealChoice } from "../../read/decided.js";
import { replacedBy, stands } from "../../read/stands.js";
import { isoDay } from "../../read/time.js";
import { closestTo } from "./closest.js";
import { LookAct, type Looks } from "./looks.js";
import type { Records } from "./records.js";

/** What a session gives as precedent once it read the closest decisions and none matters. */
export const NO_PRECEDENT = "none";

/**
 * How many earlier decisions a question comes back with, one short line each. On real pairs of a decision and the
 * earlier one it met, the first 50 real choices held the earlier one more often than the first 15 or 30, and 70 added
 * little (2026-12-30).
 */
export const CLOSEST_SHOWN = 50;
/** The characters of a question and of its choice that a line keeps: the lengths the measure of 2026-12-30 ran on. */
const QUESTION_KEPT = 170;
const CHOICE_KEPT = 130;

export const PRECEDENT_RULE = `the id of the one earlier decision, whoever took it, that the user must know of to answer: it settles the question, or gives a rule or a fact the answer needs. The question shows it to the user in its own words. Leave it out on the first call, unless you hold the id already: the tool answers with the ${CLOSEST_SHOWN} closest earlier choices, one short line each, when any shares its words, and puts nothing on the page. Then call again with the id, or with "${NO_PRECEDENT}" when none matters. An earlier decision is never leave to skip the question. When an answer changes what that decision says, give that answer replaces: true: it says so on the sheet, and the user's press puts the new decision in the old one's place.`;

/** What stands of an act before its look: nothing, said in the act's own words. */
const NOT_YET: Record<LookAct, string> = {
  question: "Nothing is on the page yet.",
  plan: "The plan is not proposed yet.",
  decide: "Nothing is decided yet.",
  start: "No task is started yet.",
  keep: "Nothing is kept yet.",
};

const named = z.string().trim().min(1).nullable().default(null);
/** What an act that puts no question names of the earlier decisions. */
export const lookFields = { precedent: named, against: named };
export const LOOK_RULE = `precedent: the id of the one earlier decision, whoever took it, that matters most to this call: it settles it, or gives a rule or a fact it needs. Leave it out on the first call, unless you hold the id already: the tool answers with the ${CLOSEST_SHOWN} closest earlier choices, one short line each, when any shares its words, and does nothing. Then call again with the id, or with "${NO_PRECEDENT}" when none matters. against: the id of an earlier decision this call goes against, or null when it goes against none. It is logged, and puts nothing before the user.`;

export interface Asked {
  /** What the act is about, in one line: a look is remembered by it. */
  question: string;
  /** The answers it offers, by their labels. */
  options: readonly string[];
  precedent: string | null;
  against?: string | null;
  /** Whether one of the answers changes what the precedent decided. */
  replaces?: boolean;
}

export const keptPrecedent = (precedent: string | null) => (precedent === NO_PRECEDENT ? null : precedent);

const cut = (text: string, most: number) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > most ? `${flat.slice(0, most)}…` : flat;
};
const lineOf = (record: DecisionRecord) => `[${record.id}] ${isoDay(record.at)} ${record.by}: ${cut(record.question, QUESTION_KEPT)} => ${cut(record.choice, CHOICE_KEPT)}${record.unpressed ? " (typed, not pressed Right yet)" : ""}`;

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
  replaces: record.replaces,
  ...(record.unpressed ? { unpressed: true } : {}),
  reversible: record.reversible,
});

export interface Replacing {
  /** The option or row the answer picked; none for the user's own words, which replace nothing. */
  answer: { replaces: boolean } | null | undefined;
  precedent: string | null;
  by: Actor;
  /** The question answered. */
  threadId: string;
  item: string;
}

export function createPrecedents(records: Pick<Records, "all">, looks: Pick<Looks, "keep">) {
  /** Each act a thread was handed the closest decisions for. A plugin restart forgets them, and hands them back once more. */
  const handed = new Set<string>();

  /**
   * Why the act waits, or null when each thing asked names its earlier decision or none. The refusal holds the closest
   * earlier choices for each that names nothing, but those of `own`, the task it is about, if any. Once it is null, what each named is logged.
   */
  async function refusal(threadId: string, act: LookAct, asked: readonly Asked[], own: string | null = threadId): Promise<string | null> {
    if (asked.length === 0) return null;
    const all = await records.all();
    for (const id of asked.flatMap(({ precedent, against }) => [precedent, against ?? null])) {
      if (id === null || id === NO_PRECEDENT) continue;
      const found = all.find((record) => record.id === id);
      if (!found) return `No decision ${id} in the record. Give the id of one visor_decisions finds, or "${NO_PRECEDENT}".`;
      if (!stands(found, all)) return `Decision ${id} no longer stands: it was taken back, answered again, replaced by a newer one, or went with its plan. Name the one in force (visor_decisions), or "${NO_PRECEDENT}".`;
    }
    const others = all.filter((record) => record.threadId !== own && isRealChoice(record) && stands(record, all));
    const keyOf = (question: string) => [threadId, act, own, question].join("\n");
    const unread = asked
      .filter(({ question, precedent }) => precedent === null || (precedent === NO_PRECEDENT && !handed.has(keyOf(question))))
      .map((each) => ({ ...each, closest: closestTo([each.question, ...each.options].join(" "), others).slice(0, CLOSEST_SHOWN) }))
      .filter(({ closest }) => closest.length > 0);
    if (unread.length === 0) {
      const unnamed = asked.find(({ replaces, precedent }) => replaces && keptPrecedent(precedent) === null);
      if (unnamed) return `An answer of "${unnamed.question}" says replaces, and the question names no earlier decision for it to change: name that decision in precedent, or leave replaces out.`;
      const at = Date.now();
      looks.keep(asked.flatMap(({ question, precedent, against = null, replaces }) => (precedent === null && against === null ? [] : [{ threadId, act, task: own, about: question, at, named: keptPrecedent(precedent), against: keptPrecedent(replaces ? precedent : against) }])));
      return null;
    }
    for (const { question } of unread) handed.add(keyOf(question));
    const decisions = new Map(unread.flatMap(({ closest }) => closest.map((record) => [record.id, record] as const)));
    const first = `${NOT_YET[act]} Read the closest earlier choices of other tasks first, one line each (visor_decisions with ids gives one whole), then make the same call again with ${act === LookAct.Keep ? "replaces" : "precedent"}`;
    const matters = `${first}: the id of the one that matters most to it (it settles it, or gives a rule or a fact it needs), or "${NO_PRECEDENT}". Most have none. When it goes against one, give that one's id as against, or change what you were about to do.`;
    const told: Record<LookAct, string> = {
      question: `${first} on each question named here: the id of the one the user must know of to answer (it settles the question, or gives a rule or a fact the answer needs), or "${NO_PRECEDENT}". One about the same part of the product that changes nothing in the answer is "${NO_PRECEDENT}", and most questions have none. When one changes the question, write the question again.`,
      plan: matters,
      decide: matters,
      start: matters,
      keep: `${first}: the id of the one the user's words take the place of, or "${NO_PRECEDENT}" when both can hold.`,
    };
    return [
      told[act],
      ...unread.map(({ question, closest }) => `- ${question}\n  closest first: ${closest.map((record) => record.id).join(", ")}`),
      ...[...decisions.values()].map(lineOf),
    ].join("\n");
  }

  /**
   * The decision an answer takes the place of, or null: the one that holds now where its question named an older one.
   * Only the user changes what they decided: an answer given in their place throws.
   */
  async function replacedWith({ answer, precedent, by, threadId, item }: Replacing): Promise<string | null> {
    if (!answer?.replaces || precedent === null) return null;
    const all = await records.all();
    const named = all.find((record) => record.id === precedent);
    const newer = named && replacedBy(named, all);
    // An earlier answer to this very question gives way by itself, and is no decision in the precedent's place.
    const old = newer && !(newer.threadId === threadId && newer.item === item) ? newer : named;
    if (by !== "user" && old?.by !== by) {
      throw new Error(`That answer changes decision ${old?.id ?? precedent}, which is not the ${by}'s own: only the user changes it, so bring them the question.`);
    }
    return old?.id ?? precedent;
  }

  return { refusal, replacedWith };
}
export type Precedents = ReturnType<typeof createPrecedents>;
