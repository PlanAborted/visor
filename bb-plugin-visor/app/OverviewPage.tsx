// The Overview: what needs the user first, on its whole sheet, answered in place, under one line that says what went on
// since they left. A phone shows the first question over the list, or its whole sheet when it is the only one. Where
// nothing waits it says so, with what comes next and the last 7 days, and where that is not known it says that. Its
// address opens the two pages behind it: /since, what went on since the user left, and /week, the last 7 days.
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { experimental_useProviders as useProviders, experimental_useSidebarThreads as useSidebarThreads, useBbNavigate, type PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { count, RANKS_CHANGED, TASKS_CHANGED, type Overview } from "../model";
import { lastRead, lostWhy, NOT_KNOWN } from "../read/blind";
import { faultsOf, type Fault } from "../read/faults";
import { dayOf, daySaid, endSaid, githubReadAt, nextForYou, opensSaid, questionOf, type Day } from "../read/home";
import { sinceOf } from "../read/overview";
import { isBeside, type BesideKind } from "../read/beside";
import { OVERVIEW, pagePath, TASK_PAGE_PATH } from "../read/page";
import { RowMark, rowSaid } from "../read/row";
import { isSeen } from "../read/seen";
import { threadStateOf } from "../read/move";
import { withoutParts } from "../read/swarm";
import { titleKeysOf } from "../read/tickets";
import { agoAt, leftSaid } from "../read/time";
import { usedOf } from "../read/usage";
import { DecidedRows } from "./ChiefDecided";
import { AttentionSwitches } from "./ChiefSwitches";
import { createOverviewCache, type OverviewCache } from "./cache";
import { useBeside, useChief, useFirstBecause, useTaskRows, useWaits, type TaskRow, type WaitsEntry } from "./chief";
import { useMinute, usePeople, useRecords, useStands, type Read, type RecordsRead } from "./data";
import { FirstRead, ReadFailed, WithAsOf } from "./frame";
import { ask } from "./ask";
import { outage, type Stands } from "./outage";
import { useLive } from "./live";
import { forgetPlace, useKeptPlace, useWayBack } from "./route";
import { useSeen } from "./seen";
import { keyOf, nameOf, useOpenEntry } from "./entries";
import { TasksUnder } from "./TaskList";
import { Button, BackRow, ClaimRow, Claims, DayLine, DayOver, Hero, HeroCalm, HomeFrame, HomeScroll, HomeSheet, ListUnder, NextPress, NextUp, PageRow, QuietPress, Sheet, SheetAround, SheetBar, SheetPart, space, SheetLink, useHeldSign, type MarkName } from "./ui";
import { useLeftAt } from "./visit";
import { WaitsOnYou } from "./WaitsOnYou";
import { donePart, WeekParts } from "./Week";

/** The pages behind the Overview, by their address under it. */
const HomePart = { since: "since", week: "week" } as const;

/** What a page of the Overview keeps its place under (route.ts, useKeptPlace). */
const placeIn = (subPath: string) => `${OVERVIEW}/${subPath}`;

/** How often the Overview reads the server again with no event: the usage moves on its own. */
const OVERVIEW_READ_MS = 60_000;

let overviewCache: OverviewCache | null = null;
function overviewCacheOver(): OverviewCache {
  overviewCache ??= createOverviewCache(() => outage.read((signal) => ask("overview_get", null, signal)));
  return overviewCache;
}

/** What the Overview reads past the tasks, read anew at each visit, when a task or the order changes, and each minute, one read at a time. A press asks after the answer on its way, which can be from before what made the user press. */
function useOverview(): { overview: Read<Overview>; reload: () => void } {
  const cache = overviewCacheOver();
  const { overview, failed } = useSyncExternalStore(cache.subscribe, cache.get);
  useEffect(() => {
    cache.came();
    cache.changed();
    const timer = setInterval(() => cache.read(true), OVERVIEW_READ_MS);
    return () => {
      clearInterval(timer);
      cache.left();
    };
  }, [cache]);
  useLive([RANKS_CHANGED, TASKS_CHANGED], cache.changed);
  const read: Read<Overview> = failed !== null ? { at: "failed", why: failed, retry: cache.changed } : overview ? { at: "ready", data: overview } : { at: "loading" };
  return { overview: read, reload: cache.changed };
}

interface Home {
  /** The open threads, a swarm once as its lead. */
  rows: TaskRow[];
  items: WaitsEntry[];
  overview: Read<Overview>;
  reload: () => void;
  records: RecordsRead;
  day: Day | null;
  faults: Fault[];
  /** How much is used of the account with the most room, in percent; null when none is read. */
  used: number | null;
  /** What of the reviews and Slack could not be read now, each as a line says it. */
  unread: string[];
  now: number;
}

function useHome(rows: TaskRow[] | null, items: WaitsEntry[] | null): Home | null {
  const { overview, reload } = useOverview();
  const records = useRecords();
  const left = useLeftAt();
  const unread = useBeside()?.unread ?? [];
  const now = useMinute();
  const { providers } = useProviders();
  if (rows === null || items === null) return null;
  const whole = withoutParts(rows);
  const data = overview.at === "ready" ? overview.data : null;
  const usage = data?.usage.ok ? data.usage.value.accounts : [];
  return {
    rows: whole,
    items,
    overview,
    reload,
    records,
    day: left === null ? null : dayOf(left, data?.done.ok ? data.done.value : [], records.records ?? []),
    faults: faultsOf({ mains: data?.mains.ok ? data.mains.value : [], usage, open: new Set(whole.map((row) => row.thread.id)), nameOf: (id) => providers.find((provider) => provider.id === id)?.displayName ?? id, now }),
    used: usedOf(usage, now),
    unread,
    now,
  };
}

function useGo(): (part: (typeof HomePart)[keyof typeof HomePart] | null) => void {
  const navigate = useBbNavigate();
  return (part) => {
    // Usage stands at the top of the week, and is what the press is for.
    if (part === HomePart.week) forgetPlace(placeIn(part));
    navigate.toPluginPanel(OVERVIEW, part === null ? undefined : { subPath: part });
  };
}

type Lost = Extract<Stands, { at: "lost" }>;
const lostOf = (stands: Stands): Lost | null => (stands.at === "lost" ? stands : null);

function DayOf({ home, lost }: { home: Home; lost: Lost | null }) {
  const go = useGo();
  // Once nothing is known, what held work up before is not either.
  const loud = lost ? [`Nothing was read since ${leftSaid(lost.asOf, home.now)}.`] : home.faults.map((fault) => fault.what);
  return (
    <DayLine
      loud={loud}
      said={home.day && daySaid(home.day, home.now)}
      onOpen={() => go(HomePart.since)}
      side={home.used === null ? null : <QuietPress onClick={() => go(HomePart.week)}>Usage {home.used}%</QuietPress>}
    />
  );
}

/** What stands where nothing waits, on both sizes: the words, and what was read when. While bb reconnects, the words are of the past: the page's quiet line gives the time. */
function calmSaid({ rows, unread, now }: Home, stands: Stands): { question: string; why: string; read: string[] } {
  const known = stands.at === "known";
  const github = githubReadAt(rows.flatMap((row) => (row.task ? [row.task] : [])));
  return {
    question: `${unread.length > 0 ? "No task" : "Nothing"} ${known ? "needs" : "needed"} you`,
    why: "The next thing that needs you opens here, and on your phone.",
    read: [`Every task ${known ? "is" : "was"} up to date`, ...(github === null ? [] : [`GitHub read ${agoAt(github, now)} ago`]), ...unread],
  };
}

function Next({ rows }: { rows: readonly TaskRow[] }) {
  const navigate = useBbNavigate();
  const next = nextForYou(rows);
  if (!next) return null;
  const { thread, task } = next.row;
  return <NextUp after={`Next for you, after step ${next.last} of ${next.last}`} name={`Accept ${titleKeysOf(thread.displayTitle, task?.keys ?? []).rest}`} onOpen={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(thread.id) })} />;
}

