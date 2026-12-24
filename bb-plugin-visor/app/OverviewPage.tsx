// The Overview page: the overall state of the work at a glance, on the phone and the laptop. A sentence of state on
// top, then the tiles. On you is a deck: the next decision on top with its press, the queue behind it, then the Slack
// conversations that wait on a reply. Every row opens what it names.
import { Fragment, useCallback, useEffect, useState } from "react";
import {
  experimental_useProviders as useProviders,
  experimental_useSidebarThreads as useSidebarThreads,
  useBbNavigate,
  useRpc,
  type PluginNavPanelProps,
} from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { RANKS_CHANGED, REVIEWS_CHANGED, SLACK_CHANGED, SLOTS_CHANGED, TASKS_CHANGED, type ListedReview, type Overview, type SlackColleague } from "../model";
import { deckOf, heldOf, oldestOf, slackWaitsOf, topLineOf, type DeckItem, type SlackWait } from "../read/overview";
import { faultsOf, tasksHeldBy, type Fault } from "../read/faults";
import { queueOf } from "../read/queue";
import { rowSaid } from "../read/row";
import { hasLanded } from "../read/move";
import { agoAt, lastedFor } from "../read/time";
import { factsOf, lateOf, nightsOf, packed, sharesOf, spansOf, stretchesOf, ticksOf, timeScale, WEEK_MS, type Stretch, type TapeWho } from "../read/timeline";
import { ageShare, ledgerOf } from "../read/ledger";
import { chipOf, landedDays, lastLandings, medianToLanding, todayWords, usualDayOf, weekShare } from "../read/landed";
import { soonestOut, unreadProviders, windowLine, windowReadOf, type WindowRead } from "../read/usage";
import { actSheet } from "./acts";
import { useChief, useTaskRows, type QueueItem, type TaskRow } from "./chief";
import { splitLabel } from "./Conversations";
import { useMinute, useRanks, type Read } from "./data";
import { ReadFailed } from "./frame";
import { RepoChip } from "./glyphs";
import { useLive } from "./live";
import { AskGlyph, Avatar, BlastDot, DayStacks, LedgerAxis, LedgerHead, LedgerLine, type LedgerItem, EmptyState, FlowBar, UsualMark, LaneTapes, LIVE_ROOM, OpenTape, TapeName, TapeRow, TapeSection, TimeAxis, useWidth, type LaneTape, type LiveTone, FateChip, FaultLine, fill, ink, Button, Deck, DeckSliver, DeckTop, Figure, LeadLine, Legend, PersonRow, Pips, radius, reasonOf, space, Text, TextLink, Tile, TileNote, tone, type, UsageBar, UsageMarks, type UsageTone } from "./ui";

/** The cards drawn behind the top one: the rest of the queue is one press away, in the chief's pane. */
const SLIVERS_SHOWN = 4;

/** The Slack conversations that wait on a reply, read again when Slack or a task changes; null when Slack is off here. */
function useSlackWaits(): Read<SlackWait[] | null> {
  const rpc = useRpc<typeof rpcContract>();
  const [read, setRead] = useState<{ at: "loading" } | { at: "failed"; why: string } | { at: "ready"; data: SlackWait[] | null }>({ at: "loading" });
  const load = useCallback(() => {
    (async () => ((await rpc.call("slack_on", {})) ? slackWaitsOf(await rpc.call("slack_talks", {})) : null))().then(
      (data) => setRead({ at: "ready", data }),
      (cause: unknown) => setRead({ at: "failed", why: reasonOf(cause) }),
    );
  }, [rpc]);
  useEffect(load, [load]);
  useLive([SLACK_CHANGED, TASKS_CHANGED], load);
  return read.at === "failed" ? { ...read, retry: load } : read;
}

/** How often the Overview reads the server again with no event: the slots and the usage move on their own. */
const OVERVIEW_READ_MS = 60_000;

