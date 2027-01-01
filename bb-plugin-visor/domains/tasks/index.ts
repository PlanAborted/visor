// The tasks domain: each thread's task, the index of every task, the tools a session reads and moves its task
// with, closing a task, what notifies the user of a task (notify.ts), and the bb visor commands that read and
// set a task by hand.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { HoldHow, KIND_NAME, line, NO_WAIT, ticketWaitSchema, waitUntilSchema, rpcContract, NEEDS_MAX, restSchema, stepStateSchema, taskKindSchema, taskSchema, threadWaits, timeOf, UNTIL_TIME, type ChiefState, type Left, type Step, type StepState, type Task, type TaskKind, type Wait, type DecisionRecord, itemKey } from "../../model/index.js";
import { askWords, channelsOn, messageOf, parseJson, quoted, refuse, setChannels, typedAfterAsk, typedSince, userSaid, type Command, type Kernel, type Notice } from "../../kernel/index.js";
import { brainstorms } from "../../read/brainstorm.js";
import { editRefusal, frontierOf, nextOf, ROUND_ONE } from "../../read/interview.js";
import { picksOf } from "../../read/sheets.js";
import { afterLandingLeft, hasLanded, inATurn, isWorking, moveOf, OLD_TASK_COMMANDS, progressOf, sentKeyOf, TASK_COMMAND, WHO_MAX } from "../../read/move.js";
import type { SessionKind } from "../sessions/index.js";
import type { Context } from "../context/index.js";
import { frozenRefusal, type Settings } from "../settings/index.js";
import { createNameCheck, NAME_RULE } from "./name.js";
import { createNotifier, type NotifierDeps } from "./notify.js";
import { isTheirs, momentOf, noMoment, restRefusal, stepRefusal, timeWaitRefusal, waitRefusal } from "./rules.js";
import { REOPENED, reopenRefusal, reopened } from "./reopen.js";
import { SwitchRefused, switched, switchedText, switchRefusal } from "./switch.js";
import { createStore } from "./store.js";
import { readWaitEnd, stepWaits, TIME_WAIT, unheldLine, unlinkedLine, untilText, waitedOn, waitOfStep, type WaitTarget } from "../../read/waits.js";
import { MECHANIC_RUNS, mechanicRefusal } from "../../read/mechanic.js";
import { writeAgain } from "../../read/withdraw.js";
import { isAutomationRun } from "../../read/sidebar.js";
import { PLAIN_RULE } from "../../read/plain.js";
import { STORY_RULE } from "../../read/story.js";

export { createNameCheck, NAME_RULE } from "./name.js";
export { onYouItem } from "./notify.js";
export { createKeepPictures, type KeepPictures } from "./pictures.js";
export { stepRefusal, type StepMove } from "./rules.js";
export { builtOnPress, switchQuestion, switchRefusal, SwitchRefused } from "./switch.js";

export const REPORT: Record<TaskKind, string> = {
  change: "Report what was built with visor_report_built",
  answer: "Report the answer with visor_report_answer",
  mechanic: "End with visor_finish and its short report",
};

/**
 * A step of the user's changes on their press on the Build sheet, or, to done, on
 * their own words saying so (quote), which said.ts found in what they wrote.
 * Never on a session's judgment. Its proof says which, and keeps their words whole.
 */
export function byUser(step: Step, state: StepState, quote: string | null): Step {
  const proof = state !== "done" ? null : quote ? `Done on your words: "${quote}"` : "Marked done by you.";
  return { ...step, ...NO_WAIT, state, proof, detail: null, since: waitingSince(step, state) };
}

/** When a step's wait began: kept while it goes on waiting, so a new note does not restart its age. */
function waitingSince(step: Step, state: StepState): number | null {
  if (state !== "waiting") return null;
  return step.state === "waiting" && step.since !== null ? step.since : Date.now();
}

/**
 * What every task's session is told, beside the user's standing principles. bb rebuilds it at each session start and
 * resume, so the skill's current name reaches a session whose first message names an older one.
 */
export const SESSION_INSTRUCTIONS = [
  "When this thread carries a task (visor_show answers with one), the task's record is your memory. Call visor_show first whenever you do not know where the task stands, as after your context was cleared: it holds the intent, the plan, the steps with their proof, the decisions, what the chief told you, your carry-over notes, and after a reset the user's last messages and where to read your earlier replies.",
  `A task runs on the ${TASK_COMMAND} skill. When the thread's first message starts with the command ${OLD_TASK_COMMANDS.join(" or ")} followed by a space, an older name of that skill, it is a task's ask: run the ${TASK_COMMAND} skill on the words after the command.`,
  STORY_RULE,
].join("\n\n");

function stepReply(kind: TaskKind, number: number, state: StepState, written: Task): string {
  const landed = hasLanded(written);
  const next = progressOf(written.steps, landed).next;
  if (state !== "done") return `Step ${number} is ${state}.`;
  if (!next && landed) return `Step ${number} is done, and it was the last after the landing. End your turn: the task closes by itself.`;
  const later = afterLandingLeft(written).length;
  if (!next) {
    return later > 0
      ? `Step ${number} is done, and it was the last before the landing. ${REPORT[kind]}, and end your turn. The plugin sends you on to the after-landing steps once the task landed.`
      : `Step ${number} is done, and it was the last. ${REPORT[kind]}, and end your turn.`;
  }
  return next.step.owner === "you"
    ? `Step ${number} is done. Step ${next.number} is the user's: end your turn with one line saying what they do, and never ask them to tell you: the step's page has a press for it (I did it), and the plugin tells you once they press it. When they write that it is done instead, mark it done with their words as quote.`
    : `Step ${number} is done. Go on with step ${next.number}: ${next.step.title}.`;
}

const IN_CHECKOUT =
  "This change task runs in the project's checkout, not on a worktree of its own: its edits and commits would go on whatever branch the checkout holds, and bb would show that branch's pull request. Stop, and tell the user to start the task again on a worktree.";

/** A ticket key as a message writes it, in any case and in a branch name: SHOP-1240 and never the SHOP-124 inside it. */
const KEY_IN_TEXT = /\b[A-Z][A-Z0-9]+-\d+(?!\d)/gi;

