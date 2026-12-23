import { z } from "zod";
import { line, MAX_DONE_LINES, repoName } from "./line.js";

// ── Steps ────────────────────────────────────────────────────────────────

export const stepStateSchema = z.enum(["todo", "doing", "waiting", "done"]);
export type StepState = z.infer<typeof stepStateSchema>;

/** A step's wait on one of its task's own tickets: it ends once the ticket reads one of these statuses. */
export const ticketWaitSchema = z.object({
  key: z.string().trim().min(1),
  statuses: z.array(z.string().trim().min(1)).min(1),
});
export type TicketWait = z.infer<typeof ticketWaitSchema>;

/** Whether a ticket's status is one the wait names, matched without case or edge spaces. */
export function ticketAt(status: string, wait: Pick<TicketWait, "statuses">): boolean {
  const at = status.trim().toLowerCase();
  return at !== "" && wait.statuses.some((each) => each.trim().toLowerCase() === at);
}

export const stepSchema = z.object({
  title: z.string().trim().min(1),
  owner: z.enum(["you", "claude"]),
  /** The repo the step works in; null when it spans repos or none. */
  repo: repoName.nullable().default(null),
  state: stepStateSchema.default("todo"),
  /** How the step is shown to work. */
  check: z.string().nullable().default(null),
  /** While waiting: on whom or what. */
  note: z.string().nullable().default(null),
  /** Once done: what the step did and what showed it, in one plain line (read/plain.ts), or the user's own words saying so, whole. An old record's line may hold log prose: the page reads it as raw detail. */
  proof: z.string().nullable().default(null),
  /** Once done: the raw detail behind proof (the commands, totals, commit ids and paths), drawn a press away; null when none was given. */
  detail: z.string().nullable().default(null),
  /** While waiting: the bb thread whose rest wakes the session. */
  waitsOn: z.string().nullable().default(null),
  /** While waiting on a thread: its task's keys, or its title; on a ticket: its key and statuses. The sidebar names who the wait is on by it. */
  waitsOnName: z.string().nullable().default(null),
  /** While waiting: the task's own ticket and the statuses whose read ends the wait. */
  waitsOnTicket: ticketWaitSchema.nullable().default(null),
  /** While waiting: true when it waits on a word the user gives the chief, false when on anyone or anything else. */
  onUser: z.boolean().nullable().default(null),
  /** While waiting: when the wait began, in ms; null on a step stored before it was kept. */
  since: z.number().nullable().default(null),
  /** The step runs only once the task landed on main or its pull requests merged: the plugin sends the session on to it then. */
  afterLanding: z.boolean().default(false),
});
export type Step = z.infer<typeof stepSchema>;

/** Whether an open wait of the task, tied with visor_wait, holds this step: the plugin tells the session when that wait ends. */
export const isHeldByWait = (step: Pick<Step, "title">, waits: readonly { holds: string | null }[]): boolean => waits.some((wait) => wait.holds === step.title);

/** A step that waits on someone or something with no link (no waitsOn, no ticket, not the user's word) and that no open wait of its task holds: nothing wakes it when what it waits on happens. */
export const isUnlinkedWait = (step: Pick<Step, "title" | "state" | "waitsOn" | "waitsOnTicket" | "onUser">, waits: readonly { holds: string | null }[]): boolean =>
  step.state === "waiting" && !step.waitsOn && !step.waitsOnTicket && !step.onUser && !isHeldByWait(step, waits);

/** A step's fields with no wait: what every move out of waiting writes. */
export const NO_WAIT = { note: null, waitsOn: null, waitsOnName: null, waitsOnTicket: null, onUser: null, since: null } as const satisfies Partial<Step>;

/** Why a step needs the user in person: a login or 2FA the browser lacks, a payment, a signature, a call only they can make, someone outside to hire or ask, a physical act on a device. */
export const inPersonSchema = z.enum(["sign-in", "payment", "signature", "judgement", "outside-person", "hands"]);
export type InPerson = z.infer<typeof inPersonSchema>;

/** What ends an after-landing step. now: what the session runs, opens or watches as soon as the task landed. thread and ticket: a wait the plugin ends. date: a day close enough to hold the task open for. */
export const EndedBy = { now: "now", thread: "thread", ticket: "ticket", date: "date" } as const;
export const stepEndSchema = z.object({
  by: z.enum([EndedBy.now, EndedBy.thread, EndedBy.ticket, EndedBy.date]),
  on: line.describe("now: the command, page, tool or deploy run. thread: a bb thread id. ticket: one of the task's own keys. date: a day, as YYYY-MM-DD."),
});
export type StepEnd = z.infer<typeof stepEndSchema>;
/** Whether a text is a real day, as YYYY-MM-DD. */
export const isDay = (text: string): boolean => z.iso.date().safeParse(text).success;

/** A step as a session plans it. */
export const plannedStepSchema = z.object({
  title: line,
  owner: z.enum(["you", "claude"]),
  /** On a step of the user's, why it needs them in person; null on Claude's. */
  inPerson: inPersonSchema.nullable().default(null),
  repo: repoName.nullable().default(null),
  check: line.nullable().default(null),
  /** The done-when lines of the agreed intent this step serves, by number (1 is the first). */
  serves: z
    .array(z.number().int().min(1).max(MAX_DONE_LINES))
    .max(MAX_DONE_LINES)
    .default([])
    .describe(`The done-when lines of the agreed intent this step serves, by number: 1 to the intent's count of lines, at most ${MAX_DONE_LINES}.`),
  /** True when the step can run only once the task landed: the Built report names it, and the plugin sends the session on to it after the landing. */
  afterLanding: z.boolean().default(false),
  /** True when a revert does not undo what this step does: the plan's sheet names the step on top. */
  oneWay: z.boolean().default(false),
  /** On an after-landing step of Claude's, what ends it; null on any other step, and on a plan stored before it was asked. */
  ends: stepEndSchema.nullable().default(null),
  /** The files the step changes, by their path in the repo; a linked repo's start with its name. */
  files: z.array(z.string().trim().min(1).max(200)).max(80).default([]),
});
