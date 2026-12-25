// The rules of a swarm's split (model/split.ts): why one cannot start as written, and what its lead and each part are told.
import { UNREAD_SWARM, type Part, type SplitPart, type Swarm, type Task } from "../model/index.js";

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

/** The branch where a swarm's parts meet, by its lead's thread. */
export const swarmBranch = (lead: string) => `swarm/${lead}`;

/** The fewest parts of a swarm: one part alone is a task. */
const PARTS_MIN = 2;

/** Why a split cannot start as it is written, or null: every fault it holds, at once. */
export function splitProblem(parts: readonly SplitPart[]): string | null {
  const names = parts.map((part) => part.name);
  const faults: string[] = [];
  if (parts.length < PARTS_MIN) faults.push("A swarm holds two parts at least: give split, who builds what.");
  for (const name of new Set(names.filter((each, at) => names.indexOf(each) !== at))) faults.push(`Two parts are named ${name}.`);
  for (const part of parts) {
    for (const need of part.needs) if (!names.includes(need.part)) faults.push(`${part.name} needs ${need.part}, which is no part of the split.`);
    if (neededBy(parts, part.name).has(part.name)) faults.push(`${part.name} needs itself, through the parts it needs: no order builds them.`);
  }
  // Two parts may share a file only in an order: the later one starts from the commits of the one it needs.
  parts.forEach((part, at) => {
    for (const other of parts.slice(at + 1)) {
      if (neededBy(parts, part.name).has(other.name) || neededBy(parts, other.name).has(part.name)) continue;
      if (part.repo !== other.repo) continue;
      const shared = part.owns.filter((path) => other.owns.some((each) => meets(path, each)));
      if (shared.length > 0) faults.push(`${part.name} and ${other.name} both claim ${shared.join(", ")}: give it to one of them, or make one need a step of the other.`);
    }
  });
  return faults.length > 0 ? faults.join(" ") : null;
}

/** Why a split drops or moves what already started, or null: a started part keeps its name and its repo until its lead drops it. */
function startedProblem(swarm: Swarm, split: readonly SplitPart[]): string | null {
  const faults = Object.keys(swarm.threads).flatMap((name) => {
    const kept = split.find((part) => part.name === name);
    if (!kept) return [swarm.landed.includes(name) ? `${name} is in the swarm's branch: keep it in the split.` : `${name} has started: keep it in the split, or drop it first with visor_swarm_part.`];
    const was = swarm.split.find((part) => part.name === name);
    return was && was.repo !== kept.repo ? [`${name} has started in ${was.repo ?? "the task's own repo"}: it cannot move to another.`] : [];
  });
  return faults.length > 0 ? faults.join(" ") : null;
}

/** Why a plan's split is refused, or null: a lead's plan gives one that holds, and no other plan gives any. */
export function splitRefusal(swarm: Swarm | null, split: readonly SplitPart[]): string | null {
  if (swarm?.branch === UNREAD_SWARM.branch) return "The record of this swarm cannot be read, so nothing says which parts started: tell the user, and propose no split.";
  if (swarm) return [splitProblem(split), startedProblem(swarm, split)].filter(Boolean).join(" ") || null;
  return split.length > 0 ? "This task leads no swarm, so one session builds it: leave split out." : null;
}

/** The titles of the part's steps that other parts wait on: its plan names each word for word. */
export const givesOf = (parts: readonly SplitPart[], name: string): string[] => [...new Set(parts.flatMap((part) => part.needs.filter((need) => need.part === name).map((need) => need.step)))];

/** Why a part's plan is refused: another part waits on a step the plan does not name. Null when it names each. */
export function givesRefusal(gives: readonly string[], titles: readonly string[]): string | null {
  const missing = gives.filter((step) => !titles.includes(step));
  if (missing.length === 0) return null;
  return `Another part of the swarm waits on ${missing.map((step) => `your step "${step}"`).join(" and ")}: give the plan a step with exactly that title, whose commits hold what that part needs.`;
}

/** Why a part asks for no Go and drafts no message: the user would see it from a session they do not follow. */
export const PART_ACTS_NONE =
  "This task builds one part of a swarm: a command on a real system and a message in the user's name are the lead's to ask for. Name it in your final response, and the lead asks the user once.";

/** The parts of a lead's split in force that the swarm's branch does not hold yet; none before the split is approved. */
export const partsLeft = (task: Pick<Task, "swarm" | "plan">): SplitPart[] =>
  task.plan?.status === "approved" ? (task.swarm?.split ?? []).filter((part) => !task.swarm!.landed.includes(part.name)) : [];

/** How many parts of a split are on the swarm's branch, in the few words of a row: "2 of 4 done". */
export const countIn = ({ split, landed }: Swarm): string => `${split.filter((part) => landed.includes(part.name)).length} of ${split.length} done`;
/** The same as a sentence, which is a lead's move while its parts build. */
export const partsIn = (swarm: Swarm): string => countIn(swarm).replace(/ done$/, swarm.split.length === 1 ? " part is done" : " parts are done");

