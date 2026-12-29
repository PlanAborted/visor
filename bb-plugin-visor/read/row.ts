// What a task's row says: one plain sentence of where the task stands, the few words of it a one-line row has room
// for, and its mark. Every surface that names a task's state in a line reads it here, so no two tell another story.
// Whose move it is stays moveOf's (move.ts); this file says it.
import { CheckingState, HoldHow, LandStage, timeOf, type SlackColleague, type Task } from "../model/index.js";
import { asksOf, commentsOnYou, draftsToOpen, livePulls, pullsToUpdate, type AskKind } from "./asks.js";
import { waitingDecisions } from "./held.js";
import { drawnOf, waitingRound } from "./brainstorm.js";
import { currentOf } from "./interview.js";
import { landingLine } from "./landing.js";
import { textDiffers } from "./merge.js";
import {
  CARD_IN_THREAD, CHECK_RUNS, checksWaitOutside, DEFERRED_ENDING, GOES_ON, hasLanded, HELD, LANDING_UNSET, LANDS_AFTER, lowerFirst, pausedByUser, progressOf, supervisorName,
  pullWaitOf, READS_CODE, SETUP_FAILED, SLOT_WAIT, STARTS_TASK, leadWait, stepTimeOf, stoppedShort, TICKET_READS_WAIT, UNNAMED_WAIT, commandName, MoveFact, Nobody, TURN_TEXT, upperFirst, whoOf, whoOfNote, type Move, type WaitingItem,
} from "./move.js";
import { runningGo } from "./goes.js";
import { doneAt } from "./sidebar.js";
import { countIn, partsIn, partsLeft } from "./split.js";
import { clockOf, comingSaid } from "./time.js";
import { A_REVIEWER, reviewersOf } from "./wait.js";
import { plainWords } from "./spoken.js";
import { isLimit, type TurnFacts } from "./turn.js";

/** The marks of a row, by the name the design system draws each under (app/ui). */
export const RowMark = { you: "you", saw: "saw", stop: "stop", work: "work", wait: "wait", past: "past", aside: "aside", todo: "todo", none: "none" } as const;
export type RowMark = (typeof RowMark)[keyof typeof RowMark];

export interface RowSaid {
  mark: RowMark;
  /** The sentence: what waits on the user, what goes on, who has it, or how it ended. */
  say: string;
  /** The same in the few words a one-line row holds at its right. */
  fact: string;
  /** When it ended, in ms, for a task that is over: the surface writes the hour in its own clock. Null otherwise. */
  at: number | null;
}

/** Who has a move that is not the user's to take: the plugin sends Claude on, the chief decides or steers, a swarm's lead decides for its part, or one of the two was not told of it yet. */
export const TakenBy = { plugin: "plugin", decides: "decides", steers: "steers", waits: "waits", lead: "lead", leadWaits: "lead-waits" } as const;
export type TakenBy = (typeof TakenBy)[keyof typeof TakenBy];

/** A row as this read takes it: a queued item names its kind and what waits, any other row is read on its move. */
export interface SaidRow {
  task: Task | undefined;
  move: Move;
  kind?: AskKind | null;
  item?: WaitingItem;
  thread?: { id: string; status?: string; archivedAt?: number | null };
  /** The people list, which names a reviewer by more than their login. */
  people?: readonly SlackColleague[];
  /** What holds the session's next turn, which says why and until when (turn.ts). */
  turn?: TurnFacts | null;
}

/** A row's words. A session's own among them (a step's title, a question, a note) lose their marks here, for every row. */
const said = (mark: RowMark, say: string, fact: string = lowerFirst(say), at: number | null = null): RowSaid => ({ mark, say: plainWords(say), fact: plainWords(fact), at });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Where the steps stand, as a row says it: "Step 2 of 5". Null once every step is done. */
function stepSaid(task: Task): string | null {
  const { next, total } = progressOf(task.steps, hasLanded(task));
  return next ? `Step ${next.number} of ${total}` : null;
}

const MERGED = "Merged. ";
/** Where the steps stand while Claude works on one of them, with no word on what runs: "Merged. Step 8 of 8". Null on any other move. */
export function atStep(task: Task, move: Pick<Move, "text">): string | null {
  const step = / step \d+$/.test(move.text) ? stepSaid(task) : null;
  return step && `${hasLanded(task) ? MERGED : ""}${step}`;
}

