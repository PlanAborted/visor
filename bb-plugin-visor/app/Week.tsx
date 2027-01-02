// The last 7 days, as parts of a sheet: the usage of each account, each project's time and open tasks, and what landed
// each day. The Overview draws them where nothing waits, and one press away where something does.
import type { ReactNode } from "react";
import { experimental_useProviders as useProviders, experimental_useSidebarThreads as useSidebarThreads, useBbNavigate } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { DoneTask, Overview, Usage, UsageAccount, UsageWindow } from "../model";
import { timeUpTo } from "../read/flow";
import { chipOf, landedDays, medianToLanding, todayWords, usualDayOf } from "../read/landed";
import { hasLanded } from "../read/move";
import { takenBy } from "../read/queue";
import { RowMark, rowSaid } from "../read/row";
import { pagePath, TASK_PAGE_PATH } from "../read/page";
import { titleKeysOf } from "../read/tickets";
import { lastedFor } from "../read/time";
import { factsOf, hoursSaid, shareOf, shareSaid, splitSaid, weekOf, WHO_SAID, wholeWeek, WHOSE } from "../read/timeline";
import { accountSaid, unreadSaid, windowLine, windowReadOf, type WindowRead } from "../read/usage";
import { useAsideTasks, useChief, type TaskRow } from "./chief";
import type { Read } from "./data";
import { Reading, ReadFailed } from "./frame";
import { ClaimRow, Claims, DayStacks, Drawing, Legend, Mark, ProjectWeek, radius, rhythm, SheetLink, SheetPart, sheetInk, sheetType, space, SPLIT_FILL, tone, UsageBar, UsageMarks, UsualMark, Words, type FoldPart, type UsageTone } from "./ui";

interface WeekReads {
  overview: Read<Overview>;
  reload: () => void;
  now: number;
}

function PartRead<T>({ part, what, reload, children }: { part: { ok: true; value: T } | { ok: false; why: string }; what: string; reload: () => void; children: (value: T) => ReactNode }) {
  return part.ok ? <>{children(part.value)}</> : <ReadFailed what={what} why={part.why} onRetry={reload} />;
}

/** A window's tone: spent or running out red, over half its use amber, else calm. */
const HALF = 50;
function usageTone(read: WindowRead): UsageTone {
  if (read.runsOutAt !== null) return "bad";
  return (read.paceEnd ?? read.usedPercent) > HALF ? "warn" : "ok";
}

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

/** The open tasks drawn under one project, those on the user first: a few run at once on a usual day; the rest are counted. */
const OPEN_SHOWN = 6;
const MARK_ORDER: readonly RowMark[] = [RowMark.stop, RowMark.you, RowMark.work, RowMark.wait];

const isOpen = ({ task, move }: TaskRow): boolean => task !== undefined && move.group !== "resting" && !hasLanded(task);

/** A project's open tasks by name, each with its mark, what it does as its row in the list says it, and its time so far, on hold left out. */
function OpenRows({ rows, now }: { rows: readonly TaskRow[]; now: number }) {
  const navigate = useBbNavigate();
  const chief = useChief();
  const said = rows
    .map((row) => ({ row, said: rowSaid(row, takenBy(row, chief)), time: timeUpTo(row.task?.phases ?? [], now) }))
    .sort((a, b) => MARK_ORDER.indexOf(a.said.mark) - MARK_ORDER.indexOf(b.said.mark));
  return (
    <>
      <Claims>
        {said.slice(0, OPEN_SHOWN).map(({ row, said: { mark, say }, time }) => (
          <ClaimRow
            key={row.thread.id}
            mark={<Mark name={mark} />}
            claim={<SheetLink onClick={() => navigate.toThread(row.thread.id)}>{titleKeysOf(row.thread.displayTitle, row.task?.keys ?? []).rest}</SheetLink>}
            proof={time > 0 ? `${say} · ${hoursSaid(time)} so far` : say}
          />
        ))}
      </Claims>
      {said.length > OPEN_SHOWN ? <Words quiet>{said.length - OPEN_SHOWN} more are open: the list holds them.</Words> : null}
    </>
  );
}