/** What the user picked, typed and ticked on an ask stays while the page cannot say that it still waits: the ask is hidden, never taken down. */
const Kept = ({ shown, children }: { shown: boolean; children: ReactNode }) => <div className={shown ? "contents" : "hidden"}>{children}</div>;

function DeskHome({ home }: { home: Home }) {
  const { stands, retry } = useStands();
  const lost = lostOf(stands);
  const calm = calmSaid(home, stands);
  return (
    <HomeFrame>
      <DayOf home={home} lost={lost} />
      <HomeSheet>
        {lost === null ? null : (
          <Sheet
            calm
            sign="bad"
            quiet={[lastRead(lost.asOf, home.now)]}
            question={NOT_KNOWN}
            why={lostWhy({ ...lost, waited: home.items.length, now: home.now })}
            bar={<SheetBar lines={[`What stands in the list is from ${leftSaid(lost.asOf, home.now)}.`]}><Button onClick={retry}>Read again</Button></SheetBar>}
          />
        )}
        <Kept shown={lost === null}>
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
                bar={null}
              />
            }
          />
        </Kept>
      </HomeSheet>
    </HomeFrame>
  );
}

const BESIDE_OPENS: Record<BesideKind, string> = { review: "Open the review", message: "Open it and answer", ask: "Open the chat" };

