// The rules of a group's split (model/split.ts): why one cannot start as written, and what each of its tasks is told.
import type { GroupRecord, SplitPart } from "../model/index.js";

/** Whether two owned paths are the same, or one is a folder over the other. */
const meets = (one: string, other: string) => one === other || one.startsWith(`${other}/`) || other.startsWith(`${one}/`);

/** Every part a part needs, through the parts it needs. */
export function neededBy(parts: readonly SplitPart[], name: string, seen = new Set<string>()): Set<string> {
  for (const need of parts.find((part) => part.name === name)?.needs ?? []) {
    if (seen.has(need.part)) continue;
    seen.add(need.part);
    neededBy(parts, need.part, seen);
  }
  return seen;
}

/** The fewest parts of a group: one part alone is a task. */
const PARTS_MIN = 2;

/** Why a split cannot start as it is written, or null: every fault it holds, at once. */
export function splitProblem(parts: readonly SplitPart[]): string | null {
  const names = parts.map((part) => part.name);
  const faults: string[] = [];
  if (parts.length < PARTS_MIN) faults.push("A group holds two parts at least: start one task alone with no group.");
  for (const name of new Set(names.filter((each, at) => names.indexOf(each) !== at))) faults.push(`Two parts are named ${name}.`);
  for (const part of parts) {
    for (const need of part.needs) if (!names.includes(need.part)) faults.push(`${part.name} needs ${need.part}, which is no part of the split.`);
    if (neededBy(parts, part.name).has(part.name)) faults.push(`${part.name} needs itself, through the parts it needs: no order builds them.`);
  }
  // Two parts may share a file only in an order: the later one starts from the commits of the one it needs.
  parts.forEach((part, at) => {
    for (const other of parts.slice(at + 1)) {
      if (neededBy(parts, part.name).has(other.name) || neededBy(parts, other.name).has(part.name)) continue;
      const shared = part.owns.filter((path) => other.owns.some((each) => meets(path, each)));
      if (shared.length > 0) faults.push(`${part.name} and ${other.name} both claim ${shared.join(", ")}: give it to one of them, or make one need a step of the other.`);
    }
  });
  return faults.length > 0 ? faults.join(" ") : null;
}

/** The titles of the part's steps that other parts wait on: its plan names each word for word. */
export const givesOf = (parts: readonly SplitPart[], name: string): string[] => [...new Set(parts.flatMap((part) => part.needs.filter((need) => need.part === name).map((need) => need.step)))];

/** Why a part's plan is refused: another part waits on a step the plan does not name. Null when it names each. */
export function givesRefusal(gives: readonly string[], titles: readonly string[]): string | null {
  const missing = gives.filter((step) => !titles.includes(step));
  if (missing.length === 0) return null;
  return `Another part of the group waits on ${missing.map((step) => `your step "${step}"`).join(" and ")}: give the plan a step with exactly that title, whose commits hold what that part needs.`;
}

const quoted = (paths: readonly string[]) => paths.map((path) => `\`${path}\``).join(", ");

/** Where a part a new one needs stands at its start: its step is still to come, done but its report not landed, or landed. */
export const NeedState = { open: "open", done: "done", landed: "landed" } as const;
export type NeedState = (typeof NeedState)[keyof typeof NeedState];

/** What a part is told of a step it needs, by where that step stands. */
function needLine(branch: string, need: SplitPart["needs"][number], thread: string, state: NeedState): string {
  const commits = `the commits of ${need.part}'s step "${need.step}" (${thread})`;
  switch (state) {
    case NeedState.open:
      return `- You need ${commits}. The plugin tied a wait on it and tells you when it is done. Ground, plan and build what does not rest on it meanwhile.`;
    case NeedState.done:
      return `- You need ${commits}. That step is done: take them now.`;
    case NeedState.landed:
      return `- You need ${commits}. They landed on \`${branch}\`, so your branch holds them.`;
  }
}

/** What a part's task is told beside its ask: what it owns, who builds the rest, and how it takes the commits it needs. */
export function partBrief(branch: string, name: string, { parts, threads }: Pick<GroupRecord, "parts" | "threads">, stateOf: (need: SplitPart["needs"][number]) => NeedState): string {
  const own = parts.find((part) => part.name === name)!;
  const gives = givesOf(parts, name);
  const others = parts.filter((part) => part.name !== name).map((part) => `  - ${part.name}${threads[part.name] ? ` (${threads[part.name]})` : ", not started yet"}: ${part.builds} It owns ${quoted(part.owns)}.`);
  return [
    `You build one part of a group of tasks, each building a part of one thing at the same time: ${own.name}. ${own.builds}`,
    `- Change only ${quoted(own.owns)}. When your work needs a change in another part's file, make none there: name it in your final response.`,
    "- The other parts:",
    ...others,
    `- Your branch is cut from \`${branch}\`, the group's branch on this laptop. The plugin lands your accepted report there, never on main; the group's last task brings that branch to main, with the whole check.`,
    `- Count your change from the group's branch: \`BB_CHECK_BASE=${branch}\` before a check you run by hand, and \`git diff ${branch}...HEAD\` for a review.`,
    ...own.needs.map((need) => needLine(branch, need, threads[need.part]!, stateOf(need))),
    ...(own.needs.some((need) => stateOf(need) !== NeedState.landed)
      ? [`- To take a part's commits before it lands, find its worktree in \`git worktree list\` by its thread id in the folder's name, and rebase your branch on that worktree's branch. The plugin takes your report only once each part you need landed: rebase on \`${branch}\` then.`]
      : []),
    ...gives.map((step) => `- Another part waits on your step "${step}": give your plan a step with exactly that title, and commit its work before you mark it done.`),
  ].join("\n");
}

/** What a group's last task is told beside its ask; dropped names the parts closed without landing. A part with no thread never started. */
export function lastBrief(branch: string, { parts, threads }: Pick<GroupRecord, "parts" | "threads">, dropped: readonly string[]): string {
  const partLine = ({ name, builds }: SplitPart) => {
    if (!threads[name]) return `- ${name}: ${builds} It never started, as a part it needs was dropped: the branch holds none of it.`;
    return `- ${name} (${threads[name]}): ${builds}${dropped.includes(name) ? " It closed without landing: the branch holds none of it." : ""}`;
  };
  return [
    `You are the last task of a group: its accepted parts landed on \`${branch}\`, the branch yours is cut from, and your accepted report brings them all to main.`,
    ...parts.map(partLine),
    "Check that the parts work together, fix what does not, and report the whole of it: your landing runs the project's whole check.",
  ].join("\n");
}
