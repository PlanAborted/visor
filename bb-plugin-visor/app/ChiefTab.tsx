// The chief's side pane: what waits on the user across every task, one sheet at a time, from edge to edge. All that is
// not the ask or its press scrolls with it: where it stands among the others, and the way to what the chief decided in
// the user's place, which they can take back. Once decided, a sheet stays until the user goes on, as on a task's page.
import { useEffect, useState, type ReactNode } from "react";
import { useBbNavigate, useRpc, type ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { TAKEN_BACK, type DecisionRecord, type Task, type Ticket } from "../model";
import type { AskKind } from "../read/asks";
import { awaitsAgreement, provenLines } from "../read/interview";
import { threadStateOf } from "../read/move";
import { pageAsks, pagePath, TASK_PAGE_PATH } from "../read/page";
import { ACTS, placeIn } from "../read/queue";
import { titleKeysOf } from "../read/tickets";
import { tabOfPane } from "../read/workflow";
import { homePane } from "./acts";
import { AskedSheet, NextPlace, useAsked } from "./AskedSheet";
import { briefPart } from "./Brief";
import { useBlocks, useChief, useQueue, useTaskRows, type QueueItem } from "./chief";
import { useAllTasks, useRecords, useTask, type RecordsRead } from "./data";
import { EmptyPane, ReadFailed } from "./frame";
import { KeyedTaskLink } from "./KeyedTitle";
import { StageOpener } from "./panel";
import { useMarkSeen } from "./seen";
import { StageSheet } from "./StageSheet";
import { useDiffPart } from "./TaskDiff";
import { openOnStage } from "./TaskPage";
import { BackRow, Blocks, Button, ClaimRow, Claims, Failed, Fold, GoRow, Hung, ink, line, NextPress, Pager, SheetAround, SheetRoom, space, Text, type, useAct, type Around, type FoldPart } from "./ui";

/** An item's place-independent name: its task and what waits there. */
const keyOf = (entry: QueueItem): string => `${entry.thread.id}:${entry.item.key}`;
const nameOf = (entry: QueueItem): string => titleKeysOf(entry.thread.displayTitle, entry.task?.keys ?? []).rest;

/** The acts whose own sheet does not hold the task's diff. */
const NO_DIFF: ReadonlySet<AskKind | null> = new Set<AskKind | null>(["go", "post", "send"]);

/** What the user asked for, met or not, behind an act that follows the report; null before one. */
function linesPart(task: Task): FoldPart | null {
  const lines = provenLines(task);
  const answers = task.built?.body.doneWhen ?? [];
  if (answers.length === 0) return null;
  return {
    title: "What you asked for",
    holds: `${answers.filter((each) => each.met).length} of ${answers.length} met`,
    body: <Claims>{answers.map((each) => <ClaimRow key={each.line} state={each.met ? "seen" : "unmet"} claim={lines[each.line - 1] ?? `Line ${each.line}`} proof={each.proof} />)}</Claims>,
  };
}

/** What stands around an item's sheet, with the task's diff first among its parts. */
function WithDiff({ threadId, around, children }: { threadId: string; around: Around; children: ReactNode }) {
  const diff = useDiffPart(threadId);
  return <SheetAround.Provider value={{ ...around, behind: [diff, ...(around.behind ?? [])] }}>{children}</SheetAround.Provider>;
}

/** One item on its sheet. `live`: it still waits. `onGone` once it does not, and the user did not decide it here. */
function ItemSheet({ entry, live, around, next, onGone }: { entry: QueueItem; live: boolean; around: Around; next: ReactNode; onGone: () => void }) {
  const { thread, item, kind } = entry;
  const navigate = useBbNavigate();
  const read = useTask(thread.id);
  const blocks = useBlocks(thread.id);
  const task = (live ? entry.task : read) ?? entry.task!;
  const asked = useAsked(task, live ? kind : null, 0, kind === "go" && item.kind === "question" ? item.id : undefined);
  const waits = live && entry.task ? pageAsks(entry.task, threadStateOf(thread, false)) : [];
  useMarkSeen(thread.id, waits.filter((ask) => ask.opens === tabOfPane(homePane(entry))).map((ask) => ask.key), waits.map((ask) => ask.key));
  const gone = !live && asked === null;
  useEffect(() => {
    if (gone) onGone();
  });
  if (gone) return null;
  const sheet = asked ? <AskedSheet threadId={thread.id} task={task} {...asked} /> : <StageSheet threadId={thread.id} task={task} stage={tabOfPane(homePane(entry))} moves={0} />;
  // The intent written back holds the brief itself, and so does a sheet of the Intent that asks nothing.
  const holdsBrief = kind === "answer" ? awaitsAgreement(task.interview) : kind === null && tabOfPane(homePane(entry)) === "intent";
  const brief = holdsBrief ? null : briefPart(task);
  const whole: Around = { ...around, behind: [kind !== null && ACTS.has(kind) ? linesPart(task) : null, brief] };
  return (
    <StageOpener.Provider value={(stage) => { openOnStage(thread.id, stage); navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(thread.id) }); }}>
    <Blocks.Provider value={blocks}>
      <NextPlace.Provider value={next}>
        {task.kind === "change" && NO_DIFF.has(kind) ? <WithDiff threadId={thread.id} around={whole}>{sheet}</WithDiff> : <SheetAround.Provider value={whole}>{sheet}</SheetAround.Provider>}
      </NextPlace.Provider>
    </Blocks.Provider>
    </StageOpener.Provider>
  );
}

