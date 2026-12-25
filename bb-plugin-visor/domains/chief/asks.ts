// The chief's own cards: the questions it puts to the user with visor_chief_ask, kept beside its other state, as its
// thread carries no task. The user's press answers one, and stands in the decision record as a press on a task's card
// does, so the chief can start or tell work on it (tools/kit.ts, pressedByUser).
import { randomUUID } from "node:crypto";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { CHIEF_CHANGED, CHIEF_NAME, chiefAskSchema, itemKey, type ChiefAsk, type RpcInput } from "../../model/index.js";
import { channelsOn, messageOf, push, serial, USER_ANSWERED, type Notice } from "../../kernel/index.js";
import type { Records } from "../decisions/index.js";

const ASKS_KEY = "chief-asks";
/** How many settled cards are kept, newest last, so a message of the chief still draws the answer of its card. Our choice, not measured. */
const SETTLED_KEPT = 50;
/** How much of what cannot be read the log shows, as the task store's own warning. */
const LOGGED = 300;
/** How long a card's id is, as a task's question's: short enough to stand in a line of the chief's message. */
const ID_LENGTH = 8;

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
  /** What is kept: each card, and the values no card can be read from, which a write keeps as they are. */
  async function read(): Promise<{ asks: ChiefAsk[]; unread: unknown[] }> {
    const stored = (await bb.storage.kv.get<unknown>(ASKS_KEY)) ?? [];
    const each = (Array.isArray(stored) ? stored : [stored]).map((value: unknown) => ({ value, card: chiefAskSchema.safeParse(value) }));
    const unread = each.filter(({ card }) => !card.success).map(({ value }) => value);
    if (unread.length > 0) bb.log.warn(`${unread.length} of the chief's cards cannot be read; the stored values stay: ${JSON.stringify(unread).slice(0, LOGGED)}`);
    return { asks: each.flatMap(({ card }) => (card.success ? [card.data] : [])), unread };
  }
  /** Every card that can be read. One that cannot never takes the rest of On you with it. */
  const all = async (): Promise<ChiefAsk[]> => (await read()).asks;
  /** Change the cards kept, one change at a time. */
  function change(next: (asks: ChiefAsk[]) => Promise<ChiefAsk[]> | ChiefAsk[]): Promise<void> {
    return turn(ASKS_KEY, async () => {
      const { asks, unread } = await read();
      const kept = await next(asks);
      const settled = kept.filter((each) => each.status !== "waiting").slice(-SETTLED_KEPT);
      await bb.storage.kv.set(ASKS_KEY, [...unread, ...kept.filter((each) => each.status === "waiting" || settled.includes(each))]);
      bb.realtime.publish(CHIEF_CHANGED, {});
    });
  }
  /** Change one waiting card, or throw why it takes no change. */
  async function settle(id: string, to: (ask: ChiefAsk) => Promise<ChiefAsk>): Promise<ChiefAsk> {
    let settled: ChiefAsk | null = null;
    await change(async (asks) => {
      const ask = asks.find((each) => each.id === id);
      if (!ask) throw new Error(`No card ${id} of the chief's.`);
      if (ask.status === "answered") throw new Error("That question is already answered");
      if (ask.status === "withdrawn") throw new Error(`The chief closed that question: ${ask.why ?? "no reason kept"}`);
      const next = await to(ask);
      settled = next;
      return asks.map((each) => (each.id === id ? next : each));
    });
    return settled!;
  }

  /** Put a card in the user's On you, and notify them once. bb's own notices of the chief are muted. */
  async function ask(asked: Asked): Promise<ChiefAsk> {
    const put = chiefAskSchema.parse({ ...asked, id: randomUUID().slice(0, ID_LENGTH), status: "waiting", askedAt: Date.now() });
    await change((asks) => [...asks, put]);
    const threadId = chiefId();
    // The card stands in On you whatever the notification does.
    void (async () => {
      if (threadId && (await channelsOn(bb))) await push(bb, { title: CHIEF_NAME, body: put.short, threadId });
    })().catch((cause) => bb.log.warn(`the chief's card ${put.id} not notified: ${messageOf(cause)}`));
    return put;
  }

  /** The user's press on a card, and what the chief is told of it. The record comes first: the chief acts on it by the card's id. */
  async function answer({ id, choice, note }: RpcInput<"chief_answer">): Promise<Notice> {
    if (!chiefId()) throw new Error("There is no chief to take the answer yet");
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

  /** The chief was told of a card's answer. */
  const told = (id: string) => change((asks) => asks.map((each) => (each.id === id ? { ...each, told: true } : each)));

  return { all, ask, answer, close, told };
}
export type ChiefAsks = ReturnType<typeof createAsks>;
