// The sidebar's thread list, drawn as tasks. What needs the user comes first, each with its age and one sentence, and a
// task it blocks stands under it. What goes on without them takes one line: its name and one fact.
import { useEffect, useRef, useState, type MouseEventHandler, type ReactNode } from "react";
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
import { isWorking, MoveFact, threadStateOf } from "../read/move";
import { notKnownSince, notReadAgain } from "../read/blind";
import { chiefLastOf, type ChiefAct } from "../read/chief-last";
import { isBeside, type Beside } from "../read/beside";
import { heldByAsk, withBeside } from "../read/order";
import { sinceOf } from "../read/overview";
import { pageThreadOf, TASK_PAGE_PATH, taskPageHref } from "../read/page";
import { byTask, queueOf, takenBy, takenRows } from "../read/queue";
import { heldByYou, RowMark, rowSaid, type RowSaid } from "../read/row";
import { asideUntil, closedInReach, DONE_REACH_MS, isAside, sidebarGroupsOf } from "../read/sidebar";
import { isSeen } from "../read/seen";
import { isSwarming, partStands, PartState, type PartStand } from "../read/swarm";
import { titleKeysOf } from "../read/tickets";
import { longNowOf } from "../read/now";
import { clockStep, lastedFor, leftSaid, whenShort } from "../read/time";
import { LIFECYCLES, rowOf, useBeside, useChief, type TaskRow as Row } from "./chief";
import { useAllTasks, useMinute, useNows, usePeople, useRanks, useRecords, useSay, useClock, useSlotWaits, useStands, useTurnWaits } from "./data";
import { untilText } from "./deferrals";
import { useShownDeferrals } from "./put-offs";
import { useOpenEntry } from "./entries";
import { ago, FirstRead, ReadFailed, WithAsOf } from "./frame";
import { useSeen } from "./seen";
import { useSettling } from "./settling";
import { useShownOnHome } from "./shown";
import { partSaid, recordRead, useClosedParts } from "./swarm";
import { useOpenedMenu } from "./TaskMenu";
import { ChiefLine, control, corner, DockedList, FlatList, GroupHead, ListNote, RowCover, space, Stale, TaskRow, TellLine, tone, type, useHeldSign, type RowShape } from "./ui";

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

/** A row with bb's own menu of its thread, on a right-click. bb puts the menu's handlers on its one child, so that is an element: a component drops them. */
function WithThreadMenu({ thread, children }: { thread: PluginSidebarThread; children: ReactNode }) {
  return <ThreadActionsContextMenu thread={thread}><div>{children}</div></ThreadActionsContextMenu>;
}

/** The chief's own row: always first, saying what it does or that it waits on the user in its chat. */
function ChiefRow({ thread, last, crunch, active, onNavigate }: {
  thread: PluginSidebarThread;
  /** What it did last; null while nothing is recorded. */
  last: ChiefAct | null;
  /** The folders in crunch mode, whose reports and landings run no check. */
  crunch: readonly string[];
  active: boolean;
  onNavigate: () => void;
}) {
  const asks = thread.hasPendingInteraction;
  const say = asks ? "Asks you in its chat" : isWorking(thread) ? "Working" : thread.isUnread ? "Wrote to you" : (last?.say ?? "Starts and follows your tasks");
  return (
    <WithThreadMenu thread={thread}>
      <ChiefLine when={last ? ago(last.at) : ""} say={say} asks={asks} chosen={active} link={<RowLink thread={thread} href={thread.href} label="Chief" active={active} onClick={onNavigate} />}>
        {crunch.length > 0 ? (
          <span className={cn("pointer-events-none relative col-span-2 col-start-2 truncate", type.label, tone.warn)}>
            Crunch mode: {crunch.map((folder) => folder.split("/").pop()).join(", ")}
          </span>
        ) : null}
      </ChiefLine>
    </WithThreadMenu>
  );
}

/** The line that writes to the chief, under its row. Its own page has its chat, so it is not drawn there. */
function ChiefBox({ threadId }: { threadId: string }) {
  const say = useSay(threadId, "steer-if-active");
  return <TellLine small placeholder="Start or ask anything..." send={say} />;
}

