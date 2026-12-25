// The sheets of a task that stands still with nobody on it: a session that stopped twice in one place, a wait or an end
// nobody moves (Nobody, move.ts), and finished work whose thread was closed in bb before it landed.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import type { Task } from "../model";
import { isLive } from "../read/asks";
import { hasLanded, Nobody, progressOf, pullName, pullWaitOf, upperFirst, whoOfNote, type Move } from "../read/move";
import { twiceSaid } from "../read/row";
import { ReadAgain } from "./asks/merge";
import { useNow, useSay } from "./data";
import { ago } from "./frame";
import { TELL } from "./panel";
import { StageRecord, type StageId } from "./record";
import { CloseNotice, useClose } from "./TaskClose";
import { Button, NoteField, SheetBar, SheetFoot, useAct } from "./ui";
import { WholeMessage } from "./WholeMessage";

/** The foot of a session that stopped twice in one place: it goes on as it is, or on what the user types. */
function TwiceBar({ threadId, move }: { threadId: string; move: Move }) {
  const say = useSay(threadId);
  const press = useAct();
  const [text, setText] = useState("");
  const typed = text.trim();
  const sent = press.pendingOn() || press.doneOn();
  return (
    <SheetBar
      field={<NoteField value={text} onChange={(event) => setText(event.target.value)} placeholder={TELL} aria-label="What you tell Claude" disabled={sent} />}
      lines={["Claude was sent on once already, and stopped here again."]}
      error={press.error}
    >
      <Button kind="primary" pending={press.pending} disabled={sent} onClick={() => press.run(() => say(typed || move.action!.message), { keep: true })}>{typed ? "Send it to Claude" : "Go on"}</Button>
    </SheetBar>
  );
}

/** A session that stopped again where the plugin had sent it on: its last words, and the user's word to go on. */
export function TwiceSheet({ threadId, task, move, stage }: { threadId: string; task: Task; move: Move; stage: StageId }) {
  const { now: live, failed } = useNow(threadId, true);
  const said = live?.said ?? null;
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage={stage}
      asks
      sign="stop"
      quiet={["Claude stopped"]}
      question={twiceSaid(task, move)}
      why={failed ? `Its last words are not read: ${failed}` : said ? <>Its last words: {said.text}<WholeMessage threadId={threadId} line={said} /></> : null}
      bar={<TwiceBar key={move.text} threadId={threadId} move={move} />}
    />
  );
}

/**
 * A wait or an end that nobody is on: what stands still, who could move it, and the user's word on it. A merge a branch
 * rule blocks, a review nobody was asked for and checks that never end are settled on GitHub.
 */
export function NobodySheet({ threadId, task, move, stage }: { threadId: string; task: Task; move: Move; stage: StageId }) {
  const say = useSay(threadId);
  const press = useAct();
  const close = useClose(threadId);
  const { next } = progressOf(task.steps, hasLanded(task));
  const closedPull = move.nobody === Nobody.closedPull;
  const stands = { [Nobody.blocked]: "blocked", [Nobody.checks]: "checks" }[move.nobody as string] ?? null;
  const pull = task.opened.find((each) => (closedPull ? each.state === "closed" : isLive(each) && pullWaitOf(each) === stands));
  const sent = press.pendingOn() || press.doneOn();
  const tell = (text: string, label: string, kind: "primary" | "quiet" = "primary") => <Button kind={kind} pending={kind === "primary" && press.pending} disabled={sent || close.busy} onClick={() => press.run(() => say(text), { keep: true })}>{label}</Button>;
  const quiet = [`Nobody is on it${move.since ? `, for ${ago(move.since)}` : ""}`];
  if (move.nobody === Nobody.noLink) {
    const who = whoOfNote(next?.step.note ?? null) || "someone else";
    return (
      <StageRecord
        threadId={threadId}
        task={task}
        stage={stage}
        asks
        sign="you"
        quiet={quiet}
        question={`${upperFirst(who)}: did it come?`}
        why="Nothing tells Claude when it does: only you can see it."
        bar={<SheetBar lines={["Claude checks it, then goes on with the step."]} error={press.error}>{tell(`What step ${next?.number} waited on has come: ${who}. Check it, then go on with the step.`, "It came, go on")}</SheetBar>}
      />
    );
  }
  if (closedPull) {
    return (
      <StageRecord
        threadId={threadId}
        task={task}
        stage={stage}
        asks
        sign="stop"
        quiet={quiet}
        question={`${pull ? pullName(pull) : "The pull request"} was closed, not merged`}
        why="Its commits are still on their branch. The task ends here, or Claude opens it again."
        end={close.left || close.error ? <CloseNotice left={close.left} error={close.error} /> : null}
        bar={
          <SheetBar lines={["Nothing goes to GitHub before you see the new pull request."]} error={press.error} quiet={tell(`The user wants the closed pull request${pull ? ` ${pull.url}` : ""} open again. Read why it was closed, and propose it again with visor_propose_pulls.`, "Propose it again", "quiet")}>
            <Button kind="primary" disabled={sent || close.busy} onClick={close.press}>{close.label}</Button>
          </SheetBar>
        }
      />
    );
  }
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage={stage}
      asks
      sign="you"
      quiet={[...quiet, ...(pull ? [<ReadAgain key="read" threadId={threadId} at={pull.readAt} />] : [])]}
      question={move.nobody === Nobody.blocked ? "GitHub blocks the merge" : move.nobody === Nobody.checks ? "The checks run on GitHub past a day" : pull?.review === "approved" ? "Approved, and still a draft" : "Nobody is asked to review it"}
      why={
        move.nobody === Nobody.blocked ? "A rule of the branch is not met, and nobody works on it."
        : move.nobody === Nobody.checks ? "A run this long is most often stuck. Its page on GitHub cancels it or starts it again."
        : pull?.review === "approved" ? "Its page on GitHub makes it ready to merge."
        : "Ask someone on its page on GitHub."
      }
      bar={pull ? <SheetFoot sign="you" href={pull.url}>Open {pullName(pull)} on GitHub</SheetFoot> : null}
    />
  );
}

/** Work that was finished and never landed, on a thread closed in bb: the user ends it, or opens it again. */
export function UnlandedSheet({ threadId, task, stage }: { threadId: string; task: Task; stage: StageId }) {
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  const end = () => press.run(() => rpc.call("task_close", { threadId, anyway: true }), { key: "end" });
  const open = () => press.run(() => rpc.call("task_open", { threadId }), { key: "open" });
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage={stage}
      asks
      sign="stop"
      quiet={["Closed in bb"]}
      question="It was closed before it landed"
      why="Claude finished the work, and it is not on main. Its commits stay on their branch."
      bar={
        <SheetBar lines={["To end it changes no code. To open it brings the task back where it stood."]} error={press.error} quiet={<Button kind="quiet" disabled={press.pending} onClick={end}>End it</Button>}>
          <Button kind="primary" pending={press.pendingOn("open")} disabled={press.pending} onClick={open}>Open it again</Button>
        </SheetBar>
      }
    />
  );
}
