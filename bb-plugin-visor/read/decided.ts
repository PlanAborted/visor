// The Decisions page's facts: the kinds of ask, who decides each, how often the chief guessed what the user answered, and
// which answers a view of the record lists. Who decides comes from the closed list of asks (asks.ts), as it does for the
// chief itself, so the page never promises what the chief does not do.
import { BUILD_THIS, CHIEF_NAME, type DecisionRecord, type RecordKind } from "../model/index.js";
import { automaticTakes, type AskKind } from "./asks.js";
import { GO_LABEL } from "./presses.js";

type Asked = Pick<DecisionRecord, "kind" | "options" | "reversible">;

export interface KindOfAsk {
  id: string;
  name: string;
  ask: AskKind;
  /** The chief may never take it, whatever its kind: a revert does not undo it. */
  oneWay?: boolean;
  /** What stays the user's while the chief decides the rest of the kind. */
  but?: string;
  /** What the chief answers of it while the user decides. */
  still?: string;
  holds: (record: Asked) => boolean;
}

export const isGo = (record: Asked): boolean => record.kind === "question" && record.options[0] === GO_LABEL;

/** What the record puts before an agreed intent's purpose. */
const INTENT_SAID = /^The intent: /;
/** A yes or a no to what was shown: it chose something only where the user added words. */
const ROUTINE_KINDS: readonly RecordKind[] = ["built", "drift", "plan", "answer", "pulls", "replies", "reply", "outgoing"];

/** Whether the answer chose something a later decision can rest on, not a routine Go, Approved or Agreed. */
export function isRealChoice(record: DecisionRecord): boolean {
  if (isGo(record) || record.choice === GO_LABEL) return false;
  // The plugin itself writes the note of a Build this press.
  if (record.kind === "answer" && record.choice === BUILD_THIS) return false;
  if (ROUTINE_KINDS.includes(record.kind)) return record.by === "user" && Boolean(record.note?.trim());
  return !(record.kind === "intent" && INTENT_SAID.test(record.question) && record.choice === "Agreed");
}

const asks = (record: Asked, reversible: boolean | null): boolean => record.kind === "question" && !isGo(record) && record.reversible === reversible;
const among = (...kinds: RecordKind[]) => (record: Asked): boolean => kinds.includes(record.kind);

/** Each record falls under exactly one. */
export const KINDS_OF_ASK: readonly KindOfAsk[] = [
  { id: "work", name: "Finished work", ask: "built", but: "Work that leaves a live system to change stays yours.", holds: among("built", "drift") },
  { id: "plans", name: "Plans", ask: "plan", but: "One that changes your settings stays yours.", holds: among("plan", "plan-choice") },
  { id: "intents", name: "What a task is for", ask: "answer", holds: among("intent") },
  { id: "undone", name: "Questions a revert can undo", ask: "question", still: "The chief answers what you decided before.", holds: (record) => asks(record, true) },
  { id: "meaning", name: "Questions that change no code", ask: "question", holds: (record) => asks(record, null) },
  { id: "one-way", name: "Questions a revert cannot undo", ask: "question", oneWay: true, holds: (record) => asks(record, false) },
  { id: "answers", name: "Answers to what you asked", ask: "agree", holds: among("answer") },
  { id: "typed", name: "What you told the chief", ask: "question", oneWay: true, holds: among("typed") },
  { id: "outward", name: "Commands, pull requests, messages", ask: "go", holds: (record) => isGo(record) || among("pulls", "replies", "reply", "outgoing")(record) },
];

export type Decides = "chief" | "you" | "always";

/** Who decides a kind now. `automatic`: the user lets the chief decide. */
export function whoDecides({ ask, oneWay = false }: KindOfAsk, automatic: boolean): Decides {
  if (oneWay || !automaticTakes(ask)) return "always";
  return automatic ? "chief" : "you";
}

export function decidesSaid(kind: KindOfAsk, automatic: boolean): string {
  const [said, more] = {
    chief: ["The chief decides.", kind.but],
    you: ["You decide.", kind.still],
    always: ["Always yours.", undefined],
  }[whoDecides(kind, automatic)];
  return more ? `${said} ${more}` : said!;
}

/** Whether it was decided on a card of the chief's own: its thread carries no task. */
export const onChiefsCard = (record: Pick<DecisionRecord, "task" | "keys">): boolean => record.task === CHIEF_NAME && record.keys.length === 0;

/** What an answer changes, as its option says it, and that it changes the earlier decision, where it does. */
export const effectSaid = ({ effect, replaces = false }: { effect: string; replaces?: boolean }): string => (replaces ? `${effect} It changes what was decided before.` : effect);

/** What was asked, without the words the record puts before a report's result or an intent. */
export const askedSaid = (record: Pick<DecisionRecord, "question">): string => record.question.replace(/^Built v\d+: /, "").replace(INTENT_SAID, "");

const same = (one: string, other: string): boolean => one.trim().toLowerCase() === other.trim().toLowerCase();

/** The chief's guess, where it was not what the user answered; null where it was, or where it made none. */
export const missed = (record: DecisionRecord): string | null => (record.by === "user" && record.guess !== null && !same(record.guess, record.choice) ? record.guess : null);

/** How often the chief's guess was the user's answer: the evidence for letting it decide. */
export function guessedOf(records: readonly DecisionRecord[], kind: KindOfAsk): { right: number; of: number } {
  const guessed = records.filter((record) => record.by === "user" && record.guess !== null && kind.holds(record));
  return { right: guessed.filter((record) => missed(record) === null).length, of: guessed.length };
}

/** An answer of its own. A plan's choices and a report's departures go with the plan or the report. */
export const standsAlone = (record: Pick<DecisionRecord, "kind">): boolean => record.kind !== "plan-choice" && record.kind !== "drift";

/** The part of a view that lists what the chief decided for the user, beside the kinds. */
export const BY_CHIEF = "chief";

/** The answers a view lists, newest first: of one kind, or the chief's, that hold every word of `query`. What goes with a plan or a report is listed once a kind or a search asks for it. */
export function answersOf(records: readonly DecisionRecord[], part: string | null, query: string): DecisionRecord[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const kind = KINDS_OF_ASK.find((each) => each.id === part);
  return records
    .filter((record) => (kind ? kind.holds(record) : words.length > 0 || standsAlone(record)) && (part !== BY_CHIEF || record.by === "chief"))
    .filter((record) => {
      const text = [record.question, record.choice, record.note ?? "", record.reason ?? "", record.task, record.options.join(" ")].join(" ").toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort((one, other) => other.at - one.at);
}

const DAY_MS = 86_400_000;
/** How many days the record goes back, today included. */
export const daysOf = (records: readonly DecisionRecord[], now: number): number => Math.max(1, Math.ceil((now - Math.min(now, ...records.map((record) => record.at))) / DAY_MS));
