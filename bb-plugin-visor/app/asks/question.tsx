// A question of the session's on the sheet, and the example the other kinds follow. Nothing is picked beforehand.
// The recommended option says why it is, and the bar says what follows. Answer names the option it sends; when a revert
// does not undo the choice, it takes a second press.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../server";
import type { Decision, Task } from "../../model";
import { questionFollows } from "../../read/follows";
import { restsOf } from "../../read/grounding";
import { waitingDecisions } from "../../read/held";
import { answerConfirm, answerInput } from "../../read/presses";
import { uncheckedRests } from "../../read/sheets";
import { ShowBack } from "../ShowAction";
import { PartRows, useSwarmParts } from "../swarm";
import { Button, ClaimRow, Claims, NoteField, OwnWordsPress, Sheet, SheetBar, SheetChoice, SheetPart, SheetQuestion, useAct } from "../ui";
import { restsPart, undone, useQuietLine, warned, wordForWord } from "./parts";
import type { AskSheet } from "./sheet";

/** Whether a revert undoes the choice, as the quiet line says it; null when the choice changes no code. */
function undoOf(decision: Decision) {
  if (decision.reversible === null) return null;
  if (decision.reversible) return undone("You can change it later");
  return warned();
}

function QuestionSheet({ threadId, task, decision }: { threadId: string; task: Task; decision: Decision }) {
  const rpc = useRpc<typeof rpcContract>();
  const [choice, setChoice] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [writing, setWriting] = useState(false);
  const press = useAct();
  const armed = press.armedOn();
  const oneWay = decision.reversible === false;
  const chosen = choice === null ? null : decision.options[choice];
  const typed = note.trim();
  const rests = restsOf(task.grounding, decision.rests);
  const quiet = useQuietLine(decision.part ? `Question from ${decision.part}` : "Question", decision.askedAt, undoOf(decision));
  const answer = () => {
    const take = () => rpc.call("decision_answer", answerInput(threadId, decision, choice, typed === "" ? null : typed));
    if (oneWay) press.confirm(take);
    else press.run(take);
  };
  const others = useSwarmParts(task).filter((part) => part.name !== decision.part);
  const follows = questionFollows(task, decision);
  // A switch card rests on no fact.
  const unchecked = decision.toChange === null ? uncheckedRests(task.grounding, decision.rests) : null;
  return (
    <Sheet
      quiet={quiet}
      question={decision.plain ?? decision.question}
      why={decision.whyNow}
      choice={
        <SheetQuestion>
          <SheetChoice
            label={decision.plain ?? decision.question}
            options={decision.options}
            recommended={0}
            reason={decision.reason}
            choice={choice}
            locked={press.pending}
            onChoose={(index) => {
              setChoice(index);
              if (armed) press.reset();
            }}
          />
          {/* A switch card is made or not: it takes no other answer. */}
          {decision.toChange === null && !writing ? <OwnWordsPress disabled={press.pending} onClick={() => setWriting(true)}>Say it in your own words</OwnWordsPress> : null}
        </SheetQuestion>
      }
      unchecked={unchecked ? <Claims><ClaimRow state="unchecked" claim={unchecked} /></Claims> : null}
      proof={decision.part && others.length > 0 ? <SheetPart label="Meanwhile"><PartRows parts={others} /></SheetPart> : null}
      behind={[restsPart(threadId, rests), decision.plain ? wordForWord("The question in Claude's exact words", decision.question) : null]}
      bar={
        <SheetBar
          field={writing ? <NoteField autoFocus value={note} disabled={press.pending} onChange={(event) => {
            setNote(event.target.value);
            // The words changed after the first press: the second one would send others than it armed on.
            if (armed) press.reset();
          }} placeholder={chosen ? "What goes with your pick" : "Your answer"} aria-label="Your answer" /> : null}
          lines={[oneWay ? `You cannot undo this answer. ${follows}` : follows, ...(oneWay ? [answerConfirm(chosen?.label ?? "your words")] : [])]}
          shown={armed ? 1 : 0}
          error={press.error}
          quiet={
            writing ? (
              <>
                {oneWay ? null : (
                  <ShowBack
                    threadId={threadId}
                    note={typed}
                    clearNote={() => setNote("")}
                    sendBack={(words, showId) => rpc.call("decision_answer", { ...answerInput(threadId, decision, choice, words), showId })}
                    disabled={press.pending}
                  />
                )}
                <Button kind="quiet" disabled={press.pending} onClick={() => { setWriting(false); setNote(""); press.reset(); }}>Never mind</Button>
              </>
            ) : null
          }
        >
          {chosen || typed ? (
            <Button kind="primary" armed={armed} pending={press.pending} disabled={press.pending} onClick={answer}>
              {chosen ? `Answer: ${chosen.label}` : "Answer in your words"}
            </Button>
          ) : (
            // Not faded: it says what the press waits for, so it must read.
            <Button aria-disabled="true">{writing ? "Write it first" : "Pick one first"}</Button>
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
