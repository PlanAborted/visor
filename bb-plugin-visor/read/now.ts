// What works on a thread right now, folded from its events as bb stores them (`threads.events.list`, `bb thread log
// --json`). The fold takes one event at a time, so the host keeps one per thread and feeds it each new page of events
// (domains/sessions/now.ts); nowOf reads what it holds.
import { RunningWhat, TurnState, type Now, type Running, type SaidLine, type Task, type Thought } from "../model/index.js";
import { hasLanded, MoveFact, progressOf, type Move } from "./move.js";
import { plainWords, spokenOf, tellable, thoughtOf } from "./spoken.js";
import { lastedFor } from "./time.js";

/** The fields of a stored thread event the fold reads. */
export interface ThreadEvent {
  seq: number;
  type: string;
  createdAt: number;
  /** Which turn the event is of: a message to the thread is of none. */
  scope?: { kind: string; turnId?: string };
  data?: {
    item?: {
      type: string;
      id: string;
      text?: string;
      /** A thought's paragraphs, whole once it ended. */
      content?: string[];
      label?: string;
      background?: boolean;
      command?: string;
      tool?: string;
      description?: string;
      taskType?: string;
      path?: string;
      parentToolCallId?: string | null;
      presentation?: { label?: { pending?: string }; title?: string };
    };
  };
}
type Item = NonNullable<NonNullable<ThreadEvent["data"]>["item"]>;

/** bb's event types the fold reads. */
export const EventType = {
  turnStarted: "turn/started",
  turnCompleted: "turn/completed",
  itemStarted: "item/started",
  itemCompleted: "item/completed",
  backgroundCompleted: "item/backgroundTask/completed",
  delegationCompleted: "item/delegation/completed",
} as const;
/** bb's item types the fold names. */
const ItemType = { command: "commandExecution", reasoning: "reasoning", message: "agentMessage", delegation: "delegation", tool: "toolCall", background: "backgroundTask" } as const;
/** bb's task type of a background helper agent, beside a background command. */
const HELPER_TASK = "local_agent";

/** The most lines kept before the last one: the page shows a few and folds the rest. */
const EARLIER_KEPT = 12;
/** A description that is a shell command, not words: it holds what words do not. */
const LOOKS_LIKE_CODE = /[|;&$<>=]|^\s*(cd|bin\/|npm|bun|node|git|python3?|sed|grep|cat|ls|cp|mkdir|timeout|for|until|while)\b|--\w/;

/** What the fold holds between events: one per thread. */
export interface Fold {
  /** The last event folded, so the next read asks only for the events after it. */
  seq: number;
  turn: TurnState;
  /** bb's id of the turn that last started or did something. */
  turnId: string | null;
  /** The event the last turn started at. */
  turnFrom: number;
  /** When the turn last started or ended; null while no event read says so. */
  turnAt: number | null;
  /** The last line said and the ones before it, oldest first. */
  said: SaidLine[];
  /** The turn's latest thought that ended. bb gets no word of a thought before that. */
  thought: Thought | null;
  /** What the turn itself runs and the helper agents it waits on, by bb's item id, in the order it started. */
  inTurn: Map<string, Running>;
  /** The background work that still runs, by bb's item id. */
  jobs: Map<string, Running>;
  /** When the turn last said or did something: it thinks since then, across reasoning items. */
  quietSince: number;
}

export function startFold(): Fold {
  return { seq: 0, turn: TurnState.resting, turnId: null, turnFrom: 0, turnAt: null, said: [], thought: null, inTurn: new Map(), jobs: new Map(), quietSince: 0 };
}

/** What a run is called when its session gave it no words. */
const NoName = { runs: "Runs a command", command: "A command", helper: "A helper agent" } as const;