const STOPPED_IN: Record<string, string> = {
  [LandStage.rebase]: "it conflicts with main",
  [LandStage.check]: "the check fails",
  [LandStage.land]: "the land command fails",
  [LandStage.fastForward]: "main moved",
};
function notMerged(task: Task): string {
  const stage = task.landTrail.filter((entry) => entry.stage !== LandStage.rest).at(-1)?.stage;
  return `Not merged: ${(stage && STOPPED_IN[stage]) ?? "the landing stopped"}`;
}

const ASKED: Record<AskKind, (task: Task, item: WaitingItem | undefined) => string> = {
  question: (task, item) => {
    const open = waitingDecisions(task).filter((each) => each.command === null);
    const asked = open.find((each) => item?.kind === "question" && each.id === item.id) ?? open[0];
    return asked?.short ?? asked?.plain ?? asked?.question ?? "A question for you";
  },
  go: (task, item) => {
    const open = waitingDecisions(task).filter((each) => each.command !== null);
    const asked = open.find((each) => item?.kind === "question" && each.id === item.id) ?? open[0];
    // A Go kept before its target was read says what it does, in the session's words.
    return asked?.go ? `A command for ${asked.go.target.name}` : (asked?.question ?? "A command to run");
  },
  react: (task) => {
    const waits = waitingRound(task.interview);
    const scenes = waits ? drawnOf(waits.round).length : 0;
    if (waits?.round.draft) return scenes > 0 ? "Is it getting closer?" : "Is this what you want?";
    return `${plural(scenes, "scene")} to look at`;
  },
  answer: (task) => {
    const current = task.interview && currentOf(task.interview);
    return current ? (current.title ?? current.plain ?? current.question) : "Is this what you want?";
  },
  plan: (task) => {
    const choices = task.plan?.body.decisions?.length ?? 0;
    return choices > 0 ? `Plan ready, ${plural(choices, "choice")}` : "Plan ready";
  },
  built: (task) => {
    const body = task.built!.body;
    const unmet = body.doneWhen.filter((line) => !line.met).length;
    if (unmet > 0) return `Finished, ${plural(unmet, "requirement")} not met`;
    const unchecked = body.unverified.length + body.notDone.length;
    return unchecked > 0 ? `Finished, ${plural(unchecked, "thing")} not checked` : "Finished, all checked";
  },
  agree: () => "The answer is ready",
  open: (task) => {
    const opens = draftsToOpen(task).length;
    const updates = pullsToUpdate(task).length;
    if (opens > 0 && updates > 0) return `${plural(opens, "pull request")} to open, ${updates} to update`;
    return updates > 0 ? `${plural(updates, "pull request")} to update` : `${plural(opens, "pull request")} to open`;
  },
  post: (task) => {
    const replies = task.replies?.body.replies.length ?? 0;
    return replies === 0 ? "A correction to post" : `${plural(replies, "reply", "replies")} to post`;
  },
  send: () => "A message to send",
  merge: (task) => (livePulls(task).some(textDiffers) ? "Approved, its text differs" : "Approved, not merged"),
};

/** What broke on a task's pull requests, in the order moveOf takes it: as it reads with nobody on it, and once the plugin sent Claude on. */
function pullBroken(task: Task): { stands: string; goesOn: string } | null {
  const live = livePulls(task);
  if (live.some((pull) => pull.checks === "failing" && !checksWaitOutside(pull))) return { stands: "Its checks fail on GitHub", goesOn: "Fixing its failed checks" };
  const conflicting = live.find((pull) => pull.conflict);
  if (conflicting) return { stands: `Conflicts with ${conflicting.base ?? "main"}`, goesOn: `Brings it up to date with ${conflicting.base ?? "main"}` };
  const comments = live.map(commentsOnYou).find((n) => n > 0);
  if (comments) return { stands: `${plural(comments, "comment")} to answer`, goesOn: `${plural(comments, "comment")}: writes ${comments === 1 ? "a reply" : "the replies"}` };
  return live.some((pull) => pull.changesAsked) ? { stands: "Changes asked, not made yet", goesOn: "Changes asked: works on them" } : null;
}

/** A session that rests again where the plugin had sent it on, with no reason given: where, or what stands still meanwhile. */
export function unsaidSaid(task: Task, move: Pick<Move, "action">): string {
  const [step] = / step \d+$/.exec(move.action?.next ?? "") ?? [];
  if (step) return `Rests on${step}, no reason given`;
  const stands = task.checking?.state === CheckingState.refused ? "Its checks failed" : pullBroken(task)?.stands;
  return stands ? `${stands}, Claude rests` : "Rests, no reason given";
}

/**
 * Whether a move of the user's is a failure, the one thing the red cross means: a turn that ended on an error, a message
 * that did not reach the session, a workspace bb could not make, a landing that stopped, and an end that landed nothing.
 */
