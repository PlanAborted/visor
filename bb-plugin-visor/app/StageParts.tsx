// What the pane of a task's stage draws besides its own artifact: the question or Go that waits and the move's one
// act, on the pane that holds the task's stage now (homeOf): the intent, then the plan, then the steps. A drafted
// message is sent from the task's list (ListTab.tsx), never here. Close sits at the foot of
// the task's list (ListTab.tsx), with Defer beside it until the task is deferred.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Task } from "../model";
import { HeldBy, heldLine } from "../read/held";
import { hasLanded, homeOf, isDeferredHold, type TaskTabId } from "../read/move";
import { stageShownOf } from "../read/stage";
import { useTaskClosed } from "./data";
import { ClosedLine } from "./frame";
import { Failed, ink, line, space, Text, TextLink, type, useAct } from "./ui";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { askSheet } from "./asks";
import type { Ask } from "./Pane";
import { useShownMove } from "./chief";
import { useOpenPane } from "./panel";
import { DecisionBody, MoveAction } from "./TaskMove";
import { CloseNotice, useClose } from "./TaskClose";

export interface StageParts {
  /** The first question or Go that waits, one at a time. */
  asks: Ask[];
  /** The move's one act, when it is taken on this pane. */
  final: { question: string; action: ReactNode } | null;
  /** Whether this pane asks something of the user. */
  attention: boolean;
}

const NONE: StageParts = { asks: [], final: null, attention: false };

/** The stage's parts on a pane, as stageShownOf decides them; empty on a pane that is not the stage's. */
export function useStageParts(threadId: string, task: Task | null | undefined, pane: TaskTabId, drawsOwnAsk = false): StageParts {
  const move = useShownMove(threadId, task);
  const closed = useTaskClosed(threadId);
  if (!task) return NONE;
  const shown = stageShownOf(task, move, pane, drawsOwnAsk, closed);
  const { decision } = shown;
  const asks: Ask[] = decision
    ? [{ key: decision.id, question: decision.question, plain: decision.plain, sheet: askSheet(decision.command === null ? "question" : "go", threadId, task), children: <DecisionBody key={decision.id} threadId={threadId} decision={decision} grounding={task.grounding} more={shown.more} /> }]
    : [];
  const final = shown.act ? { question: move.text, action: <MoveAction threadId={threadId} task={task} move={move} pane={pane} /> } : null;
  return { asks, final, attention: shown.attention };
}

/** On a report, an answer or drafts a question holds (read/held.ts), in place of their decision: what they wait on, and the way to the question. */
export function HeldNote({ task, by }: { task: Task; by: HeldBy }) {
  const open = useOpenPane();
  return (
    <div data-held={by} className={cn("flex flex-col items-start", space.gap[2])}>
      <Text as="p">{heldLine(task, by)}</Text>
      {by === HeldBy.question ? <TextLink onClick={() => open(homeOf(task))}>See the question</TextLink> : null}
    </div>
  );
}

/** Close at the foot of the task's list, or the line that says the task is closed. */
export function StageClose({ threadId, task }: { threadId: string; task: Task | null | undefined }) {
  const close = useClose(threadId);
  const rpc = useRpc<typeof rpcContract>();
  const defer = useAct();
  const closed = useTaskClosed(threadId);
  if (!task) return null;
  if (closed) return <ClosedLine className={cn(space.pt[3], line.top)} />;
  return (
    <footer className={cn("flex flex-col", space.gap[2], space.pt[3], line.top)}>
      {/* Closing is never the pane's point: a quiet link at its foot, its warning and second press as before. */}
      <div className={cn("flex flex-wrap", space.gap[4])}>
        <TextLink disabled={close.busy} onClick={close.press} className={cn("disabled:opacity-50", type.label, ink[2])}>
          {close.label}
        </TextLink>
        {!task || isDeferredHold(task.hold) || hasLanded(task) ? null : (
          <TextLink disabled={defer.pending} onClick={() => defer.run(() => rpc.call("task_defer", { threadId }))} className={cn("disabled:opacity-50", type.label, ink[2])}>
            {defer.pending ? "Deferring…" : "Defer the task"}
          </TextLink>
        )}
      </div>
      <CloseNotice left={close.left} error={close.error} />
      <Failed reason={defer.error} />
    </footer>
  );
}
