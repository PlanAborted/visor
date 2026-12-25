// What follows a press on a question or a command, as the one sentence of its sheet's bar. It is worked out from the
// task as it stands, never stored: another question may have been asked or closed since the card was put.
import type { Decision, Task } from "../model/index.js";
import { waitingDecisions } from "./held.js";
import { hasLanded, progressOf } from "./move.js";
import { partsLeft } from "./split.js";

/** A command that reads secrets through 1Password, whose app asks the user to approve at the Mac. */
const ONE_PASSWORD = /(^|[\s;&|(])(varlock|op)\s/;
export const asksAtMac = (command: string): boolean => ONE_PASSWORD.test(command);

/** What follows the answer to a question. */
export function questionFollows(task: Task, decision: Pick<Decision, "id"> & Partial<Pick<Decision, "part">>): string {
  const next = waitingDecisions(task).find((each) => each.id !== decision.id);
  if (next) return next.command === null ? "The next question of this task opens here." : "A command of this task then waits here for your press.";
  if (task.hold) return "Claude works on your answer once you resume the task.";
  if (decision.part) return `${decision.part} goes on with it.`;
  // The lead's own steps come after its parts.
  if (partsLeft(task).length > 0) return "Claude goes on with your answer.";
  const step = progressOf(task.steps, hasLanded(task)).next;
  if (!step || step.step.owner !== "claude" || step.step.state === "waiting") return "Claude goes on with your answer.";
  return `Claude goes on with step ${step.number}: ${step.step.title}.`;
}

/** What follows the press that runs a command. */
export function goFollows(task: Pick<Task, "hold">, decision: Pick<Decision, "command" | "go">): string {
  const runs = decision.go ? `It takes ${decision.go.takes} in this task's terminal` : "It runs in this task's terminal";
  const atMac = decision.command !== null && asksAtMac(decision.command) ? "Press it at the Mac, where 1Password asks you to allow it. " : "";
  return `${atMac}${runs}, and Claude gets the result${task.hold ? " once you resume the task" : ""}.`;
}