function PhoneFirst({ entry, home, end }: { entry: WaitsEntry; home: Home; end: ReactNode }) {
  const openEntry = useOpenEntry();
  const { people } = usePeople();
  const seen = useSeen();
  const beside = isBeside(entry);
  const because = useFirstBecause(beside ? "" : entry.thread.id);
  const name = nameOf(entry);
  const since = beside ? entry.since : sinceOf(entry);
  const said = beside ? entry.said : rowSaid(entry);
  const saw = !beside && said.mark === RowMark.you && entry.task !== undefined && isSeen(entry.task, { ...threadStateOf(entry.thread, false), open: entry.open }, seen?.[entry.thread.id], home.now);
  const open = () => openEntry(entry);
  return (
    <>
      <HomeScroll>
        <DayOf home={home} lost={null} />
        <Hero sign={(saw ? RowMark.saw : said.mark) as MarkName} line={[name, since === null ? null : agoAt(since, home.now)].filter(Boolean).join(", ")} question={beside ? said.say : questionOf(entry, name, people)} onOpen={open} />
        <TasksUnder skip={beside ? keyOf(entry) : entry.thread.id} end={end} />
      </HomeScroll>
      <SheetBar lines={because ? [because] : []}><Button kind="primary" onClick={open}>{beside ? BESIDE_OPENS[entry.beside] : entry.task ? opensSaid(entry.kind) : "Open the chat"}</Button></SheetBar>
    </>
  );
}

function PhoneHome({ home }: { home: Home }) {
  const go = useGo();
  const { stands, retry } = useStands();
  const lost = lostOf(stands);
  const [first] = home.items;
  /** The row whose ask stands on the sheet: a more urgent one that comes meanwhile keeps its row in the list. */
  const onSheetRow = (entry: WaitsEntry) => (isBeside(entry) ? keyOf(entry) : entry.thread.id);
  // One ask alone has its whole sheet, and keeps it when a second comes while the user answers, and once it is decided.
  const [whole, setWhole] = useState(false);
  const alone = home.items.length === 1;
  if (alone && !whole) setWhole(true);
  const usage = home.used === null ? null : <PageRow label="Usage" holds={`${home.used}%`} onClick={() => go(HomePart.week)} />;
  const calm = calmSaid(home, stands);
  const calmHome = (
    <HomeScroll>
      <DayOf home={home} lost={lost} />
      {lost ? (
        <HeroCalm sign="bad" question={NOT_KNOWN} why={lostWhy({ ...lost, waited: home.items.length, now: home.now })}><Button onClick={retry}>Read again</Button></HeroCalm>
      ) : (
        <HeroCalm question={calm.question} why={<>{calm.read.join(". ")}.</>}>
          <Next rows={home.rows} />
        </HeroCalm>
      )}
      <TasksUnder skip={null} end={usage} />
    </HomeScroll>
  );
  const seen = lost === null;
  return (
    <HomeFrame>
      {whole ? (
        <Kept shown={seen}><WaitsOnYou
          items={home.items}
          over={<DayOver><DayOf home={home} lost={null} /></DayOver>}
          after={(entry) => <ListUnder><TasksUnder skip={onSheetRow(entry)} end={usage} /></ListUnder>}
          empty={calmHome}
          onLeave={() => setWhole(false)}
        /></Kept>
      ) : null}
      {whole && seen ? null : first && seen ? <PhoneFirst entry={first} home={home} end={usage} /> : calmHome}
    </HomeFrame>
  );
}

/** A page behind the Overview, with the way back over it. */
function Behind({ children }: { children: ReactNode }) {
  const back = useWayBack();
  return (
    <HomeFrame>
      <HomeSheet><SheetAround.Provider value={{ over: <BackRow onClick={() => back(OVERVIEW)}>Overview</BackRow> }}>{children}</SheetAround.Provider></HomeSheet>
    </HomeFrame>
  );
}

