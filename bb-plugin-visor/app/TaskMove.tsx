// A task's move on the pane of its stage: whose it is, and the one act a move of the user's takes.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { Task } from "../model";
import { DECIDER } from "../read/decider";
import { HELD, hasLanded, progressOf, timedText, type Move } from "../read/move";
import { plainWords } from "../read/spoken";
import { useMinute, useSay } from "./data";
import { ago } from "./frame";
import { Button, Failed, fill, ink, radius, space, tone, type, useAct } from "./ui";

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
  ({ by: `${DECIDER[hold.by]} ${hold.how} it ${ago(hold.at)} ago.`, why: hold.by === "user" ? null : hold.why });

/** The one act a move of the user's takes: a press that tells the thread; null for a move with no press of its own (bb's own card in the thread). */
export function MoveAction({ threadId, task, move }: { threadId: string; task: Task; move: Move }) {
  const rpc = useRpc<typeof rpcContract>();
  const say = useSay(threadId);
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
    return <HoldPress threadId={threadId} label="Resume" />;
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
  return null;
}

/** What brings a held task back: the user's own word in its thread, sent by their press. */
export const GO_ON = "Go on with the task: read where it stands with visor_show.";

/** The press that sends the user's word to bring it back. */
function HoldPress({ threadId, label }: { threadId: string; label: string }) {
  const say = useSay(threadId);
  const press = useAct();
  const sent = press.pendingOn() || press.doneOn();
  return (
    <div className={cn("flex flex-col max-md:w-full", space.gap[2])}>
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
      <p className={cn("min-w-0 flex-1", type.body, ink[1])}>{plainWords(text)}</p>
    </div>
  );
}
