// The Answer tab. An answer that waits is on its sheet (asks/agree.tsx). Every other one is the goal and the answer in
// one sentence, then one decision, Agree or reply, with the mockups and pictures first, then the done-when lines, the findings, the draft drawn whole
// and what stays unknown under it. What Claude read is under For reference
// (ANSWER_SECTIONS). Agree closes the task; a reply sends it back. An agreed answer that names a change keeps Build this,
// which starts a change task that carries the answer, and then links to that task. Once the task became a change task,
// the answer it replaced stays here for reading, with no decision.
import type { ReactNode } from "react";
import { useBbNavigate, useRpc, type ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { BUILD_THIS, type AnswerArtifact, type Ticket } from "../model";
import { heldBy } from "../read/held";
import { answerShown, panesOf } from "../read/move";
import { useIsChief } from "./chief";
import { useTask, useTaskClosed } from "./data";
import { ClosedLine, PaneFrame, DecideBar, EmptyPane } from "./frame";
import * as ui from "./ui";
import { Pane } from "./Pane";
import { briefOf } from "./Brief";
import { ANSWER_SECTIONS, sectionsOf, withdrawnLine } from "./sections";
import { Source, usePathRoots, type PathRoots } from "./CitedPath";
import { Document, Shown } from "./AnswerParts";
import { askSheet } from "./asks";
import { HeldNote } from "./StageParts";

/** Each of the user's done-when lines, met or not, with its evidence: a checklist, a line not met first, as on Built. */
function DoneWhen({ answer, done }: { answer: AnswerArtifact["body"]; done: readonly string[] }) {
  return (
    <ui.Lines>
      {[...answer.doneWhen].sort((a, b) => Number(a.met) - Number(b.met)).map((each) => (
        <ui.Line
          key={each.line}
          mark={<Icon name={each.met ? "CircleCheck" : "CircleX"} aria-hidden="true" className={cn("size-3.5", each.met ? ui.tone.ok : ui.tone.bad)} />}
        >
          <span className={cn("flex flex-col", ui.space.gap[1])}>
            <span>{done[each.line - 1] ?? `Line ${each.line}`}</span>
            <span className={cn(ui.type.label, each.met ? ui.ink[2] : ui.tone.bad)}>{each.proof}</span>
          </span>
        </ui.Line>
      ))}
    </ui.Lines>
  );
}

/** Each finding as a checked row, its source trailing its text. */
function Findings({ findings, tickets, roots }: { findings: AnswerArtifact["body"]["findings"]; tickets: readonly Ticket[]; roots: PathRoots }) {
  return (
    <ui.Lines>
      {findings.map((finding, index) => (
        <ui.Line key={index} mark={<Icon name="Check" aria-hidden="true" className={cn("size-3.5", ui.ink[3])} />}>
          {finding.text} <Source source={finding.source} tickets={tickets} roots={roots} dense />
        </ui.Line>
      ))}
    </ui.Lines>
  );
}

/** An agreed answer's change: Build this starts a change task that carries the answer, and once started the pane links to it. */
function AgreedBuild({ threadId, artifact, change }: { threadId: string; artifact: AnswerArtifact; change: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const press = ui.useAct();
  // Once the task started, the press stays at work until the answer names its thread.
  const sent = press.pending || press.doneOn();
  const started = artifact.buildThread;
  if (started) {
    return (
      <div className={cn("flex flex-col items-start", ui.space.gap[2])}>
        <p className={cn(ui.type.body, ui.ink[2])}>A change task builds: {change}</p>
        <ui.TextLink onClick={() => navigate.toThread(started)}>Open the change task</ui.TextLink>
      </div>
    );
  }
  return (
    <div className={cn("flex flex-col", ui.space.gap[2])}>
      <p className={cn(ui.type.body, ui.ink[2])}>{BUILD_THIS} starts a change task that builds: {change}</p>
      <div>
        <ui.Button
          pending={sent}
          disabled={sent}
          onClick={() => press.run(() => rpc.call("answer_build", { threadId, version: artifact.version }), { keep: true })}
        >
          {BUILD_THIS}
        </ui.Button>
      </div>
      <ui.Failed reason={press.error} />
    </div>
  );
}

/** sheet: the answer on its sheet, drawn while it waits. held: the line that says a question holds the answer; null when nothing does. */
function AnswerPane({ sheet, held, brief, threadId, artifact, replaced, done, tickets }: { sheet: ReactNode; held: ReactNode; brief: ReactNode; threadId: string; artifact: AnswerArtifact; replaced: boolean; done: readonly string[]; tickets: readonly Ticket[] }) {
  const rpc = useRpc<typeof rpcContract>();
  const roots = usePathRoots(threadId);
  const answer = artifact.body;
  // A closed task's session takes no decision: the answer stays to read, and one line says why nothing is asked.
  const closed = useTaskClosed(threadId);
  const refused = !replaced && closed && artifact.status === "waiting";
  const waiting = !replaced && artifact.status === "waiting" && !closed && !held;
  const withdrawn = withdrawnLine(artifact);
  // An answer that waits draws all of itself on its sheet: the pane adds only what the task is about.
  if (waiting && sheet) {
    return (
      <PaneFrame>
        <Pane lines brief={brief} band={{ tone: "attention" }} asks={[{ key: `answer-${artifact.version}`, question: answer.answer, sheet }]} shown={{ open: [], fold: [] }} draw={{}} />
      </PaneFrame>
    );
  }
  return (
    <PaneFrame>
      <Pane
        lines
        brief={brief}
        lead={
          <p className={cn(ui.type.body, ui.ink[1])}>
            <span className={ui.ink[3]}>Answer: </span>
            {answer.answer}
          </p>
        }
        status={
          replaced ? (
            <ui.Text as="p" role="label" ink={2}>Replaced by the change task: this answer stays here for reading.</ui.Text>
          ) : artifact.status === "approved" && answer.change ? (
            <AgreedBuild threadId={threadId} artifact={artifact} change={answer.change} />
          ) : refused ? (
            <ClosedLine />
          ) : (
            held
          )
        }
        notice={
          artifact.status === "sent-back" && artifact.note ? (
            <p className={cn(ui.type.label, ui.ink[2])}>You replied: {artifact.note}</p>
          ) : withdrawn ? (
            <ui.Text as="p" role="label" ink={2}>{withdrawn}</ui.Text>
          ) : null
        }
        band={
          waiting
            ? { tone: "attention" }
            : artifact.status === "approved"
              ? { label: "You agreed", tone: "success" }
              : { tone: "muted" }
        }
        final={
          waiting
            ? {
                question: answer.change ? "Agree, build it, or reply?" : "Agree, or reply?",
                action: (
                  <DecideBar
                    key={artifact.version}
                    approveLabel="Agree"
                    backLabel="Reply"
                    placeholder="Your reply: what to change or answer next"
                    also={
                      answer.change
                        ? { label: BUILD_THIS, line: `${BUILD_THIS} makes it a change task that builds: ${answer.change}`, onPress: () => rpc.call("answer_build", { threadId, version: artifact.version }) }
                        : null
                    }
                    showIn={threadId}
                    onDecide={(decision, note, showId) => rpc.call("answer_decide", { threadId, version: artifact.version, decision, note, ...(showId ? { showId } : {}) })}
                  />
                ),
              }
            : null
        }
        shown={sectionsOf(ANSWER_SECTIONS, artifact)}
        draw={{
          shown: () => <Shown threadId={threadId} artifact={artifact} />,
          doneWhen: () => <DoneWhen answer={answer} done={done} />,
          findings: () => <Findings findings={answer.findings} tickets={tickets} roots={roots} />,
          // A new version may name another file, or the same file rewritten: keyed by it, the document reads again.
          document: () => <Document key={artifact.version} threadId={threadId} />,
          unknowns: () => (
            <ui.Lines>
              {answer.unknowns.map((item, index) => (
                <ui.Line key={index} ink={2} mark={<Icon name="Minus" aria-hidden="true" className={cn("size-3.5", ui.ink[3])} />}>
                  {item}
                </ui.Line>
              ))}
            </ui.Lines>
          ),
          read: () => (
            <ui.Lines>
              {answer.read.map((item, index) => (
                <ui.Line key={index} mark={<Icon name="Check" aria-hidden="true" className={cn("size-3.5", ui.ink[3])} />}>
                  {item}
                </ui.Line>
              ))}
            </ui.Lines>
          ),
        }}
      />
    </PaneFrame>
  );
}

export function AnswerTab({ threadId }: ExperimentalThreadTabProps) {
  const task = useTask(threadId);
  if (task === undefined) return null;
  const shown = answerShown(task);
  if (!task || !shown) return <EmptyPane>No answer yet.</EmptyPane>;
  const by = !shown.replaced && shown.artifact.status === "waiting" ? heldBy(task) : null;
  return <AnswerPane sheet={askSheet("agree", threadId, task)} held={by ? <HeldNote task={task} by={by} /> : null} threadId={threadId} artifact={shown.artifact} replaced={shown.replaced} brief={briefOf(task)} done={shown.done} tickets={task.tickets} />;
}

export function useAnswerTabVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  const isChief = useIsChief(threadId);
  return panesOf(useTask(threadId)).includes("answer") && !isChief;
}
