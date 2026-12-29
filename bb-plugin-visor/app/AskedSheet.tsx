// An ask on the task's page and on the chief's, before the press and after it. Once the user pressed, its sheet stays in place, quiet: what
// they decided, when Claude took it up, the press that takes it back, and the next thing that waits on them. It leaves
// when they go on, or when Claude asks again in the same stage.
import { createContext, Fragment, useContext, useState, type ReactNode } from "react";
import { useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import type { DecisionRecord, Task } from "../model";
import type { AskKind } from "../read/asks";
import { askedItem, didOf, Pressed, readAt, recordOfPress, takesBack, wordAhead, type Did } from "../read/did";
import { isBeside } from "../read/beside";
import { pageAsks } from "../read/page";
import { clockOf } from "../read/time";
import { askSheet } from "./asks";
import { useWaits } from "./chief";
import { nameOf, useOpenEntry } from "./entries";
import { useNow, useRecords, useTaskClosed, useThreadState } from "./data";
import { StageOpener } from "./panel";
import { Button, DecidedSheet, DidBar, NextPress, useAct, WordAhead, type Decided, type MarkName } from "./ui";

const OVERVIEW = "overview";
const MARKS: Record<Pressed, MarkName> = { [Pressed.yes]: "ok", [Pressed.back]: "work", [Pressed.no]: "past" };

/** An ask as the page last showed it live. */
export interface Asked {
  kind: AskKind;
  /** One of several commands that wait, where the page asks each on its own. */
  decision?: string;
  /** What it asked, by the decision record's key. */
  item: string;
  task: Task;
  /** How many times the user had moved on the page by then: once they move again, it is no longer in front of them. */
  moves: number;
}

/** How an ask stands on its sheet: it waits, the user decided it, or they took it back and Claude has not stopped yet. */
type Stands = "waits" | "taken back" | Did;

/**
 * The ask the stage shows, `kind` being the one that waits now or null: that one, else the last one it showed, while the
 * user stays on it and they decided it or took it back. `backs` counts the presses taken back.
 */
export function useAsked(task: Task, kind: AskKind | null, moves: number, decision?: string): { asked: Asked; stands: Stands; backs: number; onBack: () => void } | null {
  const [held, setHeld] = useState<Asked | null>(null);
  const [backs, setBacks] = useState(0);
  const [taken, setTaken] = useState(false);
  const item = kind && askedItem(task, kind, decision);
  if (kind && item && (held?.task !== task || held.item !== item || held.moves !== moves)) {
    setHeld({ kind, item, task, moves, decision });
    setTaken(false);
  }
  const onBack = () => {
    setTaken(true);
    setBacks((many) => many + 1);
  };
  if (kind) return { asked: { kind, item: item ?? "", task, moves, decision }, stands: "waits", backs, onBack };
  if (held?.moves !== moves) return null;
  const did = didOf(task, held.item);
  if (did) return { asked: held, stands: did, backs, onBack };
  return taken && askedItem(task, held.kind, held.decision) === held.item ? { asked: held, stands: "taken back", backs, onBack } : null;
}

/** The way on from a decided ask, where the page steps through what waits itself: the chief's page. */
export const NextPlace = createContext<ReactNode>(null);

function useNext(threadId: string, task: Task): ReactNode {
  const place = useContext(NextPlace);
  const waits = useWaits();
  const goTo = useOpenEntry();
  const thread = useThreadState(threadId);
  const open = useContext(StageOpener);
  const navigate = useBbNavigate();
  if (place !== null) return place;
  if (waits === null) return null;
  const [here] = pageAsks(task, thread);
  if (here && open) return <NextPress name="More on this task" onClick={() => open(here.opens)} />;
  const next = waits.find((each) => isBeside(each) || each.thread.id !== threadId);
  return next
    ? <NextPress name={nameOf(next)} onClick={() => goTo(next)} />
    : <NextPress name={null} onClick={() => navigate.toPluginPanel(OVERVIEW)} />;
}

/** When the press was made. Until its record is read, that is when the page first showed it decided: the time then stands there at once. */
function useAt(record: DecisionRecord | null): number {
  const [noticed] = useState(() => Date.now());
  return record?.at ?? noticed;
}

const DidLine = ({ verb, record }: { verb: string; record: DecisionRecord | null }) => <>{verb} at {clockOf(useAt(record))}</>;

function Foot({ threadId, task, item, did, record, onBack }: { threadId: string; task: Task; item: string; did: Did; record: DecisionRecord | null; onBack: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  const closed = useTaskClosed(threadId);
  const at = useAt(record);
  const { now } = useNow(threadId, !closed);
  const read = record ? readAt(now, record.at) : null;
  const next = useNext(threadId, task);
  // The press that takes it back leaves once Claude goes on: its room stays, so the way on beside it does not move.
  const takes = !closed && takesBack(task, item, did);
  const [took, setTook] = useState(takes);
  if (takes && !took) setTook(true);
  const follows = task.hold && did.how !== Pressed.no ? "Claude takes it up once you resume the task." : did.follows;
  return (
    <DidBar
      mark={MARKS[did.how]}
      said={`${did.verb} at ${clockOf(at)}. ${follows}`}
      heard={read ? `Claude read it at ${clockOf(read.at)}${read.works ? ", and works on it now" : ""}.` : null}
      error={press.error}
      back={
        took ? (
          <Button kind="quiet" className={takes ? undefined : "invisible"} pending={press.pending} disabled={!takes || press.pending || record === null} onClick={() => record && press.run(() => rpc.call("decision_take_back", { recordId: record.id }).then(onBack))}>
            Take it back
          </Button>
        ) : null
      }
      next={next}
    />
  );
}

/** The foot of an ask the user took back while Claude still works: it waits on them again once Claude stops. */
function BackFoot({ threadId, task }: { threadId: string; task: Task }) {
  return <DidBar mark="you" said="You took it back. It opens here again once Claude stops." next={useNext(threadId, task)} />;
}

/** The kinds whose sheet holds its presses once one was taken: taken back, it is drawn anew. */
const HOLDS_PRESS: ReadonlySet<AskKind> = new Set<AskKind>(["react", "answer", "agree"]);

export function AskedSheet({ threadId, task, asked, stands, backs, onBack }: { threadId: string; task: Task } & NonNullable<ReturnType<typeof useAsked>>) {
  const { records } = useRecords();
  const record = recordOfPress(records ?? [], threadId, asked.item);
  const decided = (): Decided | null => {
    if (stands === "waits") return null;
    if (stands === "taken back") return { line: "Taken back", answer: null, words: null, bar: <BackFoot threadId={threadId} task={task} /> };
    return {
      line: <DidLine verb={stands.verb} record={record} />,
      answer: stands.answer,
      words: stands.words,
      pick: stands.pick,
      bar: <Foot threadId={threadId} task={task} item={asked.item} did={stands} record={record} onBack={onBack} />,
    };
  };
  return (
    <DecidedSheet.Provider value={decided()}>
      <WordAhead.Provider value={wordAhead(asked.kind)}>
        <Fragment key={HOLDS_PRESS.has(asked.kind) ? backs : 0}>{askSheet(asked.kind, threadId, asked.task, asked.decision)}</Fragment>
      </WordAhead.Provider>
    </DecidedSheet.Provider>
  );
}
