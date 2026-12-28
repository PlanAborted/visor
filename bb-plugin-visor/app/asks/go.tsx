// A command on a real system, on the sheet. Its last row names where the command runs, as the plugin read it from the
// running setup: the user ticks that row first, and only then does the press that runs the command open.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import type { Decision, GoFacts, StoreNeed, Task } from "../../model";
import { goFollows, storeWords } from "../../read/follows";
import { waitingDecisions } from "../../read/held";
import { answerInput, GO_LABEL } from "../../read/presses";
import { ago } from "../frame";
import { Button, ClaimRow, Claims, NoteField, Sheet, SheetBar, SheetCode, SheetPart, sheetInk, sheetType, still, TargetRow, TickFirst, useAct } from "../ui";
import { undone, useQuietLine, warned } from "./parts";
import type { AskSheet } from "./sheet";

/** The target as the bar and the first check name it; a Go asked before targets were read names none. */
const UNREAD = "a system Claude did not name";
const DECLINED = ["The command does not run.", "The command does not run, and Claude reads your words."];

/** What the command's password stores ask of the user, read before the press: it says where the user must be. */
function WhatItAsks({ stores }: { stores: readonly StoreNeed[] }) {
  return (
    <SheetPart label="What it asks you">
      <Claims>
        {storeWords(stores).map((each) => (
          <ClaimRow key={each} state="said" claim={each} />
        ))}
      </Claims>
    </SheetPart>
  );
}

function WhatItDoes({ go }: { go: GoFacts }) {
  const lines = [go.changes, `It takes ${go.takes}.`, go.wayBack ? `The way back: ${go.wayBack}` : "Nothing takes it back."];
  return (
    <SheetPart label="What it does">
      <Claims>
        {lines.map((each) => (
          <ClaimRow key={each} state="said" claim={each} />
        ))}
      </Claims>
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
  const rpc = useRpc<typeof rpcContract>();
  const [ticked, setTicked] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const press = useAct();
  const { go } = decision;
  const quiet = useQuietLine("Command to run", decision.askedAt, go?.wayBack ? undone("A second command undoes it") : warned());
  const target = go?.target.name ?? UNREAD;
  const runs = decision.options.findIndex((each) => each.label === GO_LABEL);
  const declines = decision.options.findIndex((each) => each.label !== GO_LABEL);
  // A press spends the tick: a command that did not run is ticked again before another try.
  const run = () => {
    setTicked(false);
    // As in ticked.tsx: until the record moves on, the second press of a double one would reach Tick it first.
    press.run(() => decide(runs, null).then(still));
  };
  // The tick is a yes to run, and this press says no: Never mind comes back to a target to tick anew.
  const decline = () => {
    setTicked(false);
    setDeclining(true);
  };
  const decide = (choice: number, words: string | null) => rpc.call("decision_answer", answerInput(threadId, decision, choice, words));
  return (
    <Sheet
      quiet={quiet}
      question={decision.question}
      why={decision.whyNow}
      unchecked={go ? null : <Claims><ClaimRow state="unchecked" claim="Where this command runs" proof="Not checked. Read the command itself before you tick." /></Claims>}
      proof={
        <>
          {decision.text ? (
            <SheetPart label="Posts these words, exactly">
              <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", sheetType.body, sheetInk[1])}>{decision.text}</p>
            </SheetPart>
          ) : null}
          {decision.stores.length > 0 ? <WhatItAsks stores={decision.stores} /> : null}
          <SheetPart label="The command">
            <SheetCode>{decision.command}</SheetCode>
          </SheetPart>
          {go ? <WhatItDoes go={go} /> : null}
          {go ? <CheckedBefore go={go} /> : null}
        </>
      }
      bar={
        declining ? (
          // Each bar has a key: one that takes the other's place arrives anew, and takes no second press of a double one.
          <SheetBar
            key="decline"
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
            <Button kind="primary" pending={press.pending} disabled={press.pending} onClick={() => press.run(() => decide(declines, note.trim() || null))}>
              Do not run it
            </Button>
          </SheetBar>
        ) : (
          <SheetBar
            key="run"
            target={
              <TargetRow
                label="Runs on"
                name={target}
                detail={
                  <>
                    {go ? <span className="block">{go.target.id}</span> : null}
                    <span className={cn("block", sheetInk[2])}>{goFollows(task, decision)}</span>
                  </>
                }
                ticked={ticked}
                locked={press.pending}
                onTick={setTicked}
              />
            }
            error={press.error}
            quiet={
              <Button kind="quiet" disabled={press.pending} onClick={decline}>
                Do not run it
              </Button>
            }
          >
            {ticked || press.pending ? (
              <Button kind="primary" pending={press.pending} disabled={press.pending} onClick={run}>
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
