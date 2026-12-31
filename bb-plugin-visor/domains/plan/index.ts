// The plan domain: a task's plan and the tier it gives the task. The session proposes the plan with
// visor_propose_plan; it proceeds at once unless it holds what is the user's, who decides it on the Build sheet
// (plan_decide). The plan's pure rules (its steps carried across, its shape) are in read/plan.ts.
import { decidedPlan } from "../../read/changed.js";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { itemKey, line, planSchema, stakesSchema, type Plan, type PlanArtifact, type RpcInput, type Task, type Tier, type SplitPart } from "../../model/index.js";
import { MAX_DONE_LINES } from "../../model/line.js";
import { deciderOf, messageOf, parseJson, refuse, USER_OR_CHIEF, waiting, WRITING_RULES, type Command, type Kernel } from "../../kernel/index.js";
import { carriedChoices, decidable, planIsUsers, planWaits, takenBefore } from "../../read/asks.js";
import { writeAgain } from "../../read/withdraw.js";
import { doneLines, provenLines, sizingRefusal } from "../../read/interview.js";
import { derived } from "../../read/derive.js";
import { DIAGRAM_FLOOR, endlessRefusal, mergeSteps, planProblems, planViewsRefusal, refusalOf, startedLeft, sweepRefusal, type Hits } from "../../read/plan.js";
import { designBrief, designRefusal } from "../../read/design.js";
import { buildStageOf } from "../../read/workflow.js";
import { raised, repoCount, tierOf } from "../../read/tier.js";
import type { Context } from "../context/index.js";
import { LOOK_RULE, LookAct, lookFields, type Decisions } from "../decisions/index.js";
import { agreedIntent } from "../intent/index.js";
import { givesRefusal, PARTS_START, splitRefusal } from "../../read/split.js";
import type { NamedSplit, Repos } from "../repos/index.js";
import type { Tasks } from "../tasks/index.js";
import type { Tickets } from "../tickets/index.js";
import { mechanicRefusal } from "../../read/mechanic.js";
import { PLAN_APPROVED } from "../../read/presses.js";

/** A plan as a session proposes it: it declares its stakes, and a change to a plan in force says why. */
export const proposedPlanSchema = planSchema.extend({
  // A decision of the user's says itself in plain words; a stored plan proposed before that holds none.
  decisions: z.array(planSchema.shape.decisions.unwrap().element.extend({ plain: line })).max(3).default([]),
  stakes: stakesSchema,
  changesData: z.boolean(),
  renames: planSchema.shape.renames.unwrap(),
  realSystems: planSchema.shape.realSystems.unwrap(),
  revision: line.nullable().default(null),
})
  // How it flows is flow: the Mermaid source a stored plan may hold is no longer given.
  .omit({ diagram: true });

export interface PlanDeps {
  said: Kernel["said"];
  tell: Kernel["tell"];
  missingContext: Context["missingContext"];
  wordsRefusalFor: Context["wordsRefusalFor"];
  readTask: Tasks["readTask"];
  updateTask: Tasks["updateTask"];
  requireTask: Tasks["requireTask"];
  propose: Tasks["propose"];
  remember: Decisions["remember"];
  precedents: Decisions["precedents"];
  /** Mark a change task's build reset asked, once per task; true when asked now (the sessions domain). */
  askBuildReset(threadId: string): Promise<boolean>;
  /** The files of the task's repos that hold each name (the repos domain). */
  namesIn(threadId: string, names: readonly string[]): Promise<Hits[]>;
  /** Write the task's own card description again, as the plan sets the task's intent (the tickets domain). */
  describeCard: Tickets["describeCard"];
  /** A split with one name for each repo, the lead's own as null, or why a repo is none (the repos domain). */
  splitRepos(threadId: string, split: readonly SplitPart[]): Promise<NamedSplit | string>;
  /** The task's repos, each with its folder (the repos domain). */
  reposOf: Repos["reposOf"];
  /** A swarm's split came into force: start the parts that can run (the swarm domain). */
  startParts(leadId: string): Promise<void>;
  /** Write the task's steps as the Steps checklist on its own card, as the plan sets the steps (the tickets domain). */
  mirrorSteps: Tickets["mirrorSteps"];
}

