// The sheet of a question with options, whoever asks it: a task's session (question.tsx) or the chief (ChiefAsk.tsx).
// Nothing is picked beforehand. The recommended option says why it is, and the bar says what follows. Answer names the
// option it sends; when nothing undoes the choice, it takes a second press.
import { useState, type ReactNode } from "react";
import type { Decision } from "../../model";
import { effectSaid } from "../../read/decided";
import { answerConfirm } from "../../read/presses";
import { plainWords } from "../../read/spoken";
import { Button, NoteField, OwnWordsPress, Sheet, SheetBar, SheetChoice, SheetQuestion, useAct, type FoldPart, type Loud } from "../ui";
import { undone, warned } from "./parts";

/** Whether the choice can be undone, as the quiet line says it; null when it changes nothing by itself. */
export function undoOf({ reversible }: Pick<Decision, "reversible">) {
  if (reversible === null) return null;
  if (reversible) return undone("You can change it later");
  return warned();
}

export interface PickSheetProps {
  asked: Pick<Decision, "whyNow" | "reason" | "reversible"> & { options: readonly { label: string; effect: string; replaces?: boolean }[] };
  quiet: (ReactNode | Loud)[];
  question: string;
  /** What follows the press, in one sentence. */
  follows: string;
  /** Whether the user can answer in their own words, alone or beside a pick. */
  ownWords?: boolean;
  /** Send the answer: the option picked, or null for the user's own words alone. */
  send: (choice: number | null, note: string | null) => Promise<unknown>;
  /** What stands beside the field of own words, given what is typed there and the pick. */
  beside?: (typed: string, choice: number | null, clear: () => void, disabled: boolean) => ReactNode;
  unchecked?: ReactNode;
  proof?: ReactNode;
  behind?: readonly (FoldPart | null)[];
}

export function PickSheet({ asked, quiet, question, follows, ownWords = true, send, beside, unchecked = null, proof = null, behind = [] }: PickSheetProps) {
  const [choice, setChoice] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [writing, setWriting] = useState(false);
  const press = useAct();
  const armed = press.armedOn();
  const oneWay = asked.reversible === false;
  const chosen = choice === null ? null : asked.options[choice];
  const typed = note.trim();
  const answer = () => {
    const take = () => send(choice, typed === "" ? null : typed);
    if (oneWay) press.confirm(take);
    else press.run(take);
  };
  return (
    <Sheet
      quiet={quiet}
      question={question}
      why={asked.whyNow}
      choice={
        <SheetQuestion>
          <SheetChoice
            label={question}
            options={asked.options.map((option) => ({ label: option.label, effect: effectSaid(option) }))}
            recommended={0}
            reason={asked.reason}
            choice={choice}
            locked={press.pending}
            onChoose={(index) => {
              setChoice(index);
              if (armed) press.reset();
            }}
          />
          {ownWords && !writing ? <OwnWordsPress disabled={press.pending} onClick={() => setWriting(true)}>Say it in your own words</OwnWordsPress> : null}
        </SheetQuestion>
      }
      unchecked={unchecked}
      proof={proof}
      behind={behind}
      bar={
        // A key for each of its forms, as in go.tsx: once Never mind is gone, Answer can stand where it was.
        <SheetBar
          key={writing ? "words" : "pick"}
          field={writing ? <NoteField autoFocus value={note} disabled={press.pending} onChange={(event) => {
            setNote(event.target.value);
            // The words changed after the first press: the second one would send others than it armed on.
            if (armed) press.reset();
          }} placeholder={chosen ? "What goes with your pick" : "Your answer"} aria-label="Your answer" /> : null}
          lines={[oneWay ? `You cannot undo this answer. ${follows}` : follows, ...(oneWay ? [answerConfirm(chosen ? plainWords(chosen.label) : "your words")] : [])]}
          shown={armed ? 1 : 0}
          error={press.error}
          quiet={
            writing ? (
              <>
                {oneWay ? null : beside?.(typed, choice, () => setNote(""), press.pending)}
                <Button kind="quiet" disabled={press.pending} onClick={() => { setWriting(false); setNote(""); press.reset(); }}>Never mind</Button>
              </>
            ) : null
          }
        >
          {chosen || typed ? (
            <Button kind="primary" armed={armed} pending={press.pending} disabled={press.pending} onClick={answer}>
              {chosen ? `Answer: ${plainWords(chosen.label)}` : "Answer in your words"}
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
