// The user's most frequent presses, Go on a go card, Accept on a Built report and Agree on the intent, as one source:
// the panes build their call and their second-press line here. The server's handlers hold the checks: who decides, a
// stale version, a card already answered.
import { count, SWARM_PARTS_MAX, type BuiltArtifact, type Decision, type Interview, type Landing, type Plan, type RealSystem, type Step, type Task, type TaskKind } from "../model/index.js";
import { mergeSteps } from "./plan.js";

/** The option of a go card that runs its command (domains/decisions). */
export const GO_LABEL = "Go";

/** What the decision record holds as the choice of a plan let through (domains/plan). */
export const PLAN_APPROVED = "Approved";

/** The option of a switch card that makes an answer task a change task (domains/decisions). */
export const SWITCH_LABEL = "Make it a change task";

/** The second press's line of an answer a revert does not undo, naming the option it commits to. */
export const answerConfirm = (label: string) => `Press Confirm to answer: ${label}.`;

/** The answer a press sends: the option picked with the note, or no option and the user's own words. */
export const answerInput = (threadId: string, decision: Pick<Decision, "id">, choice: number | null, note: string | null) => ({ threadId, id: decision.id, choice, note });

/** The done-when lines the report says are not met. */
export const unmetOf = (artifact: BuiltArtifact) => artifact.body.doneWhen.filter((answer) => !answer.met).length;

/** The Accept press's label: it names the requirements not met that it accepts, or else the merge it starts. */
export function acceptLabel(landing: Landing | null, unmet: number): string {
  if (unmet > 0) return `Accept with ${unmet} not met`;
  return landing === "main" ? "Accept and merge into main" : "Accept";
}

export const builtDecideInput = (threadId: string, artifact: Pick<BuiltArtifact, "version">, decision: "approve" | "send-back", note: string | null) => ({
  threadId,
  version: artifact.version,
  decision,
  note,
});

/**
 * What an Intent answer sends: the pick's words alone (null is a yes to Claude's take), the pick's answer with the
 * details under it, which reads as the user's own words, or the details alone as their own answer. null when there is
 * nothing to send.
 */
export function answerWords(pick: { answer: string; words: string | null } | null, details: string): { words: string | null } | null {
  const more = details.trim();
  if (pick) return { words: more ? `${pick.answer}\n${more}` : pick.words };
  return more ? { words: more } : null;
}

export const agreeInput = (threadId: string, interview: Pick<Interview, "statedAt">) => ({ threadId, statedAt: interview.statedAt ?? 0 });

/** What a yes to the intent does, in the words of every place that asks for it or says it was given. */
interface IntentYes {
  /** Under what the user wants, on the sheet that asks for the yes. */
  why: string;
  /** The press on the intent written back. */
  press: string;
  /** What comes next. */
  follows: string;
  /** What Claude does with the points still open. */
  takesUp: (open: number) => string;
  /** The second press's line, when a change of the user's is not written in yet. */
  without: string;
  /** What the brief says of the work itself. */
  work: string;
}

const them = (open: number) => (open === 1 ? "it" : "them");
const withoutChange = (does: string) => `Your change is not written in yet. Press Confirm to ${does} the intent as it stands here, without it.`;

const YES_BUILDS: IntentYes = {
  why: "Is this what you want? Everything is built and judged from this page.",
  press: "Yes, build this",
  follows: "Claude plans it and starts.",
  takesUp: (open) => `Claude proposes ${them(open)} in the plan.`,
  without: withoutChange("build"),
  work: "What we build",
};
const YES_ANSWERS: IntentYes = {
  why: "Is this what you want? Your yes sets what the answer is judged on. It builds nothing.",
  press: "Yes, answer this",
  follows: "Claude looks into it and answers.",
  takesUp: (open) => `Claude looks into ${them(open)} and answers.`,
  without: withoutChange("agree"),
  work: "What Claude finds out",
};

/** What a yes to the intent does on a task of this kind. A mechanic task has no intent (read/mechanic.ts), so none asks for it. */
export const intentYes = (kind: TaskKind): IntentYes => (kind === "answer" ? YES_ANSWERS : YES_BUILDS);

/** What follows a yes to a brainstorm's draft, which can leave points open. */
export const draftFollows = (kind: TaskKind, open: number): string => (open > 0 ? `${count(open, "point")} still open. ${intentYes(kind).takesUp(open)}` : intentYes(kind).follows);

