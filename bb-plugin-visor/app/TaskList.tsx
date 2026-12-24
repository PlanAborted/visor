// The sidebar's thread list, drawn as tasks. Line one names a task, whole;
// line two says where it stands (its tickets, pull requests and steps); line
// three says whose move it is, verb first. What is on the user comes first,
// and what rests stays folded.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  experimental_resolveThreadStatus as resolveThreadStatus,
  experimental_ThreadActionsContextMenu as ThreadActionsContextMenu,
  experimental_ThreadRowMetadata as ThreadRowMetadata,
  experimental_ThreadStatusGlyph as ThreadStatusGlyph,
  experimental_useSidebarThreads as useSidebarThreads,
  useBbContext,
  useBbNavigate,
  ThreadTitle,
  type PluginSidebarThread,
  type PluginThreadListProps,
} from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { Pull, Task } from "../model";
import { ASKS, hasLanded, isWorking, progressOf, retold, stageInHand, whoseStage, type Ask, type Move } from "../read/move";
import { stagesOf } from "../read/workflow";
import { askOf, byTask, queueOf, takenBy } from "../read/queue";
import { rowSaid, type SaidRow, type TakenBy } from "../read/row";
import { titleKeysOf } from "../read/tickets";
import { pageThreadOf, TASK_PAGE_PATH, taskPageHref } from "../read/page";
import { asideUntil, closedInReach, DONE_REACH_MS, isAside, itemsThatFit, sidebarGroupsOf } from "../read/sidebar";

/** The kinds of what is on the user, as On you groups them, in the order they take them: each counts tasks, the chief's pane items. */
const ASK_HEADING: Record<Ask, string> = { decide: "Decide", answer: "Answer", do: "Do" };
import { rowOf, useChief } from "./chief";
import { PullGlyph, spansRepos } from "./glyphs";
import { useAllTasks, useDeferrals, useMinute, useNows, useRanks, useSlotWaits } from "./data";
import { longCommandOf } from "../read/now";
import { untilText } from "./deferrals";
import { ago, agoShort, ReadFailed } from "./frame";
import { control, EmptyState, fill, FoldHeading, ink, line, radius, space, surface, Text, tone, Track, type } from "./ui";

function RowGlyph({ thread, move, allDone }: { thread: PluginSidebarThread; move: Move; allDone: boolean }) {
  const status = resolveThreadStatus({
    thread,
    hiddenThreads: [],
    hasUnsubmittedDraft: false,
    rowStatus: null,
  });
  if (status.isWorking || status.indicator === "waiting-for-input") {
    return <ThreadStatusGlyph indicator={status.indicator} rowStatus={status.rowStatus} size="compact" />;
  }
  if (move.group === "needs-you") {
    return <span aria-label="On you" className={cn("size-2", radius.dot, fill.you)} />;
  }
  if (move.group === "waiting") {
    return <Icon name="Clock" aria-label="Waiting" className={cn("size-3.5", tone.warn)} />;
  }
  if (allDone) {
    return <Icon name="CircleCheck" aria-label="Done" className={cn("size-3.5", tone.ok)} />;
  }
  return <span aria-hidden="true" className={cn("size-1.5", radius.dot, fill.none)} />;
}

