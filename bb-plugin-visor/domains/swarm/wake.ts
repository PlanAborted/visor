// How a swarm's lead hears of its parts: one notice for all that waits on it, sent while it rests. What comes while it
// works waits for its turn's end. What it leaves undecided is told once more at its next rest, and then goes to the
// chief as a word about the lead, so nothing of a part rests on nobody.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { code, messageOf, queuedBehind, serial, type Notice } from "../../kernel/index.js";
import { CHIEF_CHANGED, HandOver, type Handed, type Swarm, type Task } from "../../model/index.js";
import { isAutomaticAsk } from "../../read/asks.js";
import { hasLanded, isWorking, moveOf } from "../../read/move.js";
import { partWait } from "../../read/partwait.js";
import { readPartsIn } from "../../read/swarm.js";
import { sentOnKey } from "../sessions/index.js";
import type { SwarmDeps } from "./index.js";

/** How many times each waiting thing was told, by the part's thread and its key. */
const toldKey = (leadId: string) => `swarm-told:${leadId}`;
/** The faults of its parts a lead has not heard yet. */
const faultsKey = (leadId: string) => `swarm-faults:${leadId}`;
/** Told once more after a turn that left it, then the chief hears: no third notice goes to the lead. */
const Told = { never: 0, once: 1, again: 2, chief: 3 } as const;
/** How a lead goes on from a notice about its parts. */
const LEAD_NEXT = `Read each in full with ${code("visor_swarm_parts")}. Decide it with ${code("visor_swarm_decide")}, or steer the part with ${code("visor_swarm_tell")}. One that stays stuck after a steer you restart with ${code("visor_swarm_part")}. What a revert does not undo, or what changes the intent, you ask the user once with ${code("visor_ask")}.`;

/** A fault the plugin found on a part, kept until its lead hears it. */
export interface PartFault {
  part: string;
  thread: string;
  title: string;
  lines: string[];
  /** What a system printed or a worktree holds: quoted, never the plugin's words. */
  data: string[];
}

interface Waiting {
  part: string;
  thread: string;
  key: string;
  what: string;
}

