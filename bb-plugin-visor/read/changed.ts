// What of a report or a plan changed since the version the user last decided, read from the fields both versions hold:
// a report that comes back after "Ask for changes" is read for what is new, and the rest is known.
import type { BuiltArtifact, Plan, PlanArtifact, Result } from "../model/index.js";
import { reportRows, Standing, type ReportRow } from "./report.js";

type Decidable = Pick<BuiltArtifact, "status" | "by" | "version" | "note" | "before">;

/** The version the user last decided, which the next one is read against: this one if they did, else the one it was read against. */
export function decidedBuilt(current: BuiltArtifact | null): BuiltArtifact["before"] {
  if (!current) return null;
  const { version, note, body, ran, before } = current;
  return decidedByUser(current) ? { version, note, body, ran } : before;
}
export function decidedPlan(current: PlanArtifact | null): PlanArtifact["before"] {
  if (!current) return null;
  const { version, note, body, before } = current;
  return decidedByUser(current) ? { version, note, body } : before;
}
const decidedByUser = ({ status, by }: Pick<Decidable, "status" | "by">): boolean => by === "user" && (status === "approved" || status === "sent-back");

export interface Split<T> {
  changed: T[];
  same: T[];
}
function split<T>(now: readonly T[], before: readonly T[], said: (each: T) => unknown): Split<T> {
  const held = new Set(before.map((each) => JSON.stringify(said(each))));
  const was = (each: T) => held.has(JSON.stringify(said(each)));
  return { changed: now.filter((each) => !was(each)), same: now.filter(was) };
}
const alike = (one: unknown, other: unknown): boolean => JSON.stringify(one) === JSON.stringify(other);

/** What a row of the report says, without what its commands printed, which differs at each run. */
const rowSays = (row: ReportRow) =>
  row.kind === "note" ? [row.text, row.state, row.said] : [row.text, row.state, row.claim.shown ?? row.claim.raw, row.claim.cannot, row.pictures.map((each) => each.caption)];

type Told = BuiltArtifact["body"]["drifts"][number];

export interface ReportChange {
  /** What the user said with their decision on the version before. */
  note: string | null;
  /** How many lines are new or read otherwise. */
  count: number;
  rows: Split<ReportRow>;
  drifts: Split<Told>;
  followUps: Split<string>;
  /** The rows of the result that are new or read otherwise; none when the version before held no result. */
  result: readonly Result[];
  /** The rows of the version before that name what this result no longer does. */
  gone: readonly Result[];
}

/** What changed in a report since the one the user decided; null on a first report, and when no line of it is as it was. `done` holds the agreed requirements' words. */
export function reportChange(artifact: BuiltArtifact, done: readonly string[]): ReportChange | null {
  const { before, body } = artifact;
  if (!before) return null;
  const rows = split(reportRows(artifact, done), reportRows(before, done), rowSays);
  const drifts = split(body.drifts, before.body.drifts, (each) => each);
  const followUps = split(body.followUps, before.body.followUps, (each) => each);
  if (rows.same.length + drifts.same.length === 0) return null;
  const result = before.body.result.length > 0 ? split(body.result, before.body.result, (each) => each).changed : [];
  const named = new Set(body.result.map((row) => row.what));
  const gone = before.body.result.filter((row) => !named.has(row.what));
  const outcome = body.outcome === before.body.outcome ? 0 : 1;
  return { note: before.note, count: outcome + result.length + gone.length + rows.changed.length + drifts.changed.length, result, gone, rows, drifts, followUps };
}

/** The rows that stay in sight though they are as they were: what is not met, or what nobody checked, is never behind a fold. */
export const openRows = (rows: readonly ReportRow[]): ReportRow[] => rows.filter((row) => row.state !== Standing.seen);

type PlannedStep = Plan["steps"][number];
/** What a step is to the user: its files are the session's own. */
const stepSays = ({ title, owner, check, oneWay, afterLanding }: PlannedStep) => [title, owner, check, oneWay, afterLanding];

export interface PlanChange {
  note: string | null;
  count: number;
  /** The steps by their place in the plan. */
  steps: Split<number>;
  /** The titles of the steps that are gone. */
  gone: string[];
  sameDesign: boolean;
  sameReach: boolean;
  sameLeftOut: boolean;
}

/** What changed in a plan since the one the user decided; null on a first plan, and when no step of it is as it was. */
export function planChange({ before, body }: Pick<PlanArtifact, "before" | "body">): PlanChange | null {
  if (!before) return null;
  const was = before.body;
  const held = new Set(was.steps.map((step) => JSON.stringify(stepSays(step))));
  const places = body.steps.map((_, index) => index);
  const isSame = (index: number) => held.has(JSON.stringify(stepSays(body.steps[index]!)));
  const steps = { changed: places.filter((index) => !isSame(index)), same: places.filter(isSame) };
  if (steps.same.length === 0) return null;
  const titles = new Set(body.steps.map((step) => step.title));
  const gone = was.steps.map((step) => step.title).filter((title) => !titles.has(title));
  return {
    note: before.note,
    count: steps.changed.length + gone.length,
    steps,
    gone,
    sameDesign: alike(body.design, was.design),
    sameReach: alike([body.risk, body.realSystems, body.structure.at(-1)], [was.risk, was.realSystems, was.structure.at(-1)]),
    sameLeftOut: alike([body.notDoing, body.renames], [was.notDoing, was.renames]),
  };
}
