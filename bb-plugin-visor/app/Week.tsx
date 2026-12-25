// The last 7 days, as parts of a sheet: the usage of each account, each task's time over one axis, and what landed each
// day. The Overview draws them where nothing waits, and one press away where something does.
import type { ReactNode } from "react";
import { experimental_useProviders as useProviders, experimental_useSidebarThreads as useSidebarThreads, useBbNavigate } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { cn } from "@/lib/utils";
import type { DoneTask, Overview, Usage, UsageAccount, UsageWindow } from "../model";
import { chipOf, landedDays, medianToLanding, todayWords, usualDayOf } from "../read/landed";
import { hasLanded } from "../read/move";
import { shownMoveOf } from "../read/queue";
import { pagePath, TASK_PAGE_PATH } from "../read/page";
import { titleKeysOf } from "../read/tickets";
import { lastedFor } from "../read/time";
import { factsOf, lateOf, nightsOf, packed, sharesOf, spansOf, stretchesOf, ticksOf, timeScale, WEEK_MS, type Stretch, type TapeWho } from "../read/timeline";
import { accountSaid, unreadSaid, windowLine, windowReadOf, type WindowRead } from "../read/usage";
import { useChief, type TaskRow } from "./chief";
import type { Read } from "./data";
import { Reading, ReadFailed } from "./frame";
import { ClaimRow, Claims, DayStacks, Drawing, fill, LaneTapes, Legend, LIVE_ROOM, OpenTape, radius, rhythm, SheetLink, SheetPart, sheetInk, sheetType, space, TapeName, TapeRow, TimeAxis, tone, UsageBar, UsageMarks, UsualMark, useWidth, Words, type FoldPart, type LaneTape, type LiveTone, type UsageTone } from "./ui";

interface WeekReads {
  overview: Read<Overview>;
  /** Reads all of it again. */
  reload: () => void;
  now: number;
}

/** A part of the week, or why it is not read. */
function PartRead<T>({ part, what, reload, children }: { part: { ok: true; value: T } | { ok: false; why: string }; what: string; reload: () => void; children: (value: T) => ReactNode }) {
  return part.ok ? <>{children(part.value)}</> : <ReadFailed what={what} why={part.why} onRetry={reload} />;
}

/** A window's tone: spent or running out red, over half its use amber, else calm. */
const HALF = 50;
function usageTone(read: WindowRead): UsageTone {
  if (read.runsOutAt !== null) return "bad";
  return (read.paceEnd ?? read.usedPercent) > HALF ? "warn" : "ok";
}

/** One window: its name and its use over its bar, or that it reset since it was read. */
function UsageWindowRow({ window, now }: { window: UsageWindow; now: number }) {
  const read = windowReadOf(window, now);
  const line = windowLine(read, now);
  const used = `${Math.round(window.usedPercent)}%`;
  return (
    <div className={cn("flex min-w-0 flex-col", rhythm.detail)}>
      <div className={cn("flex items-baseline justify-between", space.gap[2], sheetType.aside, sheetInk[1])}>
        <span className="min-w-0 truncate">{window.label}</span>
        {read.reset ? null : <span className="shrink-0 tabular-nums">{used}</span>}
      </div>
      {read.reset ? null : <UsageBar used={window.usedPercent} passed={read.passed} paceEnd={read.paceEnd} tone={usageTone(read)} label={`${window.label}: ${used} used${line ? `, ${line}` : ""}`} />}
      {line ? <p className={cn(sheetType.aside, read.runsOutAt !== null ? tone.bad : sheetInk[2])}>{line}</p> : null}
    </div>
  );
}

/** An account the work can use, or could: its name, what stands beside it, and its windows. */
function AccountUsage({ account, provider, now }: { account: UsageAccount; provider: string; now: number }) {
  const { name, about } = accountSaid(account, provider, now);
  return (
    <div className={cn("flex min-w-0 flex-col", rhythm.item)}>
      <div className="min-w-0">
        <p className={cn("[overflow-wrap:anywhere]", sheetType.body, sheetInk[1])}>{name}</p>
        {about ? <p className={cn(sheetType.aside, sheetInk[2])}>{about}</p> : null}
      </div>
      {account.windows.map((window) => <UsageWindowRow key={`${window.label}:${window.model ?? ""}`} window={window} now={now} />)}
    </div>
  );
}

