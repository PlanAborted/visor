// A card of the chief's own (visor_chief_ask): its sheet in the list of what waits on the user, and the same sheet inside
// the chief's message, where its ::ask line stands (StatusLine.tsx). Both read the chief's state, so a card answered in one place reads
// answered in the other.
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import type { ChiefAsk } from "../model";
import { useMinute } from "./data";
import { whenSaid } from "../read/time";
import { PickSheet, undoOf } from "./asks/pick";
import { useQuietLine } from "./asks/parts";
import { DecidedSheet, Sheet, SheetInMessage } from "./ui";

/** A card that waits, on its sheet. */
export function ChiefAskSheet({ ask }: { ask: ChiefAsk }) {
  const rpc = useRpc<typeof rpcContract>();
  const quiet = useQuietLine("Question from the chief", ask.askedAt, undoOf(ask));
  return <PickSheet asked={ask} quiet={quiet} question={ask.question} follows="The chief acts on your answer." send={(choice, note) => rpc.call("chief_answer", { id: ask.id, choice, note })} />;
}

/** A card that no longer waits: what the user answered, or why the chief closed it. */
function SettledSheet({ ask }: { ask: ChiefAsk }) {
  const now = useMinute();
  if (ask.status === "withdrawn") return <Sheet calm quiet={["The chief closed this question"]} question={ask.question} why={ask.why} bar={null} />;
  const picked = ask.choice === null ? null : ask.options[ask.choice]!.label;
  const line = ask.answeredAt === null ? "You answered" : `You answered ${whenSaid(ask.answeredAt, now)}`;
  return (
    <DecidedSheet.Provider value={{ line, answer: picked ?? ask.note, words: picked && ask.note ? { label: "You wrote", text: ask.note } : null, bar: null }}>
      <Sheet quiet={[]} question={ask.question} bar={null} />
    </DecidedSheet.Provider>
  );
}

/** A card as the chief's message draws it: to answer while it waits, then with what was answered. */
export function AskInMessage({ ask }: { ask: ChiefAsk }) {
  return <SheetInMessage>{ask.status === "waiting" ? <ChiefAskSheet key={ask.id} ask={ask} /> : <SettledSheet ask={ask} />}</SheetInMessage>;
}
