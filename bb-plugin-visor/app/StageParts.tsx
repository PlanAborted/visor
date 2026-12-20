// What the pane of a task's stage draws besides its own artifact: the question or Go that waits and the move's one
// act, on the pane that holds the task's stage now (homeOf): the intent, then the plan, then the steps. Close sits at the foot of
// the task's list (ListTab.tsx), with Defer beside it until the task is deferred.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Task } from "../model";
import { hasLanded, homeOf, isDeferredHold, type TaskTabId } from "../read/move";
import { stageShownOf } from "../read/stage";
import { useTaskClosed } from "./data";
import { Failed, ink, line, space, TextLink, type, useAct } from "./ui";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import type { Ask } from "./Pane";
import { useShownMove } from "./chief";
import { DecisionBody, MoveAction } from "./TaskMove";
import { CloseNotice, useClose } from "./TaskClose";
import { SendCard } from "./Messages";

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
    ? [{ key: decision.id, question: decision.question, plain: decision.plain, children: <DecisionBody key={decision.id} threadId={threadId} decision={decision} grounding={task.grounding} more={shown.more} /> }]
    : [];
  // A drafted message waits on the pane of the task's stage, with the message itself over its press.
  const sending = !closed && task.outgoing?.status === "waiting" && homeOf(task) === pane;
  const final = sending
    ? { question: "Send this message?", action: <SendCard threadId={threadId} artifact={task.outgoing!} /> }
    : shown.act
      ? { question: move.text, action: <MoveAction threadId={threadId} task={task} move={move} pane={pane} /> }
      : null;
  return { asks, final, attention: shown.attention || sending };
}

/** The quiet line drawn in place of what a closed task refuses: bb sends nothing to an archived thread. */
export function ClosedLine({ className }: { className?: string }) {
  return <p className={cn(type.label, ink[2], className)}>This task is closed. Unarchive the thread to open it again.</p>;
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
