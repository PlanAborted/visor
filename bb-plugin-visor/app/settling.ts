// The threads that came to rest a moment ago, as this window saw them do it: the plugin sends most of them on within
// SETTLE_MS, so the list and the page do not call one stopped before. It counts by the window's own clock from the change
// it saw, as a phone's clock and the server's can differ by more than that.
import { useLayoutEffect, useRef, useState } from "react";
import { isWorking } from "../read/move";
import { SETTLE_MS } from "../read/turn";
import type { Task } from "../model";

type Mark = [works: boolean, ended: number | null];
const NONE: ReadonlySet<string> = new Set();

/** What tells one rest of a session from the next: whether it works, and how many commands of its Goes ended, null before its task is read. */
const markOf = (thread: { status: string }, task: Pick<Task, "decisions"> | null | undefined): Mark =>
  [isWorking(thread), task?.decisions.filter((each) => each.terminal !== null && each.goEnd !== null).length ?? null];
/** A task read for the first time is no change of its session. */
const differ = ([worked, had]: Mark, [works, has]: Mark): boolean => worked !== works || (had !== null && has !== null && had !== has);

/** The ids of the threads that changed so within the last SETTLE_MS. A thread the window sees for the first time settled before. */
export function useSettling(threads: readonly { id: string; status: string }[], taskOf: (threadId: string) => Pick<Task, "decisions"> | null | undefined): ReadonlySet<string> {
  const [settling, setSettling] = useState(NONE);
  const before = useRef(new Map<string, Mark>());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const now = JSON.stringify(threads.map((thread) => [thread.id, markOf(thread, taskOf(thread.id))]));
  // Before the paint, so the row never shows the state between.
  useLayoutEffect(() => {
    const marks = new Map(JSON.parse(now) as [string, Mark][]);
    const changed = [...marks].filter(([id, mark]) => before.current.has(id) && differ(before.current.get(id)!, mark)).map(([id]) => id);
    before.current = marks;
    if (changed.length === 0) return;
    setSettling((was) => new Set([...was, ...changed]));
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setSettling((was) => new Set([...was].filter((id) => !changed.includes(id))));
    }, SETTLE_MS);
    timers.current.add(timer);
  }, [now]);
  useLayoutEffect(() => {
    const held = timers.current;
    return () => held.forEach(clearTimeout);
  }, []);
  return settling;
}
