// What is stuck or at risk across the work, for the Overview's tile: each fault with the open tasks it holds up, most
// first, and whether it clears by itself, a fix is in flight, or it needs the user.
import { HoldHow, type MainHealth, type OverviewSlot, type ProviderUsage, type Task } from "../model/index.js";
import { stoppedLine } from "./landing.js";
import { slotQueues } from "./slots.js";
import { agoAt } from "./time.js";
import { unlinkedWaits, waitedOn } from "./waits.js";

/** What ends a fault: the user's word or press, nothing (it clears by itself, at a time when one is known), or a fix under way. */
export type FaultFate = { kind: "you" } | { kind: "clears"; at: number | null } | { kind: "fix"; by: string };

export interface Fault {
  /** Its place-independent name. */
  key: string;
  tone: "bad" | "warn";
  what: string;
  detail: string;
  /** The open tasks it holds up, by thread. */
  holds: string[];
  /** The task a press opens; null for a fault of no one task (a slot, a usage window). */
  threadId: string | null;
  fate: FaultFate;
}

/** An open task as the faults read it. */
export interface FaultRow {
  id: string;
  name: string;
  /** bb's status of its thread: "error" when its session stopped on an error. */
  status: string;
  /** When its thread's status last changed, in ms. */
  statusAt: number;
  task: Task | undefined;
}

export interface FaultInput {
  rows: readonly FaultRow[];
  mains: readonly MainHealth[];
  slots: readonly OverviewSlot[];
  usage: readonly ProviderUsage[];
  now: number;
}

const MS_PER_SECOND = 1000;
/** A usage window is spent at its whole: past it, a provider takes no turn until its reset. */
const SPENT_PERCENT = 100;
const SLOT_WORD = { heavy: "Heavy", commit: "Commit", gallery: "Gallery" } as const;

/** The last line of a check's output, as the reason main fails. */
const lastLine = (output: string) => output.trim().split("\n").at(-1)?.trim() ?? "";

/** Each fault, most tasks held first; among equals the faults first, then the risks, in the order found. */
export function faultsOf({ rows, mains, slots, usage, now }: FaultInput): Fault[] {
  const faults: Fault[] = [];
  const nameOf = (threadId: string) => rows.find((row) => row.id === threadId)?.name ?? threadId;
  const open = new Set(rows.map((row) => row.id));
  /** The open tasks that wait on a thread, through a step's waitsOn or a visor_wait. */
  const waitingOn = (threadId: string) => rows.filter((row) => row.task && waitedOn(row.task).has(threadId)).map((row) => row.id);
  const ofTask = (row: FaultRow, kind: string, fault: Omit<Fault, "key" | "holds" | "threadId">) =>
    faults.push({ key: `${kind}:${row.id}`, holds: waitingOn(row.id), threadId: row.id, ...fault });

  for (const row of rows) {
    const { task } = row;
    if (row.status === "error") {
      ofTask(row, "failed", { tone: "bad", what: `${row.name} failed`, detail: `the session stopped on an error, ${agoAt(row.statusAt, now)} ago`, fate: { kind: "you" } });
    }
    if (!task) continue;
    // A deferral is the user's own set-aside, which asks nothing until their word: it is no fault.
    if (task.hold && task.hold.how !== HoldHow.deferred) {
      const fate: FaultFate = task.hold.resumes === "user" ? { kind: "you" } : { kind: "fix", by: "the chief" };
      ofTask(row, "held", { tone: "warn", what: `${row.name} is ${task.hold.how}`, detail: `${task.hold.why.replace(/\.$/, "")}, ${agoAt(task.hold.at, now)} ago`, fate });
    }
    const [unlinked] = unlinkedWaits(task);
    if (unlinked) {
      const { note, since } = unlinked.step;
      const detail = [note ? `"${note}"` : `step ${unlinked.number}`, since ? `for ${agoAt(since, now)}` : null].filter(Boolean).join(", ");
      ofTask(row, "unlinked", { tone: "warn", what: `${row.name} waits with no link`, detail, fate: { kind: "you" } });
    }
    if (task.land?.state === "stopped") {
      ofTask(row, "landing", { tone: "bad", what: `${row.name}'s landing stopped`, detail: stoppedLine(task).text, fate: { kind: "you" } });
    } else if (task.land?.state === "blocked") {
      ofTask(row, "landing", { tone: "warn", what: `${row.name}'s landing is blocked`, detail: task.land.detail ?? "its session fixes what stopped it", fate: { kind: "fix", by: "its session" } });
    }
  }

  for (const health of mains) {
    if (health.passed) continue;
    const fixers = health.fixes.filter((fix) => fix.passed && open.has(fix.threadId)).map((fix) => fix.threadId);
    const holds = health.tasks.filter((threadId) => open.has(threadId) && !fixers.includes(threadId));
    faults.push({
      key: `main:${health.checkout}`,
      tone: "bad",
      what: `Main of ${health.name} is red`,
      detail: lastLine(health.output) || `since ${agoAt(health.at, now)} ago`,
      holds,
      threadId: fixers[0] ?? null,
      fate: fixers[0] ? { kind: "fix", by: nameOf(fixers[0]) } : { kind: "you" },
    });
  }

  for (const { slot, holder, waiting, atRisk } of slotQueues(slots, now)) {
    if (!atRisk) continue;
    const by = holder ? (holder.task ? nameOf(holder.task) : holder.name) : null;
    faults.push({
      key: `slot:${slot}`,
      tone: "warn",
      what: holder ? `${SLOT_WORD[slot]} slot held ${agoAt(holder.since * MS_PER_SECOND, now)}` : `${waiting.length} ${waiting.length === 1 ? "run waits" : "runs wait"} for the ${slot} slot`,
      detail: by ? `by ${by}: ${holder!.command}` : "no run holds it at this read",
      holds: [...new Set(waiting.flatMap((line) => (line.task ? [line.task] : [])))],
      threadId: holder?.task ?? null,
      fate: { kind: "clears", at: null },
    });
  }

  for (const provider of usage) {
    for (const window of provider.windows) {
      if (window.usedPercent < SPENT_PERCENT) continue;
      faults.push({
        key: `usage:${provider.provider}:${window.label}`,
        tone: "warn",
        what: `${window.label} of ${provider.provider} is spent`,
        detail: window.resetsAt === null ? "no turn starts until it resets" : `no turn starts for ${agoAt(now, window.resetsAt)}`,
        holds: [],
        threadId: null,
        fate: { kind: "clears", at: window.resetsAt },
      });
    }
  }

  const toneRank = (fault: Fault) => (fault.tone === "bad" ? 0 : 1);
  return faults.map((fault, index) => ({ fault, index })).sort((a, b) => b.fault.holds.length - a.fault.holds.length || toneRank(a.fault) - toneRank(b.fault) || a.index - b.index).map(({ fault }) => fault);
}

/** The open tasks the faults hold up in all, each counted once. */
export const tasksHeldBy = (faults: readonly Fault[]): number => new Set(faults.flatMap((fault) => fault.holds)).size;
