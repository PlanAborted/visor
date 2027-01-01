// The sheets of a task that stands still with nobody on it: a session that rests on the user's word or with no reason given, a wait or an end
// nobody moves (Nobody, move.ts), and finished work whose thread was closed in bb before it landed.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import type { Task } from "../model";
import { isLive } from "../read/asks";
import { hasLanded, MoveFact, Nobody, progressOf, pullName, pullWaitOf, upperFirst, whoOfNote, type Move } from "../read/move";
import { unsaidSaid } from "../read/row";
import { ReadAgain } from "./asks/merge";
import { useNow, useSay } from "./data";
import { ago } from "./frame";
import { GO_ON } from "./TaskMove";
import { TELL } from "./panel";
import { StageRecord, type StageId } from "./record";
import { CloseNotice, useClose } from "./TaskClose";
import { Button, NoteField, NotRead, SheetBar, SheetFoot, useAct } from "./ui";
import { WholeMessage } from "./WholeMessage";

/** The foot of a session that rests: the user's words to it, or, where nobody said why it rests, the press that lets it go on. */
function RestBar({ threadId, task, move }: { threadId: string; task: Task; move: Move }) {
  const say = useSay(threadId);
  const press = useAct();
  const [text, setText] = useState("");
  const typed = text.trim();
  const sent = press.pendingOn() || press.doneOn();
  const goesOn = move.action?.message ?? GO_ON;
  const given = move.fact === MoveFact.rests && task.rest !== null;
  return (
    <SheetBar
      field={<NoteField value={text} onChange={(event) => setText(event.target.value)} placeholder={given ? "Your answer" : TELL} aria-label={given ? "Your answer to Claude" : "What you tell Claude"} disabled={sent} />}
      lines={[given ? "Claude goes on with what you say." : "Claude was sent on once already, and rests here again."]}
      error={press.error}
    >
      <Button kind="primary" pending={press.pending} disabled={sent} onClick={() => press.run(() => say(typed || goesOn), { keep: true, ownResult: true })}>{typed ? "Send it to Claude" : "Go on"}</Button>
    </SheetBar>
  );
}

/** What the last words follow. It stands alone until they are read, so what is under them moves by no more than the lines they add. */
const LAST_WORDS = "Its last words:";

/** A session that rests on the user's word: what it needs and why, as it or the chief said, or with no reason given its last words. */
export function RestSheet({ threadId, task, move, stage }: { threadId: string; task: Task; move: Move; stage: StageId }) {
  const given = move.fact === MoveFact.rests ? task.rest : null;
  const { now: live, failed } = useNow(threadId, given === null);
  const said = live?.said ?? null;
  return (
    <StageRecord
      threadId={threadId}
      task={task}
      stage={stage}
      asks
      sign="you"
      quiet={[`Claude rests${move.since ? `, for ${ago(move.since)}` : ""}`]}
      question={given ? given.needs : unsaidSaid(task, move)}
      why={given ? given.why : failed ? <NotRead said="Its last words are not read" why={failed} /> : said ? <>{LAST_WORDS} {said.text}<WholeMessage threadId={threadId} line={said} /></> : live === null ? LAST_WORDS : null}
      bar={<RestBar key={move.text} threadId={threadId} task={task} move={move} />}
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
  const tell = (text: string, label: string, kind: "primary" | "quiet" = "primary") => <Button kind={kind} pending={kind === "primary" && press.pending} disabled={sent || close.busy} onClick={() => press.run(() => say(text), { keep: true, ownResult: true })}>{label}</Button>;
  const quiet = [`Nobody is on it${move.since ? `, for ${ago(move.since)}` : ""}`];
  if (move.nobody === Nobody.noLink) {
    const rest = move.fact === MoveFact.rests ? task.rest : null;
    const who = rest?.needs ?? (whoOfNote(next?.step.note ?? null) || "someone else");
    return (
      <StageRecord
        threadId={threadId}
        task={task}
        stage={stage}
        asks
        sign="you"
        quiet={quiet}
        question={`${upperFirst(who)}: did it come?`}
        why={rest?.why ?? "Nothing tells Claude when it does: only you can see it."}
        bar={<SheetBar lines={[rest ? "Claude checks it, then goes on." : "Claude checks it, then goes on with the step."]} error={press.error}>{tell(rest ? `What you waited for has come: ${who}. Check it, then go on.` : `What step ${next?.number} waited on has come: ${who}. Check it, then go on with the step.`, "It came, go on")}</SheetBar>}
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
  const end = () => press.run(() => rpc.call("task_close", { threadId, anyway: true }), { key: "end", keep: true });
  const open = () => press.run(() => rpc.call("task_open", { threadId }), { key: "open", keep: true });
  // Once taken, neither is taken again before the page reads that the thread opened, or that the task ended.
  const taken = press.pending || press.doneOn("end") || press.doneOn("open");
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
        <SheetBar lines={["To end it changes no code. To open it brings the task back where it stood."]} error={press.error} quiet={<Button kind="quiet" disabled={taken} onClick={end}>End it</Button>}>
          <Button kind="primary" pending={press.pendingOn("open") || press.doneOn("open")} disabled={taken} onClick={open}>Open it again</Button>
        </SheetBar>
      }
    />
  );
}