/** What the Overview reads past the tasks, read again when the ranks, the slots or a task change, and each minute. */
function useOverview(): { read: Read<Overview>; reload: () => void } {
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
  useLive([RANKS_CHANGED, SLOTS_CHANGED, TASKS_CHANGED], load);
  return { read: read.at === "failed" ? { ...read, retry: load } : read, reload: load };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The top card's line under its task: the steps it holds, and how long it waits. */
function metaOf(item: DeckItem, now: number): string {
  const parts = [item.holds > 0 ? `holds ${plural(item.holds, "step", "steps")}` : null, item.since === null ? null : `waits ${agoAt(item.since, now)}`];
  return parts.filter((part) => part !== null).join(" · ");
}

/** The word on the top card's press for an act: the ask's verb (Go, Open, Post, Send, Merge). */
const verbOf = (ask: string) => ask.split(/[\s:]/)[0] ?? ask;

/** The next decision on top: a one-way act unfolds its sheet in place, any other opens its task. */
function TopCard({ entry, item, project, now }: { entry: QueueItem; item: DeckItem; project: string | null; now: number }) {
  const navigate = useBbNavigate();
  const [open, setOpen] = useState(false);
  const sheet = actSheet(entry);
  const press = sheet ? (
    <Button kind="primary" data-deck-press="" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? "Hide" : verbOf(item.ask)}
    </Button>
  ) : (
    <Button kind="primary" onClick={() => navigate.toThread(item.threadId)}>
      Open the task
    </Button>
  );
  return (
    <DeckTop
      ask={item.ask}
      of={
        <>
          <span className="min-w-0 truncate">{entry.thread.displayTitle}</span>
          {project ? <RepoChip name={project} /> : null}
        </>
      }
      meta={
        <>
          <Pips count={item.holds} />
          {metaOf(item, now)}
        </>
      }
      press={press}
    >
      {open ? sheet : null}
    </DeckTop>
  );
}

function OnYouTile({ queue, slack, now }: { queue: QueueItem[]; slack: Read<SlackWait[] | null>; now: number }) {
  const navigate = useBbNavigate();
  const chief = useChief();
  const { projects } = useSidebarThreads();
  const deck = deckOf(queue);
  const waits = slack.at === "ready" ? (slack.data ?? []) : [];
  const total = deck.length + waits.length;
  const oldest = oldestOf(deck);
  const held = heldOf(deck);
  const presses = deck.filter((item) => item.how === "press").length;
  const reads = deck.length - presses;
  const mix = [
    presses > 0 ? `${presses} one press` : null,
    reads > 0 ? `${reads} to read` : null,
    waits.length > 0 ? `${waits.length} Slack` : null,
  ].filter((part) => part !== null);
  const projectOf = (entry: QueueItem) => projects.find((project) => project.id === entry.thread.projectId)?.name ?? null;
  const [top, ...rest] = queue;
  const behind = rest.slice(0, SLIVERS_SHOWN);
  const more = rest.length - behind.length;
  return (
    <Tile title="On you" note={oldest === null ? undefined : `oldest ${agoAt(oldest, now)}`}>
      <Figure value={total} tone={total > 0 ? "you" : "ok"}>
        {mix.map((part, index) => (
          <Fragment key={part}>
            {index > 0 ? " · " : ""}
            <span className="whitespace-nowrap">{part}</span>
          </Fragment>
        ))}
        {held > 0 ? (
          <>
            {mix.length > 0 ? " · " : ""}
            <span className={cn("whitespace-nowrap", tone.claude)}>{plural(held, "step", "steps")} held</span>
          </>
        ) : null}
      </Figure>
      {total === 0 && slack.at === "ready" ? <TileNote mark={<span aria-hidden="true" className={cn("size-2 shrink-0", radius.dot, fill.ok)} />}>Nothing waits on you.</TileNote> : null}
      {top && deck[0] ? (
        <Deck>
          <TopCard key={deck[0].key} entry={top} item={deck[0]} project={projectOf(top)} now={now} />
          {behind.map((entry, index) => {
            const item = deck[index + 1]!;
            return (
              <DeckSliver
                key={item.key}
                depth={index}
                onOpen={() => navigate.toThread(item.threadId)}
                trailing={
                  <>
                    <Pips count={item.holds} />
                    {item.since === null ? null : <span className={cn(type.code)}>{agoAt(item.since, now)}</span>}
                  </>
                }
              >
                <AskGlyph how={item.how} />
                <span className="min-w-0 truncate">
                  <span className="font-medium">{item.ask}</span> <Text ink={3}>{entry.thread.displayTitle}</Text>
                </span>
              </DeckSliver>
            );
          })}
        </Deck>
      ) : null}
      {more > 0 && chief?.threadId ? (
        <div>
          <TextLink className={cn(type.label)} onClick={() => navigate.toThread(chief.threadId!)}>
            {plural(more, "more waits", "more wait")} in the chief&apos;s pane
          </TextLink>
        </div>
      ) : null}
      {waits.length > 0 ? (
        <div className={cn("flex flex-col")}>
          {waits.map((each) => {
            const { name } = splitLabel(each.who);
            return (
              <PersonRow
                key={each.channel}
                avatar={<Avatar name={name} small />}
                name={name}
                text={each.text ?? "wrote to you"}
                age={agoAt(each.at, now)}
                onOpen={() => navigate.toPluginPanel("messages", { subPath: each.channel })}
              />
            );
          })}
        </div>
      ) : null}
      {slack.at === "failed" ? <ReadFailed what="The Slack conversations" why={slack.why} onRetry={slack.retry} /> : null}
      {deck.length > 0 ? (
        <Legend
          items={[
            { mark: <AskGlyph how="press" />, label: "one press" },
            { mark: <AskGlyph how="read" />, label: "to read" },
            { mark: <Pips count={1} />, label: "a step it holds" },
          ]}
        />
      ) : null}
    </Tile>
  );
}

