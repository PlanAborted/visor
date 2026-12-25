// The Overview: what needs the user first, on its whole sheet, answered in place, under one line that says what went on
// since they left. A phone shows the first question over the list, or its whole sheet when it is the only one. Where
// nothing waits it says so, with what comes next and the last 7 days, and where that is not known it says that. Its
// address opens the two pages behind it: /since, what went on since the user left, and /week, the last 7 days.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { experimental_useProviders as useProviders, experimental_useSidebarThreads as useSidebarThreads, useBbNavigate, useRpc, type PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { count, RANKS_CHANGED, SLACK_CHANGED, TASKS_CHANGED, type Overview } from "../model";
import { faultsOf, type Fault } from "../read/faults";
import { dayOf, daySaid, endSaid, githubReadAt, nextForYou, opensSaid, questionOf, type Day } from "../read/home";
import { repliesOwed, sinceOf } from "../read/overview";
import { pagePath, TASK_PAGE_PATH } from "../read/page";
import { RowMark, rowSaid } from "../read/row";
import { isSeen } from "../read/seen";
import { threadStateOf } from "../read/move";
import { titleKeysOf } from "../read/tickets";
import { agoAt, clockOf, leftSaid } from "../read/time";
import { DecidedRows } from "./ChiefDecided";
import { AttentionSwitches } from "./ChiefSwitches";
import { useChief, useFirstBecause, useQueue, useTaskRows, type QueueItem, type TaskRow } from "./chief";
import { useBlind, useMinute, usePeople, useRecords, type Read, type RecordsRead } from "./data";
import { ReadFailed } from "./frame";
import { useLive } from "./live";
import { useSeen } from "./seen";
import { TasksUnder } from "./TaskList";
import { Button, BackRow, ClaimRow, Claims, DayLine, DayOver, Hero, HeroCalm, HomeFrame, HomeScroll, HomeSheet, ListUnder, NextPress, NextUp, PageRow, QuietPress, reasonOf, Sheet, SheetAround, SheetBar, SheetFoot, SheetPart, space, SheetLink, type MarkName } from "./ui";
import { useLeftAt } from "./visit";
import { nameOf, WaitsOnYou } from "./WaitsOnYou";
import { donePart, WeekParts } from "./Week";

const OVERVIEW = "overview";
const MESSAGES = "messages";
/** The pages behind the Overview, by their address under it. */
const HomePart = { since: "since", week: "week" } as const;

/** How often the Overview reads the server again with no event: the usage moves on its own. */
const OVERVIEW_READ_MS = 60_000;

/** How many Slack conversations wait on the user's reply; 0 where Slack is off here. */
function useReplies(): Read<number> {
  const rpc = useRpc<typeof rpcContract>();
  const [read, setRead] = useState<{ at: "loading" } | { at: "failed"; why: string } | { at: "ready"; data: number }>({ at: "loading" });
  const load = useCallback(() => {
    (async () => ((await rpc.call("slack_on", {})) ? repliesOwed(await rpc.call("slack_talks", {})) : 0))().then(
      (data) => setRead({ at: "ready", data }),
      (cause: unknown) => setRead({ at: "failed", why: reasonOf(cause) }),
    );
  }, [rpc]);
  useEffect(load, [load]);
  useLive([SLACK_CHANGED, TASKS_CHANGED], load);
  return read.at === "failed" ? { ...read, retry: load } : read;
}

/** What the Overview reads past the tasks, read again when a task or the order changes, and each minute. */
function useOverview(): { overview: Read<Overview>; reload: () => void } {
  const rpc = useRpc<typeof rpcContract>();
  const [read, setRead] = useState<{ at: "loading" } | { at: "failed"; why: string } | { at: "ready"; data: Overview }>({ at: "loading" });
  const load = useCallback(() => {
    rpc.call("overview_get", null).then(
      (data) => setRead({ at: "ready", data }),
      (cause: unknown) => setRead({ at: "failed", why: reasonOf(cause) }),
    );
  }, [rpc]);
  useEffect(() => {
    load();
    const timer = setInterval(load, OVERVIEW_READ_MS);
    return () => clearInterval(timer);
  }, [load]);
  useLive([RANKS_CHANGED, TASKS_CHANGED], load);
  return { overview: read.at === "failed" ? { ...read, retry: load } : read, reload: load };
}

