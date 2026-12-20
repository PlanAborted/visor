// A few at a time: reads that each call bb's HTTP API, bounded so a read over every open task never floods bb's own port.

/**
 * The calls held at once. One open task's read opened about 7 connections to bb's own port (a task write on a 70-task
 * practice bb, 2026-12-10: 400 connections for ~60 tasks read at once, which filled macOS's 128-place listen queue), so
 * 8 hold about 56, under half of that queue.
 */
export const AT_ONCE = 8;

/**
 * Each item's result, in the items' order, with at most AT_ONCE calls in flight: one after another, each host call would
 * wait its turn in a busy plugin, and the read would grow with the count of items times the wait.
 */
export async function mapAtOnce<In, Out>(items: readonly In[], work: (item: In) => Promise<Out>): Promise<Out[]> {
  const results: Out[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, items.length) }, worker));
  return results;
}