/** The faults of the open tasks and of what the server read; a part it could not read gives none, and its tile says so. */
function faultsFrom(rows: readonly TaskRow[], overview: Read<Overview>, now: number): Fault[] {
  const data = overview.at === "ready" ? overview.data : null;
  return faultsOf({
    rows: rows
      .filter((row) => row.move.group !== "resting")
      .map((row) => ({ id: row.thread.id, name: row.thread.displayTitle, status: row.thread.status, statusAt: row.thread.experimental_statusChangedAt, task: row.task })),
    mains: data?.mains.ok ? data.mains.value : [],
    slots: data?.slots.ok ? data.slots.value : [],
    usage: data?.usage.ok ? data.usage.value : [],
    now,
  });
}

/** A moment of today as a clock reads it: 21:20. */
const clockOf = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** What ends a fault, in a chip's words. */
function fateWords(fault: Fault): string {
  const { fate } = fault;
  if (fate.kind === "you") return "needs you";
  if (fate.kind === "fix") return `${fate.by} fixes it`;
  if (fate.at === null) return "clears by itself";
  // A reset past today names its day, as a weekly window's does.
  const sameDay = new Date(fate.at).toDateString() === new Date().toDateString();
  return `clears ${sameDay ? "at" : new Date(fate.at).toLocaleDateString([], { weekday: "short" })} ${clockOf(fate.at)}`;
}

/** The parts of the server's read that failed, each with why, as a tile says them. */
const PART_WHAT = { mains: "Main's checks", slots: "The heavy-suite slots", usage: "The usage limits" } as const;

function StuckTile({ faults, overview, reload }: { faults: Fault[]; overview: Read<Overview>; reload: () => void }) {
  const navigate = useBbNavigate();
  const data = overview.at === "ready" ? overview.data : null;
  const failedParts = data ? (["mains", "slots", "usage"] as const).flatMap((part) => (data[part].ok ? [] : [{ part, why: (data[part] as { why: string }).why }])) : [];
  const count = (kind: Fault["fate"]["kind"]) => faults.filter((fault) => fault.fate.kind === kind).length;
  const mix = [
    count("you") > 0 ? `${count("you")} need${count("you") === 1 ? "s" : ""} you` : null,
    count("clears") > 0 ? `${count("clears")} clear${count("clears") === 1 ? "s" : ""} by itself` : null,
    count("fix") > 0 ? `${plural(count("fix"), "fix", "fixes")} under way` : null,
  ].filter((part) => part !== null);
  const held = tasksHeldBy(faults);
  return (
    <Tile title="Stuck or at risk" note={held > 0 ? `holds ${plural(held, "task", "tasks")}` : undefined}>
      <Figure value={faults.length} tone={faults.length > 0 ? "bad" : overview.at === "ready" && failedParts.length === 0 ? "ok" : "other"}>
        {mix.map((part, index) => (
          <Fragment key={part}>
            {index > 0 ? " · " : ""}
            <span className="whitespace-nowrap">{part}</span>
          </Fragment>
        ))}
      </Figure>
      {faults.length === 0 && failedParts.length === 0 && overview.at === "ready" ? (
        <TileNote mark={<span aria-hidden="true" className={cn("size-2 shrink-0", radius.dot, fill.ok)} />}>Nothing is stuck.</TileNote>
      ) : null}
      {faults.length > 0 ? (
        <div className="flex min-w-0 flex-col">
          {faults.map((fault) => {
            const threadId = fault.threadId;
            return (
              <FaultLine
                key={fault.key}
                mark={<BlastDot tone={fault.tone} holds={fault.holds.length} />}
                what={fault.what}
                detail={
                  <>
                    {fault.holds.length > 0 ? <span className={tone[fault.tone]}>holds {plural(fault.holds.length, "task", "tasks")} · </span> : null}
                    {fault.detail}
                  </>
                }
                chip={<FateChip kind={fault.fate.kind}>{fateWords(fault)}</FateChip>}
                onOpen={threadId ? () => navigate.toThread(threadId) : undefined}
              />
            );
          })}
        </div>
      ) : null}
      {overview.at === "failed" ? <ReadFailed what="Main's checks, the slots and the usage" why={overview.why} onRetry={overview.retry} /> : null}
      {failedParts.map(({ part, why }) => (
        <ReadFailed key={part} what={PART_WHAT[part]} why={why} onRetry={reload} />
      ))}
    </Tile>
  );
}

