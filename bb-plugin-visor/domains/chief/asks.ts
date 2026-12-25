// The chief's own cards: the questions it puts to the user with visor_chief_ask, kept beside its other state, as its
// thread carries no task. The user's press answers one, and stands in the decision record as a press on a task's card
// does, so the chief can start or tell work on it (tools/kit.ts, pressedByUser).
import { randomUUID } from "node:crypto";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { CHIEF_CHANGED, chiefAskSchema, itemKey, type ChiefAsk, type RpcInput } from "../../model/index.js";
import { channelsOn, messageOf, push, serial, USER_ANSWERED, type Notice } from "../../kernel/index.js";
import type { Records } from "../decisions/index.js";

const ASKS_KEY = "chief-asks";
/** How many settled cards are kept, newest last, so a message of the chief still draws the answer of its card. Our choice, not measured. */
const SETTLED_KEPT = 50;
/** How long a card's id is, as a task's question's: short enough to stand in a line of the chief's message. */
const ID_LENGTH = 8;
/** The chief's name on the notification and in the decision record. */
export const CHIEF_NAME = "The chief";

/** What the chief gives of a card. */
export type Asked = Pick<ChiefAsk, "question" | "short" | "options" | "whyNow" | "reason" | "reversible">;

export interface AsksDeps {
  bb: BbPluginApi;
  records: Records;
  /** The chief's thread; null while there is none. */
  chiefId(): string | null;
}

export function createAsks({ bb, records, chiefId }: AsksDeps) {
  // One turn at a time: two presses on one card, from two devices, answer it once.
  const turn = serial();
  /** Every card kept. One that cannot be read is said in the log and left out: it never takes the rest of On you with it. */
  async function all(): Promise<ChiefAsk[]> {
    const stored = z.array(z.unknown()).parse((await bb.storage.kv.get<unknown>(ASKS_KEY)) ?? []);
    return stored.flatMap((each) => {
      const read = chiefAskSchema.safeParse(each);
      if (!read.success) bb.log.warn(`a card of the chief's cannot be read and is left out: ${read.error.message}`);
      return read.success ? [read.data] : [];
    });
  }
  async function keep(asks: readonly ChiefAsk[]): Promise<void> {
    const settled = asks.filter((each) => each.status !== "waiting").slice(-SETTLED_KEPT);
    await bb.storage.kv.set(ASKS_KEY, asks.filter((each) => each.status === "waiting" || settled.includes(each)));
    bb.realtime.publish(CHIEF_CHANGED, {});
  }
  /** Change one waiting card, or throw why it takes no change. */
  async function settle(id: string, change: (ask: ChiefAsk) => Promise<ChiefAsk>): Promise<ChiefAsk> {
    return turn(ASKS_KEY, async () => {
      const asks = await all();
      const ask = asks.find((each) => each.id === id);
      if (!ask) throw new Error(`No card ${id} of the chief's.`);
      if (ask.status === "answered") throw new Error("That question is already answered");
      if (ask.status === "withdrawn") throw new Error(`The chief closed that question: ${ask.why ?? "no reason kept"}`);
      const next = await change(ask);
      await keep(asks.map((each) => (each.id === id ? next : each)));
      return next;
    });
  }

  /** Put a card in the user's On you, and notify them once. bb's own notices of the chief are muted. */
  async function ask(asked: Asked): Promise<ChiefAsk> {
    const put = chiefAskSchema.parse({ ...asked, id: randomUUID().slice(0, ID_LENGTH), status: "waiting", askedAt: Date.now() });
    await turn(ASKS_KEY, async () => keep([...(await all()), put]));
    const threadId = chiefId();
    // The card stands in On you whatever the notification does.
    void (async () => {
      if (threadId && (await channelsOn(bb))) await push(bb, { title: CHIEF_NAME, body: put.short, threadId });
    })().catch((cause) => bb.log.warn(`the chief's card ${put.id} not notified: ${messageOf(cause)}`));
    return put;
  }

  /** The user's press on a card, and what the chief is told of it. The record comes first: the chief acts on it by the card's id. */
  async function answer({ id, choice, note }: RpcInput<"chief_answer">): Promise<Notice> {
    const answered = await settle(id, async (ask) => {
      const option = choice === null ? null : ask.options[choice];
      if (choice !== null && !option) throw new Error(`No option ${choice + 1}`);
      const own = option ? null : note;
      if (!option && !own) throw new Error("Write your answer, or pick an option");
      await records.add([
        {
          threadId: chiefId(),
          task: CHIEF_NAME,
          item: itemKey("question", id),
          kind: "question",
          question: ask.question,
          options: ask.options.map((each) => each.label),
          choice: option?.label ?? own!,
          recommended: option ? choice === 0 : null,
          note: option ? note : null,
          reversible: ask.reversible,
          source: null,
        },
      ]);
      return { ...ask, status: "answered" as const, choice, note, answeredAt: Date.now() };
    });
    const option = answered.choice === null ? null : answered.options[answered.choice];
    return {
      title: `${USER_ANSWERED}: ${answered.question}`,
      lines: [
        option ? `The answer: ${option.label}.` : `The answer, in the user's own words, with no option picked: ${note}`,
        ...(note && option ? [`The user's note: ${note}`] : []),
      ],
      next: `Act on it now. Where it starts work or goes to a task, give ${id} as press.`,
    };
  }

  /** The chief takes back a card the user answered in the chat, or that no longer applies. */
  const close = (id: string, why: string) => settle(id, async (ask) => ({ ...ask, status: "withdrawn" as const, why }));

  return { all, ask, answer, close };
}
export type ChiefAsks = ReturnType<typeof createAsks>;
