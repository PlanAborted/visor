// The interview that finds a task's intent, as rules in code. The method is
// Matt Pocock's grilling skill (skills/grilling): the ask is mapped as a tree
// of decisions, and only the frontier can be asked, the open decisions whose
// prerequisites are settled.
//
// Two writers share the record. The session maps the tree and keeps it right
// in the background: it adds, rewrites and drops questions, finds facts, and
// drafts the intent. The user answers on the Intent sheet, one frontier question
// after the other, with no turn of the session in between. This file decides
// what each writer may change, which question the user sees next, and when
// the task may be sized.
import { MAX_BRANCHES, type Actor, type Branch, type Criterion, type Interview, type MappedBranch, type Ticket, type Understanding } from "../../model/index.js";
import { brainstormRuns, foundByBrainstorm } from "../../read/brainstorm.js";
import { criteriaRefusal } from "./criteria.js";
import { AGREED_BY_USER, frontierOf, isAgreed, list, open, statedOf, takeIsStale } from "../../read/interview.js";

export type Applied = { interview: Interview; refusal: null } | { interview: null; refusal: string };

export const refused = (refusal: string): Applied => ({ interview: null, refusal });

/** What becomes of a fact not found yet when the user agrees a brainstorm's draft. */
export const AGREED_WITHOUT = "The user agreed what they want before it was found.";

/** A branch that depends on itself, through any path, never reaches the frontier. */
function cycleIn(branches: readonly Branch[]): string | null {
  const needs = new Map(branches.map((branch) => [branch.id, branch.dependsOn]));
  const reaches = (from: string, target: string, seen: Set<string>): boolean =>
    (needs.get(from) ?? []).some((id) => id === target || (!seen.has(id) && reaches(id, target, seen.add(id))));
  return branches.find((branch) => reaches(branch.id, branch.id, new Set()))?.id ?? null;
}

/** The ask or the tree changed: an understanding written before, and a yes to it, are out of date. */
function stamped(current: Interview | null, next: Interview, now: number): Interview {
  const changed =
    !current ||
    next.ask !== current.ask ||
    JSON.stringify(next.branches) !== JSON.stringify(current.branches) ||
    JSON.stringify(next.criteria) !== JSON.stringify(current.criteria);
  return changed ? { ...next, changedAt: now } : next;
}

// ── What the session writes ─────────────────────────────────────────────

/** What one visor_intent call records, in the order it is applied. */
export interface IntentInput {
  ask: string | null;
  /** The ticket's acceptance criteria as restated in the ask, each quoting the ticket; they replace those held. */
  criteria: readonly Criterion[] | null;
  asStated: boolean;
  /** Branches to add. One whose id exists is written again and opens again. */
  branches: readonly MappedBranch[];
  /** Open questions whose take still holds after the answers given since it was written. */
  keep: readonly string[];
  /** Open questions taken out, each with why. */
  drop: readonly { id: string; why: string }[];
  /** Facts the session found: each settles a branch of its own. */
  settled: readonly { id: string; answer: string }[];
  /** What the user answered in the thread. The caller checked each quote against what they typed there. */
  answers: readonly { id: string; answer: string }[];
  understanding: Understanding | null;
  /** The user's own words agreeing the understanding. The caller checked them. */
  agreed: string | null;
}

/**
 * One call of the session's on the interview, or why it is refused. Nothing is kept of a refused call.
 * tickets are the change task's tickets whose text a criterion can quote: with any, an ask comes with its criteria.
 */
