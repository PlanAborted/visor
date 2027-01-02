// A step stored as waiting on a word the user types to the chief, which visor_step takes no more: the store reads it as
// a question of the task with options the user presses, and the step as in hand. The next write keeps both.
import { decisionSchema, NO_WAIT, type Decision, type Step, type Task } from "../model/index.js";
import { phaseUnderWay } from "./flow.js";
import { upperFirst } from "./move.js";

const isTypedWait = (step: Step): boolean => step.state === "waiting" && step.onUser === true;

/** The question a stored step's typed wait reads as. Its id comes from the step's place, so each read before a write gives the same one. */
function askOf(step: Step, number: number, since: number): Decision {
  const note = step.note?.trim().replace(/\.$/, "");
  return decisionSchema.parse({
    id: `word${number}`,
    question: `Step ${number} waits on you${note ? `: ${note}` : ""}. Does Claude go on?`,
    short: note ? `${upperFirst(note)}: go on?` : `Go on with step ${number}?`,
    options: [
      { label: "Go on", effect: `Claude goes on with "${step.title}".` },
      { label: "Not yet", effect: "The step stays where it is, and Claude asks again when it can go on." },
    ],
    whyNow: `Claude stopped on "${step.title}" for this.`,
    inPerson: true,
    status: "waiting",
    askedAt: step.since ?? since,
  });
}

/** The task with each typed wait of its steps as a question the user presses; the same task when it has none. */
export function withoutTypedWaits<Read extends Pick<Task, "steps" | "decisions" | "phases" | "buildStarted">>(task: Read): Read {
  if (!task.steps.some(isTypedWait)) return task;
  // A step stored before its wait's start was kept waits since the task last changed its phase.
  const since = phaseUnderWay(task.phases)?.at ?? task.buildStarted ?? Date.now();
  // A step of the user's own already has a press that says it is done: it only stops waiting.
  const asks = task.steps.flatMap((step, index) => (isTypedWait(step) && step.owner === "claude" ? [askOf(step, index + 1, since)] : []));
  const steps = task.steps.map((step) => (isTypedWait(step) ? { ...step, ...NO_WAIT, state: step.owner === "claude" ? ("doing" as const) : ("todo" as const) } : step));
  return { ...task, steps, decisions: [...task.decisions, ...asks] };
}
