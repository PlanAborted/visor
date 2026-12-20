// The Overview's Waiting on others tile, a ledger: a row per person, what they owe the user (a review, an answer named
// in a step's wait) on one side and what the user owes them (a review asked of the user, a Slack reply) on the other,
// each with how long it has waited. Checks and tickets the user's tasks wait on are rows of their own.
import type { ListedReview, SlackColleague, Task } from "../model/index.js";
import { pullWaitOf, whoOfNote } from "./move.js";
import { colleagueOf } from "./people.js";
import { folded } from "./slack.js";
import { ticketWaits, unlinkedWaits } from "./waits.js";

/** One thing owed: what, and since when it waits; null when no record says. */
export interface Owed {
  what: string;
  since: number | null;
}

export interface LedgerRow {
  /** The row's name: a colleague's id, or the words that name whoever it is. */
  key: string;
  who: string;
  /** A person, or the checks and tickets the tasks wait on. */
  kind: "person" | "checks" | "tickets";
  theyOwe: Owed[];
  youOwe: Owed[];
}

/** An open task as the ledger reads it: its name and record, and when its wait began (its move's). */
export interface LedgerTask {
  id: string;
  name: string;
  task: Task;
  since: number | null;
}

export interface LedgerInput {
  tasks: readonly LedgerTask[];
  reviews: readonly ListedReview[];
  /** The Slack conversations that wait on the user's reply, by who wrote last: "Name (role)". */
  talks: readonly { who: string; at: number }[];
  people: readonly SlackColleague[];
}

const CHECKS = "Checks";
const TICKETS = "Tickets";

/** A label the plugin writes, "Name (role)", as its name. */
const nameOfLabel = (label: string) => /^(.*?) \(.*\)$/.exec(label)?.[1] ?? label;

/** The colleague a step's words name, by a whole word of their name; null when they name no one on the list. */
function namedIn(words: string, people: readonly SlackColleague[]): SlackColleague | null {
  const said = new Set(folded(words).split(/[^\p{L}\p{N}-]+/u));
  return people.find((person) => folded(person.name).split(/\s+/).some((part) => said.has(part))) ?? null;
}

/** Each person, or the checks and the tickets, with what they owe the user and what the user owes them. */
export function ledgerOf({ tasks, reviews, talks, people }: LedgerInput): LedgerRow[] {
  const rows = new Map<string, LedgerRow>();
  const rowOf = (key: string, who: string, kind: LedgerRow["kind"]) => {
    const row = rows.get(key) ?? { key, who, kind, theyOwe: [], youOwe: [] };
    rows.set(key, row);
    return row;
  };
  const person = (colleague: SlackColleague | null, words: string) => (colleague ? rowOf(colleague.id, colleague.name, "person") : rowOf(`name:${folded(words)}`, words, "person"));

  for (const { name, task, since } of tasks) {
    for (const pull of task.opened) {
      const wait = pullWaitOf(pull);
      if (wait === "checks") rowOf(CHECKS, CHECKS, "checks").theyOwe.push({ what: name, since });
      if (wait === "outside" && pull.outside) person(namedIn(pull.outside.who, people), pull.outside.who).theyOwe.push({ what: `checks, ${name}`, since: pull.outside.at });
      if (wait === "review" || wait === "again") {
        const asked = task.pulls?.body.pulls.find((draft) => draft.repo === pull.repo)?.reviewers ?? [];
        if (asked.length === 0) person(null, `Reviewer of ${pull.repo}`).theyOwe.push({ what: `review, ${name}`, since });
        for (const login of asked) person(colleagueOf(people, login), login).theyOwe.push({ what: `review, ${name}`, since });
      }
    }
    for (const { step } of ticketWaits(task)) {
      rowOf(TICKETS, TICKETS, "tickets").theyOwe.push({ what: `${step.waitsOnTicket.key}, ${step.waitsOnTicket.statuses.join(" or ")}`, since: step.since ?? null });
    }
    for (const { step } of unlinkedWaits(task)) {
      // The note names who it waits on, after "Waits on" when it starts with it.
      const words = whoOfNote(step.note);
      if (!words) continue;
      person(namedIn(words, people), words).theyOwe.push({ what: name, since: step.since ?? null });
    }
  }
  for (const review of reviews) {
    if (!review.requested || review.state === "submitted") continue;
    person(colleagueOf(people, review.author), review.author).youOwe.push({ what: `your review, #${review.number}`, since: Date.parse(review.updatedAt) || null });
  }
  for (const talk of talks) {
    const name = nameOfLabel(talk.who);
    person(people.find((each) => folded(each.name) === folded(name)) ?? null, name).youOwe.push({ what: "Slack", since: talk.at });
  }
  const oldestFirst = (a: Owed, b: Owed) => (a.since ?? Infinity) - (b.since ?? Infinity);
  for (const row of rows.values()) {
    row.theyOwe.sort(oldestFirst);
    row.youOwe.sort(oldestFirst);
  }
  // People first, those owed the most first; then the checks and the tickets.
  const weight = (row: LedgerRow) => (row.kind === "person" ? 0 : 1);
  return [...rows.values()].sort((a, b) => weight(a) - weight(b) || b.theyOwe.length + b.youOwe.length - (a.theyOwe.length + a.youOwe.length));
}

const HOUR_MS = 3_600_000;
/** The ledger's axis: a log scale from 6 minutes to a week, so an hour, a day and a week sit apart. */
const AXIS_FROM_HOURS = 0.1;
const AXIS_TO_HOURS = 168;
/** A bar is never shorter than this share, so a fresh wait still shows. */
const LEAST_SHARE = 0.08;

/** How far along the log axis a wait of this age reaches, 0 to 1. */
export function ageShare(ms: number): number {
  const hours = Math.max(ms / HOUR_MS, AXIS_FROM_HOURS);
  const share = (Math.log10(hours) - Math.log10(AXIS_FROM_HOURS)) / (Math.log10(AXIS_TO_HOURS) - Math.log10(AXIS_FROM_HOURS));
  return Math.min(1, Math.max(LEAST_SHARE, share));
}
