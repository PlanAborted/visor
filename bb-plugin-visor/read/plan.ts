// A plan that stays true to the work. The plan is the session's: a steer, or
// what the build finds, changes it in place, with one line of why, and the
// steps carry their state and proof across. What waits on the user is in
// read/asks.ts.
import { MAX_MACHINES, MIN_STATES } from "../model/structure.js";
import { plainProblems } from "./plain.js";
import { DAY_MS } from "./timeline.js";
import { caseKey, count, EndedBy, isDay, MAX_APPROACH, MAX_RESULT, NO_WAIT, type Built, type C4, type Change, type Er, type Outline, type Plan, type Rules, type StateMachine, type Step, type TierLevel } from "../model/index.js";

/** The new plan's steps, each carrying the state and proof of the held step of the same title, used once; and the held steps it leaves out. */
export function mergeSteps(held: readonly Step[], planned: Plan["steps"]): { steps: Step[]; left: Step[] } {
  const used = new Set<number>();
  const steps = planned.map((step): Step => {
    const at = held.findIndex((each, index) => !used.has(index) && each.title === step.title);
    if (at < 0) return { ...step, ...NO_WAIT, state: "todo", proof: null, detail: null };
    used.add(at);
    const same = held[at] as Step;
    // A step the plan moves after the landing has not run yet: a wait it held on the landing ends.
    const deferred = step.afterLanding && !same.afterLanding && same.state !== "done";
    return {
      ...same,
      owner: step.owner,
      repo: step.repo,
      check: step.check,
      afterLanding: step.afterLanding,
      ...(deferred ? { ...NO_WAIT, state: "todo" as const } : {}),
    };
  });
  return { steps, left: held.filter((_, index) => !used.has(index)) };
}

/** The steps a new plan leaves out that already started: a plan never erases what was built. */
export function startedLeft(held: readonly Step[], planned: Plan["steps"]): Step[] {
  return mergeSteps(held, planned).left.filter((step) => step.state !== "todo");
}

/**
 * Why a plan's shape is refused, or null. A plan that changes stored data
 * carries an ER diagram of the change: a migration is what a revert undoes
 * worst, so the user sees it before approving. And once the user agreed how
 * they judge the work done, every step names the done-when lines it serves,
 * and every line is served by a step.
 */
export function planShapeRefusal(plan: Pick<Plan, "changesData" | "er" | "steps">, done: readonly string[]): string | null {
  const found: string[] = [];
  if (plan.changesData && !plan.er) found.push("The plan changes stored data: give er, the tables and fields it adds, changes or removes, and how they relate.");
  const early = plan.steps.findIndex((step, index) => !step.afterLanding && plan.steps.slice(0, index).some((before) => before.afterLanding));
  if (early >= 0) found.push(`Step ${early + 1} runs before the landing and follows a step marked afterLanding: put every afterLanding step last.`);
  if (done.length === 0) return problems(found);
  for (const [index, step] of plan.steps.entries()) {
    if (step.serves.length === 0) found.push(`Step ${index + 1} names no done-when line in serves. The lines are: ${numbered(done)}.`);
    const beyond = step.serves.find((line) => line > done.length);
    if (beyond) found.push(`Step ${index + 1} serves line ${beyond}, and the intent has ${done.length}: ${numbered(done)}.`);
  }
  for (const [index, line] of done.entries()) {
    if (!plan.steps.some((step) => step.serves.includes(index + 1))) found.push(`No step serves done-when line ${index + 1}: "${line}".`);
  }
  return problems(found);
}

