// The chief's visor_chief_start: a task the user asked for, or a fault in the setup under Automatic.
import { basename } from "node:path";
import { z } from "zod";
import { BB_APP, count, type First, GOAL_FIT, HoldHow, isNormalFolder, SHOW_KEEP_DAYS, KIND_NAME, line, showBrief, shownApp, SLACK_KEY, SLACK_KEY_RULE, taskKindSchema, waitUntilSchema, type ShowResult, type Tier } from "../../../model/index.js";
import { messageOf, refuse } from "../../../kernel/index.js";
import { automaticOf } from "../state.js";
import { anyAsync, GOAL_DESCRIPTION, goalNamedSchema, NOT_SAID, PRESS_DESCRIPTION, PRESS_OR_QUOTE, pressLine, pressSchema, quoteSchema, type ChiefToolKit, type Press } from "./kit.js";
import { frozenRefusal } from "../../settings/index.js";
import { freshWorktree } from "../../sessions/index.js";
import { readWaitEnd, waitOfStep } from "../../../read/waits.js";
import { pullsToReview } from "../../../read/review.js";
import { SUMMARY_RULE, summaryProblem } from "../../../read/asked.js";
import { createNameCheck, NAME_RULE } from "../../tasks/index.js";
import { ROUND_ONE } from "../../../read/interview.js";
import { LOOK_RULE, LookAct, lookFields } from "../../decisions/index.js";
import { leadBrief } from "../../../read/split.js";
import { taskRef } from "../../../read/lines.js";

/** The tier a swarm starts at: its split is read before a part starts, so its plan is never a light one's. */
const SWARM_TIER: Tier = { level: "medium", why: "several sessions build it at once" };

const SAVED_WHY = "The user saved it for later.";

const sameFolder = (one: string, other: string) => one.replace(/\/+$/, "") === other.replace(/\/+$/, "");