function ProjectsPart({ rows, overview, reload, now }: WeekReads & { rows: readonly TaskRow[] }) {
  const { projects } = useSidebarThreads();
  const aside = useAsideTasks();
  const nameOf = (projectId: string) => projects.find((project) => project.id === projectId)?.name ?? projectId;
  const data = overview.at === "ready" ? overview.data : null;
  const open = rows.filter(isOpen);
  // A task on hold is no row, and its time before the hold still counts.
  const running = open.filter((row) => !row.task?.hold);
  const openIn = (projectId: string) => running.filter((row) => row.thread.projectId === projectId);
  const week = weekOf(
    [
      ...(data?.done.ok ? data.done.value : []),
      ...open.map((row) => ({ threadId: row.thread.id, projectId: row.thread.projectId, phases: row.task?.phases ?? [], end: null })),
      ...aside.map((each) => ({ ...each, end: null })),
    ],
    now,
  ).filter((each) => each.all > 0 || each.done > 0 || openIn(each.projectId).length > 0);
  const whole = shareOf(wholeWeek(week));
  const legend = WHOSE.filter((who) => whole[who] > 0).map((who) => ({ mark: <span className={cn("inline-block size-2.5", radius.box, SPLIT_FILL[who])} />, label: `${WHO_SAID[who]} ${shareSaid(whole[who])}` }));
  return (
    <SheetPart label="Where the time went" side="Each task's own time, added up per project. Time on hold is left out.">
      <Drawing>
        {data?.done.ok && week.length === 0 ? <Words quiet>No task ran in the last 7 days.</Words> : null}
        <div className={cn("flex min-w-0 flex-col", rhythm.inner)}>
          {week.map(({ projectId, done, parts, all }) => {
            const mine = openIn(projectId);
            return (
              <ProjectWeek
                key={projectId}
                name={nameOf(projectId)}
                holds={[...(data?.done.ok && (done > 0 || mine.length === 0) ? [`${done} done`] : []), ...(mine.length > 0 ? [`${mine.length} open`] : [])].join(", ")}
                time={all > 0 ? hoursSaid(all) : ""}
                parts={all > 0 ? parts : null}
                said={splitSaid(parts)}
              >
                {mine.length > 0 ? <OpenRows rows={mine} now={now} /> : null}
              </ProjectWeek>
            );
          })}
        </div>
        {data && !data.done.ok ? <ReadFailed what="The tasks of the week" why={data.done.why} onRetry={reload} /> : null}
        {overview.at === "failed" ? <ReadFailed what="The tasks of the week" why={overview.why} onRetry={overview.retry} /> : null}
        {legend.length > 0 ? <Legend items={legend} /> : null}
      </Drawing>
    </SheetPart>
  );
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function LandedPart({ overview, now }: WeekReads) {
  // The projects' part says it when the week's tasks are not read.
  if (overview.at !== "ready" || !overview.data.done.ok) return null;
  const done = overview.data.done.value;
  const days = landedDays(done, now);
  const today = days.at(-1)?.landings.length ?? 0;
  const total = days.reduce((sum, day) => sum + day.landings.length, 0);
  const usual = usualDayOf(days);
  const median = medianToLanding(done);
  if (total === 0) return null;
  return (
    <SheetPart label="What landed each day" side={`${today} today, ${todayWords(today, usual)}. ${total} in 7 days.${median === null ? "" : ` A task usually takes ${lastedFor(median)}, on hold left out.`}`}>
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
      <ProjectsPart rows={rows} {...reads} />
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

export function donePart(overview: Read<Overview>, now: number): FoldPart | null {
  if (overview.at !== "ready" || !overview.data.done.ok || overview.data.done.value.length === 0) return null;
  const done = overview.data.done.value;
  return { title: "Every task that ended", holds: `${done.length} in 7 days`, body: <DoneRows done={done} now={now} /> };
}
