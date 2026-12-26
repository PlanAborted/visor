// A question of the session's on the sheet, and the example the other kinds follow: the shared sheet of a question with
// options (pick.tsx), with the facts it rests on and the question in Claude's own words behind it.
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../server";
import type { Decision, Task } from "../../model";
import { questionFollows } from "../../read/follows";
import { restsOf } from "../../read/grounding";
import { waitingDecisions } from "../../read/held";
import { answerInput } from "../../read/presses";
import { uncheckedRests } from "../../read/sheets";
import { ShowBack } from "../ShowAction";
import { PartRows, useSwarmParts } from "../swarm";
import { ClaimRow, Claims, SheetPart } from "../ui";
import { asClaudeAsked, EarlierDecision, restsPart, useQuietLine } from "./parts";
import { PickSheet, undoOf } from "./pick";
import type { AskSheet } from "./sheet";

function QuestionSheet({ threadId, task, decision }: { threadId: string; task: Task; decision: Decision }) {
  const rpc = useRpc<typeof rpcContract>();
  const quiet = useQuietLine(decision.part ? `Question from ${decision.part}` : "Question", decision.askedAt, undoOf(decision));
  const others = useSwarmParts(task).filter((part) => part.name !== decision.part);
  // A switch card rests on no fact.
  const unchecked = decision.toChange === null ? uncheckedRests(task.grounding, decision.rests) : null;
  return (
    <PickSheet
      asked={decision}
      quiet={quiet}
      question={decision.plain ?? decision.question}
      follows={questionFollows(task, decision)}
      // A switch card is made or not: it takes no other answer.
      ownWords={decision.toChange === null}
      send={(choice, note) => rpc.call("decision_answer", answerInput(threadId, decision, choice, note))}
      beside={(typed, choice, clearNote, disabled) => (
        <ShowBack
          threadId={threadId}
          note={typed}
          clearNote={clearNote}
          sendBack={(words, showId) => rpc.call("decision_answer", { ...answerInput(threadId, decision, choice, words), showId })}
          disabled={disabled}
        />
      )}
      unchecked={unchecked ? <Claims><ClaimRow state="unchecked" claim={unchecked} /></Claims> : null}
      proof={
        <>
          <EarlierDecision id={decision.precedent} />
          {decision.part && others.length > 0 ? <SheetPart label="Meanwhile"><PartRows parts={others} /></SheetPart> : null}
        </>
      }
      behind={[restsPart(threadId, restsOf(task.grounding, decision.rests)), decision.plain ? asClaudeAsked(decision.question) : null]}
    />
  );
}

/** The first question that waits: one at a time, each mounted anew, so no pick carries to the next. */
export const question: AskSheet = ({ threadId, task }) => {
  const first = waitingDecisions(task).find((each) => each.command === null);
  return first ? <QuestionSheet key={first.id} threadId={threadId} task={task} decision={first} /> : null;
};
