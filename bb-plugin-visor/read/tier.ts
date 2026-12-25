// The tier a task gets, by a rule in code. A session declares the stakes it
// cannot be seen from the record (an undecided approach, a wide reach); the
// plugin sees the rest (the repos, the steps, whether a revert undoes it).
// Quick is a named change in one repo of the user's own projects that a revert
// undoes; light is one repo that a revert undoes, at any step count; heavy is
// a one-way door, an undecided approach or a wide reach; medium is everything
// between. A tier only rises.
import type { ReviewAgent, Stakes, Swarm, Task, Tier, TierLevel } from "../model/index.js";

/** The session kinds a task runs as: the sessions setting holds these and the chief's. */
export type TaskSessionKind = "answer" | "lead" | Exclude<TierLevel, "quick">;

/** The kind of session a task runs as: one that leads a swarm runs as its lead, whatever its tier. */
export function sessionKindOf(task: Pick<Task, "kind" | "tier"> & { swarm: Swarm | boolean | null }): TaskSessionKind {
  // A mechanic task writes no file outside its storage, as an answer task does, and runs on its values. A quick task runs on light's.
  if (task.kind !== "change") return "answer";
  if (task.swarm) return "lead";
  const level = task.tier?.level ?? "light";
  return level === "quick" ? "light" : level;
}

export interface TierFacts {
  /** Repos the task changes, the thread's own included. */
  repos: number;
  /** Whether a revert undoes all of it. */
  reversible: boolean;
  stakes: Stakes;
  /** Whether the task's project is a work folder; null when the projects setting could not be read. */
  work: boolean | null;
}

const RANK: Record<TierLevel, number> = { quick: 0, light: 1, medium: 2, heavy: 3 };

export function tierOf(facts: TierFacts): Tier {
  if (!facts.reversible) return { level: "heavy", why: "a revert does not undo it" };
  if (facts.stakes.approachOpen) return { level: "heavy", why: "its approach is undecided" };
  if (facts.stakes.wideReach) return { level: "heavy", why: "a mistake reaches every client, partners or money" };
  if (facts.repos > 1) return { level: "medium", why: `it changes ${facts.repos} repos` };
  // A work folder's every decision is the user's, so only the user's own projects take the quick tier.
  if (facts.stakes.named && facts.work === false) return { level: "quick", why: "a named change to one of the user's own projects that a revert undoes" };
  return { level: "light", why: "one repo that a revert undoes" };
}

/** The higher of two tiers; the one held already wins a tie, so its reason stays. */
export function raised(held: Tier | null, next: Tier): Tier {
  return held && RANK[held.level] >= RANK[next.level] ? held : next;
}

/**
 * Whether the task may build: a quick or light task always may, and a task above light only on a plan in
 * force proposed at its tier or above, so a light plan does not cover a task that rose.
 */
export function planCovers(task: Pick<Task, "tier" | "plan">): boolean {
  if (!task.tier || RANK[task.tier.level] <= RANK.light) return true;
  const plan = task.plan;
  return plan?.status === "approved" && (plan.tier === null || RANK[plan.tier] >= RANK[task.tier.level]);
}

/** How many repos a task changes: those its steps name, or its own and the linked ones, whichever is more. */
export function repoCount(stepRepos: readonly (string | null)[], linked: number): number {
  const named = new Set(stepRepos.filter((repo): repo is string => repo !== null)).size;
  return Math.max(named, 1 + linked);
}

/** The review agents each tier runs on its diff before it hands over. verification-skeptic runs at every tier: its return holds the drift list. */
const REVIEW_AGENTS: Record<TierLevel, ReviewAgent[]> = {
  quick: ["verification-skeptic"],
  light: ["verification-skeptic"],
  medium: ["verification-skeptic", "correctness-critic"],
  heavy: ["verification-skeptic", "correctness-critic", "security-reviewer"],
};

/**
 * The agents a report needs: its tier's, and correctness-critic for a change that shows on a screen, whose design
 * system it checks, or that a colleague reviews: one in a work project. A project whose setting could not be read
 * (work null) counts as work. A quick change keeps verification-skeptic alone, on a screen too: the user chose it,
 * and its session captures the screen it changes (skills/run-task/stages/quick.md).
 */
export function reviewAgents(level: TierLevel, change: { visible: boolean; work: boolean | null; part?: boolean }): ReviewAgent[] {
  // One reviewer reads a part: the swarm's own review reads the whole at its end.
  if (change.part) return ["verification-skeptic"];
  const agents = REVIEW_AGENTS[level];
  const addsCritic = level !== "quick" && (change.visible || change.work !== false);
  return addsCritic && !agents.includes("correctness-critic") ? [...agents, "correctness-critic"] : agents;
}

/**
 * Whether a report also needs the last pass: a new correctness-critic that reads the finished code once every fix is
 * committed. A heavy task is reviewed step by step, so no earlier agent read its code whole.
 */
export function needsLastPass(level: TierLevel): boolean {
  return level === "heavy";
}