export function applyIntent(current: Interview | null, input: IntentInput, now: number, tickets: readonly Ticket[] = []): Applied {
  if (brainstormRuns(current) && (input.asStated || input.understanding || input.agreed || input.branches.some((branch) => branch.whose === "user"))) {
    return refused("A brainstorm runs: what the user wants is written down from their reactions, in visor_brainstorm's draft, never asked here. Only a fact you find goes in this tree meanwhile.");
  }
  if (foundByBrainstorm(current) && input.asStated) {
    return refused("The user agreed this intent from a brainstorm: what changes in it waits for their yes again. Write it back in understanding, with their words as the ask.");
  }
  if (!current && input.ask === null) return refused("Give the ask first: the user's or the ticket's own words, word for word, in ask.");
  if (tickets.length > 0 && input.ask !== null && (input.criteria ?? []).length === 0) {
    return refused("Give criteria with the ask: each acceptance criterion as you restate it, the ticket it comes from, the ticket's own words it restates, and the fields it asks for.");
  }
  let branches: Branch[] = current?.branches ?? [];
  const byId = (id: string) => branches.find((branch) => branch.id === id);
  const put = (id: string, change: Partial<Branch>) => {
    branches = branches.map((each) => (each.id === id ? { ...each, ...change } : each));
  };

  for (const mapped of input.branches) {
    const held = byId(mapped.id);
    // A decision stays the user's for good: were it turned into a fact, a session could answer its own question.
    if (held?.whose === "user" && mapped.whose === "session") {
      return refused(`Branch ${mapped.id} is the user's decision, and it stays theirs: no fact replaces their answer. When the code shows what it does today, say so in your take.`);
    }
    // A question written again is open and unanswered: an answered one is asked again.
    const branch: Branch = { ...mapped, state: "open", answer: null, at: now, takeAt: now, settledAt: null, answeredBy: null };
    branches = held ? branches.map((each) => (each.id === mapped.id ? branch : each)) : [...branches, branch];
  }

  for (const id of input.keep) {
    const branch = byId(id);
    if (!branch || !open(branch)) return refused(`Only an open question's take is kept: ${id} is ${branch ? branch.state : "not mapped"}.`);
    put(id, { takeAt: now });
  }

  for (const dropped of input.drop) {
    const branch = byId(dropped.id);
    if (!branch) return refused(`No branch ${dropped.id}.`);
    if (branch.state === "answered") return refused(`The user answered ${dropped.id}: their answer stays. Map it again to ask it again.`);
    put(dropped.id, { state: "dropped", answer: dropped.why, settledAt: now });
  }

  if (branches.length > MAX_BRANCHES) return refused(`A task's tree holds at most ${MAX_BRANCHES} branches: split the task, and grill each part.`);
  const known = new Set(branches.map((branch) => branch.id));
  const unknown = branches.flatMap((branch) => branch.dependsOn.filter((id) => !known.has(id)).map((id) => `${branch.id} on ${id}`));
  if (unknown.length > 0) return refused(`A branch depends on a branch that is not mapped: ${list(unknown)}.`);
  const cycle = cycleIn(branches);
  if (cycle) return refused(`Branch ${cycle} depends on itself through its prerequisites, so it can never be asked. Cut the loop.`);

  for (const fact of input.settled) {
    const branch = byId(fact.id);
    if (!branch) return refused(`No branch ${fact.id}: map it in branches first.`);
    if (branch.whose === "user") return refused(`Branch ${fact.id} is the user's decision: only they answer it.`);
    if (branch.answer === AGREED_WITHOUT) return refused(`The user agreed the intent without ${fact.id}: put what you found in the plan. Mapped again here, it would ask for their yes again.`);
    if (branch.state === "dropped") return refused(`Branch ${fact.id} is dropped. Map it again to find it.`);
    put(fact.id, { state: "settled", answer: fact.answer, settledAt: now });
  }

  for (const given of input.answers) {
    const branch = byId(given.id);
    if (!branch) return refused(`No branch ${given.id}.`);
    if (branch.whose === "session") return refused(`Branch ${given.id} is a fact for you to find: record it in settled, with where you read it.`);
    if (branch.state !== "open") {
      return refused(`Branch ${given.id} is ${branch.state}: an answer the user gave stays theirs to change on the sheet. Map it again to ask it again.`);
    }
    if (open(branch) && !frontierOf({ branches }).some((each) => each.id === given.id)) {
      return refused(`Branch ${given.id} waits on ${list(branch.dependsOn.filter((id) => byId(id)?.state === "open"))}: its question is not one the user could answer yet.`);
    }
    put(given.id, { state: "answered", answer: given.answer, settledAt: now, answeredBy: "user" });
  }

  // Checked on every call that holds criteria: a conflict's question dropped later would hide it from the user.
  const criteria = [...(input.criteria ?? current?.criteria ?? [])];
  const refusal = criteria.length > 0 ? criteriaRefusal(criteria, tickets, branches) : null;
  if (refusal) return refused(refusal);

  if (input.asStated && branches.length > 0) {
    return refused("An ask taken as stated holds no branch. With a branch mapped, the ask is grilled: leave asStated out.");
  }

  let interview = stamped(
    current,
    {
      ask: input.ask ?? current?.ask ?? "",
      asStated: branches.length === 0 && (input.asStated || (current?.asStated ?? false)),
      branches,
      criteria,
      changedAt: current?.changedAt ?? now,
      understanding: current?.understanding ?? null,
      statedAt: current?.statedAt ?? null,
      agreed: current?.agreed ?? null,
      brainstorm: current?.brainstorm ?? null,
    },
    now,
  );

  if (input.understanding) {
    if (input.agreed) return refused("The user agrees the understanding after they read it: record their words in a later call.");
    if (branches.length === 0 && !foundByBrainstorm(current)) return refused("An ask with no branch is taken as stated: record asStated instead, or map the branches that make it unclear.");
    // Written while questions are open, it is a draft: it stands only once written after the last answer.
    interview = { ...interview, understanding: input.understanding, statedAt: now };
  }
  if (input.agreed) {
    if (!statedOf(interview)) return refused("No understanding stands for the user to agree: write it back once no question is open, after the last change.");
    interview = { ...interview, agreed: { quote: input.agreed, at: now } };
  }
  return { interview, refusal: null };
}