/** The chief's own row: always first, named for what it is, saying how much waits on the user. */
function ChiefRow({
  thread,
  waiting,
  crunch,
  active,
  onNavigate,
}: {
  thread: PluginSidebarThread;
  waiting: number;
  /** The folders in crunch mode, whose reports and landings run no check. */
  crunch: readonly string[];
  active: boolean;
  onNavigate: () => void;
}) {
  const working = isWorking(thread);
  return (
    <ThreadActionsContextMenu thread={thread}>
      <div
        className={cn(
          "relative flex min-h-11 flex-col justify-center transition-colors", space.gap[1], space.px[2], space.py[2],
          radius.box,
          line.all,
          type.body,
          ink[1],
          active ? surface.chosen : cn(surface.raised, surface.hover),
        )}
      >
        <a
          href={thread.href}
          draggable={false}
          aria-label="Chief"
          aria-current={active ? "page" : undefined}
          data-sidebar-thread-shortcut-target=""
          data-sidebar-thread-id={thread.id}
          className={cn("absolute inset-0", radius.box, control.focus)}
          onClick={onNavigate}
        />
        <span className={cn("pointer-events-none relative flex min-w-0 items-center", space.gap[2])}>
          <span className="inline-flex size-4 shrink-0 items-center justify-center">
            <Icon name="Star" aria-hidden="true" className={cn("size-3.5", ink[1])} />
          </span>
          <span data-whole="" className={cn("shrink-0 whitespace-nowrap", type.ask, ink[1])}>Chief</span>
          {waiting > 0 ? (
            <span className={cn("inline-flex shrink-0 items-center", space.gap[1], type.label, type.mono, tone.you)}>
              <span className={cn("size-2", radius.dot, fill.you)} />
              {waiting}
            </span>
          ) : null}
        </span>
        <span className={cn("pointer-events-none relative min-w-0 truncate", space.pl[6], type.label, ink[2])}>
          {thread.hasPendingInteraction
              ? "Answer the card in its thread"
              : waiting > 0
                ? `${waiting} ${waiting === 1 ? "item waits" : "items wait"} on you`
                : working
                  ? "Working"
                  : thread.isUnread
                    ? "Wrote to you"
                    : "Nothing waits on you"}
        </span>
        {crunch.length > 0 ? (
          <span className={cn("pointer-events-none relative min-w-0 truncate", space.pl[6], type.label, tone.warn)}>
            Crunch mode: {crunch.map((folder) => folder.split("/").pop()).join(", ")}
          </span>
        ) : null}
      </div>
    </ThreadActionsContextMenu>
  );
}

/**
 * The pull requests a task opened, each by its number, and by its repo when they span more than one, on the row's
 * last line: those that fit whole, then how many more. A hidden copy of the whole list gives each item's width at
 * the size the line draws now, measured before the first paint and again on each change of either's width.
 */
