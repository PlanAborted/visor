// A task's move on the pane of its stage: whose it is, the one act a move of the user's takes, and the question that
// waits, one at a time.
import { useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { Decision, Grounding, Task } from "../model";
import { HELD, hasLanded, progressOf, TASK_PANES, timedText, type Move, type TaskTabId } from "../read/move";
import { answerConfirm, answerInput } from "../read/presses";
import { useMinute, useSay } from "./data";
import { ago } from "./frame";
import { Button, Choice, ConfirmHint, Disclosure, Failed, fill, ink, NoteField, radius, space, surface, Text, tone, type, useAct } from "./ui";
import { useOpenPane } from "./panel";
import { GroundedOn } from "./Grounding";
import { ShowBack } from "./ShowAction";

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

/** The one act a move of the user's takes: a press that tells the thread, or the pane it is taken in. */
export function MoveAction({ threadId, task, move, pane }: { threadId: string; task: Task; move: Move; pane: TaskTabId }) {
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
    const { hold } = task;
    return (
      <HoldPress threadId={threadId} label="Resume">
        {hold.by === "chief" ? "The chief" : "You"} {hold.how} it {ago(hold.at)} ago.
        {hold.by === "chief" ? <Text role="label" ink={2} className="block">{hold.why}</Text> : null}
      </HoldPress>
    );
  }
  // The user's own step, drawn with its check in the steps above: the press that says it is done.
  if (move.ask === "do" && next?.step.owner === "you" && next.step.state !== "waiting") {
    const index = next.number - 1;
    return (
      <div className={cn("flex flex-col", space.gap[2])}>
        <div>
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
      <div className={cn("flex flex-col", space.gap[2])}>
        <div>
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
    <div className={cn("flex flex-col", space.gap[2])}>
      {/* The detail ends with the land command's last lines: they keep their breaks. */}
      {stopped ? <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", type.body, ink[1])}>{stopped}</p> : null}
      <div>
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
    <div className={cn("flex flex-col", space.gap[2])}>
      <Text as="p">{children}</Text>
      <div>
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

/**
 * One question at a time, under its question in the band. A press picks an option, as on the Build tab, and
 * Answer sends it; when a revert does not undo the choice, Answer takes a second press that names it.
 */
export function DecisionBody({ threadId, decision, grounding, more }: { threadId: string; decision: Decision; grounding: Grounding | null; more: number }) {
  const rpc = useRpc<typeof rpcContract>();
  const [note, setNote] = useState("");
  // A Go on a real system is the user's call alone: it carries no recommendation, and nothing is picked for it.
  const recommended = decision.command ? null : 0;
  const [choice, setChoice] = useState<number | null>(recommended);
  const press = useAct();
  const { pending, error } = press;
  const armed = press.armedOn();
  const oneWay = decision.reversible === false;
  const chosen = choice === null ? null : decision.options[choice];
  const answer = () => {
    if (choice === null) return;
    const take = () => rpc.call("decision_answer", answerInput(threadId, decision, choice, note.trim() === "" ? null : note.trim()));
    if (oneWay) press.confirm(take);
    else press.run(take);
  };
  return (
    <div className={cn("flex flex-col", space.gap[2])}>
      {more > 0 ? <Text as="p" role="label" ink={3}>Then {more} more, one at a time</Text> : null}
      <GroundedOn threadId={threadId} grounding={grounding} rests={decision.rests} />
      {/* Words posted in the user's name read as they will land, character for character, above the command that posts them. */}
      {decision.text ? (
        <div className={cn("flex flex-col", space.gap[1])}>
          <Text as="p" role="label" ink={2}>Posts these words, exactly</Text>
          <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", space.px[3], space.py[2], radius.box, surface.box, type.body, ink[1])}>
            {decision.text}
          </p>
        </div>
      ) : null}
      {decision.command ? (
        <pre className={cn("overflow-x-auto whitespace-pre-wrap break-all", space.px[2], space.py[2], radius.box, surface.box, type.code, ink[1])}>
          {decision.command}
        </pre>
      ) : null}
      {oneWay ? (
        <p className={cn("flex items-center", space.gap[2], type.label, tone.warn)}>
          <Icon name="AlertTriangle" aria-hidden="true" className="size-3.5" />
          A revert does not undo this choice. Answer takes two presses.
        </p>
      ) : null}
      <Choice
        label={decision.question}
        options={decision.options}
        recommended={recommended}
        choice={choice ?? -1}
        locked={pending}
        onChoose={(index) => {
          setChoice(index);
          if (armed) press.reset();
        }}
      />
      <Disclosure label={<Text role="label" ink={2}>Answer with a note</Text>}>
        <NoteField value={note} onChange={(event) => setNote(event.target.value)} placeholder="Your note goes with the option you pick" aria-label="Note" />
      </Disclosure>
      {/* A one-way card lays its line out from the start: before a pick it says what Answer needs, so nothing moves. */}
      <ConfirmHint
        armed={armed || (oneWay && !chosen)}
        text={oneWay ? (chosen ? answerConfirm(chosen.label) : "Pick an option, then press Answer twice.") : null}
        error={error}
      />
      <div className={cn("flex items-center", space.gap[2])}>
        <Button kind="primary" armed={armed} pending={pending} disabled={pending || choice === null} onClick={answer}>
          Answer
        </Button>
        {choice !== null && !decision.command && !oneWay ? (
          <ShowBack
            threadId={threadId}
            note={note.trim()}
            clearNote={() => setNote("")}
            sendBack={(typed, showId) => rpc.call("decision_answer", { ...answerInput(threadId, decision, choice, typed), showId })}
            disabled={pending}
          />
        ) : null}
      </div>
    </div>
  );
}