// ── What the user's presses on the Intent sheet write ───────────────────────

/** The user's answer to a question, from the pane: their own words, or null to take the session's take. */
export function answerInPane(current: Interview | null, id: string, words: string | null, now: number, by: Actor = "user"): Applied {
  const branch = current?.branches.find((each) => each.id === id);
  if (!current || !branch) return refused("That question is no longer in the interview.");
  if (branch.whose !== "user") return refused("That is a fact Claude finds, not a question for you.");
  if (branch.state === "dropped") return refused(`Claude dropped that question: ${branch.answer ?? ""}`);
  if (branch.state === "settled") return refused("That question is settled.");
  if (open(branch) && !frontierOf(current).some((each) => each.id === id)) return refused("That question waits on another answer first.");
  if (open(branch) && takeIsStale(current, branch)) {
    return refused("Claude checks this question against your last answer: it opens once Claude keeps or rewrites it.");
  }
  if (words === null && !open(branch)) return refused("Change an answer in your own words.");
  const answer = words ?? branch.take;
  // A changed answer reopens the answers given on top of it: each was given for the old one. Their takes
  // are then out of date, so the session keeps or rewrites each before the user answers it again.
  const reopened = branch.state === "answered" && branch.answer !== answer ? answeredOnTop(current, id) : new Set<string>();
  const branches = current.branches.map((each) =>
    each.id === id
      ? { ...each, state: "answered" as const, answer, settledAt: now, answeredBy: by }
      : reopened.has(each.id)
        ? // Its take stays dated before the change, so it reads as out of date; only words typed from now answer it.
          { ...each, state: "open" as const, answer: null, settledAt: null, answeredBy: null, takeAt: each.takeAt ?? each.at, at: now }
        : each,
  );
  return { interview: stamped(current, { ...current, branches }, now), refusal: null };
}

/** The user's answers that rest on a branch, directly or through another answer. */
function answeredOnTop(interview: Interview, id: string): Set<string> {
  const found = new Set<string>();
  const walk = (from: string) => {
    for (const each of interview.branches) {
      if (each.state === "answered" && each.dependsOn.includes(from) && !found.has(each.id)) {
        found.add(each.id);
        walk(each.id);
      }
    }
  };
  walk(id);
  return found;
}

/** The user's yes to the understanding they were shown: refused when it changed since, or a yes already agreed it. */
export function agreeInPane(current: Interview | null, statedAt: number, now: number, quote = AGREED_BY_USER): Applied {
  if (!current || !statedOf(current) || current.statedAt !== statedAt) return refused("The intent changed since you read it: read it again.");
  if (isAgreed(current)) return refused("The intent is already agreed.");
  return { interview: { ...current, agreed: { quote, at: now } }, refusal: null };
}