function runningOf(item: Item, since: number): Running {
  const run = { id: item.id, background: false, code: null, since };
  if (item.type === ItemType.command) return { ...run, what: RunningWhat.command, label: NoName.runs, code: item.command ?? null };
  if (item.type === ItemType.reasoning) return { ...run, what: RunningWhat.thinking, label: "Thinks" };
  if (item.type === ItemType.message) return { ...run, what: RunningWhat.writing, label: "Writes its next line" };
  if (item.type === ItemType.delegation) return { ...run, what: RunningWhat.helper, label: plainWords(item.label ?? item.presentation?.title ?? item.description ?? NoName.helper) };
  if (item.type === ItemType.tool) return { ...run, what: RunningWhat.tool, label: "Calls a tool", code: item.tool ?? null };
  const said = item.presentation?.label?.pending ?? "Works";
  const title = item.presentation?.title ?? item.path ?? null;
  return { ...run, what: RunningWhat.other, label: title ? `${said}: ${title}` : said };
}

function jobOf(item: Item, since: number): Running {
  const described = (item.description ?? "").trim();
  const run = { id: item.id, background: true, code: null, since };
  if (item.taskType === HELPER_TASK) return { ...run, what: RunningWhat.helper, label: plainWords(described) || NoName.helper };
  return LOOKS_LIKE_CODE.test(described) ? { ...run, what: RunningWhat.command, label: NoName.command, code: described } : { ...run, what: RunningWhat.command, label: plainWords(described) || NoName.command };
}

/** Fold one event, in seq order, into what the fold holds. */
export function foldEvent(fold: Fold, event: ThreadEvent): void {
  fold.seq = Math.max(fold.seq, event.seq);
  const item = event.data?.item;
  // The start of a turn can lie before the events read, and each thing the turn starts names it too.
  if (event.type === EventType.turnStarted || event.type === EventType.itemStarted) fold.turnId = event.scope?.turnId ?? null;
  if (event.type === EventType.turnStarted || event.type === EventType.turnCompleted) {
    fold.turn = event.type === EventType.turnStarted ? TurnState.running : TurnState.resting;
    if (event.type === EventType.turnStarted) fold.turnFrom = event.seq;
    // bb folds a finished turn's messages away but its last one, and a link to a folded message finds nothing.
    else fold.said = fold.said.map((line, index) => (index < fold.said.length - 1 && (line.messageSeq ?? 0) > fold.turnFrom ? { ...line, messageSeq: null } : line));
    fold.turnAt = event.createdAt;
    fold.thought = null;
    fold.inTurn.clear();
    fold.quietSince = event.createdAt;
  } else if (event.type === EventType.itemStarted && item) {
    if (item.type === ItemType.background) {
      // A command bb moves to the background goes on: it has run since its own start.
      const moved = item.parentToolCallId ? fold.inTurn.get(item.parentToolCallId) : undefined;
      fold.jobs.set(item.id, jobOf(item, moved?.since ?? event.createdAt));
    }
    // A helper's own commands and reads are the helper's: the turn shows the helper. A helper sent to the background is
    // its background task's, which bb starts beside it, and bb ends its delegation item with no item/completed.
    else if (!item.parentToolCallId && !(item.type === ItemType.delegation && item.background)) fold.inTurn.set(item.id, runningOf(item, item.type === ItemType.reasoning ? fold.quietSince : event.createdAt));
  } else if (event.type === EventType.backgroundCompleted && item) {
    fold.jobs.delete(item.id);
    if (fold.turn === TurnState.running) fold.quietSince = event.createdAt;
  } else if ((event.type === EventType.itemCompleted || event.type === EventType.delegationCompleted) && item && !item.parentToolCallId) {
    fold.inTurn.delete(item.id);
    if (item.type !== ItemType.reasoning) fold.quietSince = event.createdAt;
    else {
      const text = thoughtOf((item.content ?? []).join("\n\n"));
      if (text) fold.thought = { text, at: event.createdAt };
    }
    if (item.type === ItemType.message && item.text?.trim()) {
      const { text, whole } = spokenOf(item.text);
      fold.said.push({ text, at: event.createdAt, messageSeq: whole ? null : event.seq });
      fold.said.splice(0, Math.max(0, fold.said.length - EARLIER_KEPT - 1));
    }
  }
}