/** Words that make a user step about proof: a name in code, such as auth.test, or a hyphened word, such as pen-tested, is not one. */
const PROVES = /(?<![\w.-])(test|tests|tested|testing|try|tries|tried|prove|proves|proven|verify|verifies|validate|validates|review|reviews|make sure|sign off|use it)\b|\b(check|checks|confirm|confirms|see|sees) that\b|\b(look|go) (at|over|through)\b|\bthe user(?:'s word| says| confirms)\b/i;
/** Words that hang a step of either owner on the user's say-so or presses: "you press Go" and "you say yes" stay the user's. */
const HANGS_ON_USER = /\byour (presses|word)\b|\byou (try|test|confirm|check)\b/i;

/**
 * Why a plan that puts proof on the user is refused, or null. The session
 * proves its own work, so a user step names no proof; afterLanding plays no
 * part, as a check after the landing is the session's too. This guards
 * against honest mistakes in how a step is worded, not against a session set
 * on evading it.
 */
export function proofOnUserRefusal(steps: Plan["steps"]): string | null {
  return problems(
    steps.flatMap((step, index) => {
      const words = `${step.title} ${step.check ?? ""}`;
      if (!HANGS_ON_USER.test(words) && !(step.owner === "you" && PROVES.test(words))) return [];
      return [`Step ${index + 1}, "${step.title}", puts proof on the user. Prove it yourself (Yab, a practice bb, tests, a read of the live system) and make the step yours: a fault found after the task is done reopens it through visor_reopen.`];
    }),
  );
}

/** A step title that is a command or a press on one of the plugin's asks: a write on a real system, a send, a pull request, a merge or a reload. The check, which may name the system a sign-in reaches, plays no part. */
const COMMAND = /^(?:deploy|run|migrate|seed|backfill|bootstrap|load|import|restore|drop|upgrade|apply|install|restart|rotate|provision|push|publish|merge|fast-forward|reload|land|press|send|post|reply)\b|^set\b.*\b(?:keys?|secrets?|records?|variables?)\b|^request\b.*\b(?:access|quota|limit)\b|^open\b.*\b(?:pull requests?|prs?)\b/i;
const IN_PERSON = "sign-in (a login or 2FA the browser lacks), payment, signature, judgement (a call only they can make), outside-person (someone outside to hire or ask), hands (a physical act on a device)";

/**
 * Why a plan that hands the user a step the session can run is refused, or
 * null. A step of the user's needs them in person and says why in inPerson;
 * a command, even on a real system, is the session's, with each real-system
 * write on a visor_go card. Like proofOnUserRefusal, it guards against honest
 * wording mistakes.
 */
export function inPersonRefusal(steps: Plan["steps"]): string | null {
  return problems(steps.map((step, index) => inPersonProblem(step, `Step ${index + 1}, "${step.title}",`)));
}

function inPersonProblem(step: Plan["steps"][number], named: string): string | null {
  if (step.owner === "claude") return step.inPerson ? `${named} is yours and gives inPerson: leave it out, or make the step the user's.` : null;
  if (COMMAND.test(step.title.trim())) {
    return `${named} is a command, so it is yours, even on a real system: put each real-system write on a visor_go card, a send through visor_propose_message and pull requests through visor_propose_pulls. A step of the user's is only what needs them in person.`;
  }
  return step.inPerson ? null : `${named} is the user's and gives no inPerson. A step of the user's needs them in person: ${IN_PERSON}. Otherwise it is yours.`;
}

/** The furthest day an after-landing step may wait for: work that comes later than a week is too far to hold a landed task open. */
const MAX_END_DAYS = 7;
const THREAD = /^thr_[a-z0-9]+$/;
/** Words that hang a step on an event nobody scheduled: the next landing, the first real purchase, once someone sends a list. "Next" before a control or a place ("next to", "next page") is not one. */
const UNSCHEDULED = /\bnext\s+(?!(?:to|step|steps|page|button|row|tab)\b)[\w#-]+|\bfirst (?:real|production|live)\b|\b(?:once|until|after|when|whenever|as soon as) (?:[\w'-]+ ){1,3}(?:asks|sends|answers|replies|gives|says)\b/i;
const WAY_OUT = "Prove it before the report on a real or practice case, or name it in the report's unverified, and leave the step out.";

/**
 * Why a plan whose after-landing step has no real end is refused, or null: a
 * landed task stays open until its last step is done, so a step that waits on
 * an event nobody scheduled holds it open for good. It judges only the plan
 * being proposed, never one in force. A step of the user's ends on their
 * press, and one that already started keeps its words, so neither is read.
 * Like proofOnUserRefusal, the wording check guards against honest mistakes.
 */
export function endlessRefusal(steps: Plan["steps"], task: { threadId: string; keys: readonly string[]; held: readonly Step[] }, now: number): string | null {
  const merged = mergeSteps(task.held, steps).steps;
  return problems(
    steps.map((step, index) => {
      if (!step.afterLanding || step.owner === "you" || merged[index]?.state !== "todo") return null;
      const why = endProblem(step, task, now);
      return why && `Step ${index + 1}, "${step.title}", ${why}`;
    }),
  );
}

function endProblem({ title, check, ends }: Plan["steps"][number], task: { threadId: string; keys: readonly string[] }, now: number): string | null {
  if (!ends) return `runs after the landing and does not say what ends it. Give ends: now (what you run, open or watch as soon as the task landed), thread, ticket, or date (at most ${MAX_END_DAYS} days ahead). When none is true, it is not a step. ${WAY_OUT}`;
  // Whatever end it names: a date or a thread put on a step that waits on the user's next ask ends nothing.
  const event = [title, check ?? "", ends.on].map((text) => text.match(UNSCHEDULED)?.[0]).find(Boolean);
  if (event) return `waits on an event nobody scheduled ("${event}"). ${WAY_OUT} When it waits on no such event, reword it.`;
  switch (ends.by) {
    case EndedBy.now:
      return null;
    case EndedBy.thread:
      return THREAD.test(ends.on) && ends.on !== task.threadId ? null : `ends on "${ends.on}", which is not the id of another bb thread (thr_abc123).`;
    case EndedBy.ticket:
      return task.keys.includes(ends.on) ? null : `ends on "${ends.on}", which is not a ticket of this task (${task.keys.join(", ") || "it has none"}): the plugin reads only the task's own tickets.`;
    case EndedBy.date: {
      if (isDay(ends.on) && ends.on >= dayOf(now) && ends.on <= dayOf(now + MAX_END_DAYS * DAY_MS)) return null;
      return `ends on "${ends.on}": give a day as YYYY-MM-DD, from today to ${MAX_END_DAYS} days ahead. When it comes later, it is not a step. ${WAY_OUT}`;
    }
  }
}

/** The laptop's own day at a moment, as YYYY-MM-DD, which en-CA writes. */
const dayOf = (at: number) => new Date(at).toLocaleDateString("en-CA");

/** The files of the task's repos that hold one old name: the thread's own repo by path, a linked repo's prefixed with its name. */
export interface Hits {
  name: string;
  files: string[];
}

const keeps = (left: readonly { path: string }[], file: string) =>
  left.some((each) => each.path === file || (each.path.endsWith("/") && file.startsWith(each.path)));

/**
 * Why a plan that renames what a user or an agent sees is refused, or null. A
 * rename reaches every file that holds the old name, and only a search finds
 * them all: one step, the sweep step, names each file the search found, unless
 * the plan keeps it in left with why. Hits spread over several steps are
 * refused, so no file falls between them.
 */
export function sweepRefusal(plan: Pick<Plan, "renames" | "steps">, hits: readonly Hits[], inForce: readonly string[] = []): string | null {
  return problems(plan.renames.map((rename) => sweepProblem(plan.steps, rename, hits.find((each) => each.name === rename.name)?.files ?? [], inForce)));
}

function sweepProblem(steps: Plan["steps"], rename: Plan["renames"][number], files: readonly string[], inForce: readonly string[]): string | null {
  // Once the work landed, the base branch no longer holds a name the plan in force already swept.
  if (files.length === 0 && inForce.includes(rename.name)) return null;
  if (files.length === 0) return `No file in the task's repos holds "${rename.name}" on their base branch: give the old name as the repos spell it.`;
  const swept = files.filter((file) => !keeps(rename.left, file));
  if (steps.some((step) => swept.every((file) => step.files.includes(file)))) return null;
  const nearest = steps.reduce((best, step) => (swept.filter((file) => step.files.includes(file)).length > swept.filter((file) => best.files.includes(file)).length ? step : best));
  const missing = swept.filter((file) => !nearest.files.includes(file));
  return `"${rename.name}" is in ${count(swept.length, "file")}, and no one step names them all. Put every file in the files of one step, the sweep step, or keep a file in renames[].left with why it stays. Missing from step "${nearest.title}": ${missing.join(", ")}.`;
}

/** Why a report's done-when answers are refused, or null: one answer for every line, and none beyond them. */
export function doneWhenRefusal(report: { doneWhen: readonly { line: number }[] }, done: readonly string[]): string | null {
  if (done.length === 0) return null;
  const found = done.flatMap((line, index) =>
    report.doneWhen.filter((answer) => answer.line === index + 1).length === 1 ? [] : [`Answer done-when line ${index + 1} once in doneWhen, met or not, with its proof: "${line}".`],
  );
  const beyond = report.doneWhen.find((answer) => answer.line > done.length);
  if (beyond) found.push(`doneWhen answers line ${beyond.line}, and the intent has ${done.length}.`);
  return problems(found);
}

/**
 * A `cannot` reason that names only the user's presence at the Mac: a secret
 * unlock, a password, a biometric or a system prompt. The user's press on a Go
 * card runs such a check in the thread's bb terminal, so it is no reason. The
 * words guard against a session's habit, not against evasion.
 */
const NEEDS_PRESENCE = /\b(varlock|touch ?id|sudo|permission prompt|at the mac|in person|unlock 1password|(?:user|you) (?:must|to) be (?:there|present))\b/i;

/**
 * Why a Built report's proof is refused, or null. Every check that can run on
 * the laptop runs before the work is called done: a met line rests on the real
 * thing run, on a picture of it working, or on why it cannot run locally. A
 * test alone proves no line: specs pass while the real path fails. A check
 * that needs only the user at the Mac can run: the session proposes it.
 */
export function provenRefusal(built: Pick<Built, "doneWhen" | "media">): string | null {
  const found: string[] = [];
  for (const answer of built.doneWhen) {
    const stray = answer.evidence.find((each) => each.kind === "seen" && !built.media.some((item) => item.file === each.file));
    if (stray?.kind === "seen") found.push(`doneWhen line ${answer.line} names ${stray.file}, which is not in media.`);
    const presence = answer.evidence.find((each) => each.kind === "cannot" && NEEDS_PRESENCE.test(each.why));
    if (presence?.kind === "cannot") {
      found.push(`Done-when line ${answer.line} gives "cannot" because the check needs the user at the Mac ("${presence.why}"). Propose it instead: a visor_go card for the command, whose press runs it in the thread's bb terminal, its text saying what the user does there (unlock 1Password, Touch ID, a password); or a step of the user's with inPerson hands for a grant in System Settings. Once it ran, give its run. When the user declines, the line is not met. "cannot" is only for what no press of the user can run.`);
    }
    else if (answer.met && answer.evidence.every((each) => each.kind === "test")) {
      found.push(`Done-when line ${answer.line} is met on ${answer.evidence.length > 0 ? "a test alone" : "no evidence"}. Run the real thing on the laptop (the app, the server, the script, the screen, the job) and give the command with its output, or a picture in media; or give why it cannot run locally.`);
    }
  }
  return problems(found);
}

/**
 * Why a Built report's plain lines are refused, or null: the outcome, each done-when proof and each approach line is
 * one short plain sentence the user reads on the task page, and the approach is given. The raw detail goes in evidence.
 */
export function plainRefusal(built: Pick<Built, "outcome" | "approach" | "doneWhen">): string | null {
  return problems([
    built.approach.length === 0 ? `Give approach: how the work did it, in 1 to ${MAX_APPROACH} plain lines the user reads beside the diff.` : null,
    ...plainProblems([
      { name: "outcome", text: built.outcome },
      ...built.doneWhen.map((answer) => ({ name: `doneWhen line ${answer.line}'s proof`, text: answer.proof })),
      ...built.approach.map((text, index) => ({ name: `approach line ${index + 1}`, text })),
    ], "the evidence's command and output"),
  ]);
}

/** Words that leave the reader to guess who is meant: they are the user, and a product has users of its own. */
const NAMES_NOBODY = /\bthe user\b/i;

/**
 * Why a Built report's result is refused, or null: the page opens on what came out of the work, so a report gives it,
 * and its title and its result say who they speak of and hold no log.
 */
export function resultRefusal(built: Pick<Built, "outcome" | "result">): string | null {
  const told = [{ name: "outcome", texts: [built.outcome] }, ...built.result.map((row, index) => ({ name: `result row ${index + 1}`, texts: [row.what, row.now, row.was ?? ""] }))];
  return problems([
    built.result.length === 0
      ? `Give result: what came out of the work, in 1 to ${MAX_RESULT} rows, each with what it is, what it is now, and what it was before. An answer gives what was found and its figures, a screen what it shows now, code what it does now.`
      : null,
    ...plainProblems(built.result.flatMap((row, index) => [row.what, row.now, row.was ?? ""].map((text) => ({ name: `result row ${index + 1}`, text }))), "the evidence's command and output"),
    ...told.filter(({ texts }) => texts.some((text) => NAMES_NOBODY.test(text))).map(({ name }) => `${name} says "the user": say you for the person who reads it, or name who it is (a manager, a visitor).`),
  ]);
}

const numbered = (lines: readonly string[]) => lines.map((line, index) => `${index + 1}. ${line}`).join(" ");

/** The parts a plan or a report names in its C4 diagrams and its outline, by id, with the name each draws with. */
export function partsOf(body: { structure: readonly C4[]; outline: Outline | null }): Map<string, string> {
  return new Map([...body.structure.flatMap((diagram) => diagram.elements.map((element) => [element.id, element.name] as const)), ...(body.outline?.units ?? []).map((unit) => [unit.id, unit.name] as const)]);
}

export const touches = (change: Change) => change === "added" || change === "changed";

/** A C4 link or a call between units of two domains that the work adds or changes: How it flows sends a message for each. */
export interface ChangedPath {
  kind: "link" | "call";
  from: string;
  to: string;
  label: string;
  change: Change;
}

/** The changed paths How it flows sends no message for, from the same part to the same part. */
export function unsentPaths(body: Pick<Plan, "flow" | "structure" | "outline">): ChangedPath[] {
  const domainOf = new Map((body.outline?.units ?? []).map((unit) => [unit.id, unit.domain]));
  const crossDomain = (from: string, to: string) => {
    const [one, other] = [domainOf.get(from), domainOf.get(to)];
    return Boolean(one && other && one !== other);
  };
  const changed: ChangedPath[] = [
    ...body.structure.flatMap((diagram) => diagram.links.filter((link) => touches(link.change)).map((link) => ({ kind: "link" as const, from: link.from, to: link.to, label: link.label, change: link.change }))),
    ...(body.outline?.calls ?? []).filter((call) => touches(call.change) && crossDomain(call.from, call.to)).map((call) => ({ kind: "call" as const, from: call.from, to: call.to, label: call.label, change: call.change })),
  ];
  return changed.filter((each) => !body.flow?.messages.some((message) => message.from === each.from && message.to === each.to));
}

/**
 * Why How it flows is refused, or null. Each participant is a C4 element or an outline unit, so the flow names
 * nothing the other diagrams lack. Each C4 link the work adds or changes, and each call it adds or changes between
 * units of two domains, is a message of the flow, from the same part to the same part: a reader follows the
 * changed path in order there.
 */
export function flowRefusal(body: Pick<Plan, "flow" | "structure" | "outline">): string | null {
  const parts = partsOf(body);
  const unknown = (body.flow?.participants ?? []).filter((id) => !parts.has(id));
  const strangers =
    unknown.length > 0 ? `flow names ${unknown.map((id) => `"${id}"`).join(", ")}, which no C4 element or outline unit has. Give each participant as the id of one, or add it to structure or outline.` : null;
  const unsent = unsentPaths(body);
  const named = unsent.map((each) => `the ${each.kind} "${each.label}" from ${each.from} to ${each.to}`).join("; ");
  const missing =
    unsent.length === 0
      ? null
      : body.flow
        ? `flow has no message for ${named}. Give each changed C4 link and each changed call between two domains as a message from the same part to the same part.`
        : `The work changes ${named}: give flow, How it flows, with a message for each, its participants the ids of C4 elements or outline units.`;
  return problems([strangers, missing]);
}

/**
 * Why the state diagrams are refused, or null. Each names a field of the ER diagram, and each state is one of that
 * field's values. Each field of a closed set the work adds or changes (one with two values or more) draws its states,
 * while the plan has room for another diagram.
 */
export function statesRefusal(body: { er: Er | null; states: readonly StateMachine[] }): string | null {
  const fields = new Map<string, Er["entities"][number]["fields"][number]>((body.er?.entities ?? []).flatMap((entity) => entity.fields.map((field) => [`${entity.name}.${field.name}`, field] as const)));
  const found: string[] = [];
  for (const machine of body.states) {
    const field = fields.get(machine.field);
    if (!field) {
      found.push(`states names ${machine.field}, which is no field of the ER diagram. Name it as table.field from er.`);
      continue;
    }
    const unknown = machine.states.filter((state) => !field.values.includes(state.name)).map((state) => state.name);
    if (unknown.length > 0) {
      found.push(`states of ${machine.field} names ${unknown.map((name) => `"${name}"`).join(", ")}, which ${machine.field} does not hold: its values are ${field.values.map((value) => `"${value}"`).join(", ") || "none"}. Give each state as one of its values, or add the value in er.`);
    }
  }
  // A diagram draws at least MIN_STATES states, and a plan at most MAX_MACHINES diagrams: only a field that can draw, while room is left, needs one.
  const undrawn = [...fields]
    .filter(([ref, field]) => field.values.length >= MIN_STATES && touches(field.change) && !body.states.some((machine) => machine.field === ref))
    .map(([ref]) => ref);
  if (undrawn.length > 0 && body.states.length < MAX_MACHINES) found.push(`The work ${undrawn.length === 1 ? "changes a field" : "changes fields"} of a closed set: ${undrawn.join(", ")}. Give states for each: its values as states and the events that move it between them.`);
  return problems(found);
}

/**
 * Why a visible report's pictures are refused, or null: one at least shows the view before and after the work, or is
 * marked new when the view did not exist, so the user sees what changed and not only what is.
 */
export function pairRefusal(built: Pick<Built, "visible" | "media">): string | null {
  if (!built.visible || built.media.length === 0) return null;
  if (built.media.some((item) => item.before !== null || item.new)) return null;
  return "The change shows on a screen: give one picture at least its before, the same view captured on the base branch, saved under $BB_THREAD_STORAGE. A view that did not exist before is marked new, with no before.";
}

/** Why a visible report is refused for showing seeds or samples only, or null: one picture at least shows the change on a real record. */
export function realRefusal(built: Pick<Built, "visible" | "media">): string | null {
  if (!built.visible || built.media.length === 0 || built.media.some((item) => item.real)) return null;
  return "The change shows on a screen: capture it with a real record, never only seeds or sample data, and mark that picture real: on the running app, or for the visor plugin's own panes, draw the task's own record with bin/ui-gallery --fast --seeds <file>, the file outside the repo holding {\"seeds\":{\"<name>\":{\"project\":\"<project>\",\"title\":\"<title>\",\"task\":<the output of bb visor show <thread id>>}},\"records\":[]}.";
}

/** Why a rule's cases are refused, or null: each serves a done-when line the intent holds. With no lines, none is checked. */
export function rulesRefusal(rules: Rules | null, lines: readonly string[]): string | null {
  if (!rules || lines.length === 0) return null;
  return problems(rules.cases.map((each, index) => (each.line > lines.length ? `Rule case ${index + 1} serves done-when line ${each.line}, and the intent has ${lines.length}: ${numbered(lines)}.` : null)));
}

/**
 * Why a Built report's diagrams are refused, or null: it draws each diagram its plan drew, as built, so the user
 * reads Plan and Built side by side.
 */
export function asBuiltRefusal(
  plan: Pick<Plan, "structure" | "outline" | "changesData" | "er" | "diagram" | "flow" | "rules" | "states"> | null,
  built: Pick<Built, "structure" | "outline" | "er" | "diagram" | "flow" | "rules" | "states">,
): string | null {
  if (!plan) return null;
  // A planned case the report drops is a rule the user approved and may not get: each stays, its outcome as built.
  const dropped = built.rules ? (plan.rules?.cases ?? []).filter((each) => !built.rules?.cases.some((kept) => caseKey(kept.when) === caseKey(each.when))) : [];
  const droppedCases =
    dropped.length > 0
      ? `rules drops the planned ${dropped.length === 1 ? "case" : "cases"} ${dropped.map((each) => `"${each.when.join(", ")}"`).join("; ")}. Give every case the plan had, its outcome as built; a case that departs from the plan is also a drift.`
      : null;
  const missing = [
    ...plan.structure.filter((each) => !built.structure.some((drawn) => drawn.level === each.level)).map((each) => `structure at the ${each.level} level (Where it changes)`),
    ...(plan.outline && !built.outline ? ["outline (Code it changes)"] : []),
    ...(plan.changesData && plan.er && !built.er ? ["er (Data it changes)"] : []),
    // A stored plan's Mermaid flow is drawn again as flow: a new report gives no diagram.
    ...((plan.flow || plan.diagram) && !built.flow && !built.diagram ? ["flow (How it flows)"] : []),
    ...(plan.rules && !built.rules ? ["rules (Rules)"] : []),
    ...plan.states.filter((each) => !built.states.some((drawn) => drawn.field === each.field)).map((each) => `states of ${each.field} (How it changes state)`),
  ];
  const undrawn = missing.length > 0 ? `The plan drew diagrams this report does not: ${missing.join(", ")}. Give each as built; a part that departs from the plan is also a drift.` : null;
  return problems([droppedCases, undrawn]);
}

const marked = (each: { change: Change }) => each.change !== "untouched";

/** The diagram that fits each kind of change, beside the C4 view every report draws: as the tools and the refusals name it. */
export const DIAGRAM_FLOOR = [
  "Every change: structure, a C4 view that marks the parts it changed; a change inside one app or module draws it at the component level, with the changed component and its neighbours.",
  "Code units added, changed or rewired: outline, with the members the work touches.",
  "Two changed parts that talk: flow. Stored data: er, and states for a field of a closed set.",
  "A decision with cases: rules, each changed case with its was. A one-line change: one rule case with its was, so the before shows beside the after.",
].join(" ");

const changedElements = (diagram: C4) => diagram.elements.filter(marked);

/** Why a plan's or a report's C4 views are refused, or null: one marks the parts the work changes, so the user sees where it lands. */
export function c4Refusal(body: Pick<Plan, "structure">): string | null {
  if (body.structure.some((diagram) => changedElements(diagram).length > 0)) return null;
  return `The work draws no C4 view of the parts it changes: give structure, Where it changes, with one diagram at least that marks each part added, changed or removed. ${DIAGRAM_FLOOR}`;
}

/**
 * Why a plan's or a report's views are refused, or null. A C4 view marks the parts the work changes; a changed
 * component asks for the outline of its code; and a link between two changed parts asks for How it flows. Run on the
 * body as derived, which already sends a message for each changed link.
 */
export function viewsRefusal(body: Pick<Plan, "structure" | "outline" | "flow">): string | null {
  const noC4 = c4Refusal(body);
  if (noC4) return noC4;
  const components = body.structure.filter((diagram) => diagram.level === "component").flatMap((diagram) => changedElements(diagram).filter((element) => element.kind === "component"));
  const noOutline =
    components.length > 0 && !body.outline
      ? `structure marks the ${components.length === 1 ? "component" : "components"} ${components.map((element) => element.name).join(", ")} changed: give outline, Code it changes, with the units and members the work touches there.`
      : null;
  const talking = body.structure.flatMap((diagram) => {
    const changed = new Set(changedElements(diagram).map((element) => element.id));
    return diagram.links.filter((link) => changed.has(link.from) && changed.has(link.to));
  });
  const noFlow =
    talking.length > 0 && !body.flow
      ? `structure links changed parts: ${talking.map((link) => `"${link.label}" from ${link.from} to ${link.to}`).join("; ")}. Give flow, How it flows, the messages between them in the order they happen.`
      : null;
  return problems([noOutline, noFlow]);
}

/**
 * Why a change task's plan is refused for its views, or null, by the tier it gives the task: a medium or heavy plan,
 * which the user reads before the build, draws every view its report will; a light one, which starts at once, its C4
 * view; a quick one has no plan stage the user reads.
 */
export function planViewsRefusal(plan: Pick<Plan, "structure" | "outline" | "flow">, level: TierLevel): string | null {
  if (level === "quick") return null;
  if (level === "light") return c4Refusal(plan);
  return viewsRefusal(plan);
}

/** Why a plan's real-system changes are refused, or null: each names the step that proposes it for the user's Go, one of the plan's, or why none does. */
export function realSystemsRefusal(plan: Pick<Plan, "realSystems" | "steps">): string | null {
  return problems(plan.realSystems.map((real) => realSystemProblem(real, plan.steps.length)));
}

function realSystemProblem(real: Plan["realSystems"][number], steps: number): string | null {
  const named = `realSystems "${real.system}: ${real.change}"`;
  if (real.step === null) return real.why ? null : `${named} names no step and no why. Give the step that proposes it on a visor_go card, or why no step does.`;
  return real.step > steps ? `${named} names step ${real.step}, and the plan has ${count(steps, "step")}. Name the step that proposes it.` : null;
}

/** The real-system changes a plan proposes in no step, each as a line of what is not done: the system, the change, and why. */
export function realLeftOf(realSystems: Plan["realSystems"]): string[] {
  return realSystems.filter((real) => real.step === null).map((real) => `${real.system}: ${real.change.replace(/\.$/, "")}. Not made: ${real.why ?? ""}`);
}

/**
 * Why a plan that a revert does not undo names no step to blame, or null. The user sees that step before they
 * approve, so the plan marks it, and a plan that a revert undoes marks none.
 */
export function oneWayRefusal(plan: Pick<Plan, "risk" | "steps">): string | null {
  const at = plan.steps.findIndex((step) => step.oneWay);
  if (!plan.risk.reversible && at < 0) return "A revert does not undo all of this plan (risk.reversible is false), and no step says so: set oneWay true on each step that a revert does not undo.";
  if (plan.risk.reversible && at >= 0) return `Step ${at + 1} is marked oneWay, and risk.reversible says a revert undoes the whole plan: set risk.reversible false, or take oneWay off the step.`;
  return null;
}

/** The problems of a plan's shape, each check's in its own place: the done-when lines its steps serve and those its rule cases serve. */
export function planProblems(plan: Pick<Plan, "changesData" | "er" | "steps" | "flow" | "structure" | "outline" | "rules" | "states" | "realSystems" | "risk">, done: readonly string[], proven: readonly string[]): (string | null)[] {
  return [
    planShapeRefusal(plan, done),
    inPersonRefusal(plan.steps),
    proofOnUserRefusal(plan.steps),
    flowRefusal(plan),
    rulesRefusal(plan.rules, proven),
    statesRefusal({ er: plan.changesData ? plan.er : null, states: plan.states }),
    realSystemsRefusal(plan),
    oneWayRefusal(plan),
  ];
}

export function builtProblems(
  built: Pick<Built, "outcome" | "result" | "approach" | "doneWhen" | "media" | "visible" | "flow" | "structure" | "outline" | "er" | "diagram" | "rules" | "states">,
  proven: readonly string[],
  plan: Parameters<typeof asBuiltRefusal>[0],
): (string | null)[] {
  return [
    doneWhenRefusal(built, proven),
    provenRefusal(built),
    plainRefusal(built),
    resultRefusal(built),
    flowRefusal(built),
    rulesRefusal(built.rules, proven),
    statesRefusal(built),
    asBuiltRefusal(plan, built),
    viewsRefusal(built),
    built.visible && built.media.length === 0
      ? "The change shows on a screen, so the user needs to see it: take a screenshot or a recording of it working, save it under $BB_THREAD_STORAGE, and list it in media."
      : null,
    pairRefusal(built),
    realRefusal(built),
  ];
}

/**
 * A check's refusal holds one problem per line, so checks combine by joining their lines and a refused call names
 * every problem at once. Null when there is none.
 */
export function problems(found: readonly (string | null)[]): string | null {
  const lines = found.filter((line): line is string => line !== null);
  return lines.length > 0 ? lines.join("\n") : null;
}

export function refusalOf(found: readonly (string | null)[]): string | null {
  const all = problems(found)?.split("\n") ?? [];
  if (all.length <= 1) return all[0] ?? null;
  return `${all.length} problems; fix every one, then call again:\n${all.map((line) => `- ${line}`).join("\n")}`;
}