function UsageDrawing({ usage: { accounts, failed }, now }: { usage: Usage; now: number }) {
  const { providers } = useProviders();
  const nameOf = (id: string) => providers.find((provider) => provider.id === id)?.displayName ?? id;
  const each = accounts.map((account) => ({ account, provider: nameOf(account.provider), unread: unreadSaid(account, nameOf(account.provider)) }));
  const read = each.filter(({ unread }) => unread === null);
  if (each.length + failed.length === 0) return <Words quiet>No account reports its usage here.</Words>;
  return (
    <div className={cn("flex min-w-0 flex-col", rhythm.inner)}>
      {read.length > 0 ? (
        <Drawing>
          <div className={cn("flex min-w-0 flex-col", rhythm.inner)}>
            {read.map(({ account, provider }) => <AccountUsage key={account.id} account={account} provider={provider} now={now} />)}
          </div>
          <Legend
            items={[
              { mark: <UsageMarks mark="used" />, label: "used" },
              { mark: <UsageMarks mark="passed" />, label: "time passed" },
              { mark: <UsageMarks mark="pace" />, label: "where this pace ends" },
            ]}
          />
        </Drawing>
      ) : null}
      {read.length < each.length || failed.length > 0 ? (
        <Claims>
          {each.map(({ account, unread }) => (unread === null ? null : <ClaimRow key={account.id} state={unread.fails ? "unmet" : "known"} claim={unread.claim} proof={unread.proof} />))}
          {failed.map(({ source, why }) => <ClaimRow key={`${source}:${why}`} state="unmet" claim={`${source} did not answer in full`} proof={why} />)}
        </Claims>
      ) : null}
    </div>
  );
}

export function UsagePart({ overview, reload, now }: WeekReads) {
  return (
    <SheetPart label="Usage">
      <Reading read={overview} what="The usage limits">
        {(data) => <PartRead part={data.usage} what="The usage limits" reload={reload}>{(usage) => <UsageDrawing usage={usage} now={now} />}</PartRead>}
      </Reading>
    </SheetPart>
  );
}

/** An open task's tone on the timeline: failed, on the user, at work, or waiting on someone else. */
function liveOf(row: TaskRow): LiveTone {
  if (row.thread.status === "error") return "bad";
  if (row.task?.hold) return "warn";
  return row.move.group === "needs-you" ? "you" : row.move.group === "working" ? "claude" : "other";
}
const LIVE_ORDER: LiveTone[] = ["you", "bad", "warn", "claude", "other"];

/** The drawing's pixels: a span narrower than this joins the one before; done tapes in a lane keep this gap; a name needs this room. */
const LEAST_SPAN = 2;
const LANE_GAP = 3;
const END_ROOM = 5;
const LABEL_ROOM = 46;
/** The width a character of a lane's name takes at 11 px, near enough to cut a name to its room. */
const CHAR_PX = 6.1;
/** A lane's pitch and its bar's height, at a desk and on a phone. */
const LANE = { desk: { pitch: 13, bar: 6 }, phone: { pitch: 7, bar: 4 } } as const;
/** The axis marks a tick every few hours of the last 24. */
const TICK_HOURS = { desk: 6, phone: 12 } as const;
/** A tick this close to the axis's end leaves its room to "now". */
const NOW_ROOM = 44;
/** A day on a phone's axis is its first two letters: Mo, Tu. */
const DAY_LETTERS = 2;
const PERCENT = 100;
/**
 * The open tasks drawn, those on the user first: 2 to 5 run at once on a usual day (the week of 2026-12-15), so a dozen
 * holds a busy one at a desk, and half of it a phone's screen; the rest are counted.
 */
const FLIGHT_SHOWN = { desk: 12, phone: 6 } as const;

const cutTo = (text: string, chars: number) => (text.length > chars ? `${text.slice(0, Math.max(1, chars - 1)).trimEnd()}…` : text);

