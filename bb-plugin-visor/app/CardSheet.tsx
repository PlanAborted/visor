// A card of bb's own on the sheet: an access the session asks for, or a question it asks in its chat. The press answers
// bb's card itself, so the session goes on from there. A card another plugin draws is answered in the chat.
import { useCallback, useEffect, useState } from "react";
import { experimental_useSidebarThreads as useSidebarThreads, useBbNavigate, useSdk } from "@get-bb/plugin-sdk/app";
import { accessAnswer, answered, cardSaid, cardsWaiting, DECISION_SAID, questionsAnswer, type BbCard, type CardAnswer, type Picked } from "../read/bbcard";
import { agoAt } from "../read/time";
import { useLastRead, useMinute } from "./data";
import { useLive } from "./live";
import { Button, Markdown, NoteField, reasonOf, Sheet, SheetBar, SheetChoice, SheetCode, SheetPart, SheetQuestion, SheetQuestions, useAct, Written } from "./ui";

type CardRead = { card: BbCard | null | undefined; failed: string | null };
/** A tap aimed at what stood in a card's place gives no access: its presses take none for this long after it shows. Our choice, not measured. */
const CARD_STILL_MS = 500;

/** The card that waits in a thread, the oldest first; undefined until it is read. `again` reads it once more. */
function useCard(threadId: string): CardRead & { again: () => void } {
  const sdk = useSdk();
  const [read, setRead] = useState<CardRead>({ card: undefined, failed: null });
  const asks = useSidebarThreads().threads.find((thread) => thread.id === threadId)?.hasPendingInteraction === true;
  const lastRead = useLastRead();
  const load = useCallback(() => {
    lastRead(() => sdk.threads.interactions.list({ threadId })).then(
      // A card just answered stays drawn as answered until the next one comes or the ask leaves the list.
      (cards) => setRead((was) => ({ card: cardsWaiting(cards)[0] ?? was.card ?? null, failed: null })),
      (cause: unknown) => setRead((was) => ({ card: was.card, failed: reasonOf(cause) })),
    );
  }, [sdk, threadId, lastRead]);
  // bb says that a card came or went on the thread itself.
  useEffect(load, [load, asks]);
  useLive([], load);
  return { ...read, again: load };
}

const NOTHING: Picked[string] = { selected: [], text: "" };
const FOLLOWS = "Claude goes on once you answer.";

export function CardSheet({ threadId }: { threadId: string }) {
  const { card, failed, again } = useCard(threadId);
  if (card) return <OneCard key={card.id} threadId={threadId} card={card} onAnswered={again} />;
  if (card === undefined && !failed) return <Sheet calm quiet={["Claude asks in the chat"]} question="Reading what Claude asks" bar={null} />;
  // Not read, or a card another plugin holds: the chat has it either way.
  return <ChatSheet threadId={threadId} question="Claude waits for your answer in the chat" why={failed ? `The card is not read: ${failed}` : null} quiet="Claude asks in the chat" />;
}

function ChatSheet({ threadId, question, why, quiet }: { threadId: string; question: string; why: string | null; quiet: string }) {
  const navigate = useBbNavigate();
  return <Sheet quiet={[quiet]} question={question} why={why} bar={<SheetBar lines={[FOLLOWS]}><Button kind="primary" onClick={() => navigate.toThread(threadId)}>Open the chat</Button></SheetBar>} />;
}

function OneCard({ threadId, card, onAnswered }: { threadId: string; card: BbCard; onAnswered: () => void }) {
  const sdk = useSdk();
  const now = useMinute();
  const press = useAct();
  const [picked, setPicked] = useState<Picked>({});
  const [still, setStill] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setStill(false), CARD_STILL_MS);
    return () => clearTimeout(timer);
  }, []);
  const said = cardSaid(card);
  const age = agoAt(card.createdAt, now);
  const send = (resolution: CardAnswer) => press.run(async () => {
    await sdk.threads.interactions.resolve({ threadId, interactionId: card.id, resolution });
    onAnswered();
  }, { keep: true });
  const sent = still || press.pendingOn() || press.doneOn();
  if (said.kind === "chat") return <ChatSheet threadId={threadId} question={said.question} why={null} quiet={`Claude asks in the chat, ${age}`} />;
  if (said.kind === "access") {
    const [main, ...others] = (["allow_once", "allow_for_session", "deny"] as const).filter((each) => said.decisions.includes(each));
    return (
      <Sheet
        quiet={["Claude asks for access", age]}
        question={said.question}
        why={said.why ? <Written>{said.why}</Written> : null}
        proof={said.shows ? <SheetPart label="What it asks for">{said.written ? <Markdown content={said.shows} /> : <SheetCode>{said.shows}</SheetCode>}</SheetPart> : null}
        bar={
          <SheetBar lines={[FOLLOWS]} error={press.error} quiet={others.map((each) => <Button key={each} kind="quiet" disabled={sent} onClick={() => send(accessAnswer(card, each))}>{DECISION_SAID[each]}</Button>)}>
            {main ? <Button kind="primary" pending={press.pending} disabled={sent} onClick={() => send(accessAnswer(card, main))}>{DECISION_SAID[main]}</Button> : null}
          </SheetBar>
        }
      />
    );
  }
  const { questions } = said;
  const pick = (id: string, change: Partial<Picked[string]>) => setPicked((all) => ({ ...all, [id]: { ...(all[id] ?? NOTHING), ...change } }));
  const [first] = questions;
  const alone = questions.length === 1;
  const fields = questions.map((question) => {
    const { selected, text } = picked[question.id] ?? NOTHING;
    const options = question.options ?? [];
    return (
      <SheetQuestion key={question.id} label={alone ? null : question.prompt}>
        {options.length > 0 ? (
          <SheetChoice
            label={question.prompt}
            options={options.map((option) => ({ label: option.label, effect: option.description }))}
            choice={question.multiSelect ? options.flatMap((option, index) => (selected.includes(option.value) ? [index] : [])) : options.findIndex((option) => selected[0] === option.value)}
            locked={sent}
            onChoose={(index) => {
              const { value } = options[index]!;
              pick(question.id, { selected: !question.multiSelect ? [value] : selected.includes(value) ? selected.filter((each) => each !== value) : [...selected, value] });
            }}
          />
        ) : null}
        {question.allowFreeText || options.length === 0 ? <NoteField value={text} disabled={sent} onChange={(event) => pick(question.id, { text: event.target.value })} placeholder={options.length > 0 ? "Or in your own words" : "Your answer"} aria-label={question.prompt} /> : null}
      </SheetQuestion>
    );
  });
  return (
    <Sheet
      quiet={["Claude asks in the chat", age]}
      question={alone ? first!.prompt : `Claude asks ${questions.length} questions`}
      choice={<SheetQuestions>{fields}</SheetQuestions>}
      bar={
        <SheetBar lines={[FOLLOWS]} error={press.error}>
          {answered(questions, picked) ? <Button kind="primary" pending={press.pending} disabled={sent} onClick={() => send(questionsAnswer(questions, picked))}>Answer</Button> : <Button aria-disabled="true">Answer it first</Button>}
        </SheetBar>
      }
    />
  );
}
