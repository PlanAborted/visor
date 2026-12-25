// How a wait on another thread ends, read from that thread's state: one rule for a step's waitsOn and for a
// wait a session tied with visor_wait. The plugin reads it when the target's state changes (its task written,
// its thread resting, closed or deleted), and once at its start for a change it missed while not loaded. A wait on
// a time ends on the clock instead (isDue).
import { isUnlinkedWait, landsOn, ticketAt, type Step, type Task, threadWaits, UNTIL_TIME, type ThreadWait, type TicketWait, type TimeWait } from "../model/index.js";
import { allMerged, hasLanded, isWorking } from "./move.js";
import { comingSaid } from "./time.js";

/** The thread waited on as bb lists it, and its task; thread is null once bb no longer lists it (deleted). */
export interface WaitTarget {
  thread: { archivedAt?: number | null; status?: string } | null;
  task: Pick<Task, "kind" | "part" | "hold" | "opened" | "land" | "built" | "landing" | "pulls" | "reopened" | "steps"> | null;
}

/** How a landed task landed, as the waiting session reads it. */
function landedHow(task: NonNullable<WaitTarget["task"]>): string {
  if (task.land?.state === "landed") return `landed its work on ${landsOn(task)}`;
  if (allMerged(task)) return "merged its pull requests";
  return "ended with nothing to land";
}

/** What the target's close says to a wait: whether its task landed first, for a task that lands. */
function closedHow(task: WaitTarget["task"]): string {
  if (!task || task.kind !== "change") return "is closed";
  return hasLanded(task) ? `${landedHow(task)}, and is closed` : "is closed, without landing";
}

/**
 * How the wait ended, in words that follow the thread's name ("landed its work on main"), or null while it holds.
 * A closed or deleted target ends every wait.
 */
export function readWaitEnd({ until, step }: Pick<ThreadWait, "until" | "step">, target: WaitTarget): string | null {
  const { thread, task } = target;
  if (!thread) return "is gone from bb";
  if (thread.archivedAt != null) return closedHow(task);
  if (until === "lands" && task && hasLanded(task)) return landedHow(task);
  if (until === "rests" && !task && !isWorking({ status: thread.status ?? "" })) return "now rests";
  if (until === "step" && task && step !== null) {
    const found = task.steps.find((each) => each.title === step);
    // A task with no plan yet has no steps: the wait holds until its plan names them.
    if (!found && task.steps.length === 0) return null;
    if (!found) return `dropped its step "${step}" from its plan`;
    if (found.state === "done") return `marked its step "${step}" done`;
  }
  return null;
}

/** How a wait that only a time ends is tied: one sentence for each text that tells a session or the chief how to tie a wait. */
export const TIME_WAIT =
  "A wait that only a time ends is tied with visor_wait: until time, at that moment (a date with its hour, like 2026-12-26T23:00), and holds with the step's number when it holds a step. The plugin wakes the session at that time.";

/** Whether a wait on a time ended. */
export const isDue = (wait: Pick<TimeWait, "at">, now: number): boolean => wait.at <= now;

/** What a wait waits for, after "until": "it lands", "its step "Deploy" is done", or "26 Dec, 23:00". */
export function untilText(wait: Pick<ThreadWait, "until" | "step"> | Pick<TimeWait, "until" | "at">): string {
  if (wait.until === UNTIL_TIME) return comingSaid(wait.at);
  return wait.until === "step" ? `its step "${wait.step}" is done` : `it ${wait.until}`;
}

/** What a step's waitsOn waits for: a task's landing, or a thread with no task resting. */
export function waitOfStep(target: WaitTarget): Pick<ThreadWait, "until" | "step"> {
  return { until: target.task ? "lands" : "rests", step: null };
}

/** The steps of a task that wait on another thread, with their number. */
export function stepWaits(task: Pick<Task, "steps">): { number: number; step: Step & { waitsOn: string } }[] {
  return task.steps.flatMap((step, index) => (step.state === "waiting" && step.waitsOn ? [{ number: index + 1, step: step as Step & { waitsOn: string } }] : []));
}