// A plan's sheet (app/asks/plan.tsx).

/** How many of a plan's choices the user has not made: Approve waits on them, as plan_decide takes a missing one as the first option. */
export const choicesLeft = (picks: readonly (number | null)[]): number => picks.filter((pick) => pick === null).length;

/** How many parts an approval of the task's plan starts: those of a swarm's first split, and none on any other plan. */
export const partsToStart = ({ plan, swarm }: Pick<Task, "plan" | "swarm">): number => (plan && swarm?.split.length === 0 ? plan.body.split.length : 0);

export const planLabel = (left: number, parts = 0) => (left > 0 ? `${count(left, "choice")} left` : parts > 0 ? `Start the ${parts} parts` : "Approve the plan");

export const planQuestion = ({ purpose }: Pick<Plan, "purpose">, parts = 0) => (parts > 0 ? `Start these ${parts} parts?` : purpose ? `Approve the plan to ${purpose.replace(/[.?]$/, "")}?` : "Approve this plan?");

/** The numbers of the steps a revert does not undo. */
export const oneWaySteps = ({ steps }: Pick<Plan, "steps">): number[] => steps.flatMap((step, index) => (step.oneWay ? [index + 1] : []));

/** Whether a step is the user's own to do. */
export const isYours = ({ steps }: Pick<Plan, "steps">, number: number): boolean => steps[number - 1]?.owner === "you";

/** Whether a step is done already, on a plan proposed again: held is the task's steps, which a plan keeps by their titles. */
export const isStepDone = ({ steps }: Pick<Plan, "steps">, held: readonly Step[], number: number): boolean => mergeSteps(held, steps).steps[number - 1]?.state === "done";

/** Whether a step of Claude's still to run puts a change to a real system on a card of its own, which the user presses first. */
export const asksAgain = (plan: Pick<Plan, "steps" | "realSystems">, held: readonly Step[], number: number): boolean =>
  !isYours(plan, number) && !isStepDone(plan, held, number) && plan.realSystems.some((real) => real.step === number);

/** What stands beside a change to a real system: the step that asks for it, or why none makes it. */
export function systemProof(plan: Pick<Plan, "steps" | "realSystems">, { step, why }: RealSystem, held: readonly Step[]): string {
  if (step === null) return `Not made: ${why}`;
  if (isStepDone(plan, held, step)) return `Step ${step} is done.`;
  return isYours(plan, step) ? `Step ${step} is yours.` : `Step ${step} asks you before it runs.`;
}

const named = (numbers: readonly number[]) => (numbers.length === 1 ? `Step ${numbers[0]}` : `Steps ${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`);

/** What a revert leaves behind, by the steps it does not undo; null when it undoes the whole plan. A plan stored before steps said so names none. */
export function planUndo(plan: Pick<Plan, "risk" | "steps">): string | null {
  if (plan.risk.reversible) return null;
  const steps = oneWaySteps(plan);
  return steps.length > 0 ? `${named(steps)} cannot be undone` : "A revert does not undo all of it";
}

/** What follows an approval: whose step is next, and which of the steps that a revert does not undo ask the user again. A step of the user's own, or one that is done, needs no such word. */
export function planFollows(plan: Pick<Plan, "steps" | "realSystems"> & Partial<Pick<Plan, "split">>, held: readonly Step[]): string {
  if (plan.split?.length) return `Each part starts by itself once what it needs is done, at most ${SWARM_PARTS_MAX} at once.`;
  const next = mergeSteps(held, plan.steps).steps.findIndex((step) => step.state !== "done" && !step.afterLanding) + 1;
  const starts = next === 0 ? "Claude goes on with the plan." : isYours(plan, next) ? `Step ${next} is yours, and comes first.` : `Claude ${next === 1 ? "starts on" : "goes on with"} step ${next}.`;
  const steps = oneWaySteps(plan).filter((number) => !isYours(plan, number) && !isStepDone(plan, held, number));
  const asks = steps.filter((number) => asksAgain(plan, held, number));
  const silent = steps.filter((number) => !asksAgain(plan, held, number));
  return [
    starts,
    asks.length > 0 ? `${named(asks)} ${asks.length === 1 ? "asks" : "ask"} you first.` : null,
    silent.length > 0 ? `${named(silent)} cannot be undone, and the plan names no card that asks you first.` : null,
  ]
    .filter((line) => line !== null)
    .join(" ");
}
