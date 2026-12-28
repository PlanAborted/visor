// When a plan must say how its work was shaped, from facts the plan already holds, so a small task never feels it.
import type { Brief, C4, Grounding, Plan, Task, TierLevel } from "../model/index.js";

/** The steps with one verb that make a plan repeated work: at three, on our own past plans, ordinary ones were asked more often than repeated ones. */
const REPEATED_STEPS = 4;

const addedContainers = (structure: readonly C4[]) =>
  structure.flatMap((diagram) => diagram.elements.filter((element) => element.kind === "container" && element.change === "added").map((element) => element.name));

/** The verb that opens the titles of REPEATED_STEPS steps or more, or null. */
function repeatedVerb(steps: Pick<Plan["steps"][number], "title">[]): string | null {
  const counts = new Map<string, number>();
  for (const step of steps) {
    const verb = step.title.split(/\s+/)[0]?.toLowerCase() ?? "";
    counts.set(verb, (counts.get(verb) ?? 0) + 1);
  }
  return [...counts].find(([, times]) => times >= REPEATED_STEPS)?.[0] ?? null;
}

/** Why a plan is large or repeated work, or null when it is neither. */
export function designNeed(plan: Pick<Plan, "split" | "structure" | "steps">): string | null {
  if (plan.split.length > 0) return "splits the work over several sessions";
  const added = addedContainers(plan.structure);
  if (added.length > 0) return `adds ${added.join(", ")}, a container of our own`;
  const verb = repeatedVerb(plan.steps);
  return verb && `repeats "${verb}" in ${REPEATED_STEPS} steps or more`;
}

export interface Designed {
  threadId: string;
  level: TierLevel;
  /** Null on a thread that holds no task yet. */
  task: Pick<Task, "kind" | "part"> | null;
}

/** Whether a task names its shape: an answer builds nothing, a swarm's part builds inside its lead's shape, and a quick change is named already. */
const namesShape = ({ level, task }: Designed) => level !== "quick" && task?.kind !== "answer" && !task?.part;

const howToDesign = (threadId: string) =>
  `Before you settle a method, spawn one design-pass agent whose whole prompt is this task's thread id, ${threadId}: it reads the goal and the facts with \`bb visor design ${threadId}\`, and never your method. Weigh the shapes it returns, choose one, and give design`;

/** Why a large or repeated plan with no design is refused, or null. */
export function designRefusal(plan: Pick<Plan, "split" | "structure" | "steps" | "design">, asked: Designed): string | null {
  if (plan.design || !namesShape(asked)) return null;
  const need = designNeed(plan);
  return need && `This plan ${need}, and names no other shape of the work. ${howToDesign(asked.threadId)}, then propose again.`;
}

/** Why a report that adds a container its plan never drew is refused, or null: the build went past the shape that was planned. */
export function undesignedRefusal(plan: Pick<Plan, "structure" | "design"> | null, built: Pick<Plan, "structure">, asked: Designed): string | null {
  if (!plan || plan.design || !namesShape(asked)) return null;
  const planned = addedContainers(plan.structure);
  const unplanned = addedContainers(built.structure).filter((name) => !planned.includes(name));
  if (unplanned.length === 0) return null;
  return `The work adds ${unplanned.join(", ")}, which the plan did not draw and holds no design for. ${howToDesign(asked.threadId)} in a revision of the plan, then report again.`;
}

/**
 * What the design-pass agent reads: the problem, the goal, who uses it, the facts and the repos. Never the ask nor what
 * the brief builds, nor the task's own ticket, which is the ask: a reader that saw a method went back to it, in our trial of 2026-12-28.
 */
export function designBrief(brief: Pick<Brief, "problem">, grounding: Grounding, keys: readonly string[], repos: readonly { name: string; path: string }[]): string {
  const sources = grounding.sources.filter((source) => !keys.includes(source.ref));
  const refs = new Map(sources.map((source) => [source.id, source.ref]));
  const cited = (ids: readonly string[]) => ids.flatMap((id) => refs.get(id) ?? []).join(", ");
  const { end } = grounding;
  return [
    `Problem: ${brief.problem}`,
    `Goal, as the person at the end of the chain gets it: ${end.after}`,
    `They are: ${end.who}. Today: ${end.today}`,
    ["Who uses the outcome:", ...grounding.consumers.map((each) => `- ${each.who}: ${each.via}`)].join("\n"),
    ["Facts:", ...grounding.facts.map((fact) => [`- ${fact.text}`, cited(fact.sources)].filter(Boolean).join(" Read in: "))].join("\n"),
    ["Sources read:", ...sources.map((source) => `- ${source.ref}: ${source.seen}`)].join("\n"),
    ["Repos:", ...repos.map((repo) => `- ${repo.name}: ${repo.path}`)].join("\n"),
  ].join("\n\n");
}
