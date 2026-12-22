// What the Task and Evaluate tabs fold, as pure rules over the task: the sub-checks a check names in its output, the one
// line posted replies fold into, and the decision the chief pane's one line says the user just took; and whether a
// step's owner is worth naming.
import { CHECK_OUTPUT_KEPT, type DecisionRecord, type Step } from "../model/index.js";

/** Whether a step's owner is worth naming on its row: only when the steps are not all one owner's. */
export const ownersMix = (steps: readonly Step[]) => new Set(steps.map((step) => step.owner)).size > 1;

export interface SubChecks {
  checks: { name: string; passed: boolean }[];
  /** The host kept only the end of the output: sub-checks printed before it are not in the list. */
  cut: boolean;
}

/** The sub-checks a check names in its output, one "✓ name" or "✗ name" line each, as bin/check prints them. */
export function subChecks(output: string): SubChecks {
  const cut = output.length >= CHECK_OUTPUT_KEPT;
  const lines = output.split("\n");
  // A cut output's first line can be the end of a longer one: it names no sub-check.
  const whole = cut ? lines.slice(1) : lines;
  const checks = whole.flatMap((line) => {
    const match = /^\s*([✓✗])\s+(.+)$/u.exec(line);
    return match ? [{ name: match[2]!.trim(), passed: match[1] === "✓" }] : [];
  });
  return { checks, cut };
}

/** What went out once the replies are posted, in one line: "2 replies posted, 2 conversations resolved, 1 dropped, description corrected". */
export function postedLine(posted: number, dropped: number, resolved: number, corrected: boolean): string {
  const replied = [
    `${posted} ${posted === 1 ? "reply" : "replies"} posted`,
    `${resolved} ${resolved === 1 ? "conversation" : "conversations"} resolved`,
    ...(dropped > 0 ? [`${dropped} dropped`] : []),
  ];
  const line = [...(posted + dropped > 0 ? replied : []), ...(corrected ? ["description corrected"] : [])].join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** Records that go with another record of the same decision: a plan's choices, a report's departures, one reply of many. */
const PART_OF_A_DECISION: readonly DecisionRecord["kind"][] = ["plan-choice", "drift", "reply"];

/** The newest decision the user took that names what was chosen, from records newest first; null when there is none. */
export function lastDecisionOf(records: readonly DecisionRecord[]): DecisionRecord | null {
  return records.find((record) => record.by === "user" && !PART_OF_A_DECISION.includes(record.kind) && record.choice.trim() !== "") ?? null;
}
