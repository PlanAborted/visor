// What follows a press on a question or a command, as the one sentence of its sheet's bar. It is worked out from the
// task as it stands, never stored: another question may have been asked or closed since the card was put.
import { StoreKind, type Decision, type StoreNeed, type Task } from "../model/index.js";
import { waitingDecisions } from "./held.js";
import { hasLanded, progressOf } from "./move.js";
import { partsLeft } from "./split.js";

/** What each password store asks of the user, and where, in words that also follow "Depending on the environment it loads, ". */
const STORE_ASKS: Record<StoreNeed["store"], (name: string | null) => string> = {
  [StoreKind.onePassword]: () => "press it at the Mac, where 1Password asks you to allow it.",
  [StoreKind.onePasswordToken]: () => "its secrets come from 1Password with a service account, which asks you nothing.",
  [StoreKind.bitwarden]: () => "Bitwarden can ask for your master password in the terminal.",
  [StoreKind.bitwardenToken]: () => "its secrets come from Bitwarden with an access token, which asks you nothing.",
  [StoreKind.mac]: () => "the Mac can ask for Touch ID or your password, to open what varlock keeps encrypted there.",
  [StoreKind.command]: () => "its setup runs a command of its own to get a secret, and visor cannot say what that asks.",
  [StoreKind.other]: (name) => `its secrets come from ${name ?? "a plugin"}, and visor does not know what that asks.`,
  [StoreKind.unread]: () => "visor could not read which password store it uses, so it can ask for one at the Mac or in the terminal.",
};

/** One sentence for each password store a command needs: what it asks of the user, and where. */
export const storeWords = (stores: readonly StoreNeed[]): string[] =>
  stores.map(({ store, name, sure }) => {
    const asks = STORE_ASKS[store](name);
    return sure ? asks.charAt(0).toUpperCase() + asks.slice(1) : `Depending on the environment it loads, ${asks}`;
  });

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
export function goFollows(task: Pick<Task, "hold">, decision: Pick<Decision, "go">): string {
  const runs = decision.go ? `It takes ${decision.go.takes} in this task's terminal` : "It runs in this task's terminal";
  return `${runs}, and Claude gets the result${task.hold ? " once you resume the task" : ""}.`;
}