const thinksSince = (since: number): Running => ({ id: RunningWhat.thinking, background: false, what: RunningWhat.thinking, label: "Thinks", code: null, since });

export function nowOf(fold: Fold): Now {
  const inTurn = [...fold.inTurn.values()];
  const isHelper = (each: Running) => each.what === RunningWhat.helper;
  // Each helper agent has its own line beside what the session itself does, as background work has.
  const helpers = inTurn.filter(isHelper);
  const own = inTurn.filter((each) => !isHelper(each));
  const doing = own.at(-1) ?? null;
  const saidLast = fold.said.at(-1)?.at === fold.quietSince;
  return {
    turn: fold.turn,
    turnId: fold.turn === TurnState.running ? fold.turnId : null,
    since: fold.turnAt,
    said: fold.said.at(-1) ?? null,
    // A turn with nothing of its own in flight thinks, unless it waits: on a helper it sent, or on its background work
    // once its last act was to say a line, as "I continue when they report".
    doing: fold.turn === TurnState.running ? (doing ?? (helpers.length > 0 || (fold.jobs.size > 0 && saidLast) ? null : thinksSince(fold.quietSince))) : null,
    thought: fold.thought,
    jobs: [...helpers, ...fold.jobs.values(), ...own.slice(0, -1).filter((each) => each.what === RunningWhat.command)],
    earlier: fold.said.slice(0, -1).reverse(),
  };
}

/** What runs, without the background work once bb counts none: a job whose end bb lost stays in the thread's events for good. A turn that seemed to wait for such a job thinks. */
export function countedNow(now: Now, background: boolean): Now {
  if (background) return now;
  const jobs = now.jobs.filter((job) => !job.background);
  const thinks = now.turn === TurnState.running && jobs.length === 0 && now.said;
  return { ...now, jobs, doing: now.doing ?? (thinks ? thinksSince(thinks.at) : null) };
}

/** Whether something of Claude's work runs: at rest with nothing beside it, what it said before is no part of a step. */
export const worksNow = (now: Now): boolean => now.turn === TurnState.running || now.jobs.length > 0;

/** One thing that runs, as the page says it, on one cut line where a next one takes its place or its shell is long (`cut`): what it does, its shell or its tool's name where it has one, and what it is to Claude, for how long. */
export interface RunSaid {
  id: string;
  cut: boolean;
  claim: string;
  code: string | null;
  status: string;
}

/** Keeps a time on one line. */
const NO_BREAK = "\u00a0";
/** The folder a session's shell goes to first, which says nothing of what the command does. */
const GOES_TO = /^\s*cd\s+(?:"[^"]*"|'[^']*'|[^\s;&]+)\s*(?:;|&&|\n)\s*(?=\S)/;

/** What runs, a row each: what the turn does itself, then what runs beside it. `stands` while the task is paused, put off or waits on something else, when Claude waits for none of it. */
export function runsSaid(now: Pick<Now, "turn" | "doing" | "jobs">, stands: boolean, at: number): RunSaid[] {
  const row = (run: Running, status: string): RunSaid => ({ id: run.id, cut: run === now.doing || run.code !== null, claim: run.label, code: run.code && run.code.replace(GOES_TO, ""), status });
  const beside = (run: Running): string => {
    if (!run.background && run.what === RunningWhat.command) return `For ${lastedFor(at - run.since)}`;
    const it = run.what === RunningWhat.helper ? "helper" : "command";
    const so = `for ${lastedFor(at - run.since)}`.replaceAll(" ", NO_BREAK);
    if (now.doing) return `This ${it} runs meanwhile, ${so}`;
    // Between two acts of a turn, Claude can go on at once: it waits for the background once its turn ends.
    return stands || (run.background && now.turn === TurnState.running) ? `This ${it} still runs, ${so}` : `Claude waits for this ${it}, ${so}`;
  };
  return [...(now.doing ? [row(now.doing, `For ${lastedFor(at - now.doing.since)}`)] : []), ...now.jobs.map((job) => row(job, beside(job)))];
}

