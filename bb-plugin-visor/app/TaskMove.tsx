// A task's move on the pane of its stage: whose it is, and the one act a move of the user's takes.
import { useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { Task } from "../model";
import { HELD, hasLanded, progressOf, TASK_PANES, timedText, type Move, type TaskTabId } from "../read/move";
import { useMinute, useSay } from "./data";
import { ago } from "./frame";
import { Button, Failed, fill, ink, radius, space, Text, tone, type, useAct } from "./ui";
import { useOpenPane } from "./panel";

function MoveGlyph({ move }: { move: Pick<Move, "group"> }) {
  if (move.group === "needs-you") {
    return (
      <span className="inline-flex size-4 shrink-0 items-center justify-center" aria-label="On you">
        <span className={cn("size-2", radius.dot, fill.you)} />
      </span>
    );
  }
  if (move.group === "working") {
    return <Icon name="Spinner" aria-label="Working" className={cn("size-4 shrink-0 animate-spin", ink[2])} />;
  }
  if (move.group === "waiting") {
    return <Icon name="Clock" aria-label="Waiting" className={cn("size-4 shrink-0", tone.warn)} />;
  }
  return <Icon name="CircleCheck" aria-label="Resting" className={cn("size-4 shrink-0", ink[3])} />;
}

/** Who paused a task and when, and the chief's reason. */
export const pausedSaid = (hold: NonNullable<Task["hold"]>): { by: string; why: string | null } =>
  hold.by === "chief" ? { by: `The chief ${hold.how} it ${ago(hold.at)} ago.`, why: hold.why } : { by: `You ${hold.how} it ${ago(hold.at)} ago.`, why: null };

/** The one act a move of the user's takes: a press that tells the thread, or the pane it is taken in. `bare`: what holds the task is said beside it. */
export function MoveAction({ threadId, task, move, pane, bare = false }: { threadId: string; task: Task; move: Move; pane: TaskTabId; bare?: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const say = useSay(threadId);
  const openPane = useOpenPane();
  const press = useAct();
  // The act is taken once on its move; the button comes back when the move changes. A failure says why, and the press comes back.
  const sent = press.pendingOn(move.text) || press.doneOn(move.text);
  const failed = <Failed reason={press.error} />;
  const once = { key: move.text, keep: true };
  const [seenMove, setSeenMove] = useState(move.text);
  if (seenMove !== move.text) {
    setSeenMove(move.text);
    press.reset();
  }
  const { next } = progressOf(task.steps, hasLanded(task));
  // A held task resumes on the user's own word in its thread: Resume sends it.
  if (task.hold && move.text === HELD) {
    const { by, why } = pausedSaid(task.hold);
    return (
      <HoldPress threadId={threadId} label="Resume">
        {bare ? null : <Text as="p">{by}{why ? <Text role="label" ink={2} className="block">{why}</Text> : null}</Text>}
      </HoldPress>
    );
  }
  // The user's own step, drawn with its check in the steps above: the press that says it is done.
  if (move.ask === "do" && next?.step.owner === "you" && next.step.state !== "waiting") {
    const index = next.number - 1;
    return (
      <div className={cn("flex flex-col max-md:w-full", space.gap[2])}>
        <div className="flex">
          <Button kind="primary"
            disabled={sent}
            onClick={() => press.run(() => rpc.call("step_set", { threadId, index, state: "done" }), once)}
          >
            {sent ? "Marked done" : "I did it"}
          </Button>
        </div>
        {failed}
      </div>
    );
  }
  if (move.action) {
    return (
      <div className={cn("flex flex-col max-md:w-full", space.gap[2])}>
        <div className="flex">
          <Button kind="primary"
            disabled={sent}
            onClick={() => press.run(() => say(move.action?.message ?? ""), once)}
          >
            {sent ? "Sent" : move.action.label}
          </Button>
        </div>
        {failed}
      </div>
    );
  }
  // A move taken on the pane that draws it, with no press of its own (bb's own card in the thread), asks for no button.
  if (move.tab === pane) return null;
  // A landing that stopped says what stopped it here too: the pane it is taken in is one press away.
  const stopped = move.tab === "built" && task.land?.state === "stopped" ? task.land.detail : null;
  return (
    <div className={cn("flex flex-col max-md:w-full", space.gap[2])}>
      {/* The detail ends with the land command's last lines: they keep their breaks. */}
      {stopped ? <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", type.body, ink[1])}>{stopped}</p> : null}
      <div className="flex">
        <Button kind="primary" onClick={() => openPane(move.tab)}>Open the {TASK_PANES[move.tab]} tab</Button>
      </div>
    </div>
  );
}

/** What brings a held task back: the user's own word in its thread, sent by their press. */
export const GO_ON = "Go on with the task: read where it stands with visor_show.";

/** A held task: what holds it, and the press that sends the user's word to bring it back. */
function HoldPress({ threadId, label, children }: { threadId: string; label: string; children: ReactNode }) {
  const say = useSay(threadId);
  const press = useAct();
  const sent = press.pendingOn() || press.doneOn();
  return (
    <div className={cn("flex flex-col max-md:w-full", space.gap[2])}>
      {children}
      <div className="flex">
        <Button kind="primary" disabled={sent} onClick={() => press.run(() => say(GO_ON), { keep: true })}>
          {sent ? "Sent" : label}
        </Button>
      </div>
      <Failed reason={press.error} />
    </div>
  );
}

/** A move that is not the user's: whose it is. How far the steps are is the task's list (ListTab.tsx). */
export function MoveLine({ move }: { move: Pick<Move, "group" | "text"> & Partial<Pick<Move, "since" | "timed">> }) {
  // A landing's line says how long its stage has run, counted again each minute.
  useMinute();
  const text = move.timed && move.since != null ? timedText({ text: move.text, timed: move.timed }, ago(move.since)) : move.text;
  return (
    <div className={cn("flex items-start", space.gap[2])}>
      <span className="inline-flex h-5 items-center">
        <MoveGlyph move={move} />
      </span>
      <p className={cn("min-w-0 flex-1", type.body, ink[1])}>{text}</p>
    </div>
  );
}
