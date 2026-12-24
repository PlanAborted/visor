// A command on a real system, on the new sheet. Its last row names where the command runs, as the plugin read it from the
// running setup: the user ticks that row first, and only then does the press that runs the command open.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import type { Decision, GoFacts, Task } from "../../model";
import { goFollows } from "../../read/follows";
import { waitingDecisions } from "../../read/held";
import { answerInput, GO_LABEL } from "../../read/presses";
import { useMinute } from "../data";
import { ago } from "../frame";
import { Button, ClaimRow, Claims, NoteField, Output, Sheet, SheetBar, SheetPart, sheetInk, sheetType, space, TargetRow, TickFirst, tone, useAct } from "../ui";
import type { AskSheet } from "./sheet";

/** The target as the bar and the first check name it; a Go asked before targets were read names none. */
const UNREAD = "a system Claude did not name";
const DECLINED = ["The command does not run.", "The command does not run, and Claude reads your words."];

function WhatItDoes({ go }: { go: GoFacts }) {
  const lines = [go.changes, `It takes ${go.takes}.`, go.wayBack ? `The way back: ${go.wayBack}` : "Nothing takes it back."];
  return (
    <SheetPart label="What it does">
      <ul className={cn("flex flex-col [overflow-wrap:anywhere]", space.gap[1], sheetType.body, sheetInk[1])}>
        {lines.map((each) => (
          <li key={each}>{each}</li>
        ))}
      </ul>
    </SheetPart>
  );
}

function CheckedBefore({ go }: { go: GoFacts }) {
  return (
    <SheetPart label="Checked before">
      <Claims>
        <ClaimRow claim={`It runs on ${go.target.name}: ${go.target.id}`} proof={`Read from the running setup ${ago(go.target.at)} ago by ${go.target.read}, not from the command to run`} />
        {go.checks.map((check, index) => (
          <ClaimRow key={index} state={check.proof === null ? "unchecked" : "seen"} claim={check.claim} proof={check.proof ?? "Not checked"} />
        ))}
      </Claims>
    </SheetPart>
  );
}

function GoSheet({ threadId, task, decision }: { threadId: string; task: Task; decision: Decision }) {
  useMinute();
  const rpc = useRpc<typeof rpcContract>();
  const [ticked, setTicked] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const press = useAct();
  const { go } = decision;
  const target = go?.target.name ?? UNREAD;
  const runs = decision.options.findIndex((each) => each.label === GO_LABEL);
  const declines = decision.options.findIndex((each) => each.label !== GO_LABEL);
  const answer = (choice: number, words: string | null) => press.run(() => rpc.call("decision_answer", answerInput(threadId, decision, choice, words)));
  return (
    <Sheet
      quiet={[
        "Command to run",
        `${ago(decision.askedAt)} ago`,
        go?.wayBack ? (
          "Can be undone"
        ) : (
          <>
            <Icon name="AlertTriangle" aria-hidden="true" className={cn("size-3.5", tone.warn)} />
            <span className={sheetInk[1]}>Cannot be undone</span>
          </>
        ),
      ]}
      question={decision.question}
      why={decision.whyNow}
      unchecked={go ? null : "Not checked: nothing read where this command runs. Read the command itself before you tick."}
      proof={
        <>
          {decision.text ? (
            <SheetPart label="Posts these words, exactly">
              <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", sheetType.body, sheetInk[1])}>{decision.text}</p>
            </SheetPart>
          ) : null}
          <SheetPart label="The command">
            <Output>{decision.command}</Output>
          </SheetPart>
          {go ? <WhatItDoes go={go} /> : null}
          {go ? <CheckedBefore go={go} /> : null}
        </>
      }
      bar={
        declining ? (
          <SheetBar
            field={<NoteField autoFocus value={note} onChange={(event) => setNote(event.target.value)} placeholder="What should Claude do instead?" aria-label="What should Claude do instead?" />}
            lines={DECLINED}
            shown={note.trim() ? 1 : 0}
            error={press.error}
            quiet={
              <Button kind="quiet" disabled={press.pending} onClick={() => setDeclining(false)}>
                Never mind
              </Button>
            }
          >
            <Button kind="primary" pending={press.pending} disabled={press.pending} onClick={() => answer(declines, note.trim() || null)}>
              Do not run it
            </Button>
          </SheetBar>
        ) : (
          <SheetBar
            target={
              <TargetRow
                label="Runs on"
                name={target}
                detail={
                  <>
                    {go ? <span className="block">{go.target.id}</span> : null}
                    <span className="block">{goFollows(task, decision)}</span>
                  </>
                }
                ticked={ticked}
                locked={press.pending}
                onTick={setTicked}
              />
            }
            error={press.error}
            quiet={
              <Button kind="quiet" disabled={press.pending} onClick={() => setDeclining(true)}>
                Do not run it
              </Button>
            }
          >
            {ticked ? (
              <Button kind="primary" pending={press.pending} disabled={press.pending} onClick={() => answer(runs, null)}>
                {go ? `Run it on ${target}` : "Run it"}
              </Button>
            ) : (
              <TickFirst />
            )}
          </SheetBar>
        )
      }
    />
  );
}

/** The command its caller names, or the first that waits: one at a time, each mounted anew, so no tick carries to the next. */
export const go: AskSheet = ({ threadId, task, decision }) => {
  const shown = waitingDecisions(task).find((each) => each.command !== null && (decision === undefined || each.id === decision));
  return shown ? <GoSheet key={shown.id} threadId={threadId} task={task} decision={shown} /> : null;
};