export const isStop = (task: Task | undefined, move: Move): boolean =>
  move.group === "needs-you" && (move.fact === MoveFact.failed || move.fact === MoveFact.undelivered || move.nobody === Nobody.closedPull || move.nobody === Nobody.closedThread || move.text === SETUP_FAILED || (task?.land?.state === "stopped" && move.tab === "built" && move.ask === "do"));

/** What a hold of the session's turn says, with why and until when where bb gives them. */
export function turnSaid({ move, turn }: Pick<SaidRow, "move" | "turn">): RowSaid | null {
  const { fact } = move;
  if (!fact || fact === MoveFact.runs || fact === MoveFact.prompts || fact === MoveFact.quiet || fact === MoveFact.rests || fact === MoveFact.unsaid) return null;
  const until = turn?.until ? ` at ${clockOf(turn.until)}` : "";
  switch (fact) {
    case MoveFact.failed: return said(RowMark.stop, "Stopped on an error", "stopped");
    case MoveFact.undelivered: return said(RowMark.stop, TURN_TEXT[fact], "message not sent");
    case MoveFact.retries: return turn && isLimit(turn)
      ? said(RowMark.wait, until ? `At Claude's limit, goes on${until}` : "Claude's limit is reached", until ? `goes on${until}` : "limit reached")
      : said(RowMark.wait, `Tries again${until}, after an error`, `tries again${until}`);
    case MoveFact.asleep: return said(RowMark.wait, "The laptop slept, goes on once it is awake", "the laptop");
    case MoveFact.queued: return turn?.reason ? said(RowMark.wait, "For another task to end its turn", "a free place") : said(RowMark.work, "Starts its next turn");
    case MoveFact.stopping: return said(RowMark.work, "Claude is stopping", "stopping");
    case MoveFact.setsUp: return said(RowMark.work, "Makes the folder it works in", "getting ready");
    case MoveFact.host: return said(RowMark.wait, "For its machine to answer", "its machine");
  }
}

/** The longest who a sentence names whole: a name and what it owes fit it, where a note stored as prose gives way to its short form. */
const WHO_SAID_MAX = 40;
const whoSaid = (note: string | null): string => (whoOfNote(note).length > WHO_SAID_MAX ? whoOf(note) : whoOfNote(note) || "someone else");

/** What nobody is on, so it is the user's: what stands still, in a few words. */
function nobodySaid(task: Task, { nobody }: Pick<Move, "nobody">): RowSaid {
  switch (nobody!) {
    case Nobody.blocked: return said(RowMark.you, "GitHub blocks the merge");
    case Nobody.unasked: return said(RowMark.you, livePulls(task).some((pull) => pull.review === "approved") ? "Approved, not ready to merge" : "Who reviews it?");
    case Nobody.checks: return said(RowMark.you, "GitHub's checks run past a day");
    case Nobody.closedPull: return said(RowMark.stop, "Closed, not merged");
    case Nobody.closedThread: return said(RowMark.stop, "Closed before it landed");
    case Nobody.noLink: return said(RowMark.you, `${upperFirst(whoSaid(progressOf(task.steps, hasLanded(task)).next?.step.note ?? null))}: did it come?`);
  }
}

function yours({ task, move, kind, item }: SaidRow): RowSaid {
  if (move.fact === MoveFact.prompts) return said(RowMark.you, `The terminal asks: ${runningGo(task)?.goAsks?.text ?? "an answer"}`, "asks in the terminal");
  if (move.text === CARD_IN_THREAD || !task) return said(RowMark.you, "Asks you in its chat");
  if (move.fact === MoveFact.rests) return said(RowMark.you, move.nobody ? `${move.text}: did it come?` : move.text);
  if (move.action) return said(RowMark.you, unsaidSaid(task, move), "no reason given");
  if (move.nobody) return nobodySaid(task, move);
  if (isStop(task, move)) return said(RowMark.stop, move.text === SETUP_FAILED ? "Did not start" : notMerged(task));
  if (pausedByUser(task, move)) return said(RowMark.aside, "Paused by you", "paused");
  if (move.text === HELD) return said(RowMark.you, `The chief ${task.hold?.how === HoldHow.stopped ? "stopped" : "paused"} it: go on?`);
  const asked = kind ?? asksOf(task).find((each) => each.text === move.text)?.entry.kind;
  if (asked) return said(RowMark.you, ASKED[asked](task, item));
  if (move.text === LANDING_UNSET) return said(RowMark.you, "How does it reach main?");
  if (stoppedShort(task)) return said(RowMark.you, `Left undone: ${task.finished!.left[0]}`);
  const next = progressOf(task.steps, hasLanded(task)).next;
  return said(RowMark.you, next ? `Yours: ${next.step.title}` : move.text);
}

