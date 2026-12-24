// The sidebar's thread list, drawn as tasks. What needs the user comes first, each with its age and one sentence, and a
// task it blocks stands under it. What goes on without them takes one line: its name and one fact.
import { useEffect, useState, type MouseEventHandler, type ReactNode } from "react";
import {
  experimental_ThreadActionsContextMenu as ThreadActionsContextMenu,
  experimental_useSidebarThreads as useSidebarThreads,
  useBbContext,
  useBbNavigate,
  ThreadTitle,
  type PluginSidebarThread,
  type PluginThreadListProps,
} from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import { isWorking } from "../read/move";
import { blockedUnder } from "../read/order";
import { sinceOf } from "../read/overview";
import { pageThreadOf, TASK_PAGE_PATH, taskPageHref } from "../read/page";
import { byTask, queueOf, takenBy } from "../read/queue";
import { RowMark, rowSaid, type RowSaid } from "../read/row";
import { asideUntil, closedInReach, DONE_REACH_MS, isAside, sidebarGroupsOf } from "../read/sidebar";
import { titleKeysOf } from "../read/tickets";
import { longCommandOf } from "../read/now";
import { rowOf, useChief, type TaskRow as Row } from "./chief";
import { useAllTasks, useDeferrals, useMinute, useNows, useRanks, useSlotWaits } from "./data";
import { untilText } from "./deferrals";
import { ago, ReadFailed } from "./frame";
import { ChiefLine, control, corner, GroupHead, space, TaskRow, Text, tone, type, type RowShape } from "./ui";

/** The press of a row, over the whole of it. bb reads the two data attributes for its jump keys. */
function RowLink({ thread, href, label, title, active, onClick }: { thread: PluginSidebarThread; href: string; label: string; title?: string; active: boolean; onClick: MouseEventHandler<HTMLAnchorElement> }) {
  return (
    <a
      href={href}
      draggable={false}
      aria-label={label}
      title={title}
      aria-current={active ? "page" : undefined}
      data-sidebar-thread-shortcut-target=""
      data-sidebar-thread-id={thread.id}
      className={cn("absolute inset-0", corner.row, control.focus)}
      onClick={onClick}
    />
  );
}

/** The chief's own row: always first, saying what it does or that it waits on the user in its chat. */
function ChiefRow({ thread, crunch, active, onNavigate }: {
  thread: PluginSidebarThread;
  /** The folders in crunch mode, whose reports and landings run no check. */
  crunch: readonly string[];
  active: boolean;
  onNavigate: () => void;
}) {
  const asks = thread.hasPendingInteraction;
  const say = asks ? "Asks you in its chat" : isWorking(thread) ? "Working" : thread.isUnread ? "Wrote to you" : "Starts and follows your tasks";
  return (
    <ThreadActionsContextMenu thread={thread}>
      <ChiefLine when="" say={say} asks={asks} chosen={active} link={<RowLink thread={thread} href={thread.href} label="Chief" active={active} onClick={onNavigate} />}>
        {crunch.length > 0 ? (
          <span className={cn("pointer-events-none relative col-span-2 col-start-2 truncate", type.label, tone.warn)}>
            Crunch mode: {crunch.map((folder) => folder.split("/").pop()).join(", ")}
          </span>
        ) : null}
      </ChiefLine>
    </ThreadActionsContextMenu>
  );
}

/** The hour a task ended, as the user's clock writes it; the day in its place once it is another day's. */
function endedAt(at: number, now: number): string {
  const sameDay = new Date(at).toDateString() === new Date(now).toDateString();
  return new Date(at).toLocaleString(undefined, sameDay ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" });
}

function ListedRow({ row, said, shape, age = null, now, active, onNavigate }: {
  row: Row;
  said: RowSaid;
  shape: RowShape;
  /** Since when a row that asks waits on the user; null when no record says. */
  age?: number | null;
  now: number;
  active: boolean;
  onNavigate: () => void;
}) {
  const navigate = useBbNavigate();
  const { thread, task } = row;
  const { keys, rest } = titleKeysOf(thread.displayTitle, task?.keys ?? []);
  const fact = shape === "asks" ? (age === null ? "" : ago(age)) : said.at === null ? said.fact : endedAt(said.at, now);
  return (
    <ThreadActionsContextMenu thread={thread}>
      <TaskRow
        mark={said.mark}
        // bb's title draws a mention as its chip; a task's name is drawn past its keys, which the row's title holds.
        name={task ? rest : <ThreadTitle threadId={thread.id} />}
        say={said.say}
        fact={fact}
        shape={shape}
        chosen={active}
        strong={!task && thread.isUnread}
        link={
          <RowLink
            thread={thread}
            href={task ? taskPageHref(thread.id) : thread.href}
            label={`${thread.displayTitle}: ${said.say}`}
            title={shape === "asks" ? [rest, ...keys].join(", ") : `${thread.displayTitle}: ${said.say}`}
            active={active}
            onClick={(event) => {
              // A task opens on its page. A press with a modifier keeps the browser's own way with a link, a new tab or window.
              if (task && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) {
                event.preventDefault();
                navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: thread.id });
              }
              onNavigate();
            }}
          />
        }
      />
    </ThreadActionsContextMenu>
  );
}