/** The threads a task waits on, through its steps and its waits. */
export function waitedOn(task: Pick<Task, "steps" | "waits">): Set<string> {
  return new Set([...stepWaits(task).map(({ step }) => step.waitsOn), ...threadWaits(task.waits).map((wait) => wait.on)]);
}

/** The steps of a task that wait with no link (isUnlinkedWait), with their number. */
export function unlinkedWaits(task: Pick<Task, "steps" | "waits">): { number: number; step: Step }[] {
  return task.steps.flatMap((step, index) => (isUnlinkedWait(step, task.waits) ? [{ number: index + 1, step }] : []));
}

/** What a session with open waits is told of a waiting step none of them holds: the wait that ends it must name it. Null when there is none. */
export function unheldLine(task: Pick<Task, "steps" | "waits">): string | null {
  const [unheld] = task.waits.length > 0 ? unlinkedWaits(task) : [];
  if (!unheld) return null;
  return `Step ${unheld.number} waits and no open wait of yours holds it, so it reads as a wait that nothing wakes. If a thread you wait on ends it, tie a wait on that thread with holds ${unheld.number}, and drop the wait it replaces only when that one holds no step. ${TIME_WAIT}`;
}

/** What a session is told of the step it just set waiting with no link: unheldLine says it where the task has open waits. Null for any other step. */
export function unlinkedLine(task: Pick<Task, "steps" | "waits">, number: number): string | null {
  if (task.waits.length > 0 || !unlinkedWaits(task).some((each) => each.number === number)) return null;
  return `No link ends step ${number}'s wait, so nothing wakes you when it ends, and the step stands in the user's On you. ${TIME_WAIT}`;
}

/** The steps of a task that wait on one of its tickets, with their number. */
export function ticketWaits(task: Pick<Task, "steps">): { number: number; step: Step & { waitsOnTicket: TicketWait } }[] {
  return task.steps.flatMap((step, index) => (step.state === "waiting" && step.waitsOnTicket ? [{ number: index + 1, step: step as Step & { waitsOnTicket: TicketWait } }] : []));
}

/** How a step's wait on a ticket ended ("SHOP-1 reads Ready for QA"), or null while the ticket as last read holds it. */
export function readTicketWaitEnd(step: Pick<Step, "state" | "waitsOnTicket">, tickets: Task["tickets"]): string | null {
  const wait = step.state === "waiting" ? step.waitsOnTicket : null;
  const ticket = wait ? tickets.find((each) => each.key === wait.key) : undefined;
  return wait && ticket && ticketAt(ticket.status, wait) ? `${ticket.key} reads ${ticket.status}` : null;
}

/** What a ticket wait waits for, after "until": "SHOP-1 reads Ready for QA or Done". */
export function ticketUntilText(wait: TicketWait): string {
  return `${wait.key} reads ${wait.statuses.join(" or ")}`;
}

/**
 * The facts of a task that can end a wait: whether it landed and its steps' states end the waits on it, the
 * release of its hold lets its own waits end (another hold in its place reaches a swarm's parts), and its tickets' statuses end its own waits on them. A change of
 * them settles both.
 */
export function waitFacts(task: Parameters<typeof hasLanded>[0] & Pick<Task, "steps" | "hold" | "tickets">): string {
  return JSON.stringify({
    landed: hasLanded(task),
    steps: task.steps.map((step) => [step.title, step.state]),
    held: task.hold && [task.hold.by, task.hold.at],
    tickets: task.tickets.map((ticket) => [ticket.key, ticket.status]),
  });
}

/** Where a wait's target stands, as the chief reads it beside the wait. */
export const TARGET_STATES = ["open", "held", "landed", "closed", "gone"] as const;
export type TargetState = (typeof TARGET_STATES)[number];
export function targetStateOf({ thread, task }: WaitTarget): TargetState {
  if (!thread) return "gone";
  if (thread.archivedAt != null) return "closed";
  if (task?.hold) return "held";
  if (task && hasLanded(task)) return "landed";
  return "open";
}
