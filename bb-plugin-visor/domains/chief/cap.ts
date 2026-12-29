// The session cap: under Automatic, at most the cap of the chief's tasks work at once, a swarm as one: its lead holds that place, unpaused, until its parts are in, in the order of open tasks
// (priority, then nearness to done, then age). A working child past the cap pauses at a safe point, last in the order first, through the chief's own hold; when a place frees,
// the highest-ranked child the cap paused resumes. Holds the chief or the user took for another reason stay as they are.
import type { Hold, Task } from "../../model/index.js";
import { isWorking } from "../../read/move.js";
import { countsUnderCap } from "../../read/supervisor.js";
import type { ChiefDeps } from "./index.js";
import { automaticOf, type ChiefStore } from "./state.js";

/** Why the cap paused a task: the mark the cap reads to know which holds are its own to resume. */
export const CAP_WHY = "the session cap: higher-ranked tasks work first, and it resumes when a place frees.";
/** Whether the session cap placed a hold: it frees a place, and says nothing of the task. */
export const isCapHold = (hold: Hold): boolean => hold.by === "chief" && hold.why === CAP_WHY;
/** Who resumes a task the cap paused, as its session is told. */
const CAP_RESUMES = "The chief resumes you when a place frees under the session cap.";

/**
 * Whether parts of a swarm's split are still out. Its lead then holds the swarm's one place, also while it rests, and
 * the cap never pauses it: the parts would work on past the cap, with no one to start the next or answer them.
 */
const partsOut = (task: Task | null): boolean => (task?.swarm?.split ?? []).some((part) => !task!.swarm!.landed.includes(part.name));

export function createCap(deps: ChiefDeps, store: ChiefStore) {
  const { bb } = deps;

  /**
   * Keep the highest-ranked children within the cap at work: pause each lower-ranked one past it, and resume each
   * higher-ranked one the cap paused in its place. With no cap, every child the cap paused resumes.
   */
  async function enforce(): Promise<void> {
    const chiefId = store.id();
    if (!chiefId || !(await automaticOf(bb))) return;
    const cap = await deps.sessionCap();
    const rankOf = new Map((await deps.ranks.ranks()).map((each) => [each.threadId, each.rank] as const));
    const byRank = (a: string, b: string) => (rankOf.get(a) ?? Infinity) - (rankOf.get(b) ?? Infinity);
    const placed: string[] = [];
    const swarms = new Set<string>();
    const capped: string[] = [];
    // A session that carries a pause of the cap though the cap does not count it: a part of a swarm.
    const uncounted: string[] = [];
    for (const id of await deps.openThreads()) {
      const each = await store.standingOrGone(id);
      if (!each || each.thread.archivedAt) continue;
      const hold = each.task?.hold ?? null;
      if (partsOut(each.task)) swarms.add(id);
      if (!countsUnderCap(each.thread, chiefId)) {
        if (hold && isCapHold(hold)) uncounted.push(id);
      } else if (hold && isCapHold(hold)) capped.push(id);
      // A session holds its place while it works, and while its next move is the plugin's send-on or the chief's
      // decision: a short rest between turns frees nothing. A held session winding down holds none.
      else if (!hold && (isWorking(each.thread) || partsOut(each.task) || each.may === "press" || each.may === "decide")) placed.push(id);
    }
    const all = [...placed, ...capped].sort(byRank);
    const unpaused = all.filter((id) => swarms.has(id));
    const keep = new Set(cap > 0 ? [...unpaused, ...all.filter((id) => !swarms.has(id)).slice(0, Math.max(0, cap - unpaused.length))] : all);
    // The user can turn Automatic Off while this runs: from then on no task is paused or resumed in their place.
    for (const id of placed.filter((each) => !keep.has(each))) {
      if (!(await automaticOf(bb))) return;
      await store.pause(id, CAP_WHY, CAP_RESUMES);
      bb.log.info(`Paused ${id} under the session cap of ${cap}: rank ${rankOf.get(id) ?? "none"}`);
    }
    for (const id of [...capped.filter((each) => keep.has(each)), ...uncounted]) {
      if (!(await automaticOf(bb))) return;
      await store.hold(id, null);
      const why = uncounted.includes(id) ? "the session cap counts no part of a swarm" : "a place freed under the session cap";
      await bb.sdk.threads.send({
        threadId: id,
        mode: "queue-if-active",
        senderThreadId: chiefId,
        input: [{ type: "text", text: `The chief resumes this task: ${why}. Go on from the task's record.`, mentions: [] }],
      });
      bb.log.info(`Resumed ${id} under the session cap of ${cap}: rank ${rankOf.get(id) ?? "none"}`);
    }
  }

  /** One enforce at a time: an event during a run runs it once more after. */
  let running: Promise<void> = Promise.resolve();
  function schedule(): Promise<void> {
    running = running.then(enforce).catch((cause) => bb.log.warn(`the session cap is not enforced: ${String(cause)}`));
    return running;
  }

  return { enforce: schedule };
}