/** What a session does when its build starts in a fresh context: the plan and these notes are its only memory. */
const BRIEF = [
  "Your context is cleared at the end of this turn, and the build starts in a fresh one from visor_show: the plan and your notes are its only memory.",
  "Save with visor_carry_over what the build needs that the plan does not hold: the files and lines to read first, the reason behind each choice the plan's decisions do not hold, what was tried and dropped and why, and commands that work.",
  "Then end your turn with one line.",
];

const withSplit = (task: Pick<Task, "swarm">, plan: Pick<Plan, "split">) => task.swarm && { ...task.swarm, split: plan.split };

export function createPlan(bb: BbPluginApi, deps: PlanDeps) {
  const { said, tell, missingContext, wordsRefusalFor, readTask, updateTask, requireTask, propose, remember, precedents, describeCard, mirrorSteps } = deps;
  /** A reply after the plan set the task's intent and steps, with what the session is told when its own card was not written. */
  const withCard = async (threadId: string, reply: string) => [reply, await describeCard(threadId), await mirrorSteps(threadId)].filter(Boolean).join("\n");

  /** A change task's plan in force asks for the brief before the build, unless the task is quick, which builds on in its context: true when it was asked now. */
  const asksBrief = async (threadId: string, task: Pick<Task, "kind" | "tier"> | null | undefined, tier = task?.tier) =>
    task?.kind === "change" && tier?.level !== "quick" && (await deps.askBuildReset(threadId));

  /** The tier a plan gives its task, or why the plan is refused: a heavy plan, and a swarm's split, comes with its doubts. */
  async function planTier(threadId: string, plan: Omit<z.infer<typeof proposedPlanSchema>, "revision">) {
    const task = await readTask(threadId);
    const tier = raised(
      task?.tier ?? null,
      tierOf({
        // An answer task reads repos and changes none: the repos its plan names do not raise it.
        repos:
          task?.kind === "answer"
            ? 1
            : repoCount([...plan.steps.map((step) => step.repo), ...plan.approach.map((change) => change.repo)], task?.repos.length ?? 0),
        reversible: plan.risk.reversible,
        // A plan that holds a decision of the user's does not name its change.
        stakes: { ...plan.stakes, named: plan.stakes.named && plan.decisions.length === 0 },
        work: task?.work ?? null,
      }),
    );
    const doubted = tier.level === "heavy" ? `This task is heavy: ${tier.why}` : plan.split.length > 0 ? "Several sessions build on this split" : null;
    if (doubted && plan.doubts.length === 0) {
      return {
        tier,
        refusal: `${doubted}. Spawn one doubt-pass agent with the approach lines and the recommended options as claims, the repo paths, and nothing of your reasoning. Put each claim it returns in doubts, then propose again.`,
      };
    }
    return { tier, refusal: null };
  }

  /** A revision the user decides on: their earlier choices carry over, and why it changes is kept. */
  const proposeRevision = (threadId: string, current: PlanArtifact, plan: Plan, tier: Tier, why: string) =>
    propose(threadId, "plan", (task, version) => ({
      ...task,
      intent: agreedIntent(task) ?? plan.intent,
      tier,
      plan: {
        ...current,
        version,
        status: "waiting",
        tier: tier.level,
        body: plan,
        choices: carriedChoices(current, plan),
        taken: takenBefore(current, plan),
        note: null,
        revisions: [...current.revisions, { version, why, at: Date.now() }],
        before: decidedPlan(current),
      },
    }));
  const proposePlan = (threadId: string, plan: Plan, tier: Tier) =>
    propose(threadId, "plan", (task, version) => ({
      ...task,
      intent: agreedIntent(task) ?? plan.intent,
      tier,
      plan: {
        kind: "plan",
        version,
        status: "waiting",
        by: "user",
        tier: tier.level,
        body: plan,
        // A plan proposed again after a send-back keeps the choices the user took and how the plan changed.
        choices: carriedChoices(task.plan, plan),
        taken: takenBefore(task.plan, plan),
        note: null,
        revisions: task.plan?.revisions ?? [],
        before: decidedPlan(task.plan),
      },
    }));
  bb.agents.registerTool({
    name: "visor_propose_plan",
    description: `Record this task's plan, in the fixed structure of the Build stage (Research on an answer task). Every task plans: a quick or light one (one repo, a revert undoes it, approach decided, narrow reach) may give only its intent, steps, changesData, renames, realSystems, risk and stakes, and its views. A light plan gives structure, a C4 view of the parts it changes; a medium or heavy plan gives every view its Built report will draw, or it is refused: ${DIAGRAM_FLOOR} The user's agreed intent stands for its approval: it proceeds at once, unless the task is heavy, the plan holds a decision of the user's, or a step's files hold a settings profile or the policy file, which waits for them there. Call it instead of writing a plan in the chat.\n\n${WRITING_RULES}\n- intent: what is true for the product's user when the work is done. Not what the code does.\n- purpose: the words that complete "Approve the plan to ...?", the question the user reads: a verb first, the brief's words, no question mark. Give it whenever the plan waits for the user.\n- context: facts that hold today, each with its source (file:line, ticket key, link). Empty only on a quick or light plan.\n- approach: what changes, and in which repo. Empty only on a quick or light plan.\n- flow: How it flows, the order of messages between the parts the work changes. participants: the ids, each of a C4 element in structure or a unit in outline (a unique name is taken as its id), which draw with that element's or unit's name. messages: in the order they happen, each from and to a participant, with what it sends and how the work touches it. Each C4 link the work adds or changes and each call it adds or changes between units of two domains is a message from the same part to the same part: the plugin adds each one the flow lacks, after its own messages, so give flow when the order matters; otherwise null.\n- rules: a business rule whose cases end differently, as a decision table: conditions, what decides the outcome (at most 6; past 3 it draws as a tree); cases, each with one value per condition in their order, its outcome, was (the outcome before, on a case the work changes, which marks it changed), its change, and line, the done-when line it serves. Give it when a done-when line names two or more cases with different outcomes; otherwise null.\n- structure: C4 diagrams of what changes, one per level: context when who or what outside the system it talks to changes, container when apps, services or databases change, component for a change inside one app or module, with the changed component and its neighbours. Elements in the order a request flows, each marked added, changed, removed or untouched, and oneWay when a revert does not undo what happens to it. Every plan above quick gives one at least. Above light, a changed component at the component level also gives outline, and a link between two changed elements also gives flow.\n- outline: the code the work changes, C4's code level, drawn under the C4 diagrams and above the ER diagram. Each unit (a service, controller, repository, hook, screen, component, job, tool) by its name in the code, its kind in the stack's own word, its domain or module, and the members the work adds, changes, removes or calls, each with its signature. The calls between units, each with what it calls. Each event, message or notification one unit emits and the units that handle it. Mark each added, changed, removed or untouched. Give it whenever the work adds, removes or rewires a unit, a member, a call or an event, in any repo: backend, mobile, web or a plugin. Null for a change inside one function. Never put an outline in flow or in the chat.\n- changesData: true when the work changes stored data (a schema, a migration, a backfill); then er is the ER diagram of the change: each table it touches with its fields (name, type, pk or fk, and values for a field that holds one of a closed set, such as a status), each table and field marked added, changed, removed or untouched, and how the tables relate.\n- states: for each field with values that the work adds or changes, its state diagram: field as table.field from er, its states (each one of the field's values, marked as the work touches it) and the transitions between them, each with the event that moves it. A field you leave out gets its values as states with no transitions; a field with no values takes the states you give as its values.\n- decisions: only choices that are the user's, each with plain, the question in plain words with the brief's words, and options whose effect says what each changes for the product's users or the teams building on it. Recommended option first, with reason: why it, against the other ones, in a few words the user reads beside it. None is fine.\n- steps: each title starts with a verb; check says how the step is shown to work; serves names the done-when lines of the agreed intent it serves, by number: 1 to the intent's count of lines, at most ${MAX_DONE_LINES}, never a step's number; an intent taken as stated has one line, 1. Every line is served. A step belongs only when someone is on the hook for it. owner: you only for a step that needs the user in person, with inPerson saying why: sign-in (a login or 2FA the browser lacks), payment, signature, judgement (a call only they can make), outside-person (someone outside to hire or ask), hands (a physical act on a device). A command step, even a deploy or a load on a real system, is yours, with each real-system write on a visor_go card; a send, a pull request or a merge is yours too, through the plugin's asks. A step that proves the work is yours. The plugin refuses a user step with no inPerson, a user step that is a command, and one that puts proof on the user. afterLanding: true on a step that can run only once the task landed on main or its pull requests merged (a write to the live database, a check on the running bb); such steps come last, the Built report goes over without them, and the plugin sends you on to them after the landing. Never mark a step waiting on the task's own landing. Such a step of yours gives ends, what ends it: by now, on the command, page, tool or deploy run you run, open or watch as soon as the task landed; by thread, on another bb thread's id; by ticket, on one of this task's own keys; by date, on a day at most a week ahead. A step that waits on the user's next ask, or on an event nobody scheduled, is not a step and is refused: prove it before the report on a real or practice case, or name it in the report's unverified. oneWay: true on each step whose effect a revert does not undo (a payment, a sent message, a dropped column); the user reads its name before they approve. The plugin refuses a plan whose risk.reversible is false with no such step, and a oneWay step when risk.reversible is true. files: the files the step changes, by their path in the repo, a linked repo's starting with its name.\n- renames: each name a user or an agent sees that the work moves or renames (a pane, a tool, a command, a setting), as the repos spell it; empty when it renames none. The plugin searches the task's repos for each name and refuses the plan unless one step, the sweep step, names in files every file it finds; a file that keeps the old name goes in left, by its path or a folder ending in a slash, with why.\n- realSystems: each change the work makes to what a real system holds (a budget app, a bank transfer, a ticket, a deploy, a shared database), outside the repo; empty when it changes none. system names it as the user does, change says what it holds after. step is the plan's step, by number, that proposes the change for the user's Go on a visor_go card; or why says why no step does, and then the plugin adds the change to the Built report's not-done list, which keeps the report from the chief: the user accepts it. The plugin refuses an entry with neither, and a step past the last.\n- risk: whether a revert undoes all of it, what the change reaches, and what the plan rests on that you did not check.\n- notDoing: what a reader could expect and will not get.\n- stakes: approachOpen when the whole approach is undecided; wideReach when a mistake reaches every client, partners or money; named when the ask or the agreed intent names the exact change and you worked out the edit before this plan. With risk.reversible, the repos, the steps and whether the project is a work folder, they set the task's tier: heavy when a revert does not undo it, approachOpen or wideReach; medium when the steps and approach name two repos or more, or the task has a linked repo; else light, or quick, a named change in one repo of the user's own projects with no decision of theirs, which builds at once in this context, runs verification-skeptic alone and follows stages/quick.md.\n- The parts each tier needs: medium and heavy give context and approach, heavy also gives doubts; quick and light may leave all three empty.\n- design: how the work was shaped, on a swarm's split, a plan that adds a container, or one with a verb in four steps or more; otherwise null, and at quick, on an answer and in a swarm's part. A design-pass agent finds the shapes first. shapes: two or three that really differ, the chosen first. tools: the standard tool for each mechanism of our own, the page of its docs you read, and taken or why ours wins. proof: what is tested once on shared code, what end to end, and a run's time.\n- doubts: a heavy plan or a swarm's split. Each claim a doubt-pass agent judged, without your reasoning: whether it holds, and why.\n- revision: once the plan is in force, why this change, in one line. Keep the plan true to the work: when a steer, what you find, or a new done-when line changes it, propose it again with revision. It applies at once, and every step keeps its state by its title, unless the task is heavy, the plan holds a decision the user did not take, or it adds a settings profile or the policy file to a step's files: then it waits for them.\n- split: the plan of a swarm's lead alone, who builds what: each part with what it builds, its repo, the files and folders it owns, and the steps of other parts it needs. Two parts that claim one file are refused, unless one needs the other. The first split waits for approval, at every tier; a later one with the same intent applies at once.\n- On the first plan, and on one proposed again before it is in force, ${LOOK_RULE} A revision of a plan in force takes neither.`,
    presentation: { label: { pending: "Proposing the plan", completed: "Proposed the plan" } },
    parameters: proposedPlanSchema.extend(lookFields),
    async execute({ revision, precedent, against, ...proposed }, { threadId }) {
      // What the plan's own diagrams already say is filled in, so the checks refuse only what is missing.
      const alone = (await readTask(threadId))?.swarm ? null : splitRefusal(null, proposed.split);
      if (alone) return refuse(alone);
      const split = await deps.splitRepos(threadId, proposed.split);
      if (typeof split === "string") return refuse(split);
      const plan = derived({ ...proposed, split: split.split, diagram: null });
      const mechanic = mechanicRefusal(await readTask(threadId));
      if (mechanic) return refuse(mechanic);
      const missing = await missingContext(threadId);
      if (missing) return refuse(missing);
      // What the user reads to approve: the intent, what the plan is for and each decision of theirs, never the code-level parts.
      const shown = [plan.intent, ...(plan.purpose ? [plan.purpose] : []), ...plan.decisions.flatMap((decision) => [decision.plain, decision.question, ...decision.options.flatMap((option) => [option.label, option.effect])])];
      const words = await wordsRefusalFor(threadId, { texts: shown });
      if (words) return refuse(words);
      const held = await readTask(threadId);
      const unfound = sizingRefusal(held);
      if (unfound) return refuse(unfound);
      const swept =
        plan.renames.length > 0
          ? await deps.namesIn(threadId, plan.renames.map((rename) => rename.name)).then(
              (hits) => sweepRefusal(plan, hits, held?.plan?.body.renames.map((rename) => rename.name) ?? []),
              (cause: unknown) => `The files that hold the renamed names were not searched: ${messageOf(cause)}`,
            )
          : null;
      const { tier, refusal: undoubted } = await planTier(threadId, plan);
      // No plan erases what was built: a step that started stays, by its title.
      const started = startedLeft(held?.steps ?? [], plan.steps);
      // Every check runs before any refuses, so a refused plan names all its problems at once.
      const refused = refusalOf([
        ...planProblems(plan, doneLines(held), provenLines(held && { ...held, intent: held.intent ?? plan.intent })),
        swept,
        givesRefusal(held?.part?.gives ?? [], plan.steps.map((step) => step.title)),
        splitRefusal(held?.swarm ?? null, plan.split),
        held?.kind === "answer" && plan.steps.some((step) => step.afterLanding) ? "This is an answer task: it lands nothing, so no step runs after a landing. Leave afterLanding out." : null,
        held?.kind === "answer" ? null : endlessRefusal(plan.steps, { threadId, keys: held?.keys ?? [], held: held?.steps ?? [] }, Date.now()),
        // A step that started is built: only the work ahead can still take another shape.
        designRefusal({ ...plan, steps: plan.steps.filter((step) => !held?.steps.some((each) => each.title === step.title && each.state !== "todo")) }, { threadId, level: tier.level, task: held }),
        undoubted,
        // An answer task builds nothing, so it draws no views of a change.
        held?.kind === "answer" ? null : planViewsRefusal(plan, tier.level),
        // A task the chief flagged quick starts with no brief: once its plan sizes it above quick, it grounds and writes one first.
        held?.tier?.level === "quick" && tier.level !== "quick" && !held.brief
          ? `This task is ${tier.level}, not quick: ${tier.why}. Ground it and write its brief (the run-task skill's stages/ground.md), then propose again.`
          : null,
        // A light plan may be its intent and steps alone; above light, the user reads what it rests on.
        tier.level !== "quick" && tier.level !== "light" && (plan.context.length === 0 || plan.approach.length === 0)
          ? `This task is ${tier.level}: ${tier.why}. Give its context and its approach, then propose again.`
          : null,
        ...started.map((step) => `Step "${step.title}" is ${step.state}: a plan keeps every step that started, by its title.`),
      ]);
      if (refused) return refuse(refused);
      const current = held?.plan ?? null;
      const approved = current?.status === "approved";
      if (approved && !revision) {
        return refuse(`Plan v${current.version} is in force: a change to it is a revision. Give revision, why it changes in one line, and propose again.`);
      }
      const about = [...plan.approach.map((change) => change.text), ...plan.steps.map((step) => step.title), ...plan.decisions.map((decision) => decision.question)];
      const unread = approved ? null : await precedents.refusal(threadId, LookAct.Plan, [{ question: plan.intent, options: about, precedent, against }]);
      if (unread) return refuse(unread);
      // The agreed intent replaces the plan's approval: a plan proceeds at once, unless it holds what is the user's.
      const swarm = held?.swarm ?? null;
      const entersWork = split.work && swarm !== null && !swarm.work;
      const waits = planWaits(current, plan, tier.level, swarm) ?? (entersWork ? "it takes in a repo of a work folder" : null);
      // Kept before the plan is: from here on the chief takes none of the swarm's decisions.
      if (entersWork) await updateTask(threadId, (task) => ({ ...task, swarm: task.swarm && { ...task.swarm, work: true } }));
      if (!waits) {
        const version = (current?.version ?? 0) + 1;
        await updateTask(threadId, (task) => ({
          ...task,
          intent: agreedIntent(task) ?? plan.intent,
          tier,
          // Merged inside the write: a step the user ticked while the plan came in keeps its state.
          steps: mergeSteps(task.steps, plan.steps).steps,
          swarm: withSplit(task, plan),
          plan: {
            kind: "plan",
            version,
            status: "approved",
            by: "plugin",
            tier: tier.level,
            body: plan,
            choices: carriedChoices(current, plan),
            taken: [],
            note: null,
            before: decidedPlan(current),
            revisions: [...(current?.revisions ?? []), ...(approved && revision ? [{ version, why: revision, at: Date.now() }] : [])],
          },
        }));
        if (held?.swarm) void deps.startParts(threadId);
        // A step the revision adds withdraws a report or drafts that waited: the session writes them again once it is done.
        const again = held && writeAgain((await readTask(threadId)) ?? held, held);
        if (approved) return withCard(threadId, [`Plan v${version} applies now: ${revision} The ${buildStageOf(held)} stage shows it, and the steps keep their state. Go on.`, again].filter(Boolean).join(" "));
        const proceeds = `Plan v${version} (${tier.level}) proceeds: nothing in it is the user's to decide, and the ${buildStageOf(held)} stage shows it.`;
        return withCard(
          threadId,
          (await asksBrief(threadId, held, tier)) ? [proceeds, ...BRIEF].join(" ") : `${proceeds} Start the first step that is not done, and mark it doing with visor_step.`,
        );
      }
      const version = approved && revision ? await proposeRevision(threadId, current, plan, tier, revision) : await proposePlan(threadId, plan, tier);
      // A plan that waits again withdraws what waited from a later phase.
      const again = held && writeAgain((await readTask(threadId)) ?? held, held);
      // A plan that changes a settings file is the user's alone: the chief brings it under Automatic too.
      const decider = planIsUsers(plan, approved ? current.body : null) ? undefined : USER_OR_CHIEF;
      return withCard(threadId, [waiting(`Plan (${tier.level}: ${waits})`, buildStageOf(held), version, decider), again].filter(Boolean).join(" "));
    },
  });

  const handlers = {
    plan_decide: async ({ threadId, version, decision, choices, note }: RpcInput<"plan_decide">) => {
      const task = await requireTask(threadId);
      const plan = decidable(task, "plan", version, decision, note);
      const started = startedLeft(task.steps, plan.body.steps);
      if (decision === "approve" && started.length > 0) {
        throw new Error(`Plan v${version} leaves out step "${started[0]?.title}", which is ${started[0]?.state}: send it back.`);
      }
      // An approval is the user's choice on each decision: one left out is asked for, never taken as the first option.
      const unmade = plan.body.decisions[choices.length];
      if (decision === "approve" && unmade) throw new Error(`Plan v${version} is approved with a choice for each of its decisions, and one has none: "${unmade.question}". Give choices, an option's index for each decision, in order.`);
      const taken = plan.body.decisions.map((each, index) => {
        const option = each.options[choices[index] ?? 0];
        if (!option) throw new Error(`Decision ${index + 1} has no option ${choices[index]}`);
        return `${index + 1}. ${each.question} -> ${option.label}`;
      });
      const brief = decision === "approve" && (await asksBrief(threadId, task));
      const written = await updateTask(threadId, (latest) => ({
        ...latest,
        // An approved plan keeps what the steps of the same title already did: their state and their proof.
        steps: decision === "approve" ? mergeSteps(latest.steps, plan.body.steps).steps : latest.steps,
        swarm: decision === "approve" ? withSplit(latest, plan.body) : latest.swarm,
        plan: {
          ...plan,
          status: decision === "approve" ? "approved" : "sent-back",
          by: deciderOf(said),
          choices: plan.body.decisions.map((_, index) => choices[index] ?? 0),
          note,
        },
      }));
      await remember(threadId, task, [
        {
          item: itemKey("plan", version),
          kind: "plan",
          question: `Plan v${version}: ${plan.body.intent}`,
          choice: decision === "approve" ? PLAN_APPROVED : "Sent back",
          recommended: decision === "approve",
          note,
          reversible: plan.body.risk.reversible,
        },
        // A choice inside a plan counts only once the plan it belongs to is approved.
        ...(decision === "approve"
          ? plan.body.decisions.map((each, index) => ({
              kind: "plan-choice" as const,
              question: each.question,
              options: each.options.map((option) => option.label),
              choice: each.options[choices[index] ?? 0]?.label ?? "",
              recommended: (choices[index] ?? 0) === 0,
              reversible: plan.body.risk.reversible,
            }))
          : []),
      ]);
      if (decision === "approve" && written.swarm) void deps.startParts(threadId);
      const unmirrored = decision === "approve" ? await mirrorSteps(threadId) : null;
      await tell(
        threadId,
        decision === "approve"
          ? [
              `Plan v${version} is approved.`,
              ...(taken.length > 0 ? ["My decisions:", ...taken] : []),
              ...(written.swarm ? [PARTS_START] : []),
              ...(brief ? BRIEF : written.swarm ? [] : ["The steps are recorded. Start with the first step that is not done, and keep each step's state current with visor_step."]),
              ...(unmirrored ? [unmirrored] : []),
            ]
          : [
              `Plan v${version} is sent back.`,
              `Change: ${note ?? "see the conversation"}`,
              "Revise it and propose it again with visor_propose_plan.",
              ...[writeAgain(written, task)].filter((line) => line !== null),
            ],
      );
      return written;
    },
  };

  const commands: Command[] = [
    {
      name: "design",
      usage: [["bb visor design <thread-id>", "Print a task's goal and facts with no method, for the design-pass agent"]],
      help: { summary: "Print a task's goal and facts with no method, for the design-pass agent", usage: "bb visor design <thread-id>" },
      reads: true,
      thread: true,
      async run([threadId]) {
        const task = await readTask(threadId!);
        if (!task?.brief || !task.grounding) return { exitCode: 1, stderr: "This task has no grounding and no brief yet: record both first, then spawn the design-pass agent." };
        const { repos } = await deps.reposOf(threadId!, task);
        return { exitCode: 0, stdout: designBrief(task.brief, task.grounding, task.keys, repos) };
      },
    },
    {
      name: "plan",
      usage: [["bb visor plan <thread-id> <json>", "Propose a plan (for testing)"]],
      help: { summary: "Propose a plan (for testing)", usage: "bb visor plan <thread-id> <json>" },
      reads: false,
      thread: true,
      async run([threadId, json]) {
        const parsed = proposedPlanSchema.safeParse(parseJson(json));
        if (!parsed.success) return { exitCode: 1, stderr: parsed.error.message };
        const { tier, refusal } = await planTier(threadId!, parsed.data);
        if (refusal) return { exitCode: 1, stderr: refusal };
        return { exitCode: 0, stdout: `Proposed v${await proposePlan(threadId!, { ...parsed.data, diagram: null }, tier)}, ${tier.level}.` };
      },
    },
  ];

  return { handlers, commands };
}