function ListedRow({ row, said, shape, part = null, age = null, now, active, onNavigate }: {
  row: Row;
  said: RowSaid;
  shape: RowShape;
  /** The part's name in its lead's split, which its row takes as its lead's page does; null on any other row. */
  part?: string | null;
  /** Since when a row that asks waits on the user; null when no record says. */
  age?: number | null;
  now: number;
  active: boolean;
  onNavigate: () => void;
}) {
  const navigate = useBbNavigate();
  const [, openMenu] = useOpenedMenu();
  const { thread, task } = row;
  const title = part ?? thread.displayTitle;
  const { keys, rest } = titleKeysOf(title, task?.keys ?? []);
  // A command in the terminal counts its own seconds: it ends in moments, and the list reads the time each minute.
  const since = row.move.fact === MoveFact.runs ? row.move.since : null;
  const clock = useClock(clockStep(since !== null));
  // A row of two lines says who has it in its sentence, and since when at its right.
  const fact = since !== null ? lastedFor(clock - since) : shape === "goes" ? (row.move.since === null ? "" : ago(row.move.since)) : shape === "asks" ? (age === null ? "" : ago(age)) : said.at === null ? said.fact : whenShort(said.at, now);
  return (
    <WithThreadMenu thread={thread}>
      <TaskRow
        mark={said.mark}
        // bb's title draws a mention as its chip; a task's name is drawn past its keys, which the row's title holds.
        name={task ? rest : <ThreadTitle threadId={thread.id} />}
        say={said.say}
        fact={fact}
        shape={shape}
        chosen={active}
        strong={!task && thread.isUnread}
        // The menu of "..." on the task's page; a closed task has none.
        onHold={task && !thread.isArchived ? () => openMenu(thread.id) : null}
        link={
          <RowLink
            thread={thread}
            href={task ? taskPageHref(thread.id) : thread.href}
            label={`${title}: ${said.say}`}
            title={shape === "asks" ? [rest, ...keys].join(", ") : `${title}: ${said.say}`}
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
    </WithThreadMenu>
  );
}

/** A swarm's part with no open session: one to come, whose row opens the swarm's page, or one that closed, its work in or not, whose row opens its own. */
function PartRow({ part, lead, active, onNavigate }: { part: PartStand; lead: string; active: boolean; onNavigate: () => void }) {
  const navigate = useBbNavigate();
  return (
    <TaskRow
      mark={part.said.mark}
      name={part.name}
      fact={part.said.fact}
      shape="part"
      chosen={active}
      link={<RowCover label={`${part.name}: ${part.said.say}`} chosen={active} onClick={() => (navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: part.thread ?? lead }), onNavigate())} />}
    />
  );
}

function BesideRow({ entry, active, onNavigate }: { entry: Beside; active: boolean; onNavigate: () => void }) {
  const open = useOpenEntry();
  return (
    <TaskRow
      mark={entry.said.mark}
      name={entry.name}
      say={entry.said.say}
      fact={entry.since === null ? "" : ago(entry.since)}
      shape="asks"
      chosen={active}
      link={<RowCover label={`${entry.name}: ${entry.said.say}`} chosen={active} onClick={() => (open(entry), onNavigate())} />}
    />
  );
}

/** Which group at the foot is open, kept on this device under one key, so the list is as the user left it. */
const OPEN_GROUP = "visor:list-open-group";
function useOpenGroup(): [string | null, (key: string | null) => void] {
  const [open, setOpen] = useState(() => window.localStorage.getItem(OPEN_GROUP));
  return [open, (key) => {
    setOpen(key);
    if (key === null) window.localStorage.removeItem(OPEN_GROUP);
    else window.localStorage.setItem(OPEN_GROUP, key);
  }];
}

/** The groups' places, by thread: which rows each one holds, in order. */
interface Places {
  asks: string[];
  working: string[];
  /** The rows of Working whose move the chief or the plugin took from the user. */
  sentOn: string[];
  waiting: string[];
  done: string[];
  later: string[];
  other: string[];
}

/** How long after the last move of a pointer on the list a row still keeps its place, in ms: long enough for a finger to land. */
const HOLD_MS = 1200;

/** The places as they were while the user's finger or pointer is on the list, so no row leaves from under it; what each row says goes on changing. */
function useHeldPlaces(places: Places): { places: Places; onPointer: () => void } {
  const [held, setHeld] = useState<Places | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const onPointer = () => {
    if (timer.current) clearTimeout(timer.current);
    else setHeld(places);
    timer.current = setTimeout(() => {
      timer.current = null;
      setHeld(null);
    }, HOLD_MS);
  };
  return { places: held ?? places, onPointer };
}