/** The lines of a working move whose own words would name the machine: every other one is said without its "Claude". */
const WORKING: Record<string, string> = {
  [STARTS_TASK]: "Reads what you asked",
  [CHECK_RUNS]: "Checking the finished work",
  [DEFERRED_ENDING]: "Put off by you, Claude is stopping",
  "Claude is working": "Working",
  [GOES_ON]: "Goes on by itself",
  "Claude revises the plan": "Changes the plan as asked",
  "Claude proposes the plan again": "Writes the plan again",
  "Claude drafts the plan": "Plans the change",
  [READS_CODE]: "Reads the ticket and the code",
};
/** The landing's wait for the session to end its turn: nothing of the landing runs yet. */
const LANDING_RESTS = landingLine(LandStage.rest).text;
/** The few words of a working line that is too long for the right end of a row. */
const WORKING_FACT: Record<string, string> = { [CHECK_RUNS]: "checks run", [READS_CODE]: "reads the code" };

function atWork({ task, move, thread }: SaidRow): RowSaid {
  if (move.fact === MoveFact.runs) return said(RowMark.work, `${commandName(runningGo(task)!)} runs`, "a command runs");
  if (move.fact === MoveFact.quiet) return said(RowMark.work, `${(task && stepSaid(task)) ?? "At work"}, quiet since ${clockOf(move.since!)}`, "quiet");
  if (task?.swarm && partsLeft(task).length > 0) return said(RowMark.work, partsIn(task.swarm), countIn(task.swarm));
  const own = WORKING[move.text];
  if (own) return said(RowMark.work, own, WORKING_FACT[move.text]);
  if (!task) return said(RowMark.work, "Working");
  if (task.land?.state === "blocked" && move.tab === "built") {
    // Claude fixes it while its session works; once it rests the plugin tries the landing again.
    const works = thread === undefined || thread.status === "active" || thread.status === "starting";
    return said(RowMark.work, `Not on main yet: ${works ? "fixing it" : "tries again"}`, works ? "fixing it" : "tries again");
  }
  if (task.part && move.text.startsWith("Landing:")) return said(RowMark.work, "Joins the other parts");
  if (move.text === LANDING_RESTS) return said(RowMark.work, "Merges once Claude is done", "goes to main");
  if (move.text.startsWith("Landing:")) return said(RowMark.work, "Last check before main", "goes to main");
  if (move.text.startsWith("The plugin pushes")) return said(RowMark.work, "Pushes the fix");
  const at = atStep(task, move);
  if (at) {
    const helpers = /^Claude's (?:(\d+) helpers|helper)/.exec(move.text);
    const beside = move.text.startsWith("Claude runs a command") ? ": a command runs" : helpers ? `: ${plural(Number(helpers[1] ?? 1), "helper")} at work` : "";
    return said(RowMark.work, `${at}${beside}`, lowerFirst(at.replace(MERGED, "")));
  }
  return said(RowMark.work, upperFirst(move.text.replace(/^Claude /, "")));
}

/** A task that waits on an ask of the user's in another task, by that task's name: who has it is the user, and where. */
export const heldByYou = (name: string): RowSaid => said(RowMark.wait, `You, in ${name}`, "you");

function pullSaid(task: Task, people: readonly SlackColleague[]): RowSaid | null {
  const live = livePulls(task);
  const waits = live.map((pull) => ({ pull, wait: pullWaitOf(pull) }));
  const has = (kind: ReturnType<typeof pullWaitOf>) => waits.find(({ wait }) => wait === kind)?.pull;
  const outside = has("outside")?.outside;
  if (outside) return said(RowMark.wait, `${upperFirst(whoOfNote(outside.who))}: failed checks`, whoOf(outside.who));
  if (has("checks")) return said(RowMark.wait, "GitHub: the checks", "GitHub checks");
  const again = has("again");
  const reviewed = again ?? has("review");
  if (reviewed) {
    const who = reviewersOf(task, reviewed, people);
    if (who === A_REVIEWER) return again ? said(RowMark.wait, "The reviewer: a second look", "second look") : said(RowMark.wait, "The review", "the review");
    return said(RowMark.wait, `${upperFirst(who)}: ${again ? "a second look" : "the review"}`, who);
  }
  return null;
}

function savedSaid(task: Task): RowSaid {
  const first = task.asked?.first;
  if (!first) return said(RowMark.aside, "Not started yet");
  return first.metAt === null ? said(RowMark.aside, `First: ${whoOfNote(first.text)}`, "not started") : said(RowMark.aside, "Ready to start");
}

