// The chief's side pane: what waits on the user across every task, one item
// at a time, decided in the task's own pane drawn here, which also holds
// Close. Beside it: what the chief decided in their place, which they can
// take back, and what works or waits on anyone else.
import { useEffect, useState, type ReactNode } from "react";
import { useRpc, type ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { ASKS, panesOf, TASK_PANES, type Ask, type TaskTabId } from "../read/move";
import { askOf, placeIn, queueOf } from "../read/queue";
import type { DecisionRecord, Task, Ticket } from "../model";
import { AnswerTab } from "./AnswerTab";
import { BuiltTab } from "./BuiltTab";
import { useAllTasks, useRanks, useRecords, type RecordsRead } from "./data";
import { useBlocks, useChief, useTaskRows, type QueueItem } from "./chief";
import { lastDecisionOf } from "./fold";
import { EmptyPane, ReadFailed } from "./frame";
import { Blocks, Button, ButtonBar, control, Disclosure, Failed, fill, frame, ink, line, Line, Lines, radius, Section, space, Text, TextLink, Toggle, tone, type, useAct } from "./ui";
import { PaneOpener, PaneStrip } from "./panel";
import { BriefFold } from "./Brief";
import { KeyedTaskLink } from "./KeyedTitle";
import { PullsTab } from "./PullsTab";
import { BuildView } from "./ListTab";
import { IntentTab } from "./IntentTab";
import { TaskDiff } from "./TaskDiff";
import { provenLines } from "../read/interview";
import { actSheet, homePane } from "./acts";

type View = "you" | "chief";

/** The plan and the steps are one Build pane, as the task's own tabs have them: its "task" stands for both. */
const asTab = (pane: TaskTabId): TaskTabId => (pane === "plan" ? "task" : pane);

/** One of the task's own panes, exactly as the task's thread shows it. */
function ItemPane({ entry, pane }: { entry: QueueItem; pane: TaskTabId }) {
  const props: ExperimentalThreadTabProps = {
    threadId: entry.thread.id,
    environment:
      entry.thread.environment?.id == null
        ? null
        : ({ id: entry.thread.environment.id, path: entry.thread.environment.path } as ExperimentalThreadTabProps["environment"]),
  };
  if (pane === "built") return <BuiltTab {...props} />;
  if (pane === "answer") return <AnswerTab {...props} />;
  if (pane === "pulls") return <PullsTab {...props} />;
  if (pane === "intent") return <IntentTab {...props} />;
  return <BuildView {...props} />;
}

/**
 * What an act's press acts on, one press away under its sheet: the done-when lines the report answers, met or not, and
 * the task's diff. The user decides from there, with no switch to the task's pane; null when the task has neither.
 */
function ActsOn({ threadId, task, kind }: { threadId: string; task: Task; kind: QueueItem["kind"] }) {
  const done = provenLines(task);
  const answers = task.built?.body.doneWhen ?? [];
  // The sheet that opens pull requests holds the diff itself.
  const diff = task.kind === "change" && kind !== "open";
  if (answers.length === 0 && !diff) return null;
  return (
    <Disclosure label={<Text role="label" ink={2}>What it acts on</Text>}>
      <div className={cn("flex flex-col", space.gap[4])}>
        {answers.length > 0 ? (
          <Section label="Done when">
            <Lines>
              {[...answers].sort((a, b) => Number(a.met) - Number(b.met)).map((answer) => (
                <Line
                  key={answer.line}
                  mark={<Icon name={answer.met ? "CircleCheck" : "CircleX"} aria-hidden="true" className={cn("size-3.5", answer.met ? tone.ok : tone.bad)} />}
                >
                  {done[answer.line - 1] ?? `Line ${answer.line}`}
                </Line>
              ))}
            </Lines>
          </Section>
        ) : null}
        {diff ? (
          <Section label="Diff">
            <TaskDiff threadId={threadId} />
          </Section>
        ) : null}
      </div>
    </Disclosure>
  );
}

/** One act on its sheet, what it acts on one press away, and a link to the task's pane it is taken in, for the rest of the task. */
function ActView({ threadId, task, kind, sheet, pane, onOpen }: { threadId: string; task: Task; kind: QueueItem["kind"]; sheet: ReactNode; pane: TaskTabId; onOpen: (pane: TaskTabId) => void }) {
  const blocks = useBlocks(threadId);
  return (
    // On a phone the sheet runs from edge to edge, as on the task's page, and what follows it stands on its ground.
    <div className={cn("flex h-full flex-col overflow-y-auto", space.gap[4], space.py[4], "max-md:pt-0", frame.phone)}>
      {/* The ask leads, as on every pane, its presses in view; what decides it and what the task is about follow, one press away. */}
      <div className={cn("h-[calc(100%-52px)] shrink-0", space.px[4], "max-md:px-0")}>
        <Blocks.Provider value={blocks}>{sheet}</Blocks.Provider>
      </div>
      <div className={cn("flex flex-col", space.gap[4], space.px[4])}>
        <ActsOn threadId={threadId} task={task} kind={kind} />
        <BriefFold task={task} />
        <div>
          <TextLink className={cn(type.label, ink[2])} onClick={() => onOpen(pane)}>
            Open the {TASK_PANES[pane]} tab
          </TextLink>
        </div>
      </div>
    </div>
  );
}

/** An item's place-independent name: its task and what waits there. */
function keyOf(entry: QueueItem): string {
  return `${entry.thread.id}:${entry.item.key}`;
}

const ASK_TEXT: Record<Ask, (count: number) => string> = {
  decide: (count) => `${count} to decide`,
  answer: (count) => `${count} to answer`,
  do: (count) => `${count} to do`,
};

/** How many items ask a decision, an answer, or an act, in the order they come; each opens its first. */
function Asks({ items, at, onOpen }: { items: QueueItem[]; at: Ask | null; onOpen: (entry: QueueItem) => void }) {
  const asks = ASKS.flatMap((ask) => {
    const of = items.filter((each) => askOf(each) === ask);
    const first = of[0];
    return first ? [{ ask, count: of.length, first }] : [];
  });
  if (asks.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap items-center", space.gapX[2], type.label, ink[2])}>
      {asks.map(({ ask, count, first }, index) => (
        <span key={ask} className={cn("flex items-center", space.gap[2])}>
          {index > 0 ? <span aria-hidden="true">·</span> : null}
          <TextLink aria-current={at === ask ? "true" : undefined} className={cn(at === ask && cn("no-underline", ink[1]))} onClick={() => onOpen(first)}>
            {ASK_TEXT[ask](count)}
          </TextLink>
        </span>
      ))}
    </div>
  );
}

/** How long the line that says what the user just decided stays in the pane. */
const DECIDED_SHOWN_MS = 4000;


/**
 * The decision the user took last since the pane first read the records, for a few seconds after it arrives, so they
 * see what they decided once the item left the queue. Records come newest first. A record is new by its id, not its
 * time: the record's clock is the laptop's, and the pane may run on a phone.
 */
function useJustDecided(records: readonly DecisionRecord[] | null): DecisionRecord | null {
  const newest = records === null ? null : lastDecisionOf(records);
  // The newest decision at the first read, which is not news: undefined until the records are read.
  const [known, setKnown] = useState<string | null | undefined>(undefined);
  if (records !== null && known === undefined) setKnown(newest?.id ?? null);
  const fresh = newest !== null && known !== undefined && newest.id !== known ? newest : null;
  const [gone, setGone] = useState<string | null>(null);
  const freshId = fresh?.id ?? null;
  useEffect(() => {
    if (freshId === null) return;
    const timer = setTimeout(() => setGone(freshId), DECIDED_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [freshId]);
  return fresh !== null && gone !== fresh.id ? fresh : null;
}

/** What the user just decided, in one line: "Approved: Online bakery booking". */
function DecidedLine({ record, className }: { record: DecisionRecord; className?: string }) {
  return (
    <span role="status" className={cn("block min-w-0 truncate", type.label, ink[1], className)}>
      {record.choice}: {record.task || "the task"}
    </span>
  );
}

function OnYou({ items, decided }: { items: QueueItem[]; decided: DecisionRecord | null }) {
  const [at, setAt] = useState<{ key: string; index: number } | null>(null);
  const keys = items.map(keyOf);
  const index = placeIn(keys, at);
  const entry = items[index];
  // The pane in view: the one the decision is taken in, until the user opens another of the task's.
  const [pane, setPane] = useState<TaskTabId | null>(null);
  const entryKey = entry ? keyOf(entry) : null;
  // Each item opens on the pane its decision is taken in, however the user came to it.
  const [seenEntry, setSeenEntry] = useState<string | null>(null);
  if (seenEntry !== entryKey) {
    setSeenEntry(entryKey);
    setPane(null);
  }
  if (entryKey !== null && (at?.key !== entryKey || at.index !== index)) setAt({ key: entryKey, index });
  // An empty queue forgets the place: what comes next opens on its first item.
  if (entryKey === null && at !== null) setAt(null);
  if (!entry) {
    return (
      <EmptyPane>
        {decided ? <DecidedLine record={decided} className={space.mb[1]} /> : null}
        Nothing waits on you. The chief brings each decision here when a task needs one.
      </EmptyPane>
    );
  }
  // An act is drawn on its sheet until the user opens one of the task's panes.
  const sheet = pane === null ? actSheet(entry) : null;
  const home = asTab(homePane(entry));
  const panes = [...new Set(panesOf(entry.task).map(asTab))];
  const shown = pane !== null && panes.includes(asTab(pane)) ? asTab(pane) : home;
  const step = (by: number) => {
    const place = (index + by + items.length) % items.length;
    const next = items[place];
    if (next) setAt({ key: keyOf(next), index: place });
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Two rows: where the user stands in the queue and how to step through it; then the task and why it is theirs. */}
      <div className={cn("flex shrink-0 flex-col", space.bar, space.gap[2], line.bottom)}>
        {/* On a phone the ask links take their own row under the place and the arrows, so none of them wraps alone. */}
        <div className={cn("flex flex-wrap items-center", space.gapX[2])}>
          <span className={cn("shrink-0 max-md:flex-1", type.label, type.mono, ink[1])}>
            {index + 1} of {items.length}
          </span>
          <span className="min-w-0 flex-1 max-md:order-last max-md:basis-full">
            {/* What the user just decided takes the ask counts' row for a few seconds, as tall as a link there, so nothing moves. */}
            {decided ? (
              <DecidedLine record={decided} className={control.fingerPad} />
            ) : (
              <Asks items={items} at={askOf(entry)} onOpen={(first) => setAt({ key: keyOf(first), index: items.indexOf(first) })} />
            )}
          </span>
          {items.length > 1 ? (
            <ButtonBar>
              <Button kind="quiet" iconOnly aria-label="Previous" onClick={() => step(-1)}>
                <Icon name="ChevronLeft" aria-hidden="true" className="size-3.5" />
              </Button>
              <Button kind="quiet" iconOnly aria-label="Next" onClick={() => step(1)}>
                <Icon name="ChevronRight" aria-hidden="true" className="size-3.5" />
              </Button>
            </ButtonBar>
          ) : null}
        </div>
        <div className={cn("flex flex-col", space.gap[1])}>
          {/* Many keys wrap between keys. The link to the task takes the room left on the keys' last line, and moves to a
              line of its own only when less than its least width is left: a long title cuts the link, never a key. The
              link stays as wide as its words. */}
          <span className={cn("flex min-w-0 flex-wrap items-baseline", space.gap[1], type.ask)}>
            <KeyedTaskLink threadId={entry.thread.id} title={entry.thread.displayTitle} keys={entry.task?.keys ?? []} tickets={entry.task?.tickets ?? []} grow />
          </span>
          {entry.brought ? <Text as="p" role="label" ink={2}>Chief: {entry.brought.why}</Text> : null}
        </div>
      </div>
      {sheet && entry.task ? (
        <div className="min-h-0 flex-1">
          <ActView key={keyOf(entry)} threadId={entry.thread.id} task={entry.task} kind={entry.kind} sheet={sheet} pane={home} onOpen={setPane} />
        </div>
      ) : (
        <>
          <PaneStrip panes={panes} shown={shown} marked={home} onOpen={setPane} />
          {/* The gallery reads which pane shows from this mark: the strip draws only for two panes or more. */}
          <div data-chief-pane={shown} className="min-h-0 flex-1">
            <PaneOpener.Provider value={setPane}>
              <ItemPane key={`${entry.thread.id}:${entry.item.key}:${shown}`} entry={entry} pane={shown} />
            </PaneOpener.Provider>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * One decision the chief took in the user's place, drawn by its field map
 * (sections.ts, CHIEF_RECORD): the task, the question and the choice; one
 * decision, Take it back; and one fold with what it rests on and why.
 */
function ChiefRecord({ record, tickets, precedent, onTakeBack }: {
  record: DecisionRecord;
  tickets: readonly Ticket[];
  precedent: DecisionRecord | undefined;
  onTakeBack: () => Promise<unknown>;
}) {
  const press = useAct();
  return (
    <li className={cn("flex flex-col last:border-b-0", space.gap[2], space.py[3], line.bottom)}>
      {record.threadId ? (
        <span className={cn("flex min-w-0 max-w-full items-baseline self-start", space.gap[1], type.label)}>
          <KeyedTaskLink threadId={record.threadId} title={record.task} keys={record.keys} tickets={tickets} />
        </span>
      ) : null}
      <p className={cn(type.body, ink[1], record.overruled && cn("line-through", ink[3]))}>
        {record.question} <span className="font-medium">→ {record.choice}</span>
      </p>
      {record.overruled ? (
        <Text as="p" role="label" ink={2}>You took it back.</Text>
      ) : (
        <div>
          <Button pending={press.pending} disabled={press.pending} onClick={() => press.run(onTakeBack)}>
            Take it back
          </Button>
        </div>
      )}
      <Failed reason={press.error} />
      {precedent || record.reason ? (
        <Disclosure label={<span className={cn(type.label, ink[2])}>Why</span>}>
          <div className={cn("flex flex-col", space.gap[1], type.label, ink[2])}>
            {precedent ? <p>From your decision: {precedent.question} → {precedent.choice}</p> : null}
            {record.reason ? <p>{record.reason}</p> : null}
          </div>
        </Disclosure>
      ) : null}
    </li>
  );
}

function DecidedForYou({ live, read }: { live: ReadonlySet<string>; read: RecordsRead }) {
  const rpc = useRpc<typeof rpcContract>();
  const { tasks } = useAllTasks();
  const { records, failed, retry } = read;
  if (records === null) {
    return failed ? <ReadFailed what="The decisions" why={failed} onRetry={retry} className={space.m[4]} /> : null;
  }
  // A decision on a task that finished or was archived leaves the list: the Decisions page keeps it.
  const chiefs = decidedForYou(records, live);
  if (chiefs.length === 0) {
    return (
      <EmptyPane>
        The chief has decided nothing in your place. With Automatic Off, it answers only a question a revert undoes,
        from a decision you took before.
      </EmptyPane>
    );
  }
  return (
    <div className={cn("min-h-0 flex-1 overflow-y-auto", space.bar)}>
      <ul className="flex flex-col">
        {chiefs.map((record) => (
          <ChiefRecord
            key={record.id}
            record={record}
            tickets={record.threadId ? (tasks?.[record.threadId]?.tickets ?? []) : []}
            precedent={records.find((each) => each.id === record.precedent)}
            onTakeBack={() => rpc.call("chief_overrule", { recordId: record.id })}
          />
        ))}
      </ul>
    </div>
  );
}

/** The chief's decisions on tasks still open, newest first as the records come. */
export function decidedForYou(records: readonly DecisionRecord[], live: ReadonlySet<string>): DecisionRecord[] {
  // A plan's choices and a report's departures go with the plan or the report: Take it back reopens the whole.
  return records.filter(
    (record) => record.by === "chief" && record.threadId !== null && live.has(record.threadId) && record.kind !== "plan-choice" && record.kind !== "drift",
  );
}


export function ChiefTab(_props: ExperimentalThreadTabProps) {
  const chief = useChief();
  const { rows, failed, retry } = useTaskRows();
  const { ranks } = useRanks();
  const recordsRead = useRecords();
  const { records } = recordsRead;
  const [view, setView] = useState<View>("you");
  const justDecided = useJustDecided(records);
  if (chief === null) return null;
  if (rows === null) {
    return failed ? <ReadFailed what="The tasks" why={failed} onRetry={retry} className={space.m[4]} /> : <Text as="p" role="label" ink={3} className={cn(space.px[4], space.py[2])}>Reading the tasks…</Text>;
  }
  const items = queueOf(rows, chief, ranks);
  // A task still open is a row of the sidebar: one finished or archived is not.
  const live = new Set(rows.filter((row) => row.task && row.move.group !== "resting").map((row) => row.thread.id));
  // No count while the records are unread: an unknown number is not 0.
  const decided = records === null ? null : decidedForYou(records, live).filter((record) => !record.overruled).length;
  const views: { id: View; label: string; count: number | null }[] = [
    { id: "you", label: "On you", count: items.length },
    { id: "chief", label: "Decided for you", count: decided },
  ];
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div role="radiogroup" aria-label="View" className={cn("flex shrink-0", space.bar, space.gap[2], line.bottom)}>
        {views.map((each) => (
          <Toggle key={each.id} chosen={view === each.id} onClick={() => setView(each.id)}>
            {each.id === "you" && (each.count ?? 0) > 0 ? <span className={cn("size-1.5", radius.dot, fill.you)} /> : null}
            {each.label}
            {each.count === null ? null : <span className={cn(type.mono, ink[3])}>{each.count}</span>}
          </Toggle>
        ))}
      </div>
      {view === "you" ? <OnYou items={items} decided={justDecided} /> : <DecidedForYou live={live} read={recordsRead} />}
    </div>
  );
}

export function useChiefTabVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  return useChief()?.threadId === threadId;
}