export interface TasksDeps {
  projectOf: Settings["projectOf"];
  projectAt: Settings["projectAt"];
  /** The thread's main checkout, or null when the thread has no folder (the repos domain). */
  checkoutOf: (threadId: string) => Promise<string | null>;
  /** Whether the thread runs in a project's git checkout itself, not a worktree (the repos domain). */
  inCheckout: (threadId: string) => Promise<boolean>;
  /** Why a change task may not write in a repo's main checkout, or null where the rule does not hold (the repos domain). */
  mainCheckoutRefusal: (threadId: string, task: Task, checkout: string) => Promise<string | null>;
  /** The bb terminals of a task's Go presses whose command still runs (the decisions domain). */
  runningGoes: (task: Task) => Promise<string[]>;
  /** Put a thread on a session kind's model and effort from its next turn (the sessions domain). */
  runAs: (threadId: string, kind: SessionKind) => Promise<void>;
  /** The chief, as a task reads it (the chief domain), or null before it loads. */
  chief: () => { id(): string | null; adopt(threadId: string): Promise<void> } | null;
  /** The chief's state as the On you reads it, with the moves the plugin sent each session on; null with no chief. */
  chiefState: () => Promise<ChiefState | null>;
  /** Every decision of the record (the decisions domain). */
  records: () => Promise<DecisionRecord[]>;
  handContext: Context["handContext"];
  missingContext: Context["missingContext"];
  brokenNow: Context["brokenNow"];
  /** Read a task's tickets, then take them in progress or create its card in the background, giving what the session is told now (the tickets domain). */
  tickets: (threadId: string, task: Task) => Promise<string | null>;
  /** Write the task's steps as the Steps checklist on its own card, giving what the session is told when it did not (the tickets domain). */
  mirrorSteps: (threadId: string) => Promise<string | null>;
  /** Take the task's tickets that still read to do, as a step starts (the tickets domain). */
  takeStale: (threadId: string) => Promise<void>;
  /** Move the task's own cards to done once it ended (the tickets domain). */
  finishCards: (threadId: string) => Promise<void>;
  /** Tell the chief about a task; throws when no chief is there to tell. */
  notifyChief: (threadId: string, content: Notice) => Promise<void>;
  /** What a task's worktrees hold that its base lacks (the landing domain). */
  workLeft: (threadId: string, task: Task | null) => Promise<Left[]>;
  tell: Kernel["tell"];
  notice: Kernel["notice"];
  /** Stop a task's landing, queued or running, for its new hold (the landing domain). */
  stopLanding: (threadId: string) => Promise<void>;
  /** Whether a thread drafts a review of a colleague's pull request (the reviews domain). */
  isReviewing: (threadId: string) => Promise<boolean>;
  /** Whether a session rests on background work of its own (the sessions domain). */
  waitsOnBackground(threadId: string): Promise<boolean>;
  /** What holds a session's next turn, as bb says it; null when nothing does. */
  turnOf: NotifierDeps["turnOf"];
  /** Whether the user set the thread aside until a date (the deferrals domain). */
  isDeferred(threadId: string): Promise<boolean>;
  /** A task's landing, a step's state or its hold changed: end the waits this ends (the sessions domain). */
  waitFactsChanged(threadId: string): Promise<void>;
  /** A thread's task, or with null the set of open tasks, changed (the ranks and deferrals domains, and with null each window's copy of the chief's state). */
  changed(threadId: string | null): void;
  /** Forget the move the session was last sent on (the sessions domain). */
  dropSent(threadId: string): Promise<void>;
}

/** The children read in one call of bb's threads.list, the page the plugin reads bb's lists by (kernel/said.ts). */
const CHILDREN_PAGE = 200;

const DEFERRED_BY_PRESS = "You deferred it.";

