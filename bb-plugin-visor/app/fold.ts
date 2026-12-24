// The sub-checks a check names in its output, and the one line posted replies fold into, as pure rules.
import { CHECK_OUTPUT_KEPT } from "../model/index.js";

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
