// What visor_step and visor_wait refuse, as a rule over the task and the call. The reads it
// needs (the standing context, the user's words, the chief, another thread)
// stay with the tool: the tool reads the user's words before this rule and
// passes the answer in as heard, and reads the chief and the waited-on thread
// only once this rule passed. visor_wait reads its target first and passes it in.
import { NEEDS_MAX, RestOn, type Rest, isDay, isHeldByWait, ticketAt, timeOf, type Step, type StepState, type Task, type TicketWait, type ThreadWait, type Wait } from "../../model/index.js";
import { readWaitEnd, untilText, type WaitTarget } from "../../read/waits.js";
import { doneLines, isAgreed } from "../../read/interview.js";
import { planCovers } from "../../read/tier.js";
import { planShapeRefusal } from "../../read/plan.js";
import { hasLanded, WHO_MAX, whoOfNote, type Move } from "../../read/move.js";
import { logProse } from "../../read/plain.js";
import { comingSaid, yearSaid } from "../../read/time.js";

/** A bb thread id, as a note names one. */
const THREAD_ID = /\bthr_[a-z0-9]+\b/;
/** A ticket key, as a note names one (SHOP-126): it names a task when an open task carries it. */
const TICKET_KEY = /\b[A-Z][A-Z0-9]*-\d+\b/g;
/** A note that names a landing or a merge (a landing page and a merge conflict are neither): with no other target named, the landing is the task's own. */
const LANDING = /\b(lands?|landing(?! page)|landed|merges?(?! conflict)|merged|merging)\b/i;
/** Another target a landing or a merge note can name: a pull request (owner/repo#12, #12, its link), or a fix upstream. Another task is namedTask. */
const OTHER_TARGET = /(\b[\w.-]+\/[\w.-]+#\d+|(^|\s)#\d+\b|https?:\/\/\S+|\bupstream\b)/i;

/** A wait note that names the user as who the step waits on, "the user", "the user's yes", "the user to look" or "your word"; "the user table" names none. */
const NAMES_USER = /\bthe user(?=[.,;:]?\s*$|['’]s\b|\s+to\b)|\byour\b/i;

/** One visor_step call, with the task's own thread and whether the user wrote the quote. */
export interface StepMove {
  threadId: string;
  number: number;
  state: StepState;
  note: string | null;
  proof: string | null;
  /** The raw detail behind proof, with state done. */
  detail?: string | null;
  waitsOn: string | null;
  /** The task's own ticket and the statuses whose read ends the wait. */
  waitsOnTicket?: TicketWait | null;
  quote: string | null;
  /** A session that kept an older visor_step may still give it: true is refused, as a step never waits on the user. */
  onUser: boolean | null;
  /** The quote is in what the user wrote; true when the call needs no quote checked. */
  heard: boolean;
  /** The thread of each other open task, by each ticket key it carries. */
  openKeys: Readonly<Record<string, string>>;
}

/** A step of the user's goes to done only on their words. */
export const isTheirs = (step: Step, state: StepState): boolean => step.owner === "you" && state === "done";

/** Why visor_step refuses this move of the step, or null when the rule lets it through. */
export function stepRefusal(task: Task, step: Step, move: StepMove): string | null {
  const { threadId, number, state, note, proof, waitsOn, quote, onUser, heard } = move;
  const waitsOnTicket = move.waitsOnTicket ?? null;
  // A wait the plugin ends by itself: on another thread, or on a ticket of the task's own.
  const linked = Boolean(waitsOn || waitsOnTicket);
  // A step marked afterLanding runs once the task landed, and the plugin sends the session on to it then.
  if (step.afterLanding && state !== "todo" && !hasLanded(task)) {
    return `Step ${number} runs after this task lands: leave it todo, and hand the Built report over. The plugin sends you on to it once the task landed.`;
  }
  // The landing needs the Built report, which needs every step before it done: a step that waits on it waits for ever.
  if (state === "waiting" && !linked && !isHeldByWait(step, task.waits) && !step.afterLanding && note && LANDING.test(note) && !namedTask(note, move.openKeys, threadId) && !OTHER_TARGET.test(note)) {
    return `Step ${number} would wait on this task's own landing, and the landing waits on the Built report: nothing would move. If it runs only after the landing, propose the plan again with revision, with afterLanding true on it and the step last; then hand the Built report over. If it waits on another task's landing, give that thread in waitsOn.`;
  }
  // A step starts, or is done, only on the plan its tier needs: done without doing passes neither.
  const moving = state === "doing" || state === "done";
  // A changed intent is agreed again before more is built on it.
  if (moving && step.owner === "claude" && task.interview && task.interview.branches.length > 0 && !isAgreed(task.interview)) {
    return "The intent changed and is not agreed again: a question is open, or the intent waits for the user's yes in the Intent stage. Build on it once they agreed.";
  }
  // A plan a step back withdrew was written on the old state: its steps wait until it is proposed again.
  if (moving && step.owner === "claude" && task.plan?.status === "withdrawn") {
    return `Plan v${task.plan.version} was withdrawn: ${task.plan.note ?? "a step back took it back."} Propose the plan again with visor_propose_plan before a step starts.`;
  }
  if (moving && task.tier && !planCovers(task)) {
    return `This task is ${task.tier.level}: ${task.tier.why}. It needs a plan in force at that tier before a step starts: propose it with visor_propose_plan, with revision when a plan is in force.`;
  }
  // An intent agreed again may add a done-when line the plan in force does not serve yet.
  const unserved = moving && step.owner === "claude" && task.plan?.status === "approved" ? planShapeRefusal(task.plan.body, doneLines(task)) : null;
  if (unserved) return `The agreed intent changed since plan v${task.plan?.version}: ${unserved} Propose the plan again with revision.`;
  const theirs = isTheirs(step, state);
  if (theirs && !quote) {
    return `Step ${number} is the user's: it is done on their press on its page (I did it), or when they write so. Mark it done with their words as quote, or end your turn.`;
  }
  if (theirs && !heard) {
    return "That quote is not in what the user wrote to you, to the chief or on a card they answered. Quote their own words exactly, or wait for them.";
  }
  if (state === "done" && !theirs && !proof) return "A step is done only with its proof: what it did and what showed it, in one plain line.";
  // An answer task's proof is the source it read (a path, a link): only a change task's step reads as a plain line.
  const log = state === "done" && !theirs && proof && task.kind !== "answer" ? logProse(proof) : null;
  if (log) return `proof holds ${log}: say in one short plain sentence what the step did and what showed it, and put the commands, totals, commit ids and paths in detail.`;
  if (move.detail && state !== "done") return "detail goes only with state done: leave it out.";
  if (state === "waiting" && !note) return "A waiting step names who or what it waits on, in note.";
  const ticketRefusal = waitsOnTicket ? ticketWaitRefusal(task, state, waitsOn, waitsOnTicket) : null;
  if (ticketRefusal) return ticketRefusal;
  // The plugin wakes a step only through waitsOn or a visor_wait on that task that holds it: a wait on another task named in the note alone is never woken.
  const named = state === "waiting" && !linked && note ? namedTask(note, move.openKeys, threadId) : null;
  if (named && !isHeldByWait(step, task.waits.filter((wait) => wait.on === named.threadId))) {
    return `The note names ${named.label}: a step that waits on another task waits on it through waitsOn, never through its note. Give waitsOn ${named.threadId}, and the plugin wakes you once its task lands or closes.`;
  }
  if (onUser || (state === "waiting" && !linked && note && NAMES_USER.test(note))) {
    return step.owner === "you"
      ? `Step ${number} is the user's: while it waits on them it is theirs to do, and its page has a press that says it is done, so leave it as it is. Mark it waiting only on someone or something else.`
      : `A step never waits on the user: what it needs of them is a card they press, never a word they type. Ask it with visor_ask, with each answer as an option (for a look at a screen "It reads right" and "Something is off", with inPerson true), and leave step ${number} doing: the open question holds the task.`;
  }
  if (waitsOn && (state !== "waiting" || waitsOn === threadId)) return "waitsOn goes with state waiting, and names another thread.";
  // The sidebar says who a wait is on, on one line: from the linked thread when there is one, else from the note.
  if (state === "waiting" && !linked && note && whoOfNote(note).length > WHO_MAX) {
    return `A wait note names only who or what the step waits on, in at most ${WHO_MAX} characters ("Marie", "SHOP-3026", "the partner's key"): the sidebar shows it on one line. Say what happens after the wait in the step's title or check.`;
  }
  return null;
}

/** Why a step may not wait on this ticket, or null: the plugin reads only the task's own tickets, and a ticket already there ends nothing. */
function ticketWaitRefusal(task: Task, state: StepState, waitsOn: string | null, wait: TicketWait): string | null {
  if (state !== "waiting") return "waitsOnTicket goes with state waiting.";
  if (waitsOn) return "A step waits on one thing: a thread in waitsOn, or a ticket in waitsOnTicket.";
  if (!task.keys.includes(wait.key)) {
    return `${wait.key} is not a ticket of this task (${task.keys.join(", ") || "it has none"}): the plugin reads only the task's own tickets. Wait on the task that carries it, in waitsOn.`;
  }
  const ticket = task.tickets.find((each) => each.key === wait.key);
  if (ticket && ticketAt(ticket.status, wait)) return `${wait.key} already reads ${ticket.status}: nothing to wait for. Go on with the step.`;
  return null;
}

/** The other task a note names, by its thread id or by a ticket key an open task carries, or null. */
function namedTask(note: string, openKeys: Readonly<Record<string, string>>, own: string): { label: string; threadId: string } | null {
  const thread = note.match(THREAD_ID)?.[0];
  if (thread && thread !== own) return { label: `thread ${thread}`, threadId: thread };
  const key = note.match(TICKET_KEY)?.find((each) => openKeys[each]);
  return key ? { label: `task ${key}`, threadId: openKeys[key]! } : null;
}

/** One visor_wait call that ties a wait to another thread, with the task's own thread and the target as bb lists it now. */
export interface WaitMove {
  threadId: string;
  on: string;
  until: ThreadWait["until"];
  /** With until step: the other task's step, by its number there. */
  step: number | null;
  /** The task's own step the wait holds, by its number; null for an act that is no step. */
  holds: number | null;
  steps: readonly Step[];
  target: WaitTarget;
  waits: readonly Wait[];
}

const noStep = (holds: number): string => `This task has no step ${holds}: holds names one of your own steps by its number, and is left out for an act that is no step.`;

/** Why visor_wait refuses this wait on a thread, or null when the rule lets it through. */
export function waitRefusal(move: WaitMove): string | null {
  const { threadId, on, until, step, holds, steps, target, waits } = move;
  if (on === threadId) return "A task waits only on another thread.";
  if (holds !== null && !steps[holds - 1]) return noStep(holds);
  if (!target.thread) return `No bb thread ${on}.`;
  if ((until === "step") !== (step !== null)) return "step goes with until step, and until step names the step by its number in that task.";
  if (!target.task && until !== "rests") return `Thread ${on} carries no task: it has no steps and neither lands nor closes as a task does. Wait until it rests.`;
  if (target.task && until === "rests") return `Thread ${on} carries a task, whose session rests between its turns: wait until it lands or closes, or until one of its steps is done.`;
  if (until === "lands" && target.task?.kind !== "change") return `Thread ${on} carries a task that changes no repo, so it never lands: wait until it closes.`;
  const title = step !== null ? target.task?.steps[step - 1]?.title : null;
  if (step !== null && !title) return `The task of ${on} has no step ${step}: read its steps with bb visor show ${on}.`;
  const wait = { until, step: title ?? null };
  const held = holds !== null ? (steps[holds - 1]?.title ?? null) : null;
  const ended = readWaitEnd(wait, target);
  if (ended) return `Thread ${on} already moved: it ${ended}. Read it with bb thread output ${on} and go on.`;
  if (waits.some((each) => each.on === on && each.until === until && each.step === wait.step && each.holds === held)) return `This task already waits on ${on} until ${untilText(wait)}.`;
  return null;
}

/** A date with its hour, as visor_wait takes it: 2026-12-26T23:00, with seconds or not, and with Z or an offset, or neither for this Mac's local time. */
const MOMENT = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/;

/** The moment a visor_wait names, in ms, or null when its text is no real date with an hour. */
export function momentOf(text: string): number | null {
  const day = MOMENT.exec(text)?.[1];
  return day && isDay(day) ? new Date(text).getTime() : null;
}

/** What visor_wait answers a text that is no moment. */
export const noMoment = (given: string): string => `"${given}" is no moment the plugin can read: give at as a date with its hour, like 2026-12-26T23:00, in this Mac's local time, or with Z or an offset like +01:00.`;

/** Why visor_wait refuses this wait on a time, or null when the rule lets it through. */
export function timeWaitRefusal({ at, holds, steps, waits, now }: { at: number; holds: number | null; steps: readonly Step[]; waits: readonly Wait[]; now: number }): string | null {
  if (at <= now) return `${yearSaid(at)} already passed: it is ${yearSaid(now)}. Give the time you mean, or go on if it came.`;
  if (holds !== null && !steps[holds - 1]) return noStep(holds);
  const held = holds !== null ? (steps[holds - 1]?.title ?? null) : null;
  if (waits.some((each) => timeOf(each) === at && each.holds === held)) return `This task already waits until ${comingSaid(at)}.`;
  return null;
}

/** Why visor_rest refuses this reason, or null when the rule lets it through. `at` is the task's move at rest with no reason given. */
export function restRefusal(at: Move, { on, needs, supervised }: { on: Rest["on"]; needs: string; supervised: boolean }): string | null {
  if (!at.action) return `The task's record already says what it waits for: "${at.text}". End your turn.`;
  if (needs.length > NEEDS_MAX) return `needs takes at most ${NEEDS_MAX} characters, as a phone's row shows it whole: this one has ${needs.length}. Put the rest in why.`;
  if (on === RestOn.chief && !supervised) return "No chief has this task: say what you need of the user, or go on.";
  return null;
}