/** Why a swarm's lead cannot hand its work over yet, or null: half of a swarm never reaches main or a pull request. */
export function leadRefusal(task: Pick<Task, "swarm" | "plan">): string | null {
  if (!task.swarm) return null;
  if (task.swarm.branch === UNREAD_SWARM.branch) return "The record of this swarm cannot be read, so nothing says which parts are in: tell the user, and hand nothing over.";
  if (task.plan?.status !== "approved" || task.swarm.split.length === 0) return "No split of this swarm is in force: its parts come first.";
  const left = partsLeft(task).map((part) => part.name);
  return left.length > 0 ? `${left.join(" and ")} ${left.length === 1 ? "is" : "are"} not in \`${task.swarm.branch}\` yet: the swarm is handed over whole, once every part is in.` : null;
}

/** What a lead does first once every part is in, whatever its next move: its worktree takes the branch whole. */
export function takeBranch({ branch, split }: Pick<Swarm, "branch" | "split">, repos: Task["repos"]): string {
  const linked = repos.filter((repo) => split.some((part) => part.repo === repo.name));
  if (linked.length === 0) return `Every part is in, on \`${branch}\`. If your worktree does not hold that branch yet, take it first: \`git merge --ff-only ${branch}\`, then bring your branch up to date with main.`;
  const takes = [...(split.some((part) => part.repo === null) ? [`\`git merge --ff-only ${branch}\` in your own worktree`] : []), ...linked.map((repo) => `\`git -C ${repo.path} merge --ff-only ${branch}\` for ${repo.name}`)];
  return `Every part is in, on \`${branch}\` of each repo a part changed. Take that branch first in each worktree that does not hold it yet: ${takes.join(", ")}. Then bring each branch up to date with its repo's main.`;
}

/** What the lead of a swarm is told once its split is in force: nothing is its own to build before the parts are in. */
export const PARTS_START = "The plugin starts the parts now, and wakes you for each question, report or part that is stuck. Start no step of yours before every part is in: end your turn.";

/** Whether a path is one of these owned files, or inside one of these owned folders. */
const isOwned = (path: string, owns: readonly string[]) => owns.some((own) => path === own || path.startsWith(`${own}/`));

/** Why a part's work is not merged, or null: a file it changed that the split in force does not give it. */
export function outsideRefusal(swarm: Swarm | null | undefined, name: string, changed: readonly string[]): string | null {
  const own = swarm?.split.find((part) => part.name === name);
  if (!own) return `The split in force holds no part named ${name}, so nothing says which files it owns: revise the split, or close the part.`;
  const outside = changed.filter((path) => !isOwned(path, own.owns));
  if (outside.length === 0) return null;
  return `The part ${name} changed ${quoted(outside)}, which the split does not give it (it owns ${quoted(own.owns)}). Send it back to take the change out, or revise the split to give it the file.`;
}

const quoted = (paths: readonly string[]) => paths.map((path) => `\`${path}\``).join(", ");

/** What the split in force gives a started part, as its own record holds it: a need whose part has not started yet names no thread, so it waits. */
export function partOf({ branch, split, threads }: Swarm, lead: string, name: string): Part | null {
  const own = split.find((part) => part.name === name);
  if (!own) return null;
  const needs = [...new Set(own.needs.map((need) => need.part))].map((part) => ({ part, thread: threads[part] ?? null }));
  return { lead, branch, name, builds: own.builds, repo: own.repo, owns: own.owns, gives: givesOf(split, name), needs, wholeRuns: own.wholeRuns ?? false };
}

/** A part as the split now gives it, each part it needs under its earlier thread until the new one starts: the start then tells it to drop the earlier commits. */
export const keepingNeeds = (was: Part, now: Part): Part => ({ ...now, needs: now.needs.map((need) => ({ ...need, thread: need.thread ?? was.needs.find((each) => each.part === need.part)?.thread ?? null })) });

/** What a part may run of the project's gallery and suites. */
const wholeRunsLine = (allowed: boolean) =>
  allowed
    ? "You can run the gallery or the suite that is your own work in full until it passes once: after that, only what your change reaches."
    : "Run only the tests and the surfaces your change reaches, never a whole suite or the full gallery: the lead runs the whole once, at the swarm's end.";

/** What a changed split, or a part started again, changes for a part, a line each. */
export function partChanges(was: Part, now: Part): string[] {
  const lines: string[] = [];
  const names = (part: Part) => part.needs.map((need) => need.part);
  const threadOf = (part: Part, name: string) => part.needs.find((need) => need.part === name)?.thread ?? null;
  const added = <T,>(before: readonly T[], after: readonly T[]) => after.filter((each) => !before.includes(each));
  if (was.builds !== null && was.builds !== now.builds) lines.push(`You now build: ${now.builds}`);
  if (added(was.owns, now.owns).length + added(now.owns, was.owns).length > 0) lines.push(`You now change only ${quoted(now.owns)}.`);
  if (was.wholeRuns !== now.wholeRuns) lines.push(wholeRunsLine(now.wholeRuns));
  for (const step of added(was.gives, now.gives)) lines.push(`Another part now waits on your step "${step}": give your plan a step with exactly that title, by a revision if your plan is in force.`);
  for (const step of added(now.gives, was.gives)) lines.push(`No part waits on your step "${step}" any more.`);
  for (const part of added(names(was), names(now))) lines.push(`You now need the commits of ${part} (${threadOf(now, part) ?? "not started yet"}): report once it landed on \`${now.branch}\`, rebased on that branch when it changes your repo.`);
  for (const part of added(names(now), names(was))) lines.push(`You no longer need ${part}.`);
  for (const part of names(now).filter((each) => names(was).includes(each))) {
    const [before, after] = [threadOf(was, part), threadOf(now, part)];
    if (after !== null && before === null) lines.push(`${part}, whose commits you need, started (${after}).`);
    else if (after !== null && before !== after) lines.push(`${part} was started again (${after}): drop each commit you took from its earlier session (${before}), and take them from the new one.`);
  }
  return lines;
}