/** All that the Overview and the pages behind it draw from. */
interface Home {
  rows: TaskRow[];
  items: QueueItem[];
  overview: Read<Overview>;
  reload: () => void;
  records: RecordsRead;
  day: Day | null;
  faults: Fault[];
  /** The use of the window that is used the most, in percent; null when none is read. */
  used: number | null;
  replies: Read<number>;
  now: number;
}

function useHome(rows: TaskRow[] | null, items: QueueItem[] | null): Home | null {
  const { overview, reload } = useOverview();
  const records = useRecords();
  const left = useLeftAt();
  const replies = useReplies();
  const now = useMinute();
  const { providers } = useProviders();
  if (rows === null || items === null) return null;
  const data = overview.at === "ready" ? overview.data : null;
  const usage = data?.usage.ok ? data.usage.value : [];
  const windows = usage.flatMap((provider) => provider.windows.map((window) => window.usedPercent));
  return {
    rows,
    items,
    overview,
    reload,
    records,
    day: left === null ? null : dayOf(left, data?.done.ok ? data.done.value : [], records.records ?? []),
    faults: faultsOf({ mains: data?.mains.ok ? data.mains.value : [], usage, open: new Set(rows.map((row) => row.thread.id)), nameOf: (id) => providers.find((provider) => provider.id === id)?.displayName ?? id, now }),
    used: windows.length > 0 ? Math.round(Math.max(...windows)) : null,
    replies,
    now,
  };
}

function useGo(): (part: (typeof HomePart)[keyof typeof HomePart] | null) => void {
  const navigate = useBbNavigate();
  return (part) => navigate.toPluginPanel(OVERVIEW, part === null ? undefined : { subPath: part });
}

/** The line of the day over the page, with the usage at its end at a desk. */
function DayOf({ home, blind }: { home: Home; blind: number | null }) {
  const go = useGo();
  // While bb gives no answer, what held work up before is not known either.
  const loud = [...(blind === null ? [] : [`Nothing was read since ${clockOf(blind)}.`]), ...(blind === null ? home.faults.map((fault) => fault.what) : [])];
  return (
    <DayLine
      loud={loud}
      said={home.day && daySaid(home.day, home.now)}
      onOpen={() => go(HomePart.since)}
      side={home.used === null ? null : <QuietPress onClick={() => go(HomePart.week)}>Usage {home.used}%</QuietPress>}
    />
  );
}

/** What stands where nothing waits, on both sizes: the words, and what was read when. */
function calmSaid({ rows, replies, now }: Home): { question: string; why: string; read: string[] } {
  const github = githubReadAt(rows.flatMap((row) => (row.task ? [row.task] : [])));
  const waits = replies.at === "ready" && replies.data > 0;
  return {
    question: waits ? "No task needs you" : "Nothing needs you",
    why: "The next thing that needs you opens here, and on your phone.",
    read: ["Every task is up to date", ...(github === null ? [] : [`GitHub read ${agoAt(github, now)} ago`]), ...(replies.at === "failed" ? ["Slack is not read"] : [])],
  };
}
const repliesSaid = (many: number): string => `${count(many, "Slack conversation")} ${many === 1 ? "waits" : "wait"} on your reply`;

/** What will need the user next, when Claude builds something. */
function Next({ rows }: { rows: readonly TaskRow[] }) {
  const navigate = useBbNavigate();
  const next = nextForYou(rows);
  if (!next) return null;
  const { thread, task } = next.row;
  return <NextUp after={`Next for you, after step ${next.last} of ${next.last}`} name={`Accept ${titleKeysOf(thread.displayTitle, task?.keys ?? []).rest}`} onOpen={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(thread.id) })} />;
}

/** What is said while bb gives no answer. `items` are what the window last knew to wait. */
const blindWhy = (since: number, items: readonly QueueItem[]): string =>
  `visor gets no answer from bb, so neither this page nor your phone can tell you. ${items.length === 0 ? "Nothing" : count(items.length, "thing")} needed you at ${clockOf(since)}. It tries again by itself.`;
const BLIND = "What needs you now is not known";

