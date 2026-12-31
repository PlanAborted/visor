// Many threads of bb in one read: a call per thread took bb about 100 ms for 132 threads, and one list of them 3 to 5 ms (a practice bb, 2026-12-28).
import type { BbPluginApi } from "@get-bb/plugin-sdk";

/** The most ids one list names, as they all go in its address. */
const LISTED_AT_ONCE = 200;

export type ListedThread = Awaited<ReturnType<BbPluginApi["sdk"]["threads"]["list"]>>[number];

/** Each of these threads as bb lists it, by its id and in the order given, hidden and archived ones included: one that bb deleted is not there. */
export async function listedThreads(bb: BbPluginApi, threadIds: readonly string[]): Promise<Map<string, ListedThread>> {
  const listed = new Map<string, ListedThread>();
  for (let at = 0; at < threadIds.length; at += LISTED_AT_ONCE) {
    const ids = threadIds.slice(at, at + LISTED_AT_ONCE);
    for (const thread of await bb.sdk.threads.list({ threadIds: ids, includeHidden: true, limit: ids.length })) listed.set(thread.id, thread);
  }
  return new Map(threadIds.flatMap((id) => (listed.has(id) ? [[id, listed.get(id)!] as const] : [])));
}