export function createTasks(bb: BbPluginApi, deps: TasksDeps) {
  const { handContext, missingContext, brokenNow } = deps;
  const store = createStore(bb, { projectOf: deps.projectOf, runAs: deps.runAs, notifier: () => notifier, waitFactsChanged: deps.waitFactsChanged, keysChanged: (threadId) => renameWaitsOn(threadId), changed: deps.changed });
  const { readTask, updateTask } = store;
  const nameRefusal = createNameCheck();
  /**
   * The answers the user gave on the Intent sheet: what they typed, and the options they picked, which the session
   * wrote. The interview keeps an answer without who worded it, so the decision record tells: one with a source was
   * given in the thread or through the chief, and holds the session's or the chief's reading of it.
   */
  async function sheetAnswers(threadId: string, task: Task): Promise<{ typed: string[]; picked: string[] }> {
    const branches = (task.interview?.branches ?? []).filter((each) => each.answeredBy === "user");
    const records = branches.length > 0 ? (await deps.records()).filter((each) => each.threadId === threadId && each.by === "user" && each.source === null) : [];
    const typed: string[] = [];
    const picked: string[] = [];
    for (const branch of branches) {
      const sent = records.find((each) => each.item === itemKey("branch", branch.id) && each.choice === branch.answer)?.choice.split("\n") ?? [];
      const offered = new Set([branch.take, ...picksOf(branch).map((pick) => pick.answer)].flatMap((text) => text.split("\n").map((each) => each.trim())));
      picked.push(...sent.filter((each) => offered.has(each.trim())));
      typed.push(sent.filter((each) => !offered.has(each.trim())).join("\n"));
    }
    return { typed, picked };
  }

  /**
   * Whether the user wrote the quote to the task, wherever they wrote it: in its thread, through the chief, in its
   * ask, on a card, or in an answer or a reaction their sheets sent. It is the one source of what counts as their
   * words to a task. A check that asks for their answer to one thing just shown reads typedSince instead.
   * asSource: the quote is what a line of their draft rests on, and claims nothing was just said. An option they picked on
   * the Intent sheet then counts too, and a short quote ("yes") as the whole of any one of these, not only of their latest message.
   */
  async function saidToTask(threadId: string, task: Task, quote: string, asSource = false): Promise<boolean> {
    // A press or a note on a sheet reaches the session as the plugin's notice, so its words are read from the task, not the thread.
    const { typed, picked } = await sheetAnswers(threadId, task);
    const recorded = [
      ...task.decisions.flatMap((each) => (each.answeredBy === "user" && each.quote ? [each.quote] : [])),
      ...typed,
      ...(asSource ? picked : []),
      ...(task.interview?.brainstorm?.rounds ?? []).flatMap((each) => each.words ?? []),
    ];
    if (quoted(recorded, quote, asSource) || (await userSaid(bb, threadId, quote))) return true;
    if (asSource && quoted(await typedSince(bb, threadId, 0), quote, true)) return true;
    // The ask holds the chief's words around the user's, and its quote can be a card's text: those the user typed to the chief are theirs.
    const chiefId = deps.chief()?.id();
    return Boolean(chiefId && task.asked && quoted([task.asked.ask, task.asked.quote ?? ""], quote) && (await userSaid(bb, chiefId, quote)));
  }

  /** A thread a wait is on, as bb lists it now (null once deleted), and its task. */
  async function waitTargetOf(threadId: string): Promise<WaitTarget & { task: Task | null }> {
    const [thread] = await bb.sdk.threads.list({ threadIds: [threadId], includeHidden: true, limit: 1 });
    return { thread: thread ?? null, task: await readTask(threadId) };
  }
  /**
   * The name a Waits on line gives the thread a wait is on: its task's ticket keys, else its thread's title. Null,
   * logged, while it has neither: visor_begin names its waits once it begins.
   */
  async function waitNameOf(on: string): Promise<string | null> {
    const name = (await readTask(on))?.keys.join(", ") || (await bb.sdk.threads.get({ threadId: on })).title || null;
    if (!name) bb.log.warn(`The thread ${on} a wait is on has no ticket key and no title yet, so its Waits on line names no task.`);
    return name;
  }
  /** Name each stored wait that has no name, as one tied before its task began while the plugin was not loaded. */
  async function nameUnnamedWaits(): Promise<void> {
    const tasks = Object.values(await allTasks());
    const steps = tasks.flatMap((task) => stepWaits(task).flatMap(({ step }) => (step.waitsOnName ? [] : [step.waitsOn])));
    const acts = tasks.flatMap((task) => threadWaits(task.waits).flatMap((wait) => (wait.onName ? [] : [wait.on])));
    for (const on of new Set([...steps, ...acts])) {
      await renameWaitsOn(on).catch((cause) => bb.log.warn(`the waits on ${on} not named: ${String(cause)}`));
    }
  }
  /** Write the waited-on name of every wait on a thread, once that thread's task is named. */
  async function renameWaitsOn(on: string): Promise<void> {
    const name = await waitNameOf(on);
    for (const [threadId, task] of Object.entries(await allTasks())) {
      if (!waitedOn(task).has(on)) continue;
      await updateTask(threadId, (latest) => ({
        ...latest,
        steps: latest.steps.map((step) => (step.waitsOn === on ? { ...step, waitsOnName: name } : step)),
        waits: latest.waits.map((wait) => (wait.until !== UNTIL_TIME && wait.on === on ? { ...wait, onName: name } : wait)),
      }));
    }
  }
  // What notifies the user: a task's item as it enters their On you (notify.ts).
  const notifier = createNotifier({ bb, readTask, chief: deps.chiefState, waitsOnBackground: deps.waitsOnBackground, turnOf: deps.turnOf, isDeferred: deps.isDeferred });
  // A card of bb's own in a task's thread is a move on the user.
  bb.events.on("interaction.pending", ({ thread }) => notifier.schedule(thread.id));
  // A turn that failed for good is the user's: a retry that bb queues in the meantime keeps it quiet.
  bb.events.on("thread.failed", ({ thread }) => notifier.schedule(thread.id));
  // A run of bb's automations stays quiet: the plugin notifies for it only once its task asks the user something.
  bb.events.on("thread.created", ({ thread }) => {
    if (!isAutomationRun(thread)) return;
    notifier.mute([thread.id]).catch((cause) => bb.log.warn(`bb's notices of the run ${thread.id} not muted: ${String(cause)}`));
  });

  /**
   * The keys a task may not take: those that neither its ask nor the user in its thread names.
   * A key the task already holds stays, as a card the tickets domain creates is named in no message.
   */
  async function unaskedKeys(threadId: string, keys: readonly string[], heldKeys: readonly string[]): Promise<string[]> {
    if (keys.every((key) => heldKeys.includes(key))) return [];
    const named = new Set([...(await askWords(bb, threadId)).join("\n").matchAll(KEY_IN_TEXT)].map((found) => found[0].toUpperCase()));
    return keys.filter((key) => !heldKeys.includes(key) && !named.has(key));
  }

  bb.agents.registerTool({
    name: "visor_show",
    description:
      "Read this task as the user sees it: its intent, steps, open decisions, artifacts and pull requests. Call it when you start, and after a compaction.",
    presentation: { label: { pending: "Reading the task", completed: "Read the task" } },
    parameters: z.object({}),
    async execute(_input, { threadId }) {
      const task = await readTask(threadId);
      if (!task) return "No task yet. Name it with visor_begin, then record its intent with visor_intent.";
      // A session that does not hold its standing context (a fresh one after a reset) is handed it here, as visor_begin
      // hands it, so the next step or plan needs no visor_context call first.
      const standingContext = (await missingContext(threadId))
        ? await handContext(threadId).catch(
            (cause) => `Your standing context could not be read (${messageOf(cause).split("\n")[0]}). Call visor_context before you plan or build.`,
          )
        : undefined;
      return JSON.stringify(
        {
          kind: task.kind,
          keys: task.keys,
          // The whole read, so a session reads the ticket here and never a second time by hand.
          tickets: task.tickets.map((ticket) => ({ key: ticket.key, summary: ticket.summary, status: ticket.status, problem: ticket.problem, text: ticket.text, comments: ticket.comments, attachments: ticket.attachments })),
          intent: task.intent,
          brief: task.brief,
          grounding: task.grounding,
          // Before its first round, a task started as a brainstorm holds no interview that says so.
          ...(task.interview === null && brainstorms(task) ? { brainstorm: ROUND_ONE } : {}),
          interview: task.interview && { ...task.interview, frontier: frontierOf(task.interview).map((branch) => branch.id), next: nextOf(task.interview) },
          tier: task.tier,
          swarm: task.swarm,
          part: task.part,
          steps: task.steps.map((step, index) => ({ number: index + 1, ...step })),
          waits: task.waits.map((wait, index) => ({ number: index + 1, ...wait })),
          reads: task.reads,
          // Why the session rests, as it or the chief said it: whose word ends it, what it waits for, and why.
          rest: task.rest,
          openDecisions: task.decisions.filter((each) => each.status === "waiting"),
          plan: task.plan && { version: task.plan.version, status: task.plan.status, note: task.plan.note },
          built: task.built && {
            version: task.built.version,
            status: task.built.status,
            note: task.built.note,
          },
          // The last report's check, while it runs and once it ended: the session reads it here, never from the machine's processes.
          check: task.checking && {
            commits: task.checking.commits.map(({ repo, commit, command }) => ({ repo, commit, command })),
            state: task.checking.state,
            startedAt: task.checking.at,
            endedAt: task.checking.endedAt,
            outcome: task.checking.outcome,
          },
          answer: task.answer && { version: task.answer.version, status: task.answer.status, reply: task.answer.note },
          // The research a switch to a change task kept: the session reads its answer and document from here.
          replaced: task.replaced && { version: task.replaced.answer.version, intent: task.replaced.intent, answer: task.replaced.answer.body.answer, document: task.replaced.answer.body.document },
          pulls: task.pulls && { version: task.pulls.version, status: task.pulls.status, note: task.pulls.note },
          replies: task.replies && { version: task.replies.version, status: task.replies.status, note: task.replies.note },
          outgoing: task.outgoing && { version: task.outgoing.version, status: task.outgoing.status, note: task.outgoing.note },
          opened: task.opened,
          repos: task.repos,
          carryOver: task.carry,
          ...(task.resets > 0 && {
            userBeforeReset: task.lastWords,
            earlierConversation: "Your replies before the reset, and what you showed the user: bb thread log --self --limit 4",
          }),
          // A held task: how (stopped, paused, or deferred by the user), by whom, why, when, and the user's words for a deferral.
          held: task.hold,
          fromTheChief: task.messages,
          fromSlack: task.slack,
          contextResets: task.resets,
          standingContext,
        },
        null,
        1,
      );
    },
  });

  bb.agents.registerTool({
    name: "visor_begin",
    description:
      "Name this task, once, before anything else: its ticket keys, if it has any, a title, and its kind. The title is a few words that say what the task does, never the ticket's whole title, and must fit on one line of the sidebar on a phone: a longer one is refused. kind: change when the task creates, copies or rewrites files; answer when it writes none outside its storage (QA, research, a question, a draft, a discussion), reads repos and ends on what it found or drafted; mechanic when the ask names every act and writes no file outside its storage (move a ticket, post a comment, set a field on its own tickets to a value it works out), run at once with no intent, plan or steps. Null keeps the kind the chief gave at start, or change for a new task. visor_begin never changes a kind: an answer task becomes a change task through visor_switch. No keys keep the keys the task holds, such as the card the plugin created for it.",
    presentation: { label: { pending: "Naming the task", completed: "Named the task" } },
    parameters: z.object({
      keys: z.array(z.string().regex(/^[A-Z][A-Z0-9]+-\d+$/, "A ticket key reads like ABC-123.")).max(4).default([]),
      title: line.describe(NAME_RULE),
      kind: taskKindSchema.nullable().default(null),
    }),
    async execute({ keys: given, title, kind }, { threadId }) {
      const broken = await brokenNow();
      if (broken) return refuse(broken);
      const held = await readTask(threadId);
      if (!held) {
        const checkout = await deps.checkoutOf(threadId);
        const live = checkout ? (await deps.projectAt(checkout))?.frozen : undefined;
        if (checkout && live) return refuse(`${frozenRefusal(checkout, live)} Tell the user.`);
      }
      if (held && kind && held.kind !== kind) {
        return refuse(
          held.kind === "answer" && kind === "change"
            ? "This is an answer task, and visor_begin keeps its kind. To build a change it found, name it as the answer's change line, which the Answer sheet offers to build with its Build it press, or call visor_switch with the user's words asking for it as quote."
            : `This is ${KIND_NAME[held.kind]}, and its kind stays. Give kind null, or end with what you found and let the user start ${KIND_NAME[kind]}.`,
        );
      }
      const unfit = nameRefusal(title);
      if (unfit) return refuse(unfit);
      const unasked = await unaskedKeys(threadId, given, held?.keys ?? []);
      if (unasked.length > 0) {
        return refuse(
          `${unasked.join(", ")}: neither the ask nor the user in this thread names it. A ticket found through a link or a mention is not this task's. Leave it out of keys; the user adds it by naming it in this thread.`,
        );
      }
      // A second call, as after a reset, names no key: the key of the card the plugin created stays, read in the same
      // write as the card's own, so no second card is made.
      const task = await updateTask(threadId, (current) => ({ ...current, keys: given.length === 0 ? current.keys : given, kind: kind ?? current.kind }));
      // The title comes first: a card the tickets domain creates is named for it.
      await bb.sdk.threads.update({ threadId, title: [...task.keys, title].join(" ") });
      await renameWaitsOn(threadId);
      const ticketsSay = await deps.tickets(threadId, task).catch((cause) => {
        bb.log.warn(`tickets not read or taken: ${String(cause)}`);
        return null;
      });
      // A task started outside the chief (the user's own /run-task, a script) goes under it, so the chief is woken when it can act on it.
      const { parentThreadId } = await bb.sdk.threads.get({ threadId });
      const chief = deps.chief();
      if (parentThreadId === null && chief?.id() && chief.id() !== threadId) await chief.adopt(threadId);
      // A context that could not be read is said, never dropped. Files the session must hold keep its plan and steps
      // refused until visor_context hands them, and while one cannot be read (missingContext); the records are pointers, and refuse nothing.
      const context = await handContext(threadId).catch(
        (cause) => `Your standing context could not be read (${messageOf(cause).split("\n")[0]}). Call visor_context before you plan or build.`,
      );
      return [
        // What the tickets domain does comes first: a card or a take on its way.
        ...(ticketsSay ? [ticketsSay] : []),
        task.kind === "mechanic"
          ? `Named. ${MECHANIC_RUNS}`
          : brainstorms(task)
            ? `Named. ${ROUND_ONE}`
          : task.kind === "answer"
            ? "Named, as an answer task: it reads repos and edits none, outside its thread storage and the temp folder. Now record the intent with visor_intent, then size the task with visor_propose_plan."
            : task.tier?.level === "quick"
              ? "Named, at the quick tier the chief flagged: the run-task skill's stages/quick.md. Record the ask as stated with visor_intent, then propose its one-step plan with stakes.named true."
              : "Named. Now record the intent with visor_intent, then size the task with visor_propose_plan.",
        ...(context ? [context] : []),
      ].join("\n\n");
    },
  });

  bb.agents.registerTool({
    name: "visor_step",
    description:
      "Change one step's state, by its number. doing: when you start it. waiting: when it waits on someone or something, with a note naming only who or what, in a few words (the sidebar shows it on one line). A step never waits on the user: whatever you need of them, a choice, a yes or a look at a screen, is a visor_ask with options they press, and the step stays doing. When it waits on another task, or on a fact that another bb thread makes true (its commits on main), give that thread's id in waitsOn: the plugin wakes you once its task lands (on main or merged) or closes, or, for a thread with no task, once it rests. When it waits on one of this task's own tickets reaching a status (Ready for QA), give waitsOnTicket with its key and the statuses that end the wait: the plugin reads the task's tickets every 30 minutes, also after its pull requests merged, and wakes you once the ticket reads one of them. " +
      TIME_WAIT +
      " A fact you can check yourself is never the user's to say: check it, or wait on the thread that makes it true. done: only once you saw it work, with proof: what the step did and what showed it, in one short plain sentence the user reads on the task page (no commit ids, paths, test totals or runner flags: those go in detail, the raw commands and what they printed, which the page shows a press away). In an answer task, proof is the evidence: the source read (a path, a link, a ticket) or the file written in its thread storage. A step of the user's is done only when the user said so: quote is their own words saying it, exactly as they wrote them, and the plugin checks them and keeps them as its proof. Never on your own judgment.",
    presentation: { label: { pending: "Updating a step", completed: "Updated a step" } },
    parameters: z.object({
      number: z.number().int().min(1),
      state: stepStateSchema,
      note: line
        .nullable()
        .default(null)
        .describe(`A wait note names only who or what the step waits on, in at most ${WHO_MAX} characters.`),
      proof: line
        .nullable()
        .default(null)
        .describe(`On a done step of a change task, the session's own proof is ${PLAIN_RULE.charAt(0).toLowerCase()}${PLAIN_RULE.slice(1)}`),
      detail: z.string().trim().min(1).nullable().default(null),
      waitsOn: z.string().regex(/^thr_[a-z0-9]+$/, "A bb thread id reads like thr_abc123.").nullable().default(null),
      waitsOnTicket: ticketWaitSchema.nullable().default(null),
      quote: z.string().trim().min(1).nullable().default(null),
      onUser: z.boolean().nullable().default(null).describe("Leave it out: true is refused, as a step never waits on the user."),
    }),
    async execute({ number, state, note, proof, detail, waitsOn, waitsOnTicket, quote, onUser }, { threadId }) {
      const mechanic = mechanicRefusal(await readTask(threadId));
      if (mechanic) return refuse(mechanic);
      const task = await readTask(threadId);
      const step = task?.steps[number - 1];
      if (!task || !step) return refuse(`No step ${number}.`);
      // A step starts, or is done, only once the session holds its standing context: done without doing passes neither.
      const missing = state === "doing" || state === "done" ? await missingContext(threadId) : null;
      if (missing) return refuse(missing);
      const theirs = isTheirs(step, state);
      const heard = theirs && quote ? await saidToTask(threadId, task, quote) : true;
      const openKeys = state === "waiting" && !waitsOn && !waitsOnTicket ? await keysOfOpenTasks(threadId) : {};
      const refusal = stepRefusal(task, step, { threadId, number, state, note, proof, detail, waitsOn, waitsOnTicket, quote, onUser, heard, openKeys });
      if (refusal) return refuse(refusal);
      let waitsOnName: string | null = null;
      if (waitsOn) {
        const target = await waitTargetOf(waitsOn);
        if (!target.thread) return refuse(`No bb thread ${waitsOn}.`);
        // A task waits until it lands or closes, whatever its session does meanwhile; a thread with no task, until it rests.
        const ended = readWaitEnd(waitOfStep(target), target);
        if (ended) return refuse(`Thread ${waitsOn} already moved: it ${ended}. Read it with bb thread output ${waitsOn} and go on.`);
        waitsOnName = await waitNameOf(waitsOn);
      }
      // The step list reads "Waits on SHOP-1 at Ready for QA"; the move line, short, names the key.
      if (waitsOnTicket) waitsOnName = `${waitsOnTicket.key} at ${waitsOnTicket.statuses.join(" or ")}`;
      const mark = (steps: Task["steps"]) => steps.map((each, index) =>
        index !== number - 1
          ? each
          : theirs
            ? byUser(each, state, quote)
            : {
                ...each,
                state,
                note: state === "waiting" ? note : null,
                proof: state === "done" ? proof : null,
                detail: state === "done" ? detail : null,
                waitsOn: state === "waiting" ? waitsOn : null,
                waitsOnName: state === "waiting" ? waitsOnName : null,
                waitsOnTicket: state === "waiting" ? waitsOnTicket : null,
                onUser: null,
                since: waitingSince(each, state),
              },
      );
      const written = await updateTask(threadId, (latest) => ({ ...latest, steps: mark(latest.steps) }));
      if (state === "doing") await deps.takeStale(threadId);
      const unmirrored = await deps.mirrorSteps(threadId);
      // A step opened again withdraws what handed the build over.
      return [stepReply(task.kind, number, state, written), writeAgain(written, task), unheldLine(written), unlinkedLine(written, number), unmirrored].filter(Boolean).join("\n");
    },
  });

  bb.agents.registerTool({
    name: "visor_wait",
    description:
      "Hold an act of yours (a Built report, a landing, a step you have not started) until another thread moves or a time comes, and be told when it does: on is that thread's id, until is lands (its task landed on main or its pull requests merged), closes (its task is closed), rests (a thread with no task ended its turn), or step (one step of its task, by its number there in step, is done; you are told too if a revision drops it), and reason is what you hold back, in a few words. When what you hold back is a step of your own, todo or waiting, give its number in holds: while the wait is open that step reads as one the plugin wakes, and with no holds a waiting step is reported as one nothing wakes. The plugin tells you once the wait ends, and also when the thread closes or is deleted first, saying whether it landed. A step that waits on a thread gives waitsOn in visor_step instead. " +
      TIME_WAIT +
      " drop, by number from visor_show's waits, removes a wait that no longer holds. Never promise yourself to look later: tie the wait, then end your turn.",
    presentation: { label: { pending: "Tying a wait", completed: "Tied a wait" } },
    parameters: z.object({
      on: z.string().regex(/^thr_[a-z0-9]+$/, "A bb thread id reads like thr_abc123.").nullable().default(null),
      until: waitUntilSchema.nullable().default(null),
      step: z.number().int().min(1).nullable().default(null),
      at: line.nullable().default(null).describe("With until time: the moment that ends the wait, as a date with its hour (2026-12-26T23:00), in this Mac's local time, or with Z or an offset."),
      holds: z.number().int().min(1).nullable().default(null).describe("Your own step this wait holds, by its number in your plan; null for an act that is no step."),
      reason: line.nullable().default(null),
      drop: z.number().int().min(1).nullable().default(null),
    }),
    async execute({ on, until, step, at, holds, reason, drop }, { threadId }) {
      const task = await readTask(threadId);
      if (!task) return refuse("This thread carries no task.");
      if (drop !== null) {
        if (on || until || step || at || holds || reason) return refuse("drop goes alone: drop a wait, or tie one with until and reason, and on or at.");
        const dropped = task.waits[drop - 1];
        if (!dropped) return refuse(`No wait ${drop}.`);
        await updateTask(threadId, (latest) => ({ ...latest, waits: latest.waits.filter((wait) => wait.since !== dropped.since || wait.on !== dropped.on || timeOf(wait) !== timeOf(dropped)) }));
        return `Wait ${drop} ${dropped.until === UNTIL_TIME ? `until ${untilText(dropped)}` : `on ${dropped.on}`} is dropped.`;
      }
      const tie = async (wait: Wait, tied: string) => {
        const written = await updateTask(threadId, (latest) => ({ ...latest, waits: [...latest.waits, wait] }));
        return [`${tied} End your turn now unless other work is left.`, unheldLine(written)].filter(Boolean).join("\n");
      };
      const held = { holds: holds !== null ? (task.steps[holds - 1]?.title ?? null) : null, since: Date.now() };
      if (until === UNTIL_TIME) {
        if (!at || !reason || on || step) return refuse("A wait until time names at and reason, with no on and no step: it waits on no thread.");
        const moment = momentOf(at);
        if (moment === null) return refuse(noMoment(at));
        const refusal = timeWaitRefusal({ at: moment, holds, steps: task.steps, waits: task.waits, now: held.since });
        if (refusal) return refuse(refusal);
        const wait = { until, at: moment, on: null, onName: null, step: null, reason, ...held };
        return tie(wait, `You wait until ${untilText(wait)}, this Mac's local time. The plugin tells you once it comes, or as soon as the Mac is awake after it.`);
      }
      if (!on || !until || !reason) return refuse("A wait names until and reason, and on (a thread) or, with until time, at.");
      if (at) return refuse("at goes with until time alone.");
      const target = await waitTargetOf(on);
      const refusal = waitRefusal({ threadId, on, until, step, holds, steps: task.steps, target, waits: task.waits });
      if (refusal) return refuse(refusal);
      const wait = { on, onName: await waitNameOf(on), until, step: step !== null ? (target.task?.steps[step - 1]?.title ?? null) : null, reason, ...held };
      return tie(wait, `You wait on ${on} until ${untilText(wait)}. The plugin tells you when it does, or when the thread closes or is deleted first.`);
    },
  });

  bb.agents.registerTool({
    name: "visor_rest",
    description:
      `Say why you rest when the task's record does not show it: without a reason the plugin sends you on, and the user then reads that you rest with none. on is whose word or act ends the rest: user for an open reaction to something you showed them (a choice, a yes or a look at a screen is a visor_ask instead), chief for the chief's word, or your lead's on a swarm's part, and other for someone or something no bb thread, ticket or time stands for (those are visor_step's waitsOn and waitsOnTicket, and visor_wait). needs is what the task waits for, in the words its row shows, at most ${NEEDS_MAX} characters: "Your reaction to round two" on the user, "A steer on the scope" on the chief, "The supplier's answer" on other. why is one plain sentence with the reason. Call it last, then end your turn. The reason ends once a message reaches you, or once the task's record moves on. Never rest on work you can do now.`,
    presentation: { label: { pending: "Saying why it rests", completed: "Said why it rests" } },
    parameters: z.object({ on: restSchema.shape.on, needs: line, why: line }),
    async execute({ on, needs, why }, { threadId }) {
      const task = await readTask(threadId);
      if (!task) return refuse("This thread carries no task.");
      // The chief is woken for its own children alone, and a part's lead for its part.
      const chiefId = deps.chief()?.id() ?? null;
      const { parentThreadId } = await bb.sdk.threads.get({ threadId });
      const at = moveOf({ ...task, rest: null }, { working: false, pending: false });
      const refusal = restRefusal(at, { on, needs, supervised: task.part !== null || (chiefId !== null && parentThreadId === chiefId) });
      if (refusal) return refuse(refusal);
      const rest = { on, needs, why, by: "session" as const, at: Date.now(), move: sentKeyOf(at) };
      await updateTask(threadId, (latest) => ({ ...latest, rest }));
      return "Kept: every list of the user's says it, and the plugin does not send you on past it. End your turn now.";
    },
  });

  bb.agents.registerTool({
    name: "visor_reopen",
    description:
      "Open this task again once it landed on main (or its accepted report changed no repo), for a change on it. When the user asks for the change (in this thread, or through the chief), quote is their own words asking for it, exactly as they wrote them; the plugin checks them and keeps them. When your own work needs a fix within the agreed intent (it is broken, or an after-landing step failed), give reason instead, in one sentence, and ask the user nothing: the task's record keeps it. A change outside the agreed intent is new work, never a reason. Its after-landing steps go back to todo. A task whose pull requests merged does not open again: the chief starts a new task on the same ticket.",
    presentation: { label: { pending: "Opening the task again", completed: "Opened the task again" } },
    parameters: z.object({ quote: z.string().trim().min(1).nullable().default(null), reason: z.string().trim().min(1).nullable().default(null) }),
    async execute({ quote, reason }, { threadId }) {
      const task = await readTask(threadId);
      if (!task) return refuse("This thread carries no task.");
      const closed = (await bb.sdk.threads.get({ threadId })).archivedAt != null;
      const heard = quote ? await saidToTask(threadId, task, quote) : false;
      const refusal = reopenRefusal(task, { quote, reason, heard }, closed);
      if (refusal) return refuse(refusal);
      const open = await updateTask(threadId, (latest) => reopened(latest, { quote, reason }, Date.now()));
      const unmirrored = await deps.mirrorSteps(threadId);
      return [REOPENED, writeAgain(open, task), unmirrored].filter(Boolean).join("\n");
    },
  });

  bb.agents.registerTool({
    name: "visor_carry_over",
    description:
      "Keep what you would need after a context reset and the task's record does not hold: setup that works, exact commands, paths, what failed and why, what you were about to do. It replaces the notes kept before. The record already keeps the intent, the plan, the steps with their proof, and every decision: do not repeat them.",
    presentation: { label: { pending: "Keeping notes for after the reset", completed: "Kept notes for after the reset" } },
    parameters: z.object({ notes: z.array(line).min(1) }),
    async execute({ notes }, { threadId }) {
      await updateTask(threadId, (task) => ({ ...task, carry: notes }));
      return "Kept. visor_show gives them back as carryOver. End your turn now with one line.";
    },
  });

  // A mechanic task ends on its report: once its session rests, the plugin closes it (closeFinished in the landing domain).
  bb.agents.registerTool({
    name: "visor_finish",
    description:
      "End a mechanic task: report what you did in one or two sentences, with what you read back from each system you wrote to. left lists each part of the ask you did not do, one line each, such as a repo to change or something to find first; empty when every act the ask names is done. With nothing left, the task closes by itself once your turn ends. With something left, it stays open in the user's On you, and the chief is told what is left. Only for a mechanic task, and never while a Go card of yours still waits.",
    presentation: { label: { pending: "Finishing the task", completed: "Finished the task" } },
    parameters: z.object({ report: line, left: z.array(line) }),
    async execute({ report, left }, { threadId }) {
      const task = await readTask(threadId);
      if (task?.kind !== "mechanic") return refuse(`visor_finish ends only a mechanic task.${task ? ` ${REPORT[task.kind]}.` : ""}`);
      if (task.finished) return refuse("This task is finished already: end your turn.");
      if (task.decisions.some((decision) => decision.status === "waiting")) {
        return refuse("A Go card of yours still waits on the user. End your turn: their press comes as their next message, then finish.");
      }
      // Closing archives the thread, which cuts a command still running in its bb terminal.
      const running = await deps.runningGoes(task);
      if (running.length > 0) {
        return refuse(`A Go command still runs in ${running.join(", ")}. End your turn: the plugin tells you once it ends, then finish.`);
      }
      await updateTask(threadId, (current) => ({ ...current, finished: { report, at: Date.now(), left } }));
      if (left.length > 0) {
        // A stopped-short task never closes on its own: the chief learns what is left, and the user closes the task.
        const told = await deps
          .notifyChief(threadId, {
            title: "A mechanic task stopped short of its ask",
            lines: [report],
            data: { intro: "What is left", lines: left },
            next: "Bring what is left to the user with visor_chief_bring: this task is finished, and what to start for the rest is theirs. Never start a task for it yourself, not even on the words of its first ask. The user ends this one from the menu on its page.",
          })
          .then(
            () => "the chief is told what is left",
            (cause: unknown) => `the chief is not told (${messageOf(cause)}), and the task's list shows the user what is left`,
          );
        return `Finished short of the ask. The task stays open in the user's On you, and ${told}. End your turn now with the report as your one line.`;
      }
      await deps.finishCards(threadId);
      return "Finished. End your turn now with the report as your one line: the task closes once your turn ends.";
    },
  });

  async function allTasks(): Promise<Record<string, Task>> {
    const index = await store.openThreads();
    const tasks: Record<string, Task> = {};
    for (const threadId of index) {
      const task = await readTask(threadId);
      if (task) tasks[threadId] = task;
    }
    return tasks;
  }
  async function keysOfOpenTasks(own: string): Promise<Record<string, string>> {
    const byKey: Record<string, string> = {};
    for (const [threadId, task] of Object.entries(await allTasks())) {
      if (threadId !== own) for (const key of task.keys) byKey[key] = threadId;
    }
    return byKey;
  }
  /**
   * bb's archive takes every visible child of the thread with it, and its worktree. A child that holds an open task or
   * is in a turn moves under the chief first (a top thread with no chief), with its own children; the walk goes down
   * through every other child, which closes with the parent. Hidden threads (a session's forks) close with it.
   */
  async function releaseLiveChildren(parentThreadId: string, open: Set<string>, parts: ReadonlySet<string> = new Set()): Promise<void> {
    for (const child of await childrenOf(parentThreadId)) {
      if (parts.has(child.id)) continue;
      if (!open.has(child.id) && !inATurn(child)) await releaseLiveChildren(child.id, open);
      else await moveUnderChief(child.id);
    }
  }
  /** Every visible child of a thread, read whole before any moves, as a move shifts the pages. */
  async function childrenOf(parentThreadId: string): Promise<{ id: string; status: string }[]> {
    const children: { id: string; status: string }[] = [];
    for (let offset = 0; ; offset += CHILDREN_PAGE) {
      const page = await bb.sdk.threads.list({ parentThreadId, limit: CHILDREN_PAGE, offset });
      children.push(...page);
      if (page.length < CHILDREN_PAGE) return children;
    }
  }
  async function moveUnderChief(threadId: string): Promise<void> {
    const chief = deps.chief();
    if (chief?.id()) await chief.adopt(threadId);
    else await bb.sdk.threads.update({ threadId, parentThreadId: null });
  }
  /** Close a task, as the user's Close press does: refused while a worktree still holds work, unless anyway. */
  async function closeTask(threadId: string, anyway: boolean): Promise<{ closed: boolean; left: Left[] }> {
    const task = await readTask(threadId);
    const end = (id: string) => updateTask(id, (latest) => ({ ...latest, ended: Date.now() }));
    // A thread closed in bb already: the press only says that the work it left is ended too.
    if ((await bb.sdk.threads.get({ threadId })).archivedAt) {
      if (task) await end(threadId);
      return { closed: true, left: [] };
    }
    const open = new Set(await store.openThreads());
    // The end of a swarm closes its parts: what their worktrees hold counts as the lead's own.
    const parts = Object.values(task?.swarm?.threads ?? {}).filter((id) => open.has(id));
    const left = await deps.workLeft(threadId, task);
    for (const part of parts) left.push(...(await deps.workLeft(part, await readTask(part))));
    if (left.length > 0 && !anyway) return { closed: false, left };
    await releaseLiveChildren(threadId, open, new Set(parts));
    // Archived first: bb then refuses every message to the thread. Stopped
    // second, so a session that works ends now and not 30 seconds later.
    await bb.sdk.threads.archive({ threadId });
    // A write that fails still leaves no archived session at work.
    await Promise.resolve(task ? end(threadId) : null).finally(() => bb.sdk.threads.stop({ threadId }));
    for (const part of parts) await end(part).finally(() => bb.sdk.threads.stop({ threadId: part }));
    return { closed: true, left };
  }
  // A task opened again in bb is no longer ended, so work closed there before it lands asks the user once more.
  bb.events.on("thread.unarchived", async ({ thread }) => {
    if ((await readTask(thread.id))?.ended) await updateTask(thread.id, (latest) => ({ ...latest, ended: null }));
  });
  async function openTask(threadId: string): Promise<null> {
    await bb.sdk.threads.unarchive({ threadId });
    await updateTask(threadId, (latest) => ({ ...latest, ended: null }));
    return null;
  }

  /**
   * The user's Defer press: the task holds until their word brings it back, and asks nothing of them or the chief.
   * A session at work is told, by a notice that is not their word, to end its turn at a safe point.
   */
  async function deferTask(threadId: string): Promise<Task> {
    const task = await updateTask(threadId, (latest) => ({
      ...latest,
      hold: { how: HoldHow.deferred, by: "user", why: DEFERRED_BY_PRESS, at: Date.now(), resumes: "user", quote: null },
    }));
    if (isWorking(await bb.sdk.threads.get({ threadId }))) {
      await deps.notice(
        threadId,
        {
          title: "The user deferred this task",
          lines: ["Bring what you are on to a safe point: commit what is verified, record the step with visor_step and your notes with visor_carry_over."],
          next: "Start nothing new, and end your turn with one line. The user's word brings the task back.",
        },
        { mode: "steer-if-active" },
      );
    }
    // After the notice, so a stop that fails leaves no deferred session at work.
    await deps.stopLanding(threadId);
    return task;
  }

  const handlers = {
    task_get: ({ threadId }: { threadId: string }) => readTask(threadId),
    tasks_all: () => allTasks(),
    notifications_get: async () => ({ on: await channelsOn(bb) }),
    notifications_set: async ({ on }: z.output<(typeof rpcContract)["notifications_set"]["input"]>) => {
      await setChannels(bb, on);
      return { on: await channelsOn(bb) };
    },
    task_close: ({ threadId, anyway }: z.output<(typeof rpcContract)["task_close"]["input"]>) => closeTask(threadId, anyway),
    task_open: ({ threadId }: z.output<(typeof rpcContract)["task_open"]["input"]>) => openTask(threadId),
    task_defer: ({ threadId }: z.output<(typeof rpcContract)["task_defer"]["input"]>) => deferTask(threadId),
    step_set: async ({ threadId, index, state }: z.output<(typeof rpcContract)["step_set"]["input"]>) => {
      const task = await store.requireTask(threadId);
      const step = task.steps[index];
      if (!step) throw new Error(`No step ${index + 1}`);
      if (step.owner !== "you") throw new Error(`Step ${index + 1} is Claude's`);
      const written = await updateTask(threadId, (latest) => ({
        ...latest,
        steps: latest.steps.map((each, at) => (at === index ? byUser(each, state, null) : each)),
      }));
      const unmirrored = await deps.mirrorSteps(threadId);
      if (unmirrored && state !== "done") await deps.tell(threadId, [unmirrored]);
      if (state === "done") {
        const landed = hasLanded(written);
        const next = progressOf(written.steps, landed).next;
        await deps.tell(threadId, [
          `I did step ${index + 1}: ${step.title}.`,
          next
            ? next.step.owner === "claude"
              ? `Go on with step ${next.number}: ${next.step.title}.`
              : `Step ${next.number} is mine too.`
            : landed
              ? "That was the last step after the landing: end your turn, and the task closes by itself."
              : `That was the last step. ${REPORT[task.kind]}.`,
          ...(unmirrored ? [unmirrored] : []),
        ]);
      }
      return written;
    },
  };

  const commands: Command[] = [
    {
      name: "show",
      usage: [["bb visor show <thread-id>", "Print the thread's task as JSON"]],
      help: { summary: "Print a thread's task", usage: "bb visor show <thread-id>" },
      reads: true,
      thread: true,
      run: async ([threadId]) => ({ exitCode: 0, stdout: JSON.stringify(await readTask(threadId!), null, 2) }),
    },
    {
      // The edit hook (gate-read-only.sh) reads it: an answer or mechanic task, and the session that drafts a review, edit no repo;
      // a change task edits once its intent is found and its steps are in force, and only on a worktree, never in a project's
      // git checkout, whose branch its commits would land on. The hook names each main checkout the call writes in.
      // A thread with no task edits as before.
      name: "edits",
      usage: [["bb visor edits <thread-id> [<checkout>...]", "Print whether the thread may edit a repo, and write in these main checkouts: yes, or no and why"]],
      help: { summary: "Print whether a thread may edit a repo, and write in these main checkouts: yes, or no and why", usage: "bb visor edits <thread-id> [<checkout>...]" },
      reads: true,
      thread: true,
      async run([threadId, ...checkouts]) {
        const task = await readTask(threadId!);
        const inMain = async (held: Task): Promise<string | null> => {
          const refusals = await Promise.all(checkouts.map((checkout) => deps.mainCheckoutRefusal(threadId!, held, checkout)));
          return refusals.filter(Boolean).join(" ") || null;
        };
        const why =
          task?.kind === "mechanic"
            ? `${MECHANIC_RUNS} Write notes under $BB_THREAD_STORAGE or the temp folder.`
            : task?.kind === "answer"
            ? "This is an answer task: it reads repos and edits none. Write notes and drafts under $BB_THREAD_STORAGE or the temp folder. When the answer needs a repo changed, name the change as the answer's change line: the user's Build it press makes it a change task. On the user's words, call visor_switch."
            : !task && (await deps.isReviewing(threadId!))
              ? "This session drafts a review of a colleague's pull request: it reads its worktree of the pull request's head branch and edits none. Put notes under $BB_THREAD_STORAGE."
              : task
                ? (editRefusal(task) ?? ((await deps.inCheckout(threadId!)) ? IN_CHECKOUT : await inMain(task)))
                : null;
        return { exitCode: 0, stdout: why ? `no\n${why}` : "yes" };
      },
    },
    {
      // The question hook (gate-unanswered.sh) reads it before it holds a tool call: a text the plugin sent on a press
      // looks typed in a session's transcript, and only a task's session owes its chat an answer.
      name: "wrote",
      usage: [["bb visor wrote <thread-id> <words>", "Print whether the user typed the words in the task's chat, after its ask: yes or no"]],
      help: { summary: "Print whether the user typed the words in a task's chat, after its ask: yes or no", usage: "bb visor wrote <thread-id> <words>" },
      reads: true,
      thread: true,
      async run([threadId, words]) {
        if (!words) return null;
        const wrote = (await readTask(threadId!)) !== null && (await typedAfterAsk(bb, threadId!, words));
        return { exitCode: 0, stdout: wrote ? "yes" : "no" };
      },
    },
    {
      // bin/ui-gallery reads it: a part of a swarm draws only the surfaces it changed, and counts its change from the swarm's branch.
      name: "part",
      usage: [["bb visor part <thread-id>", "Print the swarm's branch when the thread builds a part of one, then whole when its split lets it run a suite in full; else no"]],
      help: { summary: "Print whether a thread builds a part of a swarm, and its swarm's branch", usage: "bb visor part <thread-id>" },
      reads: true,
      thread: true,
      async run([threadId]) {
        const part = (await readTask(threadId!))?.part;
        return { exitCode: 0, stdout: part ? [part.branch, ...(part.wholeRuns ? ["whole"] : [])].join("\n") : "no" };
      },
    },
    {
      name: "keys",
      usage: [["bb visor keys <thread-id> <KEY>...", "Set the task's ticket keys"]],
      help: { summary: "Set a task's ticket keys", usage: "bb visor keys <thread-id> <KEY>..." },
      reads: false,
      thread: true,
      async run([threadId, ...keys]) {
        if (keys.length === 0) return null;
        await updateTask(threadId!, (task) => ({ ...task, keys }));
        return { exitCode: 0, stdout: "Set." };
      },
    },
    {
      name: "set",
      usage: [["bb visor set <thread-id> <json>", "Replace the task (for testing)"]],
      help: { summary: "Replace a thread's task (for testing)", usage: "bb visor set <thread-id> <json>" },
      reads: false,
      thread: true,
      async run([threadId, json]) {
        const parsed = taskSchema.safeParse(parseJson(json));
        if (!parsed.success) return { exitCode: 1, stderr: parsed.error.message };
        // First, so that a send on its way for the task before never reads the new one.
        await deps.dropSent(threadId!);
        await store.replaceTask(threadId!, parsed.data);
        // The interview lives under its own key: a task set with one replaces it there too.
        const { interview } = parsed.data;
        if (interview) await store.updateInterview(threadId!, () => ({ interview, out: null }));
        return { exitCode: 0, stdout: "Set." };
      },
    },
  ];

  /**
   * Make an answer task a change task (switch.ts): the session is told to find the change's intent. The rules are read
   * again on the task as it stands in its turn, so a second switch or an Agree since the caller's read throws
   * SwitchRefused and writes nothing; still throws, and writes nothing, when what the caller read no longer holds. A change task reads and takes its tickets, or has its card created, as visor_begin does for one.
   */
  async function switchToChange(threadId: string, change: string, still: (latest: Task) => void = () => {}): Promise<string> {
    const task = await store.restartTask(threadId, (latest) => {
      const refusal = switchRefusal(latest, null, true);
      if (refusal) throw new SwitchRefused(refusal);
      still(latest);
      return switched(latest);
    });
    const ticketsSay = await deps.tickets(threadId, task).catch((cause) => {
      bb.log.warn(`tickets not read or taken: ${String(cause)}`);
      return null;
    });
    const context = await handContext(threadId).catch(
      (cause) => `Your standing context could not be read (${messageOf(cause).split("\n")[0]}). Call visor_context before you plan or build.`,
    );
    return [...(ticketsSay ? [ticketsSay] : []), switchedText(change), ...(context ? [context] : [])].join("\n\n");
  }

  async function propose<Kind extends "plan" | "built" | "answer" | "pulls" | "replies" | "outgoing">(
    threadId: string,
    kind: Kind,
    fill: (task: Task, version: number) => Task,
  ): Promise<number> {
    let version = 1;
    await updateTask(threadId, (task) => {
      version = (task[kind]?.version ?? 0) + 1;
      return fill(task, version);
    });
    return version;
  }

  return { ...store, notifier, handlers, commands, propose, closeTask, waitTargetOf, nameUnnamedWaits, switchToChange, saidToTask };
}

export type Tasks = ReturnType<typeof createTasks>;