function DeskHome({ home }: { home: Home }) {
  const navigate = useBbNavigate();
  const blind = useBlind();
  const calm = calmSaid(home);
  return (
    <HomeFrame>
      <DayOf home={home} blind={blind.since} />
      <HomeSheet>
        {blind.since !== null ? (
          <Sheet
            calm
            sign="bad"
            quiet={[`Last read at ${clockOf(blind.since)}`]}
            question={BLIND}
            why={blindWhy(blind.since, home.items)}
            bar={<SheetBar lines={[`What stands in the list is from ${clockOf(blind.since)}.`]}><Button onClick={blind.retry}>Read again</Button></SheetBar>}
          />
        ) : (
          <WaitsOnYou
            items={home.items}
            empty={
              <Sheet
                calm
                quiet={calm.read}
                question={calm.question}
                why={calm.why}
                proof={<><Next rows={home.rows} /><WeekParts {...home} /></>}
                behind={[donePart(home.overview, home.now)]}
                bar={home.replies.at === "ready" && home.replies.data > 0 ? <SheetFoot sign="you" onClick={() => navigate.toPluginPanel(MESSAGES)}>{repliesSaid(home.replies.data)}</SheetFoot> : null}
              />
            }
          />
        )}
      </HomeSheet>
    </HomeFrame>
  );
}

/** The first of several asks on a phone: its question over the list, and the press that opens it. */
function PhoneFirst({ entry, home, end }: { entry: QueueItem; home: Home; end: ReactNode }) {
  const navigate = useBbNavigate();
  const { people } = usePeople();
  const seen = useSeen();
  const because = useFirstBecause(entry.thread.id);
  const name = nameOf(entry);
  const since = sinceOf(entry);
  const said = rowSaid(entry);
  const saw = said.mark === RowMark.you && entry.task !== undefined && isSeen(entry.task, threadStateOf(entry.thread, false), seen?.[entry.thread.id], home.now);
  const open = () => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(entry.thread.id) });
  return (
    <>
      <HomeScroll>
        <DayOf home={home} blind={null} />
        <Hero sign={(saw ? RowMark.saw : said.mark) as MarkName} line={[name, since === null ? null : agoAt(since, home.now)].filter(Boolean).join(", ")} question={questionOf(entry, name, people)} onOpen={open} />
        <TasksUnder skip={entry.thread.id} end={end} />
      </HomeScroll>
      <SheetBar lines={because ? [because] : []}><Button kind="primary" onClick={open}>{opensSaid(entry.kind)}</Button></SheetBar>
    </>
  );
}

function PhoneHome({ home }: { home: Home }) {
  const navigate = useBbNavigate();
  const go = useGo();
  const blind = useBlind();
  const [first] = home.items;
  // One ask alone has its whole sheet, and keeps it when a second comes while the user answers, and once it is decided.
  const [whole, setWhole] = useState(false);
  const alone = home.items.length === 1;
  if (alone && !whole) setWhole(true);
  const usage = home.used === null ? null : <PageRow label="Usage" holds={`${home.used}%`} onClick={() => go(HomePart.week)} />;
  const calm = calmSaid(home);
  const calmHome = (
    <HomeScroll>
      <DayOf home={home} blind={blind.since} />
      {blind.since !== null ? (
        <HeroCalm sign="bad" question={BLIND} why={blindWhy(blind.since, home.items)}><Button onClick={blind.retry}>Read again</Button></HeroCalm>
      ) : (
        <HeroCalm question={calm.question} why={<>{calm.read.join(". ")}.</>}>
          {home.replies.at === "ready" && home.replies.data > 0 ? <SheetLink onClick={() => navigate.toPluginPanel(MESSAGES)}>{repliesSaid(home.replies.data)}</SheetLink> : null}
          <Next rows={home.rows} />
        </HeroCalm>
      )}
      <TasksUnder skip={null} end={usage} />
    </HomeScroll>
  );
  const onSheet = whole && blind.since === null;
  return (
    <HomeFrame>
      {onSheet ? (
        <WaitsOnYou
          items={home.items}
          over={<DayOver><DayOf home={home} blind={null} /></DayOver>}
          after={<ListUnder><TasksUnder skip={first?.thread.id ?? null} end={usage} /></ListUnder>}
          empty={calmHome}
          onLeave={() => setWhole(false)}
        />
      ) : first && blind.since === null ? <PhoneFirst entry={first} home={home} end={usage} /> : calmHome}
    </HomeFrame>
  );
}

/** A page behind the Overview, with the way back over it. */
function Behind({ children }: { children: ReactNode }) {
  const go = useGo();
  return (
    <HomeFrame>
      <HomeSheet><SheetAround.Provider value={{ over: <BackRow onClick={() => go(null)}>Overview</BackRow> }}>{children}</SheetAround.Provider></HomeSheet>
    </HomeFrame>
  );
}