function OpenedPulls({ pulls }: { pulls: readonly Pull[] }) {
  const line = useRef<HTMLSpanElement>(null);
  const copy = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState(pulls.length);
  const showRepo = spansRepos(pulls.map((pull) => pull.repo));
  const items = pulls.map((pull) => (
    <span key={pull.url} data-pull="" className={cn("inline-flex shrink-0 items-center", space.gap[1])}>
      <PullGlyph pull={pull} className="size-3.5" />
      {pull.number === null ? pull.repo : showRepo ? `${pull.repo}#${pull.number}` : `#${pull.number}`}
    </span>
  ));
  useLayoutEffect(() => {
    const shown = line.current;
    const whole = copy.current;
    if (!shown || !whole) return;
    const measure = () => {
      const start = whole.getBoundingClientRect().left;
      const rights = Array.from(whole.querySelectorAll<HTMLElement>("[data-pull]"), (item) => item.getBoundingClientRect().right - start);
      const gap = parseFloat(getComputedStyle(whole).columnGap) || 0;
      const more = whole.querySelector<HTMLElement>("[data-more]")?.offsetWidth ?? 0;
      // The first pull request always shows: a count of the rest with nothing before it reads as a fault.
      setFit(Math.max(1, itemsThatFit(rights, shown.getBoundingClientRect().width, gap, more)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(shown);
    observer.observe(whole);
    return () => observer.disconnect();
  }, [pulls]);
  if (pulls.length === 0) return null;
  const left = pulls.length - fit;
  const lineClass = cn("flex items-center", space.gap[2], type.label, type.mono, ink[3]);
  return (
    <span ref={line} data-pulls="" className={cn("pointer-events-none relative min-w-[4.5rem] flex-1 overflow-hidden", lineClass)}>
      {items.slice(0, fit)}
      {left > 0 ? <span className="shrink-0">+{left}</span> : null}
      {/* The whole list and the widest count it can need, drawn out of sight at the line's own size, for the measure. */}
      <span ref={copy} aria-hidden="true" className={cn("invisible absolute left-0 top-0 w-max", lineClass)}>
        {items}
        <span data-more="">+{pulls.length}</span>
      </span>
    </span>
  );
}

function Row({
  thread,
  task,
  move,
  active,
  nested = false,
  onNavigate,
}: {
  thread: PluginSidebarThread;
  task: Task | undefined;
  move: Move;
  active: boolean;
  /** A helper thread, drawn under the thread that started it. */
  nested?: boolean;
  onNavigate: () => void;
}) {
  const navigate = useBbNavigate();
  const steps = task?.steps ?? [];
  const { done, total } = progressOf(steps, task ? hasLanded(task) : false);
  const yours = move.group === "needs-you";
  const waiting = move.group === "waiting";
  // A wait says how long it has run, beside its text; a landing says it in its text, at every width.
  const clocked = !yours && move.since !== null && move.timed === null;
  const timed = move.timed && move.since !== null ? { ...move.timed, time: ago(move.since) } : null;
  // The step count ends the line under the name, right-justified. It gives way first: on a phone and at bb's narrowest
  // sidebar, to the ticket's status and who a wait is on; the stage bar on line one says how far the task is.
  const count = total > 0 ? (
    <span data-row-count="" className={cn("ml-auto shrink-0 max-md:hidden", NARROW_HIDDEN, type.label, type.mono, ink[3])}>
      {done}/{total}
    </span>
  ) : null;
  // A mechanic task has no stages to walk: it runs its ask at once.
  const track =
    task?.kind === "mechanic" ? null : (
      // It ends the name's line: 32 px wide, and up to 52 px where the name leaves room. The name never gives it width.
      <span data-row-track="" className="ml-auto flex h-lh min-w-8 max-w-[52px] grow basis-8 items-center self-start">
        <Track stages={stagesOf(task)} stage={stageInHand(task, thread.isArchived)} who={whoseStage(move)} className="w-full" />
      </span>
    );
  // Where the ticket stands for the team, before whose move the task is.
  const staged = task?.tickets.find((ticket) => ticket.status !== "") ?? null;
  const title = titleKeysOf(thread.displayTitle, task?.keys ?? []);
  // Each key with its ticket's status is one unit, so the status never reads as another key's.
  const units = staged && !title.keys.includes(staged.key) ? [...title.keys, staged.status] : title.keys.map((key) => (key === staged?.key ? `${key}${NO_BREAK}·${NO_BREAK}${staged.status}` : key));
  const facts = units.length > 0 || (task?.opened.length ?? 0) > 0;
  // The count ends the line of keys and pull requests, else the move's line.
  const countOnMove = !facts;
  return (
    <ThreadActionsContextMenu thread={thread}>
      <div
        data-task-row=""
        className={cn(
          "@container relative flex min-h-11 flex-col justify-center transition-colors", space.gap[1], space.px[2], space.py[2],
          radius.box,
          type.body,
          ink[1],
          nested && space.ml[4],
          active ? surface.chosen : surface.hover,
        )}
      >
        <a
          href={task ? taskPageHref(thread.id) : thread.href}
          draggable={false}
          aria-label={thread.displayTitle}
          aria-current={active ? "page" : undefined}
          data-sidebar-thread-shortcut-target=""
          data-sidebar-thread-id={thread.id}
          className={cn("absolute inset-0", radius.box, control.focus)}
          onClick={(event) => {
            // A task opens on its page. A press with a modifier keeps the browser's own way with a link, a new tab or window.
            if (task && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) {
              event.preventDefault();
              navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: thread.id });
            }
            onNavigate();
          }}
        />
        <span className={cn("pointer-events-none relative flex min-w-0 items-center", space.gap[2])}>
          <span className="inline-flex h-lh w-4 shrink-0 items-center justify-center self-start">
            <RowGlyph thread={thread} move={move} allDone={total > 0 && done === total} />
          </span>
          {/* A name shows whole beside the stage bar, its keys on the line below. visor_begin refuses a task name wider
              than the room the gallery measures on this line with the bar at its narrowest (name-room.json), but a row
              can show a name no one measured (bb's own title before visor_begin, a renamed thread), so a name that does
              not fit wraps. bb draws each piece of text of a title in a span that truncates, and a mention as a chip
              that keeps its own cut. */}
          <span
            data-whole=""
            data-row-name=""
            className={cn(
              "min-w-0 break-words [&_.truncate.whitespace-pre]:overflow-visible [&_.truncate.whitespace-pre]:whitespace-normal",
              type.body,
              thread.isUnread && "font-semibold",
              yours ? ink[1] : ink[2],
            )}
          >
            {/* bb's title draws a mention as its chip; a task's name is drawn past its keys, which stand on line two. */}
            {task ? title.rest : <ThreadTitle threadId={thread.id} />}
          </span>
          {track}
        </span>
        {/* Where the task stands for the team, on one line: its keys with their status, cut on a narrow row, then its
            pull requests, the first always shown and the rest counted, then the step count. */}
        {facts || !task ? (
          <span className={cn("pointer-events-none relative flex min-w-0 items-center", space.gap[2], space.pl[6], type.label, type.mono, ink[3])}>
            {units.length > 0 ? <span className="min-w-0 shrink truncate">{units.join(" ")}</span> : null}
            {task ? <OpenedPulls pulls={task.opened} /> : <ThreadRowMetadata thread={thread} />}
            {count}
          </span>
        ) : null}
        {/* One line high: when the move and its clock leave no room for the count, the count wraps out of sight. */}
        <span className={cn("pointer-events-none relative flex min-w-0 flex-wrap items-center overflow-hidden", countOnMove && "h-lh", space.gapX[2], space.pl[6], type.label)}>
          <span className={cn("flex min-w-0 max-w-full items-center", space.gap[2])}>
            {/* The move is the row's point: on a row of the user's it says the act in a few words, and on one that waits
                on someone else, who the wait is on, then how long the wait has run. */}
            <span data-move-line={yours || waiting ? "" : undefined} className={cn("flex min-w-0", type.label, yours ? tone.you : ink[2])}>
              {/* A landing's time never gives way: the words around it are cut, the task's name after it first. */}
              {timed ? (
                <>
                  <span className={timed.after ? "shrink-0" : "min-w-0 truncate"}>{timed.before}</span>
                  <span className="shrink-0">{NO_BREAK}{timed.time}</span>
                  {timed.after ? <span className="min-w-0 truncate">{NO_BREAK}{timed.after}</span> : null}
                </>
              ) : (
                <span className="min-w-0 truncate">{move.text}</span>
              )}
            </span>
            {clocked ? <span className={cn("shrink-0", NARROW_HIDDEN, type.label, type.mono, ink[3])}>{agoShort(move.since!)}</span> : null}
          </span>
          {countOnMove ? count : null}
        </span>
      </div>
    </ThreadActionsContextMenu>
  );
}

/** A row under 14rem (bb's narrowest sidebar, 240 px) drops what it cannot fit beside who a wait is on. */
const NARROW_HIDDEN = "@max-[14rem]:hidden";

/** The space around the separator of a key and its status, which keeps them on one line. */
const NO_BREAK = "\u00a0";

/**
 * One sidebar section: a heading that folds what is under it. Its open state lives in
 * localStorage under its own key, so each section stays as the user left it across reloads.
 * A folded heading keeps its count.
 */
function Section({
  label,
  count,
  storageKey,
  defaultOpen,
  children,
}: {
  label: string;
  count: number;
  storageKey: string;
  defaultOpen: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(() => {
    const stored = window.localStorage.getItem(storageKey);
    return stored === null ? defaultOpen : stored === "1";
  });
  return (
    <section className={cn("flex flex-col", space.gap[1])}>
      <h2>
        <FoldHeading
          label={label}
          count={count}
          open={open}
          onToggle={() => {
            const next = !open;
            setOpen(next);
            window.localStorage.setItem(storageKey, next ? "1" : "0");
          }}
        />
      </h2>
      {open ? children : null}
    </section>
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
  const { tasks: rows, onYou, working: elsewhere, waiting: others, done: resting, other, helpers, deferred } = sidebarGroupsOf(all, chief?.threadId ?? null, closedSince, aside);
  // What is on the user is the chief's queue of every thread, a helper's included, in its order, as the chief's pane
  // holds it. A move the chief sends on by itself is not theirs, and a thread set aside asks nothing until its date.
  const queue = queueOf(all.filter((row) => !isAside(row.thread, aside)), chief, ranks);
  // A thread set aside says when it comes back, in place of its move; a task deferred until the user's word keeps its
  // move, Deferred with how long ago.
  const asideRows = deferred.map((row) =>
    isAside(row.thread, aside) ? { ...row, move: { ...retold(row.move, untilText(asideUntil(row.thread, aside))), group: "resting" as const, ask: null, since: null } } : row,
  );
  // The sidebar lists each task once, with everything that waits on it, in the group of its first item.
  const inWords = <Each extends SaidRow>(row: Each, by: TakenBy | null = null) => ({ ...row, move: retold(row.move, rowSaid(row, by).say) });
  const onYouRows = byTask(queue).map((row) => inWords(row));
  const queued = new Set(queue.map((each) => each.thread.id));
  // What leaves On you is not the user's: a move the plugin sends on itself, or under Automatic a decision the chief takes.
  const sentOn = onYou.filter((row) => !queued.has(row.thread.id)).map((row) => ({ ...inWords(row, takenBy(row, chief)), move: { ...inWords(row, takenBy(row, chief)).move, group: "working" as const, ask: null } }));
  const working = [...elsewhere.map((row) => inWords(row)), ...sentOn];
  const byAsk = ASKS.map((ask) => ({ ask, rows: onYouRows.filter((row) => askOf(row) === ask) })).filter(
    (group) => group.rows.length > 0,
  );
  const draw = (list: typeof rows) =>
    list.flatMap(({ thread, task, move }) => [
      <Row
        key={thread.id}
        thread={thread}
        task={task}
        move={move}
        active={thread.id === activeThreadId}
        onNavigate={onNavigate}
      />,
      // A helper whose move is the user's is drawn in On you, its own row there.
      ...helpers
        .filter((helper) => helper.thread.parentThreadId === thread.id && !queued.has(helper.thread.id))
        .map((helper) => (
          <Row
            key={helper.thread.id}
            thread={helper.thread}
            task={helper.task}
            move={helper.move}
            active={helper.thread.id === activeThreadId}
            nested
            onNavigate={onNavigate}
          />
        )),
    ]);
  // Until the tasks and the deferrals are read, no thread is drawn: a thread whose task is not read yet would read as
  // Other, and one set aside would ask for the user.
  if (tasks === null || deferrals === null) {
    if (deferralsFailed) return <ReadFailed what="The deferred threads" why={deferralsFailed} onRetry={retryDeferrals} className={space.m[2]} />;
    return failed ? <ReadFailed what="The tasks" why={failed} onRetry={retry} className={space.m[2]} /> : <Text as="p" role="label" ink={3} className={cn(space.px[4], space.py[2])}>Reading the tasks…</Text>;
  }
  return (
    <div className={cn("flex flex-col", space.gap[3], space.px[2], space.py[2])}>
      {slotsFailed ? <ReadFailed what="Who waits for a test slot" why={slotsFailed} onRetry={retrySlots} /> : null}
      {chiefThread ? (
        <ChiefRow
          thread={chiefThread}
          waiting={queue.length}
          crunch={chief?.crunch ?? []}
          active={chiefThread.id === activeThreadId}
          onNavigate={onNavigate}
        />
      ) : null}
      <Section label="On you" count={onYouRows.length} storageKey="work:on-you-open" defaultOpen>
        {byAsk.length > 0 ? (
          byAsk.map((group) => [
            <h3 key={group.ask} className={cn(space.px[2], space.pt[2], type.label, ink[3])}>
              {ASK_HEADING[group.ask]} <span className={type.mono}>{group.rows.length}</span>
            </h3>,
            // Each task is its own row, its move under its name, as in every other group.
            ...draw(group.rows),
          ])
        ) : (
          <EmptyState className={cn(space.px[2], space.py[1])}>Nothing needs you.</EmptyState>
        )}
      </Section>
      {working.length > 0 ? (
        <Section label="Working" count={working.length} storageKey="work:working-open" defaultOpen>
          {draw(working)}
        </Section>
      ) : null}
      {others.length > 0 ? (
        <Section label="Waiting" count={others.length} storageKey="work:waiting-open" defaultOpen>
          {draw(others.map((row) => inWords(row)))}
        </Section>
      ) : null}
      {asideRows.length > 0 ? (
        <Section label="Deferred" count={asideRows.length} storageKey="work:deferred-open" defaultOpen={false}>
          {draw(asideRows)}
        </Section>
      ) : null}
      {resting.length > 0 ? (
        <Section label="Done" count={resting.length} storageKey="work:resting-open" defaultOpen={false}>
          {draw(resting.map((row) => inWords(row)))}
        </Section>
      ) : null}
      {unread.length > 0 ? (
        <ReadFailed
          what={unread.length === 1 ? "A closed task" : `${unread.length} closed tasks`}
          why={failedOf(unread[0]!) ?? ""}
          onRetry={() => unread.forEach((threadId) => readClosed(threadId, true))}
        />
      ) : null}
      {other.length > 0 ? (
        <Section label="Other threads" count={other.length} storageKey="work:other-threads-open" defaultOpen={false}>
          {draw(other)}
        </Section>
      ) : null}
    </div>
  );
}