export function nowAt(events: readonly ThreadEvent[], at: number): Now {
  const fold = startFold();
  for (const event of events) {
    if (event.createdAt > at) break;
    foldEvent(fold, event);
  }
  return nowOf(fold);
}

/**
 * How long one command of the turn runs before the sidebar row says so: past 2 minutes since Claude's last line, a
 * stretch is mostly one command.
 */
export const LONG_COMMAND_MS = 2 * 60_000;

/**
 * How long a turn stays with no word and no act of its own before its row says that it is quiet. A choice, not a measure:
 * long past the time one answer of Claude's takes to come.
 */
export const QUIET_MS = 10 * 60_000;

/** A working row's move, told as what its turn has done for long: one command for LONG_COMMAND_MS or more, or nothing for QUIET_MS or more. */
export function longNowOf(move: Move, task: Task | undefined, now: Now | undefined, at: number): Move {
  const doing = now?.doing;
  if (!task || move.group !== "working" || move.fact || !doing) return move;
  if (doing.what === RunningWhat.thinking && at - doing.since >= QUIET_MS) return { ...move, since: doing.since, fact: MoveFact.quiet };
  if (doing.what !== RunningWhat.command || at - doing.since < LONG_COMMAND_MS) return move;
  const { next } = progressOf(task.steps, hasLanded(task));
  return { ...move, text: next ? `Claude runs a command on step ${next.number}` : "Claude runs a command", since: doing.since, timed: null };
}

/** What a chat says at its end while the user waits: what Claude thinks, or what it waits for, and since when. */
export interface LiveLine {
  waits: boolean;
  text: string;
  /** Whether the wait asks nothing of the user, which the line then says. */
  notYours: boolean;
  since: number | null;
}

const NO_THOUGHT = "Thinking";

const NO_NAME: ReadonlySet<string> = new Set(Object.values(NoName));

function waitForRun([job, ...others]: readonly Running[]): LiveLine {
  const what = job!.what === RunningWhat.helper ? "a helper agent" : "a command";
  const named = NO_NAME.has(job!.label) ? null : tellable(job!.label);
  const says = named ? `Waiting for ${what}: ${named}` : `Waiting for ${what} to end`;
  return { waits: true, text: others.length > 0 ? `${says}, and ${others.length} more` : says, notYours: true, since: job!.since };
}

/**
 * The line at a chat's end, null when nothing runs and nothing waits on the user. A turn thinks, unless it waits on its
 * background work, or runs one command for LONG_COMMAND_MS. asks is what the thread asks of the user, and card whether
 * that is a card in the chat, which holds a turn that runs. Claude's thoughts and the names of its runs go through tellable; what is
 * asked stands as the user reads it on the task's row.
 */
export function liveLineOf(now: Now, asks: { text: string; card: boolean; since: number | null } | null, at: number): LiveLine | null {
  const runs = now.turn === TurnState.running;
  if (asks && (asks.card || !runs)) return { waits: true, text: `Waiting for you: ${asks.text}`, notYours: false, since: asks.since ?? now.since };
  if (!runs || (now.doing === null && now.jobs.length > 0)) return now.jobs.length > 0 ? waitForRun(now.jobs) : null;
  if (now.doing?.what === RunningWhat.command && at - now.doing.since >= LONG_COMMAND_MS) return waitForRun([now.doing]);
  return { waits: false, text: (now.thought && tellable(now.thought.text)) ?? NO_THOUGHT, notYours: false, since: now.since };
}