/** A group that opens on a press. Its open state lives in localStorage under its own key, so it stays as the user left it. */
function Fold({ label, count, storageKey, children }: { label: string; count: number; storageKey: string; children: ReactNode }) {
  const [open, setOpen] = useState(() => window.localStorage.getItem(storageKey) === "1");
  const toggle = () => {
    setOpen(!open);
    window.localStorage.setItem(storageKey, open ? "0" : "1");
  };
  return (
    <>
      <GroupHead label={label} count={count} open={open} onToggle={toggle} />
      {open ? children : null}
    </>
  );
}

/** The open threads and the archived ones: a closed task is an archived thread, and Done lists it. */
const LIFECYCLES = { experimental_lifecycles: ["active", "archived"] } as const;

export function TaskList({ activeThreadId: threadOnView, onNavigate }: PluginThreadListProps) {
  // bb names the thread on view in its thread view only: on a task's page the page's address names it.
  const { experimental_pluginPanel: page } = useBbContext();
  const activeThreadId = threadOnView ?? pageThreadOf(page);
  const { threads, experimental_archived: archive } = useSidebarThreads(LIFECYCLES);
  const { tasks, failed, retry, readClosed, failedOf } = useAllTasks();
  const chief = useChief();
  const { ranks } = useRanks();
  const { deferrals, failed: deferralsFailed, retry: retryDeferrals } = useDeferrals();
  const now = useMinute();
  const { waits: slotWaits, failed: slotsFailed, retry: retrySlots } = useSlotWaits();
  // Read once when the list mounts: a list left open longer shows a few older closed tasks, never fewer.
  const [closedSince] = useState(() => Date.now() - DONE_REACH_MS);
  // The archive comes newest first, a page at a time: the next page is read while the oldest one read is within Done's reach.
  const oldest = threads.reduce((least, thread) => (thread.archivedAt !== null && thread.archivedAt < least ? thread.archivedAt : least), Infinity);
  const more = archive?.status === "ready" && archive.hasNextPage && !archive.isFetchingNextPage && !archive.isFetchNextPageError && oldest >= closedSince;
  useEffect(() => {
    if (more) void archive?.fetchNextPage();
  }, [more, archive]);
  const shown = threads.filter((thread) => !thread.isHidden);
  // The read of every task holds the open ones: each thread closed within Done's reach is read on its own.
  const chiefId = chief?.threadId ?? null;
  const closed = shown
    .filter((thread) => closedInReach(thread, chiefId, closedSince))
    .map((thread) => thread.id)
    .join(" ");
  useEffect(() => {
    for (const threadId of closed.split(" ").filter(Boolean)) readClosed(threadId);
  }, [closed, readClosed]);
  // A closed task whose read failed is said, never left out of Done unseen.
  const unread = closed.split(" ").filter((threadId) => threadId !== "" && failedOf(threadId) !== null);
  const chiefThread = shown.find((thread) => thread.id === chief?.threadId && !thread.isArchived);
  // Tasks go in On you, Working, Waiting or Done by their move; a /run-task thread before its record in Working; any other thread with no task in Other threads; a closed task in Done.
  // A working row whose turn has run one command for long says so, with that command's time.
  const nows = useNows(
    shown.filter((thread) => thread.status === "active" && tasks?.[thread.id]).map((thread) => thread.id),
    now,
  );
  const all = shown.map((thread) => {
    const row = rowOf(thread, tasks?.[thread.id], slotWaits);
    return { ...row, move: longCommandOf(row.move, row.task, nows[thread.id], now) };
  });
  const aside = { deferrals: deferrals ?? {}, now };
  const { onYou, working: elsewhere, waiting: others, done: resting, other, helpers, deferred } = sidebarGroupsOf(all, chiefId, closedSince, aside);
  // What needs the user is the chief's queue of every thread, a helper's included, in its order, as the chief's pane
  // holds it. A move the chief sends on by itself is not theirs, and a thread set aside asks nothing until its date.
  const here = all.filter((row) => !isAside(row.thread, aside));
  const queue = queueOf(here, chief, ranks);
  const asking = byTask(queue);
  const queued = new Set(queue.map((each) => each.thread.id));
  const under = blockedUnder(queue, here);
  const placed = new Set([...under.values()].flat().map((row) => row.thread.id));
  const waiting = others.filter((row) => !placed.has(row.thread.id));
  // What leaves the user's group: a move the plugin sends on itself, or under Automatic a decision the chief takes.
  const sentOn = onYou.filter((row) => !queued.has(row.thread.id));
  const rowProps = (row: Row) => ({ row, now, active: row.thread.id === activeThreadId, onNavigate });
  const helpersOf = (row: Row) =>
    helpers
      // A helper whose move is the user's is drawn among what needs them, its own row there.
      .filter((helper) => helper.thread.parentThreadId === row.thread.id && !queued.has(helper.thread.id))
      .map((helper) => <ListedRow key={helper.thread.id} {...rowProps(helper)} said={rowSaid(helper)} shape="under" />);
  const line = (row: Row, said: RowSaid = rowSaid(row)) => [<ListedRow key={row.thread.id} {...rowProps(row)} said={said} shape="line" />, ...helpersOf(row)];
  // Until the tasks and the deferrals are read, no thread is drawn: a thread whose task is not read yet would read as
  // Other, and one set aside would ask for the user.
  if (tasks === null || deferrals === null) {
    if (deferralsFailed) return <ReadFailed what="The deferred threads" why={deferralsFailed} onRetry={retryDeferrals} className={space.m[2]} />;
    return failed ? <ReadFailed what="The tasks" why={failed} onRetry={retry} className={space.m[2]} /> : <Text as="p" role="label" ink={3} className={cn(space.px[4], space.py[2])}>Reading the tasks…</Text>;
  }
  return (
    <div className={cn("flex flex-col", space.px[2], space.py[2])}>
      {slotsFailed ? <ReadFailed what="Who waits for a test slot" why={slotsFailed} onRetry={retrySlots} /> : null}
      {chiefThread ? <ChiefRow thread={chiefThread} crunch={chief?.crunch ?? []} active={chiefThread.id === activeThreadId} onNavigate={onNavigate} /> : null}
      {asking.length > 0 ? <GroupHead label="Needs you" count={asking.length} /> : null}
      {asking.flatMap((row) => [
        <ListedRow key={row.thread.id} {...rowProps(row)} said={rowSaid(row)} shape="asks" age={sinceOf(row)} />,
        ...(under.get(row.thread.id) ?? []).map((held) => <ListedRow key={held.thread.id} {...rowProps(held)} said={{ ...rowSaid(held), fact: "blocked" }} shape="under" />),
        ...helpersOf(row),
      ])}
      {elsewhere.length + sentOn.length > 0 ? <GroupHead label="Working" count={elsewhere.length + sentOn.length} /> : null}
      {elsewhere.flatMap((row) => line(row))}
      {sentOn.flatMap((row) => line(row, rowSaid(row, takenBy(row, chief))))}
      {waiting.length > 0 ? <GroupHead label="Waiting" count={waiting.length} /> : null}
      {waiting.flatMap((row) => line(row))}
      {resting.length > 0 ? (
        <Fold label="Done" count={resting.length} storageKey="work:resting-open">
          {resting.flatMap((row) => line(row))}
        </Fold>
      ) : null}
      {deferred.length > 0 ? (
        <Fold label="For later" count={deferred.length} storageKey="work:deferred-open">
          {deferred.flatMap((row) => {
            const said = rowSaid(row);
            const until = isAside(row.thread, aside) ? untilText(asideUntil(row.thread, aside)) : null;
            return line(row, until ? { mark: RowMark.aside, say: until, fact: until.replace("Until ", "until "), at: null } : said);
          })}
        </Fold>
      ) : null}
      {unread.length > 0 ? (
        <ReadFailed
          what={unread.length === 1 ? "A closed task" : `${unread.length} closed tasks`}
          why={failedOf(unread[0]!) ?? ""}
          onRetry={() => unread.forEach((threadId) => readClosed(threadId, true))}
        />
      ) : null}
      {other.length > 0 ? (
        <Fold label="Other threads" count={other.length} storageKey="work:other-threads-open">
          {/* bb gives no time for a thread with no task, so a rested one says only that it holds words not read yet. */}
          {other.flatMap((row) => line(row, row.move.group === "resting" ? { ...rowSaid(row), fact: row.thread.isUnread ? "new reply" : "" } : rowSaid(row)))}
        </Fold>
      ) : null}
    </div>
  );
}
