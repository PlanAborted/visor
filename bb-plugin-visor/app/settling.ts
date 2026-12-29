// The threads that came to rest a moment ago, as this window saw them do it: the plugin sends most of them on within
// SETTLE_MS, so the list and the page do not call one stopped before. It counts by the window's own clock from the change
// it saw, as a phone's clock and the server's can differ by more than that. A thread that closed settles as well, until
// what closed it is read: bb says that it closed before visor's read says that its work landed.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { isWorking } from "../read/move.js";
import { SETTLE_MS } from "../read/turn.js";
import type { Task } from "../model";

type Mark = [works: boolean, ended: number | null];
const NONE: ReadonlySet<string> = new Set();
interface Seen {
  id: string;
  status: string;
  isArchived: boolean;
}
const idsIn = (ids: string): string[] => ids.split(" ").filter(Boolean);

/** What tells one rest of a session from the next: whether it works, and how many commands of its Goes ended, null before its task is read. */
const markOf = (thread: { status: string }, task: Pick<Task, "decisions"> | null | undefined): Mark =>
  [isWorking(thread), task?.decisions.filter((each) => each.terminal !== null && each.goEnd !== null).length ?? null];
/** A task read for the first time is no change of its session. */
const differ = ([worked, had]: Mark, [works, has]: Mark): boolean => worked !== works || (had !== null && has !== null && had !== has);

/**
 * The threads that closed in front of the user and whose tasks were not read since. `readSince` ends once a read that
 * began after the closing did. Known in the draw that shows it closed: a page that took it for closed for one draw would
 * build another sheet, and the press on the one before would forget that it runs.
 */
function useClosing(threads: readonly Seen[], readSince: (threadId: string) => Promise<void>): string {
  const [open, setOpen] = useState(NONE);
  const opened = threads.filter((thread) => !thread.isArchived && !open.has(thread.id));
  if (opened.length > 0) setOpen(new Set([...open, ...opened.map((thread) => thread.id)]));
  const closing = threads.filter((thread) => thread.isArchived && open.has(thread.id)).map((thread) => thread.id).join(" ");
  const read = useRef(readSince);
  useEffect(() => {
    read.current = readSince;
  });
  useEffect(() => {
    for (const id of idsIn(closing)) void read.current(id).then(() => setOpen((was) => new Set([...was].filter((each) => each !== id))));
  }, [closing]);
  return closing;
}

/** The ids of the threads that changed so within the last SETTLE_MS, or are closing. A thread the window sees for the first time settled before. */
export function useSettling(threads: readonly Seen[], taskOf: (threadId: string) => Pick<Task, "decisions"> | null | undefined, readSince: (threadId: string) => Promise<void>): ReadonlySet<string> {
  const closing = useClosing(threads, readSince);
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
  return useMemo(() => (closing === "" ? settling : new Set([...settling, ...idsIn(closing)])), [settling, closing]);
}
