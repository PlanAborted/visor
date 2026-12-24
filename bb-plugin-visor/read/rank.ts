// The one order of open tasks: which task goes first in the test slots, the landing queue and the sessions that run.
import { GOAL_FIT, PRIORITIES, PRIORITY, RANK_RULE, type GoalFit, type Priorities, type Priority, type RankRule, type Ranked } from "../model/index.js";

/** The bands of goal fit, top first: work that removes a goal's limit, work that serves a goal, work no goal covers, work off the goal. */
const FIT_BAND: Record<GoalFit, number> = { limit: 0, goal: 1, none: 2, off: 3 };

/** What the order reads of an open task. */
export interface RankRow {
  threadId: string;
  /** How far along its track it is (stageOf): nearer to done goes first. */
  stage: number;
  /** When its thread was made: older goes first. */
  createdAt: number;
  /** The threads it waits on: each of them rises to just above it. */
  waitsOn: readonly string[];
  /** The lead of the swarm it builds a part of, whose place it takes; null for any other task. */
  lead: string | null;
}

/** A place in the order: compared element by element, a missing element reads as 0, so [3, -1] sits just above [3]. */
type Place = number[];

function comparePlaces(a: Place, b: Place): number {
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Each open task's own level: the user's latest choice, else the chief's, else normal. */
function ownLevels(ids: ReadonlySet<string>, priorities: Priorities): Map<string, { level: Priority; rule: RankRule }> {
  const levels = new Map<string, { level: Priority; rule: RankRule }>();
  for (const { threadId, level } of priorities.chief) if (ids.has(threadId)) levels.set(threadId, { level, rule: RANK_RULE.chief });
  const latest = new Map<string, number>();
  for (const { threadId, level, at } of priorities.user) {
    if (!ids.has(threadId) || (latest.get(threadId) ?? -Infinity) > at) continue;
    latest.set(threadId, at);
    levels.set(threadId, { level, rule: RANK_RULE.user });
  }
  return levels;
}

/**
 * Rank every open task, 1 first. Each task holds a level, and the base order is level, then goal fit (a task with no
 * fit read has none), then nearness to done, then age. A task another open task waits on is urgent while the wait
 * holds, whatever its waiters' levels, unless the user chose its level. Within a level a blocker goes before the
 * tasks that wait on it, through any chain of waits, a cycle included, deeper in the chain first. A swarm's part takes
 * its lead's place and stands just behind it, unless the user chose the part's own level: a wait inside a swarm raises
 * none of it.
 */
export function rankTasks(rows: readonly RankRow[], priorities: Priorities): Ranked[] {
  const ids = new Set(rows.map((row) => row.threadId));
  const own = ownLevels(ids, priorities);
  const byId = new Map(rows.map((row) => [row.threadId, row] as const));
  /** The task whose place a row takes: its swarm's lead, or itself. */
  const headOf = (id: string) => byId.get(byId.get(id)?.lead ?? id)?.threadId ?? id;
  const waitsOn = new Map(rows.map((row) => [row.threadId, row.waitsOn.filter((id) => ids.has(id) && headOf(id) !== headOf(row.threadId))] as const));
  const awaited = new Set([...waitsOn.values()].flat());
  const chosenOf = (id: string) => (own.get(id)?.rule === RANK_RULE.user ? own.get(id) : own.get(headOf(id)));
  /** The task whose waiters raise this one: itself, or its lead. */
  const awaitedOf = (id: string) => [id, headOf(id)].find((each) => awaited.has(each)) ?? null;
  const levelOf = (id: string): Priority => {
    const chosen = chosenOf(id);
    if (chosen?.rule === RANK_RULE.user) return chosen.level;
    return awaitedOf(id) ? PRIORITY.urgent : (chosen?.level ?? PRIORITY.normal);
  };
  const at = (level: Priority) => PRIORITIES.indexOf(level);
  const fitBand = (id: string) => FIT_BAND[priorities.fits[id]?.fit ?? GOAL_FIT.none];
  const place = (row: RankRow) => {
    const head = byId.get(headOf(row.threadId))!;
    const behind = head === row ? [0] : [1, -row.stage, row.createdAt];
    return [at(levelOf(row.threadId)), fitBand(head.threadId), -head.stage, head.createdAt, ...behind];
  };
  const base = [...rows].sort(
    (a, b) => comparePlaces(place(a), place(b)) || a.threadId.localeCompare(b.threadId),
  );
  const position = new Map(base.map((row, index) => [row.threadId, index] as const));
  // From the top of the base order down, each task reaches what it waits on, through any chain, that no task above it
  // reached: the blocker sits one deeper than its first waiter, and names it. One pass over the tasks and their waits,
  // so a cycle of waits costs no more than a chain.
  const reachedBy = new Map<string, { depth: number; waiter: string | null }>();
  for (const row of base) {
    if (reachedBy.has(row.threadId)) continue;
    reachedBy.set(row.threadId, { depth: 0, waiter: null });
    const reached = [row.threadId];
    for (let next = 0; next < reached.length; next += 1) {
      const waiter = reached[next]!;
      for (const blocker of waitsOn.get(waiter) ?? []) {
        if (reachedBy.has(blocker)) continue;
        reachedBy.set(blocker, { depth: reachedBy.get(waiter)!.depth + 1, waiter });
        reached.push(blocker);
      }
    }
  }
  const firstWaiter = (id: string) => reachedBy.get(id)!.waiter ?? base.find((row) => waitsOn.get(row.threadId)!.includes(id))!.threadId;
  const final = base.map((row) => ({ row, level: levelOf(row.threadId), depth: Math.max(reachedBy.get(row.threadId)!.depth, reachedBy.get(headOf(row.threadId))!.depth) }));
  final.sort((a, b) => at(a.level) - at(b.level) || b.depth - a.depth || position.get(a.row.threadId)! - position.get(b.row.threadId)!);
  return final.map(({ row, level }, index) => {
    const chosen = chosenOf(row.threadId);
    const blocks = chosen?.rule === RANK_RULE.user ? null : awaitedOf(row.threadId);
    return {
      threadId: row.threadId,
      rank: index + 1,
      level,
      rule: blocks ? RANK_RULE.blocks : (chosen?.rule ?? RANK_RULE.default),
      blocks: blocks ? firstWaiter(blocks) : null,
    };
  });
}