/** A window's tone: spent or running out red, over half its use amber, else calm. */
const HALF = 50;
function usageTone(read: WindowRead): UsageTone {
  if (read.runsOutAt !== null) return "bad";
  return (read.paceEnd ?? read.usedPercent) > HALF ? "warn" : "ok";
}

function UsageTile({ overview, reload, now }: { overview: Read<Overview>; reload: () => void; now: number }) {
  const { providers } = useProviders();
  const nameOf = (id: string) => providers.find((provider) => provider.id === id)?.displayName ?? id;
  if (overview.at !== "ready") {
    return (
      <Tile title="Usage">
        {overview.at === "failed" ? <ReadFailed what="The usage limits" why={overview.why} onRetry={overview.retry} /> : <Icon name="Spinner" aria-label="Loading" className="size-3.5 animate-spin" />}
      </Tile>
    );
  }
  const part = overview.data.usage;
  if (!part.ok) {
    return (
      <Tile title="Usage">
        <ReadFailed what="The usage limits" why={part.why} onRetry={reload} />
      </Tile>
    );
  }
  const read = part.value.filter((provider) => provider.status === "ok");
  const reads = read.flatMap((provider) => provider.windows.map((window) => windowReadOf(window, now)));
  const out = soonestOut(reads);
  const fullest = reads.length > 0 ? Math.max(...reads.map((each) => Math.round(each.paceEnd ?? each.usedPercent))) : null;
  return (
    <Tile title="Usage" note={read.map((provider) => [nameOf(provider.provider), provider.plan].filter(Boolean).join(", ")).join(" · ") || undefined}>
      {out !== null ? (
        <Figure value={out <= now ? "spent" : agoAt(now, out)} tone="bad">
          {out <= now ? "a window takes no turn until it resets" : "until a window runs out"}
        </Figure>
      ) : fullest !== null ? (
        <Figure value={`${fullest}%`} tone="ok">
          {reads.some((each) => each.paceEnd !== null) ? "the fullest window ends near, at its pace" : "used in the fullest window"}
        </Figure>
      ) : (
        <TileNote>No provider reports a usage window here.</TileNote>
      )}
      {read.map((provider) => (
        <div key={provider.provider} className={cn("flex min-w-0 flex-col", space.gap[3])}>
          {read.length > 1 ? <Text role="label" ink={2}>{nameOf(provider.provider)}</Text> : null}
          {provider.windows.map((window) => {
            const each = windowReadOf(window, now);
            const line = windowLine(each, now);
            return (
              <div key={`${window.label}:${window.model ?? ""}`} className={cn("flex min-w-0 flex-col", space.gap[1])}>
                <div className={cn("flex items-baseline justify-between", space.gap[2], type.body, ink[2])}>
                  <span className="min-w-0 truncate">{window.label}</span>
                  <span className={cn(type.mono, "shrink-0")}>{Math.round(window.usedPercent)}%</span>
                </div>
                <UsageBar used={window.usedPercent} passed={each.passed} paceEnd={each.paceEnd} tone={usageTone(each)} label={`${window.label}: ${Math.round(window.usedPercent)}% used${line ? `, ${line}` : ""}`} />
                {line ? <Text role="label" ink={3} className={each.runsOutAt !== null ? tone.bad : undefined}>{line}</Text> : null}
              </div>
            );
          })}
        </div>
      ))}
      {unreadProviders(part.value).map((provider) => (
        <TileNote key={provider.provider} mark={<span aria-hidden="true" className={cn("size-2 shrink-0", radius.dot, fill.bad)} />}>
          {nameOf(provider.provider)}: bb could not read its usage ({provider.status}).
        </TileNote>
      ))}
      {reads.length > 0 ? (
        <Legend
          items={[
            { mark: <UsageMarks mark="used" />, label: "used" },
            { mark: <UsageMarks mark="passed" />, label: "time passed" },
            { mark: <UsageMarks mark="pace" />, label: "where this pace ends" },
          ]}
        />
      ) : null}
    </Tile>
  );
}