export function TaskList(props: PluginThreadListProps) {
  return <Tasks {...props} />;
}

const stays = () => {};
/** The list inside a phone's Overview, under the task `skip`, whose ask stands over it. `end` is drawn after it. */
export function TasksUnder({ skip, end = null }: { skip: string | null; end?: ReactNode }) {
  return <Tasks activeThreadId={null} onNavigate={stays} under={{ skip, end }} />;
}

function Tasks({ activeThreadId: threadOnView, onNavigate, under: inPage = null }: Pick<PluginThreadListProps, "activeThreadId" | "onNavigate"> & { under?: { skip: string | null; end: ReactNode } | null }) {
  // bb names the thread on view in its thread view only: on a task's page the page's address names it.
  const { experimental_pluginPanel: page } = useBbContext();
  const onHome = useShownOnHome();
  const activeThreadId = threadOnView ?? pageThreadOf(page) ?? onHome;
  const { stands } = useStands();
  const lost = stands.at === "lost" ? stands : null;
  const { threads, experimental_archived: archive } = useSidebarThreads(LIFECYCLES);
  const { tasks, failed, retry, readClosed, failedOf, readSince } = useAllTasks();
  const chief = useChief();
  const besideRead = useBeside();
  const { ranks, failed: ranksFailed } = useRanks();
  const { records } = useRecords();
  const seen = useSeen();
  const { deferrals, failed: deferralsFailed, retry: retryDeferrals } = useShownDeferrals();
  const reads = useHeldSign(!failed && !deferralsFailed && (tasks === null || deferrals === null || (ranks === null && ranksFailed === null)));
  const now = useMinute();
  const { waits: slotWaits, failed: slotsFailed, retry: retrySlots } = useSlotWaits();
  const turnWaits = useTurnWaits();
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
  const closedParts = useClosedParts(shown.filter((thread) => !thread.isArchived).map((thread) => tasks?.[thread.id]).filter(isSwarming), tasks, readClosed);
  // A closed task whose read failed is said, never left out of Done unseen.
  const unread = [...new Set([...closed.split(" "), ...closedParts])].filter((threadId) => threadId !== "" && failedOf(threadId) !== null);
  // An open one keeps what was read before, and is named. While bb gives no answer at all, the list says that alone. The chief has no task.
  const stale = lost === null ? shown.filter((thread) => !thread.isArchived && thread.id !== chiefId && failedOf(thread.id) !== null) : [];
  const chiefThread = shown.find((thread) => thread.id === chief?.threadId && !thread.isArchived);
  // Tasks go in On you, Working, Waiting or Done by their move; a /run-task thread before its record in Working; any other thread with no task in Other threads; a closed task in Done.
  // A working row whose turn has run one command for long says so, with that command's time.
  const nows = useNows(
    shown.filter((thread) => thread.status === "active" && tasks?.[thread.id]).map((thread) => thread.id),
    now,
  );
  const { people } = usePeople();
  const settling = useSettling(shown, (id) => tasks?.[id], readSince);
  const all = shown.map((thread) => {
    const row = rowOf(thread, tasks?.[thread.id], { slots: slotWaits, turns: turnWaits, settling, chief });
    return { ...row, people, move: longNowOf(row.move, row.task, nows[thread.id], now) };
  });
  const chiefLast = chiefLastOf(all, records ?? [], chiefId);
  const aside = { deferrals: deferrals ?? {}, now };
  const { onYou, working: elsewhere, waiting: others, done: resting, other, helpers, deferred } = sidebarGroupsOf(all, chiefId, closedSince, aside);
  // What needs the user is the chief's queue of every thread, a helper's included, in its order, as the chief's pane
  // holds it. A move the chief sends on by itself is not theirs, and a thread set aside asks nothing until its date.
  const here = all.filter((row) => !isAside(row.thread, aside) && (!row.thread.isArchived || closedInReach(row.thread, chiefId, closedSince)));
  const queue = queueOf(here, chief, ranks);
  const asking = byTask(queue);
  // The chief's own cards, the reviews and the Slack conversations that wait stand among the tasks, each where its wait puts it.
  const allWaits = withBeside(asking, besideRead?.beside ?? [], here, ranks);
  const besideOfKey = new Map((besideRead?.beside ?? []).map((entry) => [entry.key, entry]));
  const queued = new Set(queue.map((each) => each.thread.id));
  const held = heldByAsk(queue, here);
  const [openGroup, setOpenGroup] = useOpenGroup();
  // What leaves the user's group: a move the plugin sends on itself, or under Automatic a decision the chief takes.
  const { sentOn, waitsForChief } = takenRows(onYou, queued, chief);
  const idsOf = (rows: readonly Row[]) => rows.map((row) => row.thread.id);
  const { places, onPointer } = useHeldPlaces({
    asks: allWaits.map((entry) => (isBeside(entry) ? entry.key : entry.thread.id)),
    working: idsOf(elsewhere),
    sentOn: idsOf(sentOn),
    waiting: idsOf([...waitsForChief, ...others]),
    done: idsOf(resting),
    later: idsOf(deferred),
    // One that a card of bb's own holds stands in what needs the user.
    other: idsOf(other.filter((row) => !queued.has(row.thread.id))),
  });
  /** A row that asks: its mark is a ring once the user looked at all that the task asks. */
  const askSaid = (row: Row): RowSaid => {
    const said = rowSaid(row);
    return said.mark === RowMark.you && row.task && isSeen(row.task, { ...threadStateOf(row.thread, row.thread.isArchived), open: row.open }, seen?.[row.thread.id], now) ? { ...said, mark: RowMark.saw } : said;
  };
  const since = new Map(asking.map((row) => [row.thread.id, sinceOf(row)]));
  const rowById = new Map(all.map((row) => [row.thread.id, row]));
  const waitSaid = (row: Row): RowSaid => {
    const ask = rowById.get(held.get(row.thread.id) ?? "");
    return ask ? heldByYou(titleKeysOf(ask.thread.displayTitle, ask.task?.keys ?? []).rest) : rowSaid(row, takenBy(row, chief));
  };
  const rowsAt = (ids: readonly string[]) => ids.flatMap((threadId) => rowById.get(threadId) ?? []);
  const rowProps = (row: Row) => ({ row, now, active: row.thread.id === activeThreadId, onNavigate });
  /** A swarm's parts, each on its own row under its lead until the swarm lands. One with a card of bb's own is among what needs the user. */
  const partsUnder = (lead: Row) =>
    lead.thread.isArchived || !isSwarming(lead.task) ? [] : partStands(lead.task, (id) => partSaid(rowById.get(id), chief), (id) => recordRead(id, { tasks, failedOf })).filter((part) => !queued.has(part.thread ?? ""));
  const partRow = (lead: Row, part: PartStand) => {
    const session = part.state === PartState.open || part.state === PartState.asks ? rowById.get(part.thread ?? "") : undefined;
    return session ? <ListedRow key={session.thread.id} {...rowProps(session)} said={part.said} shape="part" part={part.name} /> : <PartRow key={part.name} part={part} lead={lead.thread.id} active={part.thread !== null && part.thread === activeThreadId} onNavigate={onNavigate} />;
  };
  const helpersOf = (row: Row) => {
    const parts = partsUnder(row);
    return [...parts.map((part) => partRow(row, part)), ...otherHelpers(row, new Set(parts.map((part) => part.thread)))];
  };
  const otherHelpers = (row: Row, drawn: ReadonlySet<string | null>) =>
    helpers
      // A helper whose move is the user's is drawn among what needs them, its own row there.
      .filter((helper) => helper.thread.parentThreadId === row.thread.id && !queued.has(helper.thread.id) && !drawn.has(helper.thread.id))
      .map((helper) => <ListedRow key={helper.thread.id} {...rowProps(helper)} said={rowSaid(helper)} shape="under" />);
  const line = (row: Row, said: RowSaid = rowSaid(row), shape: RowShape = "line") => [<ListedRow key={row.thread.id} {...rowProps(row)} said={said} shape={shape} />, ...helpersOf(row)];
  const later = (row: Row) => {
    const until = isAside(row.thread, aside) ? untilText(asideUntil(row.thread, aside)) : null;
    return line(row, until ? { mark: RowMark.aside, say: until, fact: until.replace("Until ", "until "), at: null } : rowSaid(row));
  };
  // Until the tasks, the deferrals and the order are read, no thread is drawn: a thread whose task is not read yet would
  // read as Other, one set aside would ask for the user, and the first one would come last and push the others down.
  if (reads || tasks === null || deferrals === null || (ranks === null && ranksFailed === null)) {
    if (deferralsFailed) return <ReadFailed what="The deferred threads" why={deferralsFailed} onRetry={retryDeferrals} className={space.m[2]} />;
    return <FirstRead what="The tasks" failed={failed} onRetry={retry} className={failed ?? lost ? space.m[2] : cn(space.px[4], space.py[2])} />;
  }
  const [asks, working, taken, waits] = [places.asks.filter((key) => key !== inPage?.skip).flatMap((key): (Row | Beside)[] => { const entry = besideOfKey.get(key); return entry ? [entry] : rowsAt([key]); }), rowsAt(places.working), rowsAt(places.sentOn), rowsAt(places.waiting)];
  const [done, setAside, otherRows] = [rowsAt(places.done), rowsAt(places.later), rowsAt(places.other)];
  // Once what needs the user is not known, the rest says when it stood so.
  const at = lost ? ` at ${leftSaid(lost.asOf, now)}` : "";
  const goesOn = (
    <>
      {working.length + taken.length > 0 ? <GroupHead label={`Working${at}`} count={working.length + taken.length} /> : null}
      {working.flatMap((row) => line(row, rowSaid(row), "goes"))}
      {taken.flatMap((row) => line(row, rowSaid(row, takenBy(row, chief)), "goes"))}
      {waits.length > 0 ? <GroupHead label={`Waiting${at}`} count={waits.length} /> : null}
      {waits.flatMap((row) => line(row, waitSaid(row), "goes"))}
    </>
  );
  const frame = {
    open: openGroup,
    onOpen: setOpenGroup,
    onPointer,
    groups: [
        { key: "done", label: "Done", count: done.length, rows: () => done.flatMap((row) => line(row)) },
        { key: "later", label: "For later", count: setAside.length, rows: () => setAside.flatMap(later) },
      // bb gives no time for a thread with no task, so a rested one says only that it holds words not read yet.
        { key: "other", label: "Other threads", count: otherRows.length, rows: () => otherRows.flatMap((row) => line(row, row.move.group === "resting" && !row.move.fact ? { ...rowSaid(row), fact: row.thread.isUnread ? "new reply" : "" } : rowSaid(row))) },
    ],
  };
  const list = (
    <>
      {slotsFailed ? <ReadFailed what="Who waits for a test slot" why={slotsFailed} onRetry={retrySlots} /> : null}
      {unread.length > 0 ? (
        <ReadFailed
          what={unread.length === 1 ? "A closed task" : `${unread.length} closed tasks`}
          why={failedOf(unread[0]!) ?? ""}
          onRetry={() => unread.forEach((threadId) => readClosed(threadId, true))}
        />
      ) : null}
      {stale.length > 0 ? (
        <ReadFailed
          what="The tasks"
          said={notReadAgain(stale.map((thread) => titleKeysOf(thread.displayTitle, tasks[thread.id]?.keys ?? []).rest))}
          why={failedOf(stale[0]!.id) ?? ""}
          onRetry={() => stale.forEach((thread) => readClosed(thread.id, true))}
        />
      ) : null}
      {chiefThread && !inPage ? <ChiefRow thread={chiefThread} last={chiefLast} crunch={chief?.crunch ?? []} active={chiefThread.id === activeThreadId} onNavigate={onNavigate} /> : null}
      {chiefThread && !inPage && chiefThread.id !== activeThreadId ? <ChiefBox threadId={chiefThread.id} /> : null}
      {lost === null ? (
        <>
          {asks.length > 0 ? <GroupHead label={inPage?.skip ? "Also need you" : "Needs you"} count={asks.length} /> : null}
          {asks.flatMap((row) => "beside" in row ? <BesideRow key={row.key} entry={row} active={page?.path === row.panel && page.subPath === row.subPath} onNavigate={onNavigate} /> : [
            <ListedRow key={row.thread.id} {...rowProps(row)} said={askSaid(row)} shape="asks" age={since.get(row.thread.id) ?? null} />,
            ...helpersOf(row),
          ])}
          {goesOn}
        </>
      ) : (
        <>
          {/* The page this list stands in says it over the list. */}
          {inPage ? null : <><GroupHead label="Needs you" count="?" /><ListNote sign="bad">{notKnownSince(lost.asOf, lost.why, now)}</ListNote></>}
          <Stale>{goesOn}</Stale>
        </>
      )}
    </>
  );
  return inPage ? <FlatList {...frame} end={inPage.end}>{list}</FlatList> : <WithAsOf><DockedList {...frame}>{list}</DockedList></WithAsOf>;
}