/** What holds work up, what the chief decided for the user and what is done, since they left. */
function SinceLeft({ home }: { home: Home }) {
  const navigate = useBbNavigate();
  const go = useGo();
  const blind = useBlind();
  const { day, faults, records, overview, now, items } = home;
  const decided = day?.decided ?? [];
  const stands = decided.filter((record) => !record.overruled).length;
  const done = day?.done ?? [];
  const [first] = items;
  const quiet = decided.length + done.length === 0 && faults.length === 0;
  const doneUnread = overview.at === "failed" ? overview.why : overview.at === "ready" && !overview.data.done.ok ? overview.data.done.why : null;
  return (
    <Behind>
      <Sheet
        calm
        quiet={blind.since === null ? calmSaid(home).read : [`Last read at ${clockOf(blind.since)}`]}
        question={day ? `Since you left ${new Date(day.since).toDateString() === new Date(now).toDateString() ? "at " : "on "}${leftSaid(day.since, now)}` : "Since you left"}
        why={quiet && doneUnread === null && !records.failed ? "Nothing ended, and the chief decided nothing for you." : null}
        proof={
          <>
            {faults.length > 0 ? <SheetPart label="What holds work up"><Claims>{faults.map((fault) => <ClaimRow key={fault.key} state="unmet" claim={fault.what} proof={fault.detail} />)}</Claims></SheetPart> : null}
            {records.records === null && records.failed ? <ReadFailed what="What the chief decided" why={records.failed} onRetry={records.retry} /> : null}
            {decided.length > 0 ? <SheetPart label={stands > 0 ? `The chief decided ${stands} for you` : "What the chief decided for you"}><DecidedRows records={decided} all={records.records ?? []} /></SheetPart> : null}
            {doneUnread !== null ? <ReadFailed what="The tasks that ended" why={doneUnread} onRetry={home.reload} /> : null}
            {done.length > 0 ? (
              <SheetPart label={`${count(done.length, "task")} ${done.length === 1 ? "is" : "are"} done`}>
                <Claims>{done.map((task) => <ClaimRow key={task.threadId} state="known" claim={<SheetLink onClick={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(task.threadId) })}>{task.title}</SheetLink>} proof={endSaid(task, now)} />)}</Claims>
              </SheetPart>
            ) : null}
          </>
        }
        bar={<SheetBar quiet={<Button kind="quiet" onClick={() => go(HomePart.week)}>The last 7 days</Button>}>{first ? <NextPress name={nameOf(first)} onClick={() => go(null)} /> : null}</SheetBar>}
      />
    </Behind>
  );
}

function LastWeek({ home }: { home: Home }) {
  return <Behind><Sheet calm quiet={calmSaid(home).read} question="The last 7 days" proof={<WeekParts {...home} />} behind={[donePart(home.overview, home.now)]} bar={null} /></Behind>;
}

/** The page until its first read. */
const Waiting = () => <Icon name="Spinner" aria-label="Loading" className={cn("size-3.5 animate-spin", space.m[6])} />;

export function OverviewPage({ subPath }: PluginNavPanelProps) {
  const compact = useIsCompactViewport();
  const { rows, failed, retry } = useTaskRows();
  const { status } = useSidebarThreads();
  const home = useHome(status === "ready" ? rows : null, useQueue());
  if (home === null) {
    return <HomeFrame>{failed ? <ReadFailed what="The tasks" why={failed} onRetry={retry} /> : <Waiting />}</HomeFrame>;
  }
  if (subPath === HomePart.since) return <SinceLeft home={home} />;
  if (subPath === HomePart.week) return <LastWeek home={home} />;
  return compact ? <PhoneHome home={home} /> : <DeskHome home={home} />;
}

/** The end of the Overview's title bar: the last 7 days, then on a phone the chief's chat, at a desk who decides and the bell. */
export function OverviewPresses({ subPath }: PluginNavPanelProps) {
  const compact = useIsCompactViewport();
  const navigate = useBbNavigate();
  const chief = useChief();
  const go = useGo();
  const week = subPath === HomePart.week;
  return (
    <span className={cn("flex items-center", space.gap[1])}>
      <Button kind="quiet" iconOnly aria-label="The last 7 days" title="The last 7 days" aria-pressed={week} onClick={() => go(week ? null : HomePart.week)}>
        <Icon name="ChartColumn" aria-hidden="true" className={compact ? "size-5" : "size-4"} />
      </Button>
      {compact ? (
        chief?.threadId ? <Button kind="quiet" iconOnly aria-label="Chat with the chief" onClick={() => navigate.toThread(chief.threadId!)}><Icon name="MessageSquare" aria-hidden="true" className="size-5" /></Button> : null
      ) : <AttentionSwitches />}
    </span>
  );
}