/** An open task's tone on the timeline: failed, on the user, at work, or waiting on someone else. */
function liveOf(row: TaskRow): LiveTone {
  if (row.thread.status === "error") return "bad";
  if (row.task?.hold) return "warn";
  return row.move.group === "needs-you" ? "you" : row.move.group === "working" ? "claude" : "other";
}
const LIVE_ORDER: LiveTone[] = ["you", "bad", "warn", "claude", "other"];
const LIVE_TONE = { you: tone.you, bad: tone.bad, warn: tone.warn, claude: tone.claude, other: ink[3] } as const;

/** The deck's pixels: a span narrower than this joins the one before; done tapes in a lane keep this gap; a name needs this room. */
const LEAST_SPAN = 2;
const LANE_GAP = 3;
const END_ROOM = 5;
const LABEL_ROOM = 46;
/** The width a character of a lane's name takes at 10 px, near enough to cut a name to its room. */
const CHAR_PX = 5.6;
/** A lane's pitch and its bar's height, at a desk and on a phone. */
const LANE = { desk: { pitch: 13, bar: 6 }, phone: { pitch: 7, bar: 4 } } as const;
/** The axis marks a tick every few hours of the last 24: every 3 at a desk, every 6 on a phone. */
const TICK_HOURS = { desk: 3, phone: 6 } as const;
/** A tick this close to the axis's end leaves its room to "now". */
const NOW_ROOM = 44;
/** A day on a phone's axis is its first two letters: Mo, Tu. */
const DAY_LETTERS = 2;
const PERCENT = 100;
/**
 * The open tasks the deck draws, those on the user first: 2 to 5 run at once on a usual day (the week of 2026-12-15),
 * so a dozen holds a busy one at a desk, and half of it a phone's screen above the done lanes; the rest are counted.
 */
const FLIGHT_SHOWN = { desk: 12, phone: 6 } as const;

const cutTo = (text: string, chars: number) => (text.length > chars ? `${text.slice(0, Math.max(1, chars - 1)).trimEnd()}…` : text);

