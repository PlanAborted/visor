// A question of the session's on the new sheet, and the example the other kinds follow. Nothing is picked beforehand.
// Answer names the option it sends; when a revert does not undo the choice, it takes a second press.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import type { Decision, Grounding, Task } from "../../model";
import { count } from "../../model";
import { restsOf, unknownIn } from "../../read/grounding";
import { waitingDecisions } from "../../read/held";
import { answerConfirm, answerInput } from "../../read/presses";
import { useMinute } from "../data";
import { ago } from "../frame";
import { SourceProof } from "../Grounding";
import { ShowBack } from "../ShowAction";
import { Button, ClaimRow, Claims, Disclosure, NoteField, Sheet, SheetBar, SheetChoice, SheetPart, sheetInk, sheetType, tone, useAct } from "../ui";
import type { AskSheet } from "./sheet";

/** Whether a revert undoes the choice, as the quiet line says it; null when the choice changes no code. */
function undoOf(decision: Decision) {
  if (decision.reversible === null) return null;
  if (decision.reversible) return "Can be undone";
  return (
    <>
      <Icon name="AlertTriangle" aria-hidden="true" className={cn("size-3.5", tone.warn)} />
      <span className={sheetInk[1]}>Cannot be undone</span>
    </>
  );
}

/** What a question leaves unchecked: it names no fact, or one the record no longer holds. Null when neither is so, and on a switch card, which rests on none. */
function uncheckedOf(decision: Decision, grounding: Grounding | null): string | null {
  if (decision.toChange !== null) return null;
  if (decision.rests.length === 0) return "Not checked: Claude named no fact behind this question.";
  const gone = unknownIn(grounding, decision.rests).length;
  return gone > 0 ? `Not checked: ${count(gone, "fact")} behind this question left the task's record.` : null;
}

function QuestionSheet({ threadId, task, decision, more }: { threadId: string; task: Task; decision: Decision; more: number }) {
  useMinute();
  const rpc = useRpc<typeof rpcContract>();
  const [choice, setChoice] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const press = useAct();
  const armed = press.armedOn();
  const oneWay = decision.reversible === false;
  const chosen = choice === null ? null : decision.options[choice];
  const typed = note.trim();
  const rests = restsOf(task.grounding, decision.rests);
  const undo = undoOf(decision);
  const answer = () => {
    if (choice === null) return;
    const take = () => rpc.call("decision_answer", answerInput(threadId, decision, choice, typed === "" ? null : typed));
    if (oneWay) press.confirm(take);
    else press.run(take);
  };
  const next = more > 0 ? `Then ${count(more, "more ask")} on this task.` : null;
  const rest = oneWay ? `You cannot undo this answer: press Answer, then Confirm.${next ? ` ${next}` : ""}` : next;
  return (
    <Sheet
      quiet={["Question", `${ago(decision.askedAt)} ago`, ...(undo ? [undo] : [])]}
      question={decision.plain ?? decision.question}
      unchecked={uncheckedOf(decision, task.grounding)}
      choice={
        <div className="flex flex-col">
          <SheetChoice
            label={decision.plain ?? decision.question}
            options={decision.options}
            recommended={0}
            choice={choice}
            locked={press.pending}
            onChoose={(index) => {
              setChoice(index);
              if (armed) press.reset();
            }}
          />
          <Disclosure label={<span className={cn(sheetType.aside, sheetInk[2])}>Add a note to your answer</span>}>
            <NoteField value={note} onChange={(event) => setNote(event.target.value)} placeholder="Your note goes with the option you pick" aria-label="Note" />
          </Disclosure>
        </div>
      }
      proof={
        <>
          {rests.length > 0 ? (
            <SheetPart label="What it rests on">
              <Claims>
                {rests.map((each) => (
                  <ClaimRow key={each.id} claim={each.claim} proof={<SourceProof threadId={threadId} claim={each.claim} sources={each.sources} />} />
                ))}
              </Claims>
            </SheetPart>
          ) : null}
          {decision.plain ? (
            <Disclosure label={<span className={cn(sheetType.aside, sheetInk[2])}>The question in Claude's exact words</span>}>
              <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", sheetType.body, sheetInk[1])}>{decision.question}</p>
            </Disclosure>
          ) : null}
        </>
      }
      bar={
        <SheetBar
          lines={[rest, ...(oneWay && chosen ? [answerConfirm(chosen.label)] : [])].filter((each) => each !== null)}
          shown={armed ? 1 : 0}
          error={press.error}
          quiet={
            choice !== null && !oneWay ? (
              <ShowBack
                threadId={threadId}
                note={typed}
                clearNote={() => setNote("")}
                sendBack={(words, showId) => rpc.call("decision_answer", { ...answerInput(threadId, decision, choice, words), showId })}
                disabled={press.pending}
              />
            ) : null
          }
        >
          {chosen ? (
            <Button kind="primary" armed={armed} pending={press.pending} disabled={press.pending} onClick={answer}>
              Answer: {chosen.label}
            </Button>
          ) : (
            // Not faded: it says what the press waits for, so it must read.
            <Button aria-disabled="true">Pick one first</Button>
          )}
        </SheetBar>
      }
    />
  );
}

/** The first question that waits: one at a time, each mounted anew, so no pick carries to the next. */
export const question: AskSheet = ({ threadId, task }) => {
  const waiting = waitingDecisions(task);
  const [first] = waiting;
  return first ? <QuestionSheet key={first.id} threadId={threadId} task={task} decision={first} more={waiting.length - 1} /> : null;
};