function waiting({ task, move, people = [] }: SaidRow): RowSaid {
  if (!task) return said(RowMark.wait, move.text);
  if (task.hold?.saved) return savedSaid(task);
  if (move.fact === MoveFact.rests) return said(RowMark.wait, `The ${supervisorName(task)}: ${lowerFirst(task.rest!.needs)}`, `the ${supervisorName(task)}`);
  if (task.hold?.how === HoldHow.deferred) return said(RowMark.aside, "Put off by you", "by you");
  if (task.hold) return task.hold.by === "user" ? said(RowMark.aside, "Paused by you", "paused") : said(RowMark.wait, `Paused by the ${task.hold.by}: ${task.hold.why}`, `the ${task.hold.by}`);
  if (move.text === TICKET_READS_WAIT) return said(RowMark.work, "Reads the tickets");
  if (move.text.startsWith(SLOT_WAIT)) return said(RowMark.wait, `Its turn to test, after ${move.text.slice(SLOT_WAIT.length + 1)}`, "a test run");
  const ahead = task.land?.ahead?.title;
  if (ahead && move.text.startsWith(LANDS_AFTER)) return said(RowMark.wait, `Its turn, after ${ahead}`, `after ${whoOf(ahead)}`);
  if (move.tab === "pulls") return pullSaid(task, people) ?? said(RowMark.wait, move.text);
  const next = progressOf(task.steps, hasLanded(task)).next?.step;
  const tied = leadWait(task.waits);
  const ticket = next?.state === "waiting" ? next.waitsOnTicket : null;
  if (ticket) return said(RowMark.wait, `${ticket.key}: ${ticket.statuses.join(" or ")}`, ticket.key);
  const until = next?.state === "waiting" ? stepTimeOf(next, task.waits) : tied ? timeOf(tied) : null;
  if (until !== null) return said(RowMark.wait, `Until ${comingSaid(until)}`);
  const who = next?.state === "waiting" ? (next.waitsOnName ?? next.note) : tied ? (tied.onName ?? UNNAMED_WAIT) : null;
  if (who === null) return said(RowMark.wait, "For someone else", "someone else");
  const after = task.land?.state === "stopped" ? ", then it merges" : "";
  return said(RowMark.wait, `For ${whoSaid(who)}${after}`, whoOf(who));
}

function over({ task, move, thread }: SaidRow): RowSaid {
  if (!task) return said(RowMark.none, "Done");
  const at = doneAt(task, { id: "", parentThreadId: null, ...thread });
  if (task.part && hasLanded(task)) return said(RowMark.past, "Done, in the swarm's branch", "done");
  if (task.land?.state === "landed" || (task.opened.length > 0 && task.opened.every((pull) => pull.state === "merged"))) return said(RowMark.past, "Merged", undefined, at);
  if (task.answer?.status === "approved") return said(RowMark.past, "Answered", undefined, at);
  if (task.finished) return said(RowMark.past, "Done as you asked", "done", at);
  if (hasLanded(task)) return said(RowMark.past, "Done, no code changed", "no code changed", at);
  if (move.text === "Closed") return said(RowMark.past, "Ended by you", "ended", at);
  return said(RowMark.past, "Done", undefined, at);
}

function taken(row: SaidRow, by: TakenBy): RowSaid {
  if (by === TakenBy.decides) return said(RowMark.work, "The chief decides it for you", "the chief decides");
  if (by === TakenBy.lead) return said(RowMark.work, "The lead decides it", "lead has it");
  if (by === TakenBy.waits) return said(RowMark.wait, "Waits for the chief", "for the chief");
  if (by === TakenBy.leadWaits) return said(RowMark.wait, "Waits for the lead", "for the lead");
  if (by === TakenBy.steers) return said(RowMark.work, "The chief helps Claude go on", "the chief helps");
  const refused = row.task?.checking?.state === CheckingState.refused ? "Fixing its failed checks" : null;
  return said(RowMark.work, refused ?? (row.task && pullBroken(row.task)?.goesOn) ?? "Goes on by itself", refused ? "fixing its checks" : "goes on");
}

const BY_GROUP: Record<Move["group"], (row: SaidRow) => RowSaid> = { "needs-you": yours, working: atWork, waiting, resting: over };

/** What a row says. `by` is who has the move when the chief's queue leaves it to someone else (takenBy, queue.ts). */
export const rowSaid = (row: SaidRow, by: TakenBy | null = null): RowSaid => (by ? taken(row, by) : (turnSaid(row) ?? BY_GROUP[row.move.group](row)));
