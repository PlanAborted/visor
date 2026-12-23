// A question of the session's on the new sheet, and the example the other kinds follow. Nothing is picked beforehand.
// The recommended option says why it is, and the bar says what follows. Answer names the option it sends; when a revert
// does not undo the choice, it takes a second press.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import type { Decision, Grounding, Task } from "../../model";
import { count } from "../../model";
import { questionFollows } from "../../read/follows";
import { restsOf, unknownIn } from "../../read/grounding";
import { waitingDecisions } from "../../read/held";
import { answerConfirm, answerInput } from "../../read/presses";
import { useMinute } from "../data";
import { ago } from "../frame";
import { SourceProof } from "../Grounding";
import { ShowBack } from "../ShowAction";
import { Button, ClaimRow, Claims, Disclosure, NoteField, Sheet, SheetBar, SheetChoice, SheetPart, sheetInk, sheetType, tone, useAct } from "../ui";
import type { AskSheet } from "./sheet";

/** The last row: the user's own words are the answer, with no option picked. */
const OWN_WORDS = { label: "In your own words", effect: "Claude gets what you write as your answer, and none of the options." };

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

function QuestionSheet({ threadId, task, decision }: { threadId: string; task: Task; decision: Decision }) {
  useMinute();
  const rpc = useRpc<typeof rpcContract>();
  const [choice, setChoice] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const press = useAct();
  const armed = press.armedOn();
  const oneWay = decision.reversible === false;
  // A switch card is made or not: it takes no other answer.
  const rows = decision.toChange === null ? [...decision.options, OWN_WORDS] : decision.options;
  const chosen = choice === null ? null : rows[choice];
  const own = chosen === OWN_WORDS;
  const typed = note.trim();
  const rests = restsOf(task.grounding, decision.rests);
  const undo = undoOf(decision);
  const answer = () => {
    const take = () => rpc.call("decision_answer", answerInput(threadId, decision, own ? null : choice, typed === "" ? null : typed));
    if (oneWay) press.confirm(take);
    else press.run(take);
  };
  const follows = questionFollows(task, decision);
  return (
    <Sheet
      quiet={["Question", `${ago(decision.askedAt)} ago`, ...(undo ? [undo] : [])]}
      question={decision.plain ?? decision.question}
      why={decision.whyNow}
      unchecked={uncheckedOf(decision, task.grounding)}
      choice={
        <div className="flex flex-col">
          <SheetChoice
            label={decision.plain ?? decision.question}
            options={rows}
            recommended={0}
            reason={decision.reason}
            choice={choice}
            locked={press.pending}
            onChoose={(index) => {
              setChoice(index);
              if (armed) press.reset();
            }}
          />
          {own ? (
            <NoteField autoFocus value={note} onChange={(event) => setNote(event.target.value)} placeholder="Your answer" aria-label="Your answer" />
          ) : (
            <Disclosure label={<span className={cn(sheetType.aside, sheetInk[2])}>Add a note to your answer</span>}>
              <NoteField value={note} onChange={(event) => setNote(event.target.value)} placeholder="Your note goes with the option you pick" aria-label="Note" />
            </Disclosure>
          )}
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
          lines={[oneWay ? `You cannot undo this answer: press Answer, then Confirm. ${follows}` : follows, ...(oneWay && chosen ? [answerConfirm(chosen.label)] : [])]}
          shown={armed ? 1 : 0}
          error={press.error}
          quiet={
            choice !== null && !oneWay ? (
              <ShowBack
                threadId={threadId}
                note={typed}
                clearNote={() => setNote("")}
                sendBack={(words, showId) => rpc.call("decision_answer", { ...answerInput(threadId, decision, own ? null : choice, words), showId })}
                disabled={press.pending}
              />
            ) : null
          }
        >
          {chosen && (!own || typed) ? (
            <Button kind="primary" armed={armed} pending={press.pending} disabled={press.pending} onClick={answer}>
              {own ? "Answer in your words" : `Answer: ${chosen.label}`}
            </Button>
          ) : (
            // Not faded: it says what the press waits for, so it must read.
            <Button aria-disabled="true">{own ? "Write your answer first" : "Pick one first"}</Button>
          )}
        </SheetBar>
      }
    />
  );
}

/** The first question that waits: one at a time, each mounted anew, so no pick carries to the next. */
export const question: AskSheet = ({ threadId, task }) => {
  const first = waitingDecisions(task).find((each) => each.command === null);
  return first ? <QuestionSheet key={first.id} threadId={threadId} task={task} decision={first} /> : null;
};
