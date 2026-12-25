// What waits on the user, one sheet at a time: the chief's page steps through all of it, and the Overview shows the
// first. Once decided, a sheet stays until the user goes on, as on a task's page.
import { useEffect, useState, type ReactNode } from "react";
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import { TAKEN_BACK, type Task } from "../model";
import type { AskKind } from "../read/asks";
import { awaitsAgreement, provenLines } from "../read/interview";
import { threadStateOf } from "../read/move";
import { pageAsks, pagePath, TASK_PAGE_PATH } from "../read/page";
import { ACTS, placeIn } from "../read/queue";
import { titleKeysOf } from "../read/tickets";
import { clockOf } from "../read/time";
import { tabOfPane } from "../read/workflow";
import { homePane } from "./acts";
import { AskedSheet, NextPlace, useAsked } from "./AskedSheet";
import { briefPart } from "./Brief";
import { useBlocks, useFirstBecause, type QueueItem } from "./chief";
import { useBlind, useParts, useTask } from "./data";
import { StageOpener } from "./panel";
import { useMarkSeen } from "./seen";
import { useShowOnHome } from "./shown";
import { StageSheet } from "./StageSheet";
import { useDiffPart } from "./TaskDiff";
import { openOnStage } from "./TaskPage";
import { Blocks, ClaimRow, Claims, FirstBecause, NextPress, Pager, SheetAround, SheetLink, type Around, type FoldPart } from "./ui";

/** An item's place-independent name: its task and what waits there. */
const keyOf = (entry: QueueItem): string => `${entry.thread.id}:${entry.item.key}`;
export const nameOf = (entry: QueueItem): string => titleKeysOf(entry.thread.displayTitle, entry.task?.keys ?? []).rest;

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
  const parts = useParts(thread.id, task);
  // A move that is no ask, such as a workspace that failed, stands on the stage that marks it.
  const stage = (kind === null ? parts.find((part) => part.mark === "you" || part.mark === "stop")?.opens : undefined) ?? tabOfPane(homePane(entry));
  const asked = useAsked(task, live ? kind : null, 0, kind === "go" && item.kind === "question" ? item.id : undefined);
  const waits = live && entry.task ? pageAsks(entry.task, threadStateOf(thread, false)) : [];
  useMarkSeen(thread.id, waits.filter((ask) => ask.opens === stage).map((ask) => ask.key), waits.map((ask) => ask.key));
  const gone = !live && asked === null;
  useEffect(() => {
    if (gone) onGone();
  });
  if (gone) return null;
  const sheet = asked ? <AskedSheet threadId={thread.id} task={task} {...asked} /> : <StageSheet threadId={thread.id} task={task} stage={stage} moves={0} />;
  // The intent written back holds the brief itself, and so does a sheet of the Intent that asks nothing.
  const holdsBrief = kind === "answer" ? awaitsAgreement(task.interview) : kind === null && stage === "intent";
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

/** The first line of a page that steps through all that waits: the place, the task, and the ways to step. */
function PagerOf({ entry, live, place, onStep }: { entry: QueueItem; live: boolean; place: string; onStep: ((by: 1 | -1) => void) | null }) {
  const navigate = useBbNavigate();
  const { since } = useBlind();
  const brought = entry.brought?.why === TAKEN_BACK ? `${TAKEN_BACK}.` : `Chief: ${entry.brought?.why}`;
  return (
    <Pager
      place={place}
      name={nameOf(entry)}
      onName={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(entry.thread.id) })}
      onStep={onStep}
      stale={since === null ? null : `Not read since ${clockOf(since)}: visor gets no answer from bb.`}
      why={live && entry.brought ? brought : null}
    />
  );
}

/**
 * `steps`: the user steps through all that waits, as on the chief's page. Without it the first stands alone, under its
 * task's name, and `onLeave` is called once they go on from what they decided. `empty` stands where nothing waits.
 */
export function WaitsOnYou({ items: all, steps = false, over = null, after = null, empty, onLeave }: {
  items: QueueItem[];
  steps?: boolean;
  /** What stands over the sheet's first line, and after its last part: both scroll with it. */
  over?: ReactNode;
  after?: ReactNode;
  empty: ReactNode;
  onLeave?: () => void;
}) {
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
  const because = useFirstBecause(live?.thread.id ?? "");
  useShowOnHome(steps ? null : (entry?.thread.id ?? null));
  if (live && (at?.key !== keyOf(live) || at.index !== keys.indexOf(keyOf(live)))) setAt({ key: keyOf(live), index: keys.indexOf(keyOf(live)) });
  if (live && held !== live) setHeld(live);
  if (!entry) {
    // An empty queue forgets the place: what comes next opens on its first item.
    if (at !== null) setAt(null);
    return empty;
  }
  const go = (to: QueueItem | undefined) => {
    setAt(to ? { key: keyOf(to), index: items.indexOf(to) } : null);
    setHeld(to ?? null);
  };
  // Once the item in view left the queue, the one that took its place is the next.
  const step = (by: 1 | -1) => go(items[(index + (live || by < 0 ? by : 0) + items.length) % items.length]);
  // With no way to step, what comes next is the first that waits.
  const next = items[steps ? index : 0];
  const leave = (to: QueueItem | undefined) => {
    go(to);
    onLeave?.();
  };
  const around: Around = {
    lead: steps ? null : <SheetLink onClick={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(entry.thread.id) })}>{nameOf(entry)}</SheetLink>,
    over: steps ? <PagerOf entry={entry} live={live !== undefined} place={live ? `${index + 1} of ${items.length}` : `${items.length} left`} onStep={items.length > (live ? 1 : 0) ? step : null} /> : over,
    after,
  };
  return (
    <FirstBecause.Provider value={steps ? null : because}>
      <ItemSheet
        key={keyOf(entry)}
        entry={entry}
        live={live !== undefined}
        around={around}
        next={<NextPress name={next ? nameOf(next) : null} onClick={() => leave(next)} />}
        onGone={() => leave(undefined)}
      />
    </FirstBecause.Provider>
  );
}
