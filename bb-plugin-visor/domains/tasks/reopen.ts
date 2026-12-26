// What visor_reopen refuses, and what it changes: a landed task opens again on the user's words asking for a change,
// or on the session's own reason to fix its work within the agreed intent. The reason needs no words. Each step of the
// plan revision that follows must name a done-when line of the agreed intent it serves (read/plan.ts), and a change of
// that intent needs the user's agreement. Whether a step truly serves its line is the session's judgement, read again
// at the Built report.
// The tool reads the user's words before these rules and passes the answer in as heard.
import { NO_WAIT, type Task } from "../../model/index.js";
import { allMerged, hasLanded } from "../../read/move.js";

/** What a reopening rests on: the user's words (heard: the plugin found them), or the session's reason. */
export interface ReopenGround {
  quote: string | null;
  reason: string | null;
  heard: boolean;
}

/** Why a task does not open again for a change, or null when it does. */
export function reopenRefusal(task: Task, ground: ReopenGround, closed: boolean): string | null {
  if (!ground.quote && !ground.reason) return "Give quote, the user's words asking for the change, or reason, why your own work needs a fix within the agreed intent.";
  if (task.kind !== "change") return "Only a change task opens again: this one builds nothing to land.";
  if (closed || allMerged(task)) {
    return `${closed ? "This task is closed, and bb removed its worktree" : "Its pull requests merged"}: a change on it is a new task${closed ? "" : " on the same ticket, with its own branch and pull request"}. Change nothing here, and tell the user in your final response that the chief starts it when they ask it.`;
  }
  if (task.reopened) return "This task is already open again: build the change, and report it with visor_report_built.";
  if (!hasLanded(task)) return "This task has not landed: nothing to open again. Take the change in as the work goes, with a plan revision when it changes the plan.";
  if (ground.quote && !ground.heard) return "Those words are not in what the user wrote to this task: here, through the chief, in the ask, on a card or on a sheet. Quote their own words asking for the change, exactly as they wrote them.";
  return null;
}

/** The task open again: the user's words or the session's reason kept, and every after-landing step back to todo, as it runs again after the new landing. */
export function reopened(task: Task, ground: Pick<ReopenGround, "quote" | "reason">, at: number): Task {
  return {
    ...task,
    reopened: { quote: ground.quote, reason: ground.reason, at },
    steps: task.steps.map((step) =>
      step.afterLanding ? { ...step, ...NO_WAIT, state: "todo", proof: null, detail: null } : step,
    ),
  };
}

/** What the session does once the task is open again. */
export const REOPENED =
  "The task is open again. Propose the plan again with visor_propose_plan and revision: add the change's steps before the after-landing ones. Build them, marking each done with its proof (a step built before this call too), then report what was built with visor_report_built: a new version in the same Evaluate stage, which lands anew on the user's Accept. The after-landing steps run again after that landing; drop one that must not run twice in the revision.";