/** Where the step a part needs stands: still to come, done but its part not on the swarm's branch, or on it. */
export const NeedState = { open: "open", done: "done", landed: "landed" } as const;
export type NeedState = (typeof NeedState)[keyof typeof NeedState];

/** What a part is told of a step it needs: it starts only once that step is done. */
function needLine(branch: string, need: SplitPart["needs"][number], thread: string, state: NeedState, elsewhere: string | null): string {
  if (elsewhere) {
    const where = state === NeedState.landed ? `It landed on \`${branch}\` there` : "It is done, on that part's own branch there: the plugin takes your report only once that part landed";
    return `- You need what ${need.part}'s step "${need.step}" (${thread}) built in ${elsewhere}. ${where}. Read it in that repo: your branch cannot hold its commits.`;
  }
  const commits = `the commits of ${need.part}'s step "${need.step}" (${thread})`;
  return state === NeedState.landed ? `- You need ${commits}. They landed on \`${branch}\`, so your branch holds them.` : `- You need ${commits}. That step is done: take them before you build.`;
}

/** What a part's session starts on: what it builds and why, what it owns, who builds the rest, and how it takes the commits it needs. */
export function partBrief({ branch, split, threads }: Swarm, name: string, intent: string | null, stateOf: (need: SplitPart["needs"][number]) => NeedState): string {
  const own = split.find((part) => part.name === name)!;
  const gives = givesOf(split, name);
  const repoOf = (repo: string | null) => repo ?? "the lead's own repo";
  /** The repo of a part this one needs, when it is another repo: its commits never reach this part's branch. */
  const elsewhere = (need: SplitPart["needs"][number]) => {
    const other = split.find((part) => part.name === need.part)!;
    return other.repo === own.repo ? null : repoOf(other.repo);
  };
  const others = split.filter((part) => part.name !== name).map((part) => `  - ${part.name}${threads[part.name] ? ` (${threads[part.name]})` : ", not started yet"}: ${part.builds} It owns ${part.repo === own.repo ? "" : `in ${repoOf(part.repo)} `}${quoted(part.owns)}.`);
  return [
    own.builds,
    "",
    `You build one part of a swarm, several sessions that build one thing at the same time: ${own.name}.${intent ? ` The whole of it: ${intent}` : ""}`,
    "- Read the run-task skill's stages/part.md first. The intent and the split are agreed: record your intent as stated, with the first line above as the ask, and plan lightly.",
    `- Change only ${quoted(own.owns)}. When your work needs a change in another part's file, make none there: name it in your final response.`,
    "- Your questions (visor_ask), your plan and your report go to the swarm's lead, which decides them: never ask the user. A command on a real system and a message in the user's name are the lead's to ask for: name them in your final response.",
    "- The other parts:",
    ...others,
    `- Your branch is cut from \`${branch}\`, the swarm's branch on this laptop. The plugin lands your accepted report there, never on main; the swarm's lead brings that branch to main, with the whole check.`,
    `- Count your change from the swarm's branch: \`BB_CHECK_BASE=${branch}\` before a check you run by hand, and \`git diff ${branch}...HEAD\` for a review.`,
    `- ${wholeRunsLine(own.wholeRuns ?? false)}`,
    ...own.needs.map((need) => needLine(branch, need, threads[need.part]!, stateOf(need), elsewhere(need))),
    ...(own.needs.some((need) => !elsewhere(need) && stateOf(need) !== NeedState.landed)
      ? [`- To take a part's commits before it lands, find its worktree in \`git worktree list\` by its thread id in the folder's name, and rebase your branch on that worktree's branch. The plugin takes your report only once each part you need landed: rebase on \`${branch}\` then.`]
      : []),
    ...gives.map((step) => `- Another part starts once your step "${step}" is done: give your plan a step with exactly that title, and commit its work before you mark it done.`),
  ].join("\n");
}

/** What a swarm's lead is told beside its ask. */
export function leadBrief(): string {
  return [
    "You lead a swarm: one task that several sessions build at once, each one part of it.",
    "- Read the run-task skill's stages/swarm.md first: it says how to split the work, lead the parts and end the swarm.",
    "- Your plan holds the split, and the first one waits for approval. No part starts before it. Commit nothing until every part is in.",
  ].join("\n");
}
