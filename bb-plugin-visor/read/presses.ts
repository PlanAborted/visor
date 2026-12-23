// The user's most frequent presses, Go on a go card, Accept on a Built report and Agree on the intent, as one source:
// the panes build their call and their second-press line here. The server's handlers hold the checks: who decides, a
// stale version, a card already answered.
import { count, type BuiltArtifact, type Decision, type Interview, type Landing, type Plan, type RealSystem, type Step } from "../model/index.js";
import { mergeSteps } from "./plan.js";

/** The option of a go card that runs its command (domains/decisions). */
export const GO_LABEL = "Go";

/** The second press's line of an answer a revert does not undo, naming the option it commits to. */
export const answerConfirm = (label: string) => `Press Confirm to answer: ${label}.`;

/** The answer a press sends: the option picked with the note, or no option and the user's own words. */
export const answerInput = (threadId: string, decision: Pick<Decision, "id">, choice: number | null, note: string | null) => ({ threadId, id: decision.id, choice, note });

/** The done-when lines the report says are not met. */
export const unmetOf = (artifact: BuiltArtifact) => artifact.body.doneWhen.filter((answer) => !answer.met).length;

/** The Accept press's label: it names the landing on main and the lines not met that it accepts. */
export function acceptLabel(landing: Landing | null, unmet: number): string {
  const accept = landing === "main" ? "Accept and land" : "Accept";
  return unmet > 0 ? `${accept}, ${unmet} ${unmet === 1 ? "line" : "lines"} not met` : accept;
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

// A plan's sheet (app/asks/plan.tsx).

/** How many of a plan's choices the user has not made: Approve waits on them, as plan_decide takes a missing one as the first option. */
export const choicesLeft = (picks: readonly (number | null)[]): number => picks.filter((pick) => pick === null).length;

export const planLabel = (left: number) => (left > 0 ? `${count(left, "choice")} left` : "Approve the plan");

export const planQuestion = ({ purpose }: Pick<Plan, "purpose">) => (purpose ? `Approve the plan to ${purpose.replace(/[.?]$/, "")}?` : "Approve this plan?");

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
export function planFollows(plan: Pick<Plan, "steps" | "realSystems">, held: readonly Step[]): string {
  const next = mergeSteps(held, plan.steps).steps.findIndex((step) => step.state !== "done" && !step.afterLanding) + 1;
  const starts = next === 0 ? "Claude goes on with the plan." : isYours(plan, next) ? `Step ${next} is yours, and comes first.` : `Claude ${next === 1 ? "starts on" : "goes on with"} step ${next}.`;
  const steps = oneWaySteps(plan).filter((number) => !isYours(plan, number) && !isStepDone(plan, held, number));
  const asks = steps.filter((number) => asksAgain(plan, held, number));
  const silent = steps.filter((number) => !asksAgain(plan, held, number));
  return [
    starts,
    asks.length > 0 ? `${named(asks)} ${asks.length === 1 ? "asks" : "ask"} you again before ${asks.length === 1 ? "it runs" : "they run"}.` : null,
    silent.length > 0 ? `${named(silent)} cannot be undone, and the plan names no card that asks you first.` : null,
  ]
    .filter((line) => line !== null)
    .join(" ");
}