const STARTS_NOTHING =
  /^(?:(?:no|nah|not|none|nothing|never|later|wait|hold|skip)\s*(?:$|[.,:;!(])|don['’]?t\b|do (?:not|nothing)\b|no thanks\b|not (?:now|yet|this|today)\b|wait (?:for|until)\b|hold (?:off|on)\b|skip (?:it|this|both)\b|leave it\b)/i;
/** A choice that puts work off, and does not turn it down: it saves a task for later. */
const PUTS_OFF = /\b(?:later|not (?:now|yet|this week|today)|wait|hold (?:off|on))\b/i;
const NAMES_SWARM = /\bswarm/i;
const NO_SWARM = /\b(?:no|not|without|never)\b(?:\s+[\w-]+){0,2}\s+swarm|\b(?:one|1|a single|the same) (?:session|task|thread)\b/i;

/** Words alone, each between spaces, so a choice is found in an ask whatever its case, punctuation and line breaks. */
const wordsOf = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** Whether a press asks for a swarm: its choice turns none down and names one, or its question does and no other option of it does. */
const asksSwarm = ({ question, choice, options }: Press): boolean =>
  !NO_SWARM.test(choice) && (NAMES_SWARM.test(choice) || (NAMES_SWARM.test(question) && !options.some((each) => NAMES_SWARM.test(each))));

const noSwarmAsked = ({ id }: Press) => `The user's press (${id}) asks for no swarm: start it with swarm false, or give their words that ask for one as quote.`;

/** Why a press of the user's does not cover the start, or null when it does. */
function uncovered(press: Press, ask: string, swarm: boolean, later: boolean): string | null {
  if (later && !PUTS_OFF.test(press.choice)) return `The user chose "${press.choice}": that puts no work off. Start it without later if it asks for the work, or give their words that put it off as quote.`;
  if (later) return swarm && !asksSwarm(press) ? noSwarmAsked(press) : null;
  if (STARTS_NOTHING.test(press.choice)) return `The user chose "${press.choice}": that starts no work.`;
  if (!wordsOf(ask).includes(wordsOf(press.choice))) return `The ask does not hold what the user chose, "${press.choice}": a press covers that choice alone. Put its words in the ask, or give the user's words for other work as quote.`;
  return swarm && !asksSwarm(press) ? noSwarmAsked(press) : null;
}

/** The whole ask of a task saved for later: its session reads it long after, so it holds the user's words and what they put first. */
function savedAsk(ask: string, quote: string | null, first: string | null): string {
  const lacks = (text: string) => !wordsOf(ask).includes(wordsOf(text));
  return [
    ask,
    ...(quote && lacks(quote) ? [`The user's own words, when they saved it for later: "${quote}"`] : []),
    ...(first && lacks(first) ? [`It was saved to wait first for this: ${first}`] : []),
  ].join("\n\n");
}

export function registerStart(kit: ChiefToolKit): void {
  const { deps, isOpenTask, notChief, saidByUser, pressedByUser, readGoal } = kit;

  /**
   * The open task the chief started in the project on no word of the user's, or null: one runs per project at a time.
   * A thread bb cannot read throws, so the start is refused rather than let through.
   */
  async function selfStarted(projectId: string, chiefId: string): Promise<string | null> {
    for (const id of await deps.openThreads()) {
      const thread = await kit.deps.bb.sdk.threads.get({ threadId: id });
      if (thread.archivedAt || thread.parentThreadId !== chiefId || thread.projectId !== projectId) continue;
      const task = await deps.readTask(id);
      if (task?.asked && task.asked.quote === null) return id;
    }
    return null;
  }

  /** The open task of the chief's that stopped short of the ask these words or this press made, or null: what it left is the user's to start. */
  async function stoppedShortOn(word: string, chiefId: string): Promise<string | null> {
    for (const id of await deps.openThreads()) {
      const task = await deps.readTask(id);
      if (!task?.finished?.left.length || task.asked?.quote !== word) continue;
      const thread = await kit.deps.bb.sdk.threads.get({ threadId: id });
      if (!thread.archivedAt && thread.parentThreadId === chiefId) return id;
    }
    return null;
  }
  /** What a saved task waits for first, or why the thread it names cannot be waited on. */
  async function firstOf(text: string, on: string | null): Promise<First | string> {
    if (!on) return { text, on: null, onName: null, metAt: null };
    const thread = await bb.sdk.threads.get({ threadId: on }).catch(() => null);
    if (!thread || thread.archivedAt || !(await deps.readTask(on))) return `${on} holds no open task: later.on names the open task whose landing the saved one waits for. Leave on out when no open task makes it true.`;
    const target = await deps.waitTarget(on);
    const ended = readWaitEnd(waitOfStep(target), target);
    if (ended) return `${on} ${ended} already, so nothing holds the work back: ask the user whether it starts now, or save it with later {} on their word.`;
    return { text, on, onName: thread.title ?? null, metAt: null };
  }

  /** Why an ask that orders a peer review starts no task, or null when it orders none that the Reviews page takes. */
  async function peerReviewRefusal(ask: string, projectId: string): Promise<string | null> {
    for (const pull of pullsToReview(ask)) {
      let taken: boolean;
      try {
        taken = await deps.takesReview(pull, projectId);
      } catch (cause) {
        return `This ask orders a review of the pull request ${pull}, and whether it is a colleague's cannot be read: ${messageOf(cause)}. Name it by its GitHub link, or start once it reads.`;
      }
      if (taken) return `The review of a colleague's pull request is no task: call visor_chief_review with ${pull}, once for each pull request the user named. It runs the plugin's own review on their Reviews page, where their press posts it. An ask about something else of the pull request (its QA, its comments, whether it can ship) says that first, not an order to review it.`;
    }
    return null;
  }
  const { bb } = deps;
  const nameRefusal = createNameCheck();

  /** Make a new repo and its bb project; the refusal's reason when the folder cannot take one. */
  async function makeRepo({ path, github }: { path: string; github: boolean }): Promise<{ projectId: string; hostId: string } | string> {
    const name = basename(path);
    let origin: string | null = null;
    if (github) {
      const login = await deps.loginFor(path);
      if (!login) return `No GitHub login is set for ${path} (the ghLogins setting): set one, or start with github false.`;
      origin = `https://${login}@github.com/${login}/${name}.git`;
    }
    let hostId: string;
    try {
      ({ hostId } = await deps.createRepo({ path, origin }));
    } catch (cause) {
      return messageOf(cause);
    }
    // A pull request has nowhere to go with no GitHub: the repo lands on main, whatever the folder that holds it does.
    if (!github) {
      try {
        await deps.landOnMain(path);
      } catch (cause) {
        return `The repo at ${path} is made, but its landing is not set: ${messageOf(cause)}. Tell the user to name landing "main" for it in the visor plugin's projects setting, then add it to bb as a project and start the task there.`;
      }
    }
    const project = await bb.sdk.projects.create({ name, source: { type: "local_path", hostId, path } });
    return { projectId: project.id, hostId };
  }
  const KIND_NEEDED =
    "Name the task's kind, judged from the ask: mechanic when the ask names every act, writes no file outside the task's storage and visor_chief_act refused it (a one-way act, a value to judge, words to draft), answer when it writes no file outside the task's storage and something must be found (QA, research, a question, a draft, a discussion), change when it creates, copies or rewrites files, in a repo or a new one (newRepo). If your visor_chief_start shows no kind parameter, pass it anyway; if it is still refused, tell the user your session must restart.";
  const SUMMARY_NEEDED = `Say what the task does in summary, for the user. ${SUMMARY_RULE} If your visor_chief_start shows no summary parameter, pass it anyway; if it is still refused, tell the user your session must restart.`;
  const startSchema = z.object({
    project: z.string().trim().min(1).optional(),
    title: line.describe(`The task's title from its start, until its session names the task: ${NAME_RULE}`),
    /** What goes after /run-task: the ticket key and the ask. */
    ask: z.string().trim().min(3),
    summary: z
      .string({ error: SUMMARY_NEEDED })
      .trim()
      .min(1, SUMMARY_NEEDED)
      .superRefine((text, ctx) => {
        const problem = summaryProblem(text);
        if (problem) ctx.addIssue({ code: "custom", message: problem });
      })
      .describe(`What the task does, for the user: it heads the task's page from its start until an intent is in force. ${SUMMARY_RULE} Write in English, whatever language they spoke, in the active voice and with no idiom, and name what changes for them. No task id, no ticket key alone and no file path.`),
    // No default: a call that names no kind, such as one from a chief whose tool list predates it, is refused, never started as a change.
    kind: z.enum(taskKindSchema.options, { error: KIND_NEEDED }),
    quote: quoteSchema.nullable().default(null),
    press: pressSchema.nullable().default(null),
    goal: goalNamedSchema,
    otherCause: line.nullable().default(null),
    quick: z.boolean().default(false),
    unblocks: z.array(z.string().regex(/^thr_[a-z0-9]+$/, "A bb thread id reads like thr_abc123.")).default([]),
    slack: z.array(z.string().regex(SLACK_KEY, SLACK_KEY_RULE)).default([]).refine((keys) => new Set(keys).size === keys.length, "slack names each message once."),
    model: z.string().trim().min(1).optional(),
    reasoningLevel: z.string().trim().min(1).optional(),
    show: z.string().regex(/^\d+$/, "A show's id is its number, as its detail names it.").optional(),
    newRepo: z
      .object({ path: z.string().trim().refine(isNormalFolder, "newRepo.path is an absolute folder, with no . or .. and no trailing slash."), github: z.boolean().default(false) })
      .strict()
      .optional(),
    swarm: z.boolean().default(false),
    later: z
      .object({ first: line.nullable().default(null), on: z.string().regex(/^thr_[a-z0-9]+$/, "A bb thread id reads like thr_abc123.").nullable().default(null) })
      .strict()
      .refine(({ first, on }) => first !== null || on === null, "later.on needs first: say in one line what the task waits for.")
      .nullable()
      .default(null),
    brainstorm: z.boolean().default(false),
    ...lookFields,
  });
  bb.agents.registerTool({
    name: "visor_chief_start",
    description:
      "Start a task the user asked for: a new thread in the bb project, running /run-task with their ask. title, a few words that say what the task does, titles the thread from its start, until its session names the task: one too wide for the sidebar is refused. The ask is the session's only brief from you, and it has no length limit: put into it every fact, path, decision and constraint you hold on the work, with its evidence and the user's words, so the session never finds again what you know. Write it as the goal and what will prove it, never as a method: a session builds the method it is given, brute force included. A method the user said goes in as their quoted words, and one of your own is named as an idea to weigh. Before a large task, ask what its cases share and what would make most of it go away, and put that question in the ask. Name a ticket by its key and do not restate it: the session gets the plugin's whole read of it, comments and attachments included, and visor_chief_tasks with full true gives you the same read. kind, judged from the ask before the task starts; only an answer task changes kind after, to change, on the user's word (visor_switch): mechanic when the ask names every act, writes no file outside the task's storage and visor_chief_act refused it (a one-way act, a value to judge, words to draft, a reply to someone, or a field write on the ask's own tickets, such as story points, a label or a due date, whose value the session works out and proposes on its Go card, where the user's press is their word on it), which runs at once with no intent, plan or steps, asks through Go and question cards, and closes itself on its report, unless the report leaves part of the ask undone, which brings it to you; anything else is answer or change: an ask that leaves a question open (what to do, on which tickets), or must find something first, is never mechanic. answer when it writes no file outside the task's storage (QA, research, a question, a draft, a discussion), change when it creates, copies or rewrites files, which it does on a fresh worktree. An ask that makes a new repo is change with newRepo, never mechanic. An answer or mechanic task in a git project runs on a fresh worktree of origin's default branch too, so it shows no pull request but its own and reads current code; in a folder with no git it runs in that folder, where a change task is refused, as it could write no file: the refusal names the projects inside the folder. A project whose folder does not exist takes no task. quick: true on a change task whose ask names the exact change in the user's own projects (such as an ask to make the ticket key in the thread list plain text), never in a work folder: it starts at the quick tier, with no grounding, brief or plan stage, and builds at once; when the change proves larger, it rises to light. quote is the user's own words asking for it, exactly as they wrote them, to you or to a session that passed them on to you. " +
      PRESS_DESCRIPTION +
      " The ask of a press holds the words of the choice, and newRepo takes a quote alone. quote and press are both null only for a fault you found in the setup, while the user's Automatic switch is On, in a project that holds visor, and no other task you started there on your own is open: the ask names the fault and what shows it. You never start work nobody asked for. A review of a colleague's pull request is no task, and is refused: visor_chief_review runs it. " +
      GOAL_DESCRIPTION +
      " A limit fit on a goal whose limit an open task owns is refused: steer that owner task with visor_chief_tell to take the new scope in, and hold the overlap with visor_chief_hold (archiving it still waits on the user's word); otherCause says why this fault has another cause, when it has one. A limit fit on a limit no open task owns makes the new task its owner." +
      " unblocks lists the thread ids of the open tasks stuck on the fault the new task fixes: the plugin ties each a wait on the new one (until it lands, or closes for a task that does not land), so the fix reads urgent in the order while the wait holds and each stuck session is told when it ends. A stopped landing among them waits off the user's On you, and the plugin lands it again once the wait ends. A fault no open task is stuck on gives none." +
      " show, the id of a show the user sent you (its detail names it): its words, its frames, the pointer on each with what lay under it and its zoom, and its video join the ask, so the session reads the show itself. Start its task at once. Read the zoom of each frame a word or a click pointed at, the screen around the pointer at twice its size with the pointer ringed in red; read the whole frame only when a zoom leaves the target unclear. Judge from the zooms and the windows what they point at and in which project: bb's window is named by its open thread and tab. The ask names the target as you read it and what they want of it, with their words as quote. Never read code or look for the cause first: the show goes into the ask whole, and the session finds the cause. With a show whose pointing frames all lie over bb, project may be left out: the task starts in the project that holds the setup." +
      " newRepo, on an ask for a new repo, in place of project: path, an absolute folder that does not exist or is empty, outside any repo; github: true only when the ask names a GitHub repo. The plugin makes the folder a repo, main with one empty commit (with github, origin https://<login>@github.com/<login>/<folder name>.git, the login from the folder's ghLogins), adds it to bb as a project, and starts the change task on a worktree of it. Without github, the repo gets its own projects entry that lands on main. It creates nothing on GitHub: the task asks the user's Go for that." +
      " swarm, true when the user asks for a swarm, says yes to the one you propose for a large piece of work, or presses an option of a card that names one: the task's session leads it, and starts the sessions that build its parts. Its plan holds the split, who builds what. Start one task for the whole of it, and never a task for each part." +
      " brainstorm, true when the user asks to see what is possible, or has an idea with no clear picture yet (show me what could be possible, give me a few ideas, help me see it, I do not know what I want): the session shows rounds of drawn possibilities, and the intent is written from the user's reactions. False when they say what they want, however short: the interview asks what is unclear. In doubt, false: the session can still turn to a brainstorm when they ask it to. Give kind change when the idea is to be built, else answer. The user alone reacts to a round and agrees what it found." +
      " slack, the keys (channel:ts) of the Slack messages the task answers, each one the plugin brought you, routed to no task or not yet: the plugin routes each to the new task as visor_chief_slack_route does, so its replies reach the task and its session drafts its answer into that thread." +
      " later, when the user puts the work off in the same words that give it (an idea for later, a piece of work for after another): saves it as a task under their For later at once, in this one call, never a start and then a hold, and never a note of yours. It runs no turn, makes no worktree, and takes or makes no ticket or card. Only their word starts it, on current code then, so its ask holds all you know now. Give {} alone, or first, one line on what it waits for first, when they name that, with on, the thread of the task that makes it true: the plugin tells you once that task lands or closes. With no on, compare it with heard. Either way tell the user once that it happened, and never start it. Not with newRepo, unblocks or slack." +
      ` Without later, ${LOOK_RULE} When the work goes against a decision of the user's, tell them in one line.` +
      " model and reasoningLevel, only when the user named them for this task (claude-opus-5-6, xhigh): the task starts on them, and a pick the user makes later in bb wins over them. Never run bb thread update --model or --reasoning-level on a task: bb keeps that value and puts it back on every turn you or the plugin send, over the effort the user picks in bb. For a task that already runs, tell the user to pick it in bb.",
    presentation: { label: { pending: "Starting a task", completed: "Started a task" } },
    parameters: startSchema,
    execute: (input, { threadId }) => start(input, threadId),
  });

  async function start({ project, title, ask: asked, summary, kind, quote, press, goal, otherCause, quick, unblocks, slack, model, reasoningLevel, show, newRepo, swarm, later, brainstorm, precedent, against }: z.output<typeof startSchema>, threadId: string) {
    const denied = notChief(threadId);
    if (denied) return denied;
    if (quote && press) return refuse(PRESS_OR_QUOTE);
    if (quote && !(await saidByUser(quote))) return refuse(NOT_SAID);
    const pressed = press ? await pressedByUser(press) : null;
    if (typeof pressed === "string") return refuse(pressed);
    const beyond = pressed ? uncovered(pressed, asked, swarm, later !== null) : null;
    if (beyond) return refuse(beyond);
    // The user's word the start rests on, or null when the chief starts it on its own.
    const word = pressed ? pressLine(pressed) : quote;
    if (later && !word) return refuse("Only the user saves work for later: give their words that put it off as quote, or their press as press.");
    if (later && newRepo) return refuse("later saves no new repo: making it is an act of now. Leave newRepo out and put the repo in the ask, or start it without later.");
    if (later && unblocks.length > 0) return refuse("later saves no fix that open tasks are stuck on: they would wait on it with no end. Start it now, or leave unblocks out.");
    if (later && slack.length > 0) return refuse("later routes no Slack message: its session does not run to answer. Put the message in the ask, and leave slack out.");
    const unfit = nameRefusal(title);
    if (unfit) return refuse(unfit);
    let shown: ShowResult | null = null;
    if (show) {
      try {
        shown = await deps.sentShow(threadId, show);
      } catch (error) {
        return refuse(`Cannot read show ${show}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const ask = [later ? savedAsk(asked, quote, later.first) : asked, ...(pressed ? [`${pressLine(pressed)} ${later ? "That press saved this task for later, and the user has taken it up since." : "Their press asks for that choice alone."}`] : []), ...(shown ? [showBrief(shown)] : [])].join("\n\n");
    const projects = await bb.sdk.projects.list();
    const holdsTheSetup = (each: (typeof projects)[number]) =>
      anyAsync(each.sources, (source) => ("path" in source ? deps.holdsSetup({ hostId: source.hostId, path: source.path }) : Promise.resolve(false)));
    const listed = `The projects are: ${projects.map((each) => each.name).join(", ")}.`;
    let found: (typeof projects)[number] | undefined;
    if (newRepo) {
      if (kind !== "change") return refuse(`newRepo starts only a change task: ${KIND_NAME[kind]} writes no repo.`);
      if (project) return refuse("newRepo makes its own bb project: leave project out.");
      if (!quote) return refuse("newRepo starts only on the user's quoted ask.");
      const taken = projects.find((each) => each.sources.some((source) => "path" in source && sameFolder(source.path, newRepo.path)));
      if (taken) return refuse(`The bb project ${taken.name} is at ${newRepo.path} already: start the task there with project, and no newRepo.`);
    } else if (project) {
      found = projects.find((each) => each.name.toLowerCase() === project.toLowerCase());
      if (!found) return refuse(`No bb project named ${project}. ${listed}`);
    } else {
      if (!shown || shownApp(shown) !== BB_APP) return refuse(`Name the project: only a show whose pointing frames all lie over bb starts in the setup on its own. ${listed}`);
      for (const each of projects) {
        if (await holdsTheSetup(each)) {
          found = each;
          break;
        }
      }
      if (!found) return refuse(`No bb project holds the setup (bb-plugin-visor/ in its folder): name the project. ${listed}`);
    }
    if (swarm && kind !== "change") return refuse(`swarm starts only a change task: ${KIND_NAME[kind]} builds nothing.`);
    if (swarm && !word) return refuse("A swarm never starts on its own: give the user's words that ask for it, or that say yes to it, as quote, or their press on a card that names it as press.");
    if (swarm && quick) return refuse("A swarm is no quick change: start it with quick false.");
    if (brainstorm && kind === "mechanic") return refuse(`brainstorm starts a change or an answer task: ${KIND_NAME[kind]} finds no intent.`);
    if (brainstorm && (swarm || quick)) return refuse(`A brainstorm finds what the user wants first, so nothing is split or named yet: start it with ${swarm ? "swarm" : "quick"} false.`);
    if (brainstorm && !word) return refuse("A brainstorm starts only on the user's words or their press: what is possible is shown to someone who asked to see it.");
    if (quick && kind !== "change") return refuse(`quick flags only a change task: ${KIND_NAME[kind]} has no tier.`);
    for (const stuck of unblocks) {
      if (!(await isOpenTask(stuck))) return refuse(`${stuck} holds no open task: unblocks names the open tasks stuck on the fault.`);
    }
    for (const message of slack) {
      const refused = await deps.slackUnroutable(message);
      if (refused) return refuse(refused);
    }
    const folders = newRepo ? [newRepo.path] : (found?.sources ?? []).flatMap((source) => ("path" in source ? [source.path] : []));
    for (const path of folders) {
      const named = await deps.projectAt(path);
      if (named?.frozen) return refuse(frozenRefusal(path, named.frozen));
      // Every decision in a work folder is the user's: its tasks keep their whole flow.
      if (quick && named?.work) return refuse(`${path} is a work folder: start the task with quick false.`);
    }
    // A change task that builds on a pull request reviews nothing for a colleague.
    const peerReview = found && kind !== "change" ? await peerReviewRefusal(asked, found.id) : null;
    if (peerReview) return refuse(peerReview);
    if (!word && found) {
      if (!(await automaticOf(bb))) {
        return refuse("The user's Automatic switch is Off: start a task only on their quoted ask or their press. Ask them with visor_chief_ask whether to start it.");
      }
      if (!(await holdsTheSetup(found))) return refuse(`${found.name} is not the setup (no bb-plugin-visor/ in its folder): start a task there only on the user's quoted ask or their press.`);
      let open: string | null;
      try {
        open = await selfStarted(found.id, threadId);
      } catch (cause) {
        return refuse(`Cannot read whether a task you started on your own is open in ${found.name} (${messageOf(cause)}): start nothing until bb answers.`);
      }
      if (open) {
        return refuse(
          `You started ${taskRef(open)} in ${found.name} on no word of the user's, and it is still open: steer it with visor_chief_tell, or bring the fault to the user. One task you start on your own runs per project at a time.`,
        );
      }
    }
    if (word) {
      let short: string | null;
      try {
        short = await stoppedShortOn(word, threadId);
      } catch (cause) {
        return refuse(`Cannot read the tasks this word of the user's started (${messageOf(cause)}): start nothing until bb answers.`);
      }
      if (short) {
        return refuse(`${taskRef(short)} stopped short of the ask this word of the user's made: bring what it left to the user with visor_chief_bring. What to start for the rest is theirs.`);
      }
    }
    const first = later?.first ? await firstOf(later.first, later.on) : null;
    if (typeof first === "string") return refuse(first);
    // A saved task's worktree is cut when the user takes it up, which checks this then (domains/sessions/saved.ts).
    const stale = found && !later ? await deps.staleSetup(found.id) : null;
    if (stale) return refuse(stale);
    const served = await readGoal(goal);
    if (typeof served === "string") return refuse(served);
    const target = served.projectId ? await deps.goals.find(served.projectId) : null;
    let owner: string | null = null;
    // A saved task owns no limit: nothing works on it until the user takes it up.
    const takesLimit = served.fit === GOAL_FIT.limit && !later;
    if (takesLimit) {
      if (!target?.limit) return refuse("That goal names no limit yet: name it with visor_chief_goal first, as a limit fit removes it.");
      owner = target.owner && (await isOpenTask(target.owner)) ? target.owner : null;
      if (owner && !otherCause) {
        return refuse(
          `Task ${owner} owns this limit (${target.limit}). Steer it with visor_chief_tell to take this in, and hold the overlap with visor_chief_hold. Give otherCause only when this fault has another cause, and say which.`,
        );
      }
    }
    const where = found ? await deps.whereTaskRuns({ project: found, projects, kind }) : null;
    if (typeof where === "string") return refuse(where);
    // A press the start rests on is the decision that matters most to it.
    const rests = precedent ?? pressed?.id ?? null;
    const unread = later ? null : await deps.precedents.refusal(threadId, LookAct.Start, [{ question: title, options: [summary, quote ?? ""], precedent: rests, against }], null);
    if (unread) return refuse(unread);
    // A change task has no tier yet, and starts light, unless the chief flagged it quick.
    const tier = swarm ? SWARM_TIER : quick ? { level: "quick" as const, why: "the chief flagged the ask as a quick change" } : null;
    const made = newRepo ? await makeRepo(newRepo) : null;
    if (typeof made === "string") return refuse(made);
    const projectId = made?.projectId ?? found?.id;
    if (!projectId || !(made || where)) return refuse(`No bb project to start the task in. ${listed}`);
    const environment = made ? freshWorktree(made.hostId) : where!;
    const childId = await deps.startTask({
      projectId,
      kind,
      tier,
      environment,
      title,
      ask: swarm ? `${ask}\n\n${leadBrief()}` : brainstorm ? `${ask}\n\n${ROUND_ONE}` : ask,
      lead: swarm,
      asked: { quote: word, ask: asked, summary, first, brainstorm },
      ...(later ? { saved: { how: HoldHow.deferred, by: "chief" as const, why: SAVED_WHY, at: Date.now(), resumes: "user" as const, quote, saved: true } } : {}),
      named: { ...(model ? { model } : {}), ...(reasoningLevel ? { reasoningLevel } : {}) },
    });
    // The task exists by now, so a failed record never fails the start: a second start would make a second task.
    const unrecorded = show
      ? await deps.showStarted(threadId, show, childId).then(
          () => "",
          (cause: unknown) => {
            bb.log.warn(`show ${show} not recorded as starting ${childId}: ${String(cause)}`);
            return ` Show ${show} is not recorded as starting it (${cause instanceof Error ? cause.message : String(cause)}): its files go ${SHOW_KEEP_DAYS} days after it was recorded, or are gone already.`;
          },
        )
      : "";
    // The task exists by now: a message that cannot be routed is said, never a failed start.
    const unrouted: string[] = [];
    for (const message of slack) {
      await deps.routeSlack(message, childId).catch((cause: unknown) => unrouted.push(` Slack message ${message} is not routed to it (${messageOf(cause)}): route it with visor_chief_slack_route.`));
    }
    await deps.ranks.setFits({ [childId]: { serves: served.projectId, fit: later && served.fit === GOAL_FIT.limit ? GOAL_FIT.goal : served.fit } });
    // The stuck task waits on its fix as visor_wait ties a wait: the order makes the fix urgent while it holds.
    // The new task has no key yet: its visor_begin names this wait again.
    const wait = { on: childId, onName: title, until: kind === "change" ? waitUntilSchema.enum.lands : waitUntilSchema.enum.closes, step: null, holds: null, reason: "go on once the fix of the fault it hit is in", since: Date.now() };
    for (const stuck of unblocks) await deps.updateTask(stuck, (held) => ({ ...held, waits: [...held.waits, wait] }));
    if (takesLimit && !owner && served.projectId && target) await deps.goals.save(served.projectId, { ...target, owner: childId });
    const tied = unblocks.length > 0 ? ` ${unblocks.join(", ")} ${unblocks.length === 1 ? "waits" : "wait"} on it, and ${unblocks.length === 1 ? "is" : "are"} told when the wait ends.` : "";
    const routed = slack.length > unrouted.length ? ` It holds ${count(slack.length - unrouted.length, "Slack message")} it answers, and their threads' replies reach it.` : "";
    if (later) {
      const told = first?.on ? ` The plugin tells you once ${taskRef(first.on)} lands or closes.` : first ? " Compare what it waits for with heard, and tell the user once when it happened." : "";
      return `Saved ${KIND_NAME[kind]} for later on thread ${childId}: it stands under the user's For later, nothing runs, and only their word starts it.${told} Give the user its line ${taskRef(childId)}.${unrecorded}`;
    }
    return `Started ${KIND_NAME[kind]}${swarm ? " that leads a swarm" : quick ? " at the quick tier" : ""} on thread ${childId}${word ? "" : " to fix a fault in the setup, under the user's Automatic switch"}.${tied}${routed} You are woken when it needs you.${unrecorded}${unrouted.join("")}`;
  }
}