export function createLeadWake(bb: BbPluginApi, deps: Pick<SwarmDeps, "readTask" | "waitTarget" | "notice" | "waitsOnBackground" | "resetAsked" | "notifyChief">) {
  /** One wake of a lead at a time: two parts that rest together make one notice, or two in order. */
  const turn = serial();
  const keyOf = (each: Pick<Waiting, "thread" | "key">) => `${each.thread}|${each.key}`;

  /** Each part with something its lead takes: what it rests on, an ask it raised while it works on, or that it closed before its work was in. */
  async function waitingOn(swarm: Swarm): Promise<Waiting[]> {
    const waiting: Waiting[] = [];
    for (const [part, thread] of Object.entries(swarm.threads)) {
      if (swarm.landed.includes(part)) continue;
      const target = await deps.waitTarget(thread);
      // It can land between the read of its lead and this one.
      if (target.task && hasLanded(target.task)) continue;
      if (!target.thread || target.thread.archivedAt != null) {
        waiting.push({ part, thread, key: "closed", what: `it closed before its work was in ${code(swarm.branch)}: start it again, or drop it, with ${code("visor_swarm_part")}` });
        continue;
      }
      if (!target.task) continue;
      const working = isWorking({ status: target.thread.status ?? "" });
      const move = moveOf(target.task, { working, pending: false });
      if ((working || (await deps.waitsOnBackground(thread))) && (target.task.hold || !isAutomaticAsk(target.task, move))) continue;
      const wait = partWait(target.task, move, await bb.storage.kv.get<string>(sentOnKey(thread)));
      if (wait) waiting.push({ part, thread, ...wait });
    }
    return waiting;
  }

  /** Whether the lead rests on the user: what it left of its parts may wait on their answer. */
  function asksUser(lead: Task): boolean {
    const move = moveOf(lead, { working: false, pending: false });
    return move.group === "needs-you" && !move.action;
  }

  const lineOf = (each: Waiting) => `- ${each.part} (${code(each.thread)}): ${each.what}.`;

  /** Tell the chief what the lead left twice; false when the chief did not hear it. */
  async function leftToChief(leadId: string, left: readonly Waiting[]): Promise<boolean> {
    return deps
      .notifyChief(leadId, {
        title: "The lead of a swarm left its parts waiting",
        lines: ["The plugin told it twice, and its turns ended with these undecided:", ...left.map(lineOf)],
        next: "Steer the lead with visor_chief_tell: only it decides on its parts.",
      })
      .then(
        () => true,
        (cause: unknown) => (bb.log.warn(`the chief not told of what the lead ${leadId} left: ${messageOf(cause)}`), false),
      );
  }

  /** Whether the lead can take a notice now: open, not held, at rest, with none queued and no clear of its context asked. */
  async function takesNotice(leadId: string, lead: Task): Promise<boolean> {
    if (lead.hold) return false;
    const thread = await bb.sdk.threads.get({ threadId: leadId });
    return !thread.archivedAt && !isWorking(thread) && !(await queuedBehind(bb, leadId)) && !(await deps.resetAsked(leadId));
  }

  /** Keep what a lead was told, and have each part's row read again. */
  async function setTold(leadId: string, told: Record<string, number>): Promise<void> {
    await bb.storage.kv.set(toldKey(leadId), told);
    bb.realtime.publish(CHIEF_CHANGED, {});
  }

  /** What each part of these leads last had told to its lead, by the part's thread. One the lead left twice waits for it: the chief was told to steer the lead. */
  async function toldOf(leadIds: readonly string[]): Promise<Record<string, Handed>> {
    const told = await Promise.all(leadIds.map((leadId) => bb.storage.kv.get<Record<string, number>>(toldKey(leadId))));
    return Object.fromEntries(told.flatMap((each) => Object.entries(each ?? {}).map(([key, times]) => [key.slice(0, key.indexOf("|")), { item: key.slice(key.indexOf("|") + 1), state: times === Told.chief ? HandOver.waits : HandOver.told }] as const)));
  }

  async function wakeNow(leadId: string, atRest: boolean): Promise<boolean> {
    const read = await deps.readTask(leadId);
    const lead = read && (await readPartsIn(read, deps.readTask));
    if (!lead?.swarm || !(await takesNotice(leadId, lead))) return false;
    const told = (await bb.storage.kv.get<Record<string, number>>(toldKey(leadId))) ?? {};
    const faults = (await bb.storage.kv.get<PartFault[]>(faultsKey(leadId))) ?? [];
    const waiting = await waitingOn(lead.swarm);
    const timesOf = (each: Waiting) => told[keyOf(each)] ?? Told.never;
    const nags = atRest && !asksUser(lead);
    const fresh = waiting.filter((each) => timesOf(each) === Told.never);
    const again = nags ? waiting.filter((each) => timesOf(each) === Told.once) : [];
    const left = nags ? waiting.filter((each) => timesOf(each) === Told.again) : [];
    const tells = fresh.length + again.length + faults.length > 0;
    if (tells) await deps.notice(leadId, noticeOf(fresh, again, faults));
    const passed = left.length > 0 && (await leftToChief(leadId, left));
    // What no longer waits is forgotten: the same move later is told as new.
    const next = Object.fromEntries(
      waiting.map((each) => [keyOf(each), fresh.includes(each) ? Told.once : again.includes(each) ? Told.again : passed && left.includes(each) ? Told.chief : timesOf(each)]),
    );
    if (JSON.stringify(next) !== JSON.stringify(told)) await setTold(leadId, next);
    if (faults.length > 0) await bb.storage.kv.delete(faultsKey(leadId));
    return tells;
  }

  function noticeOf(fresh: readonly Waiting[], again: readonly Waiting[], faults: readonly PartFault[]): Notice {
    const data = faults.flatMap((each) => each.data.map((line) => `${each.part}: ${line}`));
    return {
      title: "Parts of your swarm wait on you",
      lines: [
        ...fresh.map(lineOf),
        ...again.map((each) => `${lineOf(each)} You were told of it, and your turn ended with it undecided.`),
        ...faults.map((each) => `- ${each.part} (${code(each.thread)}): ${[each.title, ...each.lines].join(" ")}`),
      ],
      ...(data.length > 0 ? { data: { intro: "What the plugin read there", lines: data } } : {}),
      next: LEAD_NEXT,
    };
  }

  /** Tell the lead, in one notice, what its parts wait on and it did not hear yet; at its own rest, also what it left. True when told. */
  const wake = (leadId: string, atRest = false): Promise<boolean> => turn(leadId, () => wakeNow(leadId, atRest));

  /** Keep a part's fault for its lead, and tell it once it rests. */
  async function fault(leadId: string, one: PartFault): Promise<void> {
    await turn(leadId, async () => {
      const kept = (await bb.storage.kv.get<PartFault[]>(faultsKey(leadId))) ?? [];
      await bb.storage.kv.set(faultsKey(leadId), [...kept, one]);
    });
    await wake(leadId);
  }

  /** The lead acted on a part: what the part rests on next is told as new, the same move included. */
  function forget(leadId: string, thread: string): Promise<void> {
    return turn(leadId, async () => {
      const told = (await bb.storage.kv.get<Record<string, number>>(toldKey(leadId))) ?? {};
      await setTold(leadId, Object.fromEntries(Object.entries(told).filter(([key]) => !key.startsWith(`${thread}|`))));
    });
  }

  return { wake, fault, forget, toldOf };
}
export type LeadWake = ReturnType<typeof createLeadWake>;