function OnYou({ items: all, after }: { items: QueueItem[]; after: ReactNode }) {
  const navigate = useBbNavigate();
  const [at, setAt] = useState<{ key: string; index: number } | null>(null);
  // The item last shown while it waited: decided, it stays in view until the user goes on.
  const [held, setHeld] = useState<QueueItem | null>(null);
  const decided = held !== null && !all.some((each) => keyOf(each) === keyOf(held));
  // Once an ask is decided its task goes on: a move that only sends Claude on is not what waits next.
  const items = decided ? all.filter((each) => each.kind !== null || each.thread.id !== held.thread.id) : all;
  const keys = items.map(keyOf);
  const index = placeIn(keys, at);
  const here = at === null ? undefined : items[keys.indexOf(at.key)];
  // An answer to the interview brings its next question in its place, as on the task's page.
  const follows = !here && held?.kind === "answer" ? items.find((each) => each.thread.id === held.thread.id && each.kind === "answer") : undefined;
  const live = here ?? follows ?? (held ? undefined : items[index]);
  const entry = live ?? held;
  if (live && (at?.key !== keyOf(live) || at.index !== keys.indexOf(keyOf(live)))) setAt({ key: keyOf(live), index: keys.indexOf(keyOf(live)) });
  if (live && held !== live) setHeld(live);
  if (!entry) {
    // An empty queue forgets the place: what comes next opens on its first item.
    if (at !== null) setAt(null);
    return (
      <SheetRoom>
        <EmptyPane>Nothing waits on you. The chief brings each decision here when a task needs one.</EmptyPane>
        <div className={space.px[4]}><Hung>{after}</Hung></div>
      </SheetRoom>
    );
  }
  const go = (to: QueueItem | undefined) => {
    setAt(to ? { key: keyOf(to), index: items.indexOf(to) } : null);
    setHeld(to ?? null);
  };
  // Once the item in view left the queue, the one that took its place is the next.
  const step = (by: 1 | -1) => go(items[(index + (live || by < 0 ? by : 0) + items.length) % items.length]);
  const next = items[index];
  const around: Around = {
    over: (
      <Pager
        place={live ? `${index + 1} of ${items.length}` : `${items.length} left`}
        name={nameOf(entry)}
        onName={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(entry.thread.id) })}
        onStep={items.length > (live ? 1 : 0) ? step : null}
        why={live && entry.brought ? (entry.brought.why === TAKEN_BACK ? `${TAKEN_BACK}.` : `Chief: ${entry.brought.why}`) : null}
      />
    ),
    after,
  };
  return (
    <SheetRoom>
      <ItemSheet
        key={keyOf(entry)}
        entry={entry}
        live={live !== undefined}
        around={around}
        next={<NextPress name={next ? nameOf(next) : null} onClick={() => go(next)} />}
        onGone={() => setHeld(null)}
      />
    </SheetRoom>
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
        <Fold title="Why">
          <div className={cn("flex flex-col", space.gap[1], type.label, ink[2])}>
            {precedent ? <p>From your decision: {precedent.question} → {precedent.choice}</p> : null}
            {record.reason ? <p>{record.reason}</p> : null}
          </div>
        </Fold>
      ) : null}
    </li>
  );
}

/** What the chief decided in the user's place, on a page of its own. */
function DecidedForYou({ live, read, onBack }: { live: ReadonlySet<string>; read: RecordsRead; onBack: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const { tasks } = useAllTasks();
  const { records, failed, retry } = read;
  // A decision on a task that finished or was archived leaves the list: the Decisions page keeps it.
  const chiefs = records === null ? [] : decidedForYou(records, live);
  return (
    <SheetRoom>
      <div data-chief-decided className={cn("flex h-full flex-col overflow-y-auto", space.px[4], space.py[2])}>
        <BackRow onClick={onBack}>What waits on you</BackRow>
        {records === null ? (
          failed ? <ReadFailed what="The decisions" why={failed} onRetry={retry} /> : null
        ) : chiefs.length === 0 ? (
          <EmptyPane>
            The chief has decided nothing in your place. With Automatic Off, it answers only a question a revert undoes,
            from a decision you took before.
          </EmptyPane>
        ) : (
          <Hung><ul className="flex flex-col">
            {chiefs.map((record) => (
              <ChiefRecord
                key={record.id}
                record={record}
                tickets={record.threadId ? (tasks?.[record.threadId]?.tickets ?? []) : []}
                precedent={records.find((each) => each.id === record.precedent)}
                onTakeBack={() => rpc.call("chief_overrule", { recordId: record.id })}
              />
            ))}
          </ul></Hung>
        )}
      </div>
    </SheetRoom>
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
  const items = useQueue();
  const recordsRead = useRecords();
  const [decidedShown, setDecidedShown] = useState(false);
  if (chief === null) return null;
  if (rows === null || items === null) {
    return failed ? <ReadFailed what="The tasks" why={failed} onRetry={retry} className={space.m[4]} /> : <Text as="p" role="label" ink={3} className={cn(space.px[4], space.py[2])}>Reading the tasks…</Text>;
  }
  // A task still open is a row of the sidebar: one finished or archived is not.
  const live = new Set(rows.filter((row) => row.task && row.move.group !== "resting").map((row) => row.thread.id));
  if (decidedShown) return <DecidedForYou live={live} read={recordsRead} onBack={() => setDecidedShown(false)} />;
  const { records } = recordsRead;
  const decided = decidedForYou(records ?? [], live).filter((record) => !record.overruled).length;
  // An unread record is said, never read as nothing decided.
  const says = decided > 0 ? `The chief decided ${decided} for you` : records === null && recordsRead.failed ? "What the chief decided for you" : null;
  return <OnYou items={items} after={says ? <GoRow title={says} holds={decided > 0 ? null : "Not read"} onClick={() => setDecidedShown(true)} /> : null} />;
}

export function useChiefTabVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  return useChief()?.threadId === threadId;
}