function TimelineTile({ rows, overview, reload, now }: { rows: TaskRow[]; overview: Read<Overview>; reload: () => void; now: number }) {
  const navigate = useBbNavigate();
  const phone = useIsCompactViewport();
  const { projects } = useSidebarThreads();
  const [tapeRef, width] = useWidth<HTMLDivElement>();
  const [opened, setOpened] = useState<string | null>(null);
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
      return { row, start, stretches, live: liveOf(row), late: lateOf(start, now, usual.get(row.thread.projectId) ?? null) };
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
  return (
    <Tile title="Timeline" note="7 days, the last 24 hours wide">
      <div className={cn("flex min-w-0 flex-col", space.gap[2])}>
        <TapeSection label="In flight" count={flight.length} />
        {flight.length === 0 ? <EmptyState>No task is open.</EmptyState> : null}
        {flight.slice(0, shown).map(({ row, stretches, live, late }) => (
          <TapeRow
            key={row.thread.id}
            name={
              <TapeName onOpen={() => navigate.toThread(row.thread.id)}>
                <span className={cn("min-w-0 truncate font-semibold", ink[1])}>{row.thread.displayTitle}</span>
                {phone ? null : <RepoChip name={nameOf(row.thread.projectId)} />}
              </TapeName>
            }
            tape={width > 0 ? <OpenTape width={width} spans={spansOf(stretches, x, LEAST_SPAN)} nights={nights} live={live} lateX={late ? x(late.from) : null} /> : null}
            state={
              <span className={cn("flex min-w-0 items-baseline justify-end md:justify-start", space.gap[2], type.label)}>
                <span className={cn("min-w-0 truncate", LIVE_TONE[live])}>
                  {rowSaid(row).say}
                  {row.move.since !== null ? ` · ${agoAt(row.move.since, now)}` : ""}
                </span>
                {late && !phone ? <span className={cn("shrink-0 underline decoration-dotted underline-offset-2", type.mono, ink[1])}>{late.times.toFixed(1)}× usual</span> : null}
              </span>
            }
          />
        ))}
        {flight.length > shown ? (
          <Text as="p" role="label" ink={3}>
            {flight.length - shown} more in flight, at work or waiting on others: the sidebar lists them.
          </Text>
        ) : null}
        <TapeSection label="Done" count={done.length} />
        {done.length === 0 && data?.done.ok ? <EmptyState>No task landed or closed in the last 7 days.</EmptyState> : null}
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
          const landed = mine.filter(({ task }) => task.ended === "landed").length;
          const closed = mine.length - landed;
          const open = opened === projectId;
          return (
            <div key={projectId} className={cn("flex min-w-0 flex-col", space.gap[1])}>
              <TapeRow
                name={
                  <TapeName expanded={open} onOpen={() => setOpened(open ? null : projectId)}>
                    <span className={cn("min-w-0 truncate font-semibold", ink[1])}>{nameOf(projectId)}</span>
                    <span className={cn("shrink-0", type.label, ink[3])}>
                      {landed} landed{closed > 0 ? `, ${closed} closed` : ""}
                    </span>
                  </TapeName>
                }
                tape={width > 0 ? <LaneTapes width={width} lanes={lanes} pitch={lane.pitch} bar={lane.bar} tapes={tapes} nights={nights} /> : null}
              />
              {open ? (
                <div className="flex min-w-0 flex-col">
                  {[...mine].sort((a, b) => b.task.end - a.task.end).map(({ task }) => (
                    <TapeName key={task.threadId} onOpen={() => navigate.toThread(task.threadId)}>
                      <span className={cn("flex min-w-0 flex-1 flex-col", space.py[1])}>
                        <span className={cn("min-w-0 truncate", ink[1])}>{task.title}</span>
                        <span className={cn("min-w-0 truncate", type.label, ink[3])}>{factsOf(task, now)}</span>
                      </span>
                    </TapeName>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
        {data && !data.done.ok ? <ReadFailed what="The tasks of the week" why={data.done.why} onRetry={reload} /> : null}
        {overview.at === "failed" ? <ReadFailed what="The tasks of the week" why={overview.why} onRetry={overview.retry} /> : null}
        <TapeRow name={null} tape={<div ref={tapeRef}>{width > 0 ? <TimeAxis width={width} ticks={ticks} /> : null}</div>} />
      </div>
      {shares.claude + shares.you + shares.other + shares.stop === 0 ? null : <Legend
        items={[
          { mark: <span className={cn("inline-block size-2.5", radius.box, fill.claude)} />, label: `Claude ${percent("claude")}` },
          { mark: <span className={cn("inline-block size-2.5", radius.box, fill.you)} />, label: `on you ${percent("you")}` },
          { mark: <span className={cn("inline-block size-2.5", radius.box, fill.other)} />, label: `on others ${percent("other")}` },
          { mark: <span className={cn("inline-block size-2.5", radius.box, fill.bad)} />, label: `stopped ${percent("stop")}` },
        ]}
      />}
    </Tile>
  );
}

/** The landings Recently landed lists under its columns: the last three. */
const LAST_SHOWN = 3;
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function LandedTile({ overview, reload, now }: { overview: Read<Overview>; reload: () => void; now: number }) {
  const navigate = useBbNavigate();
  const { projects } = useSidebarThreads();
  const nameOf = (projectId: string) => projects.find((project) => project.id === projectId)?.name ?? projectId;
  if (overview.at !== "ready" || !overview.data.done.ok) {
    return (
      <Tile title="Recently landed" note="7 days">
        {overview.at === "loading" ? (
          <Icon name="Spinner" aria-label="Loading" className="size-3.5 animate-spin" />
        ) : (
          <ReadFailed what="The tasks of the week" why={overview.at === "failed" ? overview.why : (overview.data.done as { why: string }).why} onRetry={reload} />
        )}
      </Tile>
    );
  }
  const done = overview.data.done.value;
  const days = landedDays(done, now);
  const usual = usualDayOf(days);
  const today = days.at(-1)?.landings.length ?? 0;
  const total = days.reduce((sum, day) => sum + day.landings.length, 0);
  const share = weekShare(done);
  const median = medianToLanding(done);
  const percent = (part: number) => `${Math.round(part * PERCENT)}%`;
  return (
    <Tile title="Recently landed" note="7 days">
      <Figure value={today} tone={today > 0 ? "ok" : "other"}>
        today, {todayWords(today, usual)} · {total} in 7 days
      </Figure>
      <DayStacks
        usual={usual}
        days={days.map((day) => ({
          key: day.from,
          label: day.today ? "today" : DAY_NAMES[new Date(day.from).getDay()]!,
          today: day.today,
          chips: day.landings.map((task) => ({ ...chipOf(task), title: `${task.title}: ${factsOf(task, now)}` })),
        }))}
      />
      {total > 0 ? (
        <>
          <FlowBar parts={share} />
          <Legend
            items={[
              { mark: <span className={cn("inline-block size-2.5", radius.box, fill.claude)} />, label: `Claude ${percent(share.claude)}` },
              { mark: <span className={cn("inline-block size-2.5", radius.box, fill.you)} />, label: `on you ${percent(share.you)}` },
              { mark: <span className={cn("inline-block size-2.5", radius.box, fill.other)} />, label: `on others ${percent(share.other)}` },
              { mark: <UsualMark />, label: "the usual day" },
            ]}
          />
        </>
      ) : (
        <EmptyState>Nothing landed in the last 7 days.</EmptyState>
      )}
      {median !== null ? (
        <Text as="p" role="label" ink={3}>
          Start to landing: median {lastedFor(median)}
        </Text>
      ) : null}
      {lastLandings(done, LAST_SHOWN).length > 0 ? (
        <div className="flex min-w-0 flex-col">
          {lastLandings(done, LAST_SHOWN).map((task) => (
            <TapeName key={task.threadId} onOpen={() => navigate.toThread(task.threadId)}>
              <span aria-hidden="true" className={cn("size-2 shrink-0", radius.dot, fill.ok)} />
              <span className={cn("min-w-0 truncate", ink[1])}>{task.title}</span>
              {/* A phone keeps the row's room for the name: the project shows at a desk. */}
              <span className="contents max-md:hidden">
                <RepoChip name={nameOf(task.projectId)} />
              </span>
              <span className={cn("ml-auto shrink-0", type.code, ink[3])}>
                took {task.took} · {agoAt(task.end, now)} ago
              </span>
            </TapeName>
          ))}
        </div>
      ) : null}
    </Tile>
  );
}

/** A wait the ledger marks long, in the warning tone: past two days, a wait a colleague is chased for. */
const LONG_WAIT_MS = 2 * 24 * 3_600_000;
const LEDGER_MARKS = ["1 wk", "1 d", "1 h"];
/** The waits a side of the ledger shows, the oldest first: two hold most rows, and the rest are counted. */
const SIDE_SHOWN = 2;

/** The reviews asked of the user and the people list, as stored: the Reviews and Messages pages read GitHub and Slack. */
function useLedgerReads(): Read<{ reviews: ListedReview[]; people: SlackColleague[] }> {
  const rpc = useRpc<typeof rpcContract>();
  const [read, setRead] = useState<{ at: "loading" } | { at: "failed"; why: string } | { at: "ready"; data: { reviews: ListedReview[]; people: SlackColleague[] } }>({ at: "loading" });
  const load = useCallback(() => {
    Promise.all([rpc.call("reviews_list", { refresh: false }), rpc.call("people_list", {})]).then(
      ([listed, people]) => setRead({ at: "ready", data: { reviews: listed.reviews, people } }),
      (cause: unknown) => setRead({ at: "failed", why: reasonOf(cause) }),
    );
  }, [rpc]);
  useEffect(load, [load]);
  useLive([REVIEWS_CHANGED], load);
  return read.at === "failed" ? { ...read, retry: load } : read;
}

function WaitingTile({ rows, slack, now }: { rows: TaskRow[]; slack: Read<SlackWait[] | null>; now: number }) {
  const reads = useLedgerReads();
  if (reads.at !== "ready") {
    return (
      <Tile title="Waiting on others">
        {reads.at === "failed" ? <ReadFailed what="The reviews and the people list" why={reads.why} onRetry={reads.retry} /> : <Icon name="Spinner" aria-label="Loading" className="size-3.5 animate-spin" />}
      </Tile>
    );
  }
  const ledger = ledgerOf({
    tasks: rows.filter((row) => row.task && row.move.group !== "resting").map((row) => ({ id: row.thread.id, name: row.thread.displayTitle, task: row.task!, since: row.move.since })),
    reviews: reads.data.reviews,
    talks: slack.at === "ready" ? (slack.data ?? []) : [],
    people: reads.data.people,
  });
  // Each side shows its oldest waits, and counts the rest on the last line.
  const itemsOf = (owed: readonly { what: string; since: number | null }[]): LedgerItem[] => {
    const shown = owed.slice(0, SIDE_SHOWN).map((each) => ({ what: each.what, age: each.since === null ? "?" : agoAt(each.since, now), share: each.since === null ? 0 : ageShare(now - each.since), long: each.since !== null && now - each.since > LONG_WAIT_MS }));
    const more = owed.length - shown.length;
    return more > 0 && shown.length > 0 ? [...shown.slice(0, -1), { ...shown.at(-1)!, what: `+${more} more · ${shown.at(-1)!.what}` }] : shown;
  };
  const theyOwe = ledger.filter((row) => row.theyOwe.length > 0).length;
  const youOwe = ledger.filter((row) => row.youOwe.length > 0).length;
  return (
    <Tile title="Waiting on others">
      {slack.at === "failed" ? <ReadFailed what="The Slack conversations" why={slack.why} onRetry={slack.retry} /> : null}
      {ledger.length === 0 ? (
        slack.at === "ready" ? <TileNote mark={<span aria-hidden="true" className={cn("size-2 shrink-0", radius.dot, fill.ok)} />}>Nobody owes you anything, and you owe nobody.</TileNote> : null
      ) : (
        <>
          <LedgerHead left={<Figure value={theyOwe} tone="other">they owe you</Figure>} right={<Figure value={youOwe} tone="you">you owe them</Figure>} />
          {ledger.map((row) => (
            <LedgerLine
              key={row.key}
              left={itemsOf(row.theyOwe)}
              right={itemsOf(row.youOwe)}
              who={
                <>
                  {row.kind === "person" ? <Avatar name={row.who} small /> : <Icon name={row.kind === "checks" ? "SecurityCheck" : "Clock"} aria-hidden="true" className={cn("size-4", ink[3])} />}
                  <span className="min-w-0 truncate">{row.who}</span>
                </>
              }
            />
          ))}
          <LedgerAxis marks={LEDGER_MARKS} />
        </>
      )}
    </Tile>
  );
}

export function OverviewPage(_props: PluginNavPanelProps) {
  const chief = useChief();
  const { rows, failed, retry } = useTaskRows();
  const { ranks } = useRanks();
  const slack = useSlackWaits();
  const { read: overview, reload } = useOverview();
  const now = useMinute();
  const queue = rows === null || chief === null ? null : queueOf(rows, chief, ranks);
  const faults = rows === null ? [] : faultsFrom(rows, overview, now);
  return (
    <div className={cn("h-full min-h-0 overflow-y-auto", space.page)}>
      <div className={cn("flex min-w-0 flex-col", space.gap[4])}>
        {queue === null ? (
          failed ? (
            <ReadFailed what="The tasks" why={failed} onRetry={retry} />
          ) : (
            <Icon name="Spinner" aria-label="Loading" className={cn("size-3.5 animate-spin")} />
          )
        ) : (
          <>
            <LeadLine parts={topLineOf(deckOf(queue), slack.at === "ready" ? slack.data : "unread", now, faults[0] ?? null)} />
            <div className={cn("grid grid-cols-[1.2fr_1.2fr_0.86fr] items-start max-md:grid-cols-1", space.gap[4])}>
              <OnYouTile queue={queue} slack={slack} now={now} />
              <StuckTile faults={faults} overview={overview} reload={reload} />
              {/* The phone keeps the tiles that ask something of the user: usage is a desk's read. */}
              <div className="min-w-0 max-md:hidden">
                <UsageTile overview={overview} reload={reload} now={now} />
              </div>
              <div className="col-span-3 min-w-0 max-md:col-span-1">
                <TimelineTile rows={rows ?? []} overview={overview} reload={reload} now={now} />
              </div>
              <div className={cn("col-span-3 grid min-w-0 grid-cols-2 items-start max-md:col-span-1 max-md:grid-cols-1", space.gap[4])}>
                {/* The phone keeps the tiles that ask something of the user: the ledger is a desk's read. */}
                <div className="min-w-0 max-md:hidden">
                  <WaitingTile rows={rows ?? []} slack={slack} now={now} />
                </div>
                <div className="col-start-2 min-w-0 max-md:col-start-1">
                  <LandedTile overview={overview} reload={reload} now={now} />
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
