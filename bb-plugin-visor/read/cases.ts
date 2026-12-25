// A rule's cases as a reader takes them in: what happens first, then when. Cases that end the same way stand together.
import type { Change, Rules } from "../model/index.js";
import { lowerFirst } from "./move.js";

/** A value that decides nothing for its case. */
const DECIDES_NOTHING = /^(any|either|n\/a|-)$/i;
/** A value that says nothing without its condition's name. */
const NEEDS_NAME = /^(yes|no|true|false|\d+)$/i;
/** A capital that only opens a phrase, as in "By card": a word alone, such as "Stripe", can be a name and keeps its own. */
const OPENS_A_PHRASE = /^[A-Z][a-z]* [a-z]/;

/** The cases that end the same way. */
export interface CaseGroup {
  outcome: string;
  /** The outcome before the work, where all its cases share one. */
  was: string | null;
  change: Change;
  /** The requirements its cases serve, by number, in order. */
  lines: number[];
  /** Each case's value for every condition, in the conditions' order, and its own outcome before the work where the cases differ in it. */
  cases: { when: readonly string[]; was: string | null }[];
}

/** The cases by how they end, those of one requirement in a row, and in it those the work touches first. */
export function caseGroups(rules: Rules): CaseGroup[] {
  const byEnd = new Map<string, Rules["cases"]>();
  for (const each of rules.cases) {
    // A case the work adds and one it changes to the same outcome are both new.
    const stands = each.change === "added" ? "changed" : each.change;
    const key = JSON.stringify([each.outcome, stands]);
    byEnd.set(key, [...(byEnd.get(key) ?? []), each]);
  }
  const groups = [...byEnd.values()].map((cases): CaseGroup => {
    const { outcome, change, was } = cases[0]!;
    const shared = cases.every((each) => each.was === was);
    return {
      outcome,
      change,
      was: shared ? was : null,
      lines: [...new Set(cases.map((each) => each.line))].sort((one, other) => one - other),
      cases: cases.map((each) => ({ when: each.when, was: shared ? null : each.was })),
    };
  });
  const untouched = (group: CaseGroup) => Number(group.change === "untouched");
  return groups.sort((one, other) => one.lines.join().localeCompare(other.lines.join()) || untouched(one) - untouched(other));
}

export const decidesNothing = (value: string): boolean => DECIDES_NOTHING.test(value);

/** When a case holds, in one line: its values that decide it, a yes, a no or a number with its condition's name. */
export function whenSaid(conditions: readonly string[], when: readonly string[]): string {
  const said = when.flatMap((value, at) => (decidesNothing(value) ? [] : [NEEDS_NAME.test(value) ? `${conditions[at]}: ${value}` : value]));
  return said.map((value, at) => (at > 0 && OPENS_A_PHRASE.test(value) ? lowerFirst(value) : value)).join(", ") || "Always";
}

/** Whether the cases serve more than one requirement: only then does the pane say which. */
export const servesSeveral = (rules: Rules): boolean => new Set(rules.cases.map((each) => each.line)).size > 1;