const readLine = (home: Home, stands: Stands): string[] => (stands.at === "lost" ? [lastRead(stands.asOf, home.now)] : calmSaid(home, stands).read);

function SinceLeft({ home }: { home: Home }) {
  const navigate = useBbNavigate();
  const go = useGo();
  const { stands } = useStands();
  const { day, faults, records, overview, now, items } = home;
  const decided = day?.decided ?? [];
  const kept = decided.filter((record) => !record.overruled).length;
  const done = day?.done ?? [];
  const [first] = items;
  const read = day !== null && records.records !== null && overview.at === "ready" && stands.at === "known";
  const quiet = read && decided.length + done.length === 0 && faults.length === 0;
  const doneUnread = overview.at === "failed" ? overview.why : overview.at === "ready" && !overview.data.done.ok ? overview.data.done.why : null;
  return (
    <Behind>
      <Sheet
        calm
        quiet={readLine(home, stands)}
        question={day ? `Since you left ${new Date(day.since).toDateString() === new Date(now).toDateString() ? "at " : "on "}${leftSaid(day.since, now)}` : "Since you left"}
        why={quiet && doneUnread === null && !records.failed ? "Nothing ended, and the chief decided nothing for you." : null}
        proof={
          <>
            {faults.length > 0 ? <SheetPart label="What holds work up"><Claims>{faults.map((fault) => <ClaimRow key={fault.key} state="unmet" claim={fault.what} proof={fault.detail} />)}</Claims></SheetPart> : null}
            {records.records === null && records.failed ? <ReadFailed what="What the chief decided" why={records.failed} onRetry={records.retry} /> : null}
            {decided.length > 0 ? <SheetPart label={kept > 0 ? `The chief decided ${kept} for you` : "What the chief decided for you"}><DecidedRows records={decided} all={records.records ?? []} /></SheetPart> : null}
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
  const { stands } = useStands();
  return <Behind><Sheet calm quiet={readLine(home, stands)} question="The last 7 days" proof={<WeekParts {...home} />} behind={[donePart(home.overview, home.now)]} bar={null} /></Behind>;
}

export function OverviewPage({ subPath }: PluginNavPanelProps) {
  const compact = useIsCompactViewport();
  const { rows, failed, retry } = useTaskRows();
  const { status } = useSidebarThreads();
  const home = useHome(status === "ready" ? rows : null, useWaits());
  const [first] = home?.items ?? [];
  const reads = useHeldSign(home === null && failed === null);
  const place = useKeptPlace(reads ? null : home && placeIn(subPath), first && keyOf(first));
  if (reads || home === null) {
    return <HomeFrame><FirstRead what="The tasks" failed={failed} onRetry={retry} className={space.m[6]} /></HomeFrame>;
  }
  const page = subPath === HomePart.since ? <SinceLeft home={home} /> : subPath === HomePart.week ? <LastWeek home={home} /> : compact ? <PhoneHome home={home} /> : <DeskHome home={home} />;
  return <WithAsOf><div ref={place} className="h-full min-h-0">{page}</div></WithAsOf>;
}

/** The end of the Overview's title bar: the last 7 days, then on a phone the chief's chat, at a desk who decides and the bell. */
export function OverviewPresses({ subPath }: PluginNavPanelProps) {
  const compact = useIsCompactViewport();
  const navigate = useBbNavigate();
  const chief = useChief();
  const go = useGo();
  const back = useWayBack();
  const week = subPath === HomePart.week;
  return (
    <span className={cn("flex items-center", space.gap[1])}>
      <Button kind="quiet" iconOnly aria-label="The last 7 days" title="The last 7 days" aria-pressed={week} onClick={() => (week ? back(OVERVIEW) : go(HomePart.week))}>
        <Icon name="ChartColumn" aria-hidden="true" className={compact ? "size-5" : "size-4"} />
      </Button>
      {compact ? (
        // The room of the press stands before the chief is read, so the one beside it stays where it is.
        chief === null ? <span className="size-11" /> : chief.threadId ? <Button kind="quiet" iconOnly aria-label="Chat with the chief" onClick={() => navigate.toThread(chief.threadId!)}><Icon name="MessageSquare" aria-hidden="true" className="size-5" /></Button> : null
      ) : <AttentionSwitches />}
    </span>
  );
}