function TimelinePart({ rows, overview, reload, now }: WeekReads & { rows: readonly TaskRow[] }) {
  const navigate = useBbNavigate();
  const phone = useIsCompactViewport();
  const chief = useChief();
  const { projects } = useSidebarThreads();
  const [tapeRef, width] = useWidth<HTMLDivElement>();
  const nameOf = (projectId: string) => projects.find((project) => project.id === projectId)?.name ?? projectId;
  const data = overview.at === "ready" ? overview.data : null;
  const done = data?.done.ok ? data.done.value : [];
  const usual = new Map((data?.flow.ok ? data.flow.value : []).map((each) => [each.projectId, each.median] as const));
  // Now stands where an open tape's live dot does, so a tape that ends now keeps its end dot inside the drawing.
  const x = timeScale(width - LIVE_ROOM, now);
  const nights = nightsOf(now - WEEK_MS, now).map((night) => ({ x0: x(night.from), x1: x(night.to) }));
  const flight = rows
    .filter((row) => row.task && row.move.group !== "resting" && !hasLanded(row.task))
    .map((row) => {
      const start = row.task!.phases[0]?.at ?? row.thread.createdAt;
      const stretches: Stretch[] = row.task!.phases.length > 0 ? stretchesOf(row.task!.phases, now) : [{ from: start, to: now, who: "claude" }];
      return { row, stretches, live: liveOf({ ...row, move: shownMoveOf(row, chief) }), late: lateOf(start, now, usual.get(row.thread.projectId) ?? null) };
    })
    .sort((a, b) => LIVE_ORDER.indexOf(a.live) - LIVE_ORDER.indexOf(b.live));
  const doneTapes = done.map((task) => ({ task, stretches: stretchesOf(task.phases, task.end) }));
  const shares = sharesOf([...flight.map((each) => each.stretches), ...doneTapes.map((each) => each.stretches)]);
  const byProject = [...new Set(done.map((task) => task.projectId))].sort((a, b) => done.filter((task) => task.projectId === b).length - done.filter((task) => task.projectId === a).length);
  const lane = phone ? LANE.phone : LANE.desk;
  const shown = phone ? FLIGHT_SHOWN.phone : FLIGHT_SHOWN.desk;
  const ticks = ticksOf(now, phone ? TICK_HOURS.phone : TICK_HOURS.desk)
    .map((tick) => ({ x: x(tick.at), label: phone && tick.day ? tick.label.slice(0, DAY_LETTERS) : tick.label }))
    .filter((tick) => tick.x < width - NOW_ROOM);
  const percent = (who: TapeWho) => `${Math.round(shares[who] * PERCENT)}%`;
  const square = (className: string) => <span className={cn("inline-block size-2.5", radius.box, className)} />;
  return (
    <SheetPart label="Where the time went" side="The last 24 hours take the wide end">
      <Drawing>
      <div className={cn("flex min-w-0 flex-col", rhythm.title)}>
        {flight.length === 0 ? <Words quiet>No task is open.</Words> : null}
        {flight.slice(0, shown).map(({ row, stretches, live, late }) => (
          <TapeRow
            key={row.thread.id}
            name={<TapeName onOpen={() => navigate.toThread(row.thread.id)}><span className="min-w-0 truncate">{titleKeysOf(row.thread.displayTitle, row.task?.keys ?? []).rest}</span></TapeName>}
            tape={width > 0 ? <OpenTape width={width} spans={spansOf(stretches, x, LEAST_SPAN)} nights={nights} live={live} lateX={late ? x(late.from) : null} /> : null}
          />
        ))}
        {flight.length > shown ? <Words quiet>{flight.length - shown} more are open: the list holds them.</Words> : null}
        {data?.done.ok && done.length === 0 ? <Words quiet>No task ended in the last 7 days.</Words> : null}
        {byProject.map((projectId) => {
          const mine = doneTapes.filter(({ task }) => task.projectId === projectId);
          const items = mine.map(({ task, stretches }) => {
            const spans = spansOf(stretches, x, 1);
            const x0 = spans[0]?.x0 ?? x(task.phases[0]?.at ?? task.end);
            const endX = Math.max(x0 + LANE_GAP, spans.at(-1)?.x1 ?? x0);
            return { task, spans, x0, endX, x1: endX + END_ROOM };
          });
          const { lanes, placed } = packed(items, LANE_GAP);
          const tapes: LaneTape[] = placed.map((item) => {
            const next = placed.filter((other) => other.lane === item.lane && other.x0 > item.x0).sort((a, b) => a.x0 - b.x0)[0];
            const room = (next?.x0 ?? width) - item.x1 - END_ROOM;
            return {
              key: item.task.threadId,
              spans: item.spans,
              lane: item.lane,
              endX: item.endX,
              ended: item.task.ended,
              label: !phone && room > LABEL_ROOM ? cutTo(item.task.title, Math.floor(room / CHAR_PX)) : null,
              facts: `${item.task.title}: ${factsOf(item.task, now)}`,
            };
          });
          return (
            <TapeRow
              key={projectId}
              name={<p className={cn("flex min-w-0", space.gap[2], sheetType.aside, sheetInk[1])}><span className="min-w-0 truncate">{nameOf(projectId)}</span><span className={cn("shrink-0", sheetInk[2])}>{mine.length} done</span></p>}
              tape={width > 0 ? <LaneTapes width={width} lanes={lanes} pitch={lane.pitch} bar={lane.bar} tapes={tapes} nights={nights} /> : null}
            />
          );
        })}
        {data && !data.done.ok ? <ReadFailed what="The tasks of the week" why={data.done.why} onRetry={reload} /> : null}
        {overview.at === "failed" ? <ReadFailed what="The tasks of the week" why={overview.why} onRetry={overview.retry} /> : null}
        <TapeRow name={null} tape={<div ref={tapeRef}>{width > 0 ? <TimeAxis width={width} ticks={ticks} /> : null}</div>} />
      </div>
      {shares.claude + shares.you + shares.other + shares.stop === 0 ? null : (
        <Legend
          items={[
            { mark: square(fill.claude), label: `Claude worked ${percent("claude")}` },
            { mark: square(fill.you), label: `waited on you ${percent("you")}` },
            { mark: square(fill.other), label: `waited on someone else ${percent("other")}` },
            { mark: square(fill.bad), label: `stood still ${percent("stop")}` },
          ]}
        />
      )}
      </Drawing>
    </SheetPart>
  );
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function LandedPart({ overview, now }: WeekReads) {
  // The timeline says it when the week's tasks are not read.
  if (overview.at !== "ready" || !overview.data.done.ok) return null;
  const done = overview.data.done.value;
  const days = landedDays(done, now);
  const today = days.at(-1)?.landings.length ?? 0;
  const total = days.reduce((sum, day) => sum + day.landings.length, 0);
  const usual = usualDayOf(days);
  const median = medianToLanding(done);
  if (total === 0) return null;
  return (
    <SheetPart label="What landed each day" side={`${today} today, ${todayWords(today, usual)}. ${total} in 7 days.${median === null ? "" : ` A task usually takes ${lastedFor(median)} from its start.`}`}>
      <Drawing>
      <DayStacks
        usual={usual}
        days={days.map((day) => ({
          key: day.from,
          label: day.today ? "today" : DAY_NAMES[new Date(day.from).getDay()]!,
          today: day.today,
          chips: day.landings.map((task) => ({ ...chipOf(task), title: `${task.title}: ${factsOf(task, now)}` })),
        }))}
      />
      <Legend items={[{ mark: <UsualMark />, label: "the usual day" }]} />
      </Drawing>
    </SheetPart>
  );
}

export function WeekParts({ rows, ...reads }: WeekReads & { rows: readonly TaskRow[] }) {
  return (
    <>
      <TimelinePart rows={rows} {...reads} />
      <UsagePart {...reads} />
      <LandedPart {...reads} />
    </>
  );
}

/** Each task that ended in the week, newest first, with how long it took and where its time went. */
function DoneRows({ done, now }: { done: readonly DoneTask[]; now: number }) {
  const navigate = useBbNavigate();
  return (
    <Claims>
      {[...done].sort((a, b) => b.end - a.end).map((task) => (
        <ClaimRow key={task.threadId} state="known" claim={<SheetLink onClick={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(task.threadId) })}>{task.title}</SheetLink>} proof={factsOf(task, now)} />
      ))}
    </Claims>
  );
}

/** The same tasks as a part to open at the end of the sheet; null with none. */
export function donePart(overview: Read<Overview>, now: number): FoldPart | null {
  if (overview.at !== "ready" || !overview.data.done.ok || overview.data.done.value.length === 0) return null;
  const done = overview.data.done.value;
  return { title: "Every task that ended", holds: `${done.length} in 7 days`, body: <DoneRows done={done} now={now} /> };
}
