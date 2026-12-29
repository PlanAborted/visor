// What the chief keeps: its thread, what it brought to the user, the user's
// Automatic switch, its notes, and each task's hold. Also how a task reads to the chief, and the
// user's Take it back on a decision the chief took in their place.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import {
  broughtSchema,
  handedSchema,
  CHIEF_CHANGED,
  type Brought,
  type ChiefState,
  type DecisionRecord,
  type Handed,
  HoldHow,
  parseItem,
  TAKEN_BACK,
  type Hold,
  RestOn,
  type Task,
} from "../../model/index.js";
import { alreadySent, isWorking, itemOf, MoveFact, moveOf, readsBackground, type Move } from "../../read/move.js";
import { readPartsIn } from "../../read/swarm.js";
import { isAutomaticAsk, pastGoes } from "../../read/asks.js";
import { chiefMay, type ChiefMay } from "../../read/chief.js";
import { messageOf } from "../../kernel/cli.js";
import { Speaker, type TalkLine } from "../../kernel/said.js";
import { push } from "../../kernel/push.js";
import { sentOnKey } from "../sessions/index.js";
import { askedAgain, overrules, pressedOn, reopen, setsOff } from "../../read/takeback.js";
import { writeAgain } from "../../read/withdraw.js";
import type { ChiefDeps } from "./index.js";
import { createAsks } from "./asks.js";
import { TaskEvent } from "./events.js";

const CHIEF_KEY = "chief";
const BROUGHT_KEY = "brought";
const LEAD_STANDS = "The lead's answer stands: its part is taken in, or a revert does not undo it. Tell the lead what to change.";
const MOVED_ON = "The task moved on since that was decided: nothing waits there to take back.";
const CARRY_KEY = "chief-carry";
const AUTOMATIC_KEY = "automatic";
/** The task events the chief has not read yet, oldest first: visor_chief_tasks gives them once and clears them. */
const HEARD_KEY = "chief-heard";
const heardSchema = z.array(z.object({ threadId: z.string(), event: z.enum(Object.values(TaskEvent) as [TaskEvent, ...TaskEvent[]]), at: z.number() })).catch([]);
export type Heard = z.infer<typeof heardSchema>[number];
/** How many unread task events are kept: a chief that never reads keeps the latest. */
const HEARD_KEPT = 200;
const carrySchema = z.array(z.string()).catch([]);
const TALK_KEY = "chief-talk";
const talkSchema = z.array(z.object({ who: z.enum([Speaker.User, Speaker.Agent]), text: z.string() })).catch([]);
const USER_RESUMES = "The user's word resumes you.";

/** Where the chief kept the user's standing rules, which the projects setting's takeTicket replaced. */
const RULES_KEY = "rules";
const keptRuleSchema = z.object({ kind: z.string(), folder: z.string().nullable() });
/**
 * Tell the user, once, of each take-ticket rule still kept: takeTicket lives in the laptop's
 * settings profile, outside the plugin's store. The key is removed once told, and kept while the
 * notification fails, so the next load tells them.
 */
export async function retireRules(bb: BbPluginApi): Promise<void> {
  const kept = await bb.storage.kv.get<unknown>(RULES_KEY);
  if (kept === undefined) return;
  const stored = z.array(z.unknown()).catch([]).parse(kept);
  const folders = new Set(
    stored.flatMap((each) => {
      const rule = keptRuleSchema.safeParse(each);
      return rule.success && rule.data.kind === "take-ticket" ? [rule.data.folder ?? "every project folder"] : [];
    }),
  );
  if (folders.size > 0) {
    await push(bb, {
      title: "Your take-ticket rule is now the takeTicket setting",
      body: `Set "takeTicket": true in the projects setting of this laptop's profile for ${[...folders].join(", ")}, and on each entry under it: the plugin keeps no standing rule any more.`,
    });
  }
  await bb.storage.kv.delete(RULES_KEY);
}
/** The item a task last handed to the chief: the plugin wakes it once per item (wake.ts). */
const wokeKey = (threadId: string) => `woke:${threadId}`;
const wokenSchema = handedSchema.extend({
  /** Whether the chief was told of it as its own to take, under Automatic: an item it saw Off wakes it once more On. */
  automatic: z.boolean(),
  /** Whether it was told of it once more, after a turn that left it. */
  again: z.boolean(),
  /** When it was handed or told, in ms: a turn that ended before that did not leave it. */
  at: z.number(),
});
export type Woken = z.infer<typeof wokenSchema>;

export async function automaticOf(bb: BbPluginApi): Promise<boolean> {
  return (await bb.storage.kv.get<boolean>(AUTOMATIC_KEY)) === true;
}

export async function createState(deps: ChiefDeps) {
  const { bb, records } = deps;
  // The chief's thread is read when the plugin loads: tool selection is synchronous.
  let chiefId = (await bb.storage.kv.get<{ threadId: string }>(CHIEF_KEY))?.threadId ?? null;
  // Its notes and its last talk with the user are read then too: they go into its instructions, which are built synchronously.
  let carry = carrySchema.parse((await bb.storage.kv.get<unknown>(CARRY_KEY)) ?? []);
  let talk: TalkLine[] = talkSchema.parse((await bb.storage.kv.get<unknown>(TALK_KEY)) ?? []);

  const asks = createAsks({ bb, records, chiefId: () => chiefId });

  async function brought(): Promise<Brought[]> {
    return z.array(broughtSchema).catch([]).parse((await bb.storage.kv.get<unknown>(BROUGHT_KEY)) ?? []);
  }
  async function unbring(threadId: string, item: string): Promise<void> {
    await bb.storage.kv.set(BROUGHT_KEY, (await brought()).filter((one) => !(one.threadId === threadId && one.item === item)));
  }
  async function bring(entry: Omit<Brought, "automatic">): Promise<void> {
    const rest = (await brought()).filter((one) => !(one.threadId === entry.threadId && one.item === entry.item));
    await bb.storage.kv.set(BROUGHT_KEY, [...rest, { ...entry, automatic: await automaticOf(bb) }].slice(-200));
  }
  // Each change of the heard list runs after the one before, so an event that lands during a read is never lost.
  let heardWrites: Promise<unknown> = Promise.resolve();
  function onHeard<T>(change: () => Promise<T>): Promise<T> {
    const next = heardWrites.then(change);
    heardWrites = next.catch(() => undefined);
    return next;
  }
  function hear(entry: Heard): Promise<void> {
    return onHeard(async () => {
      const kept = heardSchema.parse((await bb.storage.kv.get<unknown>(HEARD_KEY)) ?? []);
      await bb.storage.kv.set(HEARD_KEY, [...kept, entry].slice(-HEARD_KEPT));
    });
  }
  function takeHeard(): Promise<Heard[]> {
    return onHeard(async () => {
      const kept = heardSchema.parse((await bb.storage.kv.get<unknown>(HEARD_KEY)) ?? []);
      if (kept.length > 0) await bb.storage.kv.delete(HEARD_KEY);
      return kept;
    });
  }
  /** What the chief was handed of a task, or null: a value of an older shape reads as none, so its item is handed again. */
  async function woken(threadId: string): Promise<Woken | null> {
    return wokenSchema.nullable().catch(null).parse((await bb.storage.kv.get<unknown>(wokeKey(threadId))) ?? null);
  }
  /** Keep what the chief was handed of a task, or forget it with null; every row of it is read again. */
  async function setWoken(threadId: string, next: Woken | null): Promise<void> {
    if (next) await bb.storage.kv.set(wokeKey(threadId), next);
    else await bb.storage.kv.delete(wokeKey(threadId));
    bb.realtime.publish(CHIEF_CHANGED, {});
  }
  async function handed(): Promise<Record<string, Handed>> {
    const all = await Promise.all((await deps.openThreads()).map(async (id) => [id, await woken(id)] as const));
    return Object.fromEntries(all.flatMap(([id, one]) => (one ? [[id, { item: one.item, state: one.state }]] : [])));
  }
  async function state(): Promise<ChiefState> {
    return {
      threadId: chiefId,
      brought: await brought(),
      asks: await asks.all(),
      carry,
      sent: await deps.sentMoves(),
      handed: { ...(await handed()), ...(await deps.toldLeads()) },
      automatic: await automaticOf(bb),
      // A broken projects setting is told to the user once by the settings domain; the row then shows no crunch line.
      crunch: await deps.crunchFolders().catch((cause) => {
        bb.log.warn(`the folders in crunch mode are not read: ${messageOf(cause)}`);
        return [];
      }),
    };
  }

  /** A task as the chief reads it: where it stands and what the chief may do with it. */
  async function standing(threadId: string) {
    const read = await deps.readTask(threadId);
    const task = read && (await readPartsIn(read, deps.readTask));
    const thread = await bb.sdk.threads.get({ threadId });
    const working = isWorking(thread);
    // A held task stays held for the chief until the user's word resumes it (domains/sessions, resumeOnWord),
    // or, for a hold the chief took under Automatic, until the chief's own word does.
    const held = task?.hold?.how ?? null;
    const state = { working, pending: false, archived: Boolean(thread.archivedAt), turn: await deps.turnOf(threadId) };
    const automatic = (await automaticOf(bb)) && thread.parentThreadId === chiefId;
    // An ask the chief may take is open to it while the session works on, one that the user's rows hide then included.
    const own = task && pastGoes(task);
    const atRest = moveOf(own, { ...state, working: false });
    const now: Move = automatic && working && own && isAutomaticAsk(own, atRest) ? atRest : moveOf(own, state);
    const background = readsBackground(now) && (await deps.waitsOnBackground(threadId));
    const move = background ? moveOf(own, { ...state, background }) : now;
    const item = itemOf(own, move);
    // A task whose workspace bb could not set up takes no message: the chief neither presses nor decides on it.
    return { task, thread, state: { ...state, background }, move, item, held, may: held || task?.setupFailed ? null : chiefMay(own, move, automatic) };
  }
  /** A task's standing, or null when its thread is gone from this bb; any other failure is thrown, never read as no task. */
  async function standingOrGone(threadId: string) {
    const gone = await bb.sdk.threads.get({ threadId }).then(
      () => false,
      (cause) => {
        if (/\b404\b|not found/i.test(messageOf(cause))) return true;
        throw cause;
      },
    );
    return gone ? null : standing(threadId);
  }
  /** What the chief may do, in its own words: a rest for its word is its to answer, and a move the plugin sends on is its to steer once the session rests on it again. */
  const mayOf = async (id: string, each: { may: ChiefMay | null; move: Move; task: Task | null }) => {
    if (each.move.fact === MoveFact.rests && each.task?.rest?.on === RestOn.chief) return "steer";
    if (each.may !== "press") return each.may;
    return alreadySent(await bb.storage.kv.get<string>(sentOnKey(id)), each.move) ? "steer" : null;
  };
  const resumesOf = async (): Promise<Hold["resumes"]> => ((await automaticOf(bb)) ? "chief" : "user");

  async function handHoldsToUser(): Promise<void> {
    for (const id of await deps.openThreads()) {
      if ((await deps.readTask(id))?.hold?.resumes !== "chief") continue;
      // The page is answered already, so a press can give the holds back to the chief while this goes on.
      if (await automaticOf(bb)) return;
      await deps.updateTask(id, (latest) => (latest.hold?.resumes === "chief" ? { ...latest, hold: { ...latest.hold, resumes: "user" } } : latest));
    }
  }

  /**
   * Hold a task, or release it with null: a held task waits for the user's word, or the chief's own under Automatic.
   */
  async function hold(threadId: string, next: Hold | null): Promise<void> {
    if (!(await deps.readTask(threadId))) return;
    await deps.updateTask(threadId, (latest) => ({ ...latest, hold: next }));
  }

  /**
   * Pause a task at a safe point: the hold is written before the message, so its turn ends on a held task, which
   * nothing sends on. A session at rest gets no message. True when it was working. The user's own pause, from a
   * thread's menu, is theirs alone to resume, Automatic or not; its message still comes from the chief's thread, so
   * it never reads as their word that resumes the task. The pause then stops the task's landing, after the message, so
   * a stop that fails leaves no held session at work: a held task lands only after its resume.
   */
  async function pause(threadId: string, why: string, resumes = USER_RESUMES, by: Hold["by"] = "chief"): Promise<boolean> {
    const whose = by === "user" ? "user" : await resumesOf();
    await hold(threadId, { how: HoldHow.paused, by, why, at: Date.now(), resumes: whose, quote: null });
    const working = await rest(threadId, why, resumes);
    await deps.stopLanding(threadId);
    return working;
  }

  /** Tell a held child that works to end its turn at a safe point. A session at rest gets no message. True when it was working. */
  async function rest(threadId: string, why: string, resumes = USER_RESUMES): Promise<boolean> {
    if (!isWorking(await bb.sdk.threads.get({ threadId }))) return false;
    await bb.sdk.threads.send({
      threadId,
      mode: "steer-if-active",
      senderThreadId: chiefId ?? undefined,
      input: [
        {
          type: "text",
          text: [
            `The chief holds this task: ${why}`,
            "Bring what you are on to a safe point: finish or set aside the edit at hand, commit what is verified, record the step with visor_step and your notes with visor_carry_over.",
            `Start nothing new, and end your turn with one line. ${resumes}`,
          ].join("\n"),
          mentions: [],
        },
      ],
    });
    return true;
  }

  /**
   * A decision that no longer stands: it waits on the user again, and the session is told to stop what depends on it.
   * An intent that waits again refuses the session's next step (visor_step), and so does a plan on a medium or heavy
   * task. A report that landed on main stays landed: a revert is a new ask to the chief.
   */
  async function wait(record: DecisionRecord, why: string, said: readonly string[], mode: "queue-if-active" | "steer-if-active"): Promise<void> {
    if (record.overruled) return;
    const { threadId } = record;
    const task = threadId ? await deps.readTask(threadId) : null;
    const reopened = task ? reopen(task, record) : null;
    if (reopened?.refusal) throw new Error(reopened.refusal);
    if (!threadId || !reopened?.task) throw new Error(MOVED_ON);
    // The task can move between the read and the write, as a landing starts: the write alone says whether it is taken back.
    let refusal: string | null = null;
    const written = await deps.updateTask(threadId, (latest) => {
      const now = reopen(latest, record);
      // The lead can take the part's work in between the read and this write.
      refusal = record.by === "lead" && !overrules(latest, record) ? LEAD_STANDS : now.task ? null : (now.refusal ?? MOVED_ON);
      return refusal ? latest : now.task!;
    });
    if (refusal) throw new Error(refusal);
    // An answer of a swarm's lead waits on the user on the lead's own record: nobody follows a part's.
    const part = record.by === "lead" ? written.part : null;
    if (part) await deps.updateTask(part.lead, (lead) => askedAgain(lead, { task: written, name: part.name }, record, Date.now()));
    await records.change(record.id, { overruled: true });
    // A decision that waits again is a step back: what came after it is withdrawn, for the session to write again.
    const again = writeAgain(written, task);
    // What the user took back is theirs from now on, Automatic or not: it is brought to them, and the chief may not take it again.
    await bring({ threadId: part?.lead ?? threadId, item: reopened.key, guess: null, why, at: Date.now() });
    const text = [
      ...said,
      part ? "Stop what depends on it and end your turn. The question waits on me through the lead of your swarm, who passes my answer on." : `Stop what depends on it and end your turn. ${reopened.waits} My decision arrives as my next message.`,
      ...(again ? [again] : []),
    ].join("\n");
    // The user's press, in the plugin's words around the session's question: never the user's words.
    await deps.keepWords(threadId, text);
    await bb.sdk.threads.send({ threadId, mode, input: [{ type: "text", text, mentions: [] }] });
    if (part) await tellLead(part, record);
    bb.realtime.publish(CHIEF_CHANGED, {});
  }

  const recordOf = async (recordId: string): Promise<DecisionRecord | null> => (await records.all()).find((each) => each.id === recordId) ?? null;

  async function tellLead({ lead, name }: { lead: string; name: string }, record: DecisionRecord): Promise<void> {
    const { id } = parseItem(record.item ?? "");
    const text = [
      `I take back your answer to ${name}: ${record.question}`,
      `You chose "${record.choice}". That no longer stands, and ${name} is told to stop what depends on it.`,
      `The same question waits on me on your record, as ${id}. Once I answered, decide it on ${name} with visor_swarm_decide, with "${id}" as asked. Go on with the other parts meanwhile.`,
    ].join("\n");
    await deps.keepWords(lead, text);
    await bb.sdk.threads.send({ threadId: lead, mode: "queue-if-active", input: [{ type: "text", text, mentions: [] }] });
  }

  /** The user takes back a decision the chief took in their place, or an answer a swarm's lead gave its part. */
  async function overrule(recordId: string): Promise<void> {
    const record = await recordOf(recordId);
    if (record?.by === "lead") {
      if (record.overruled) return;
      if (!overrules(record.threadId ? await deps.readTask(record.threadId) : null, record)) throw new Error(LEAD_STANDS);
      return wait(record, TAKEN_BACK, [`I take back what the lead of your swarm answered: ${record.question}`, `It chose "${record.choice}". That no longer stands.`], "steer-if-active");
    }
    if (record?.by !== "chief") throw new Error("That is not a decision of the chief");
    await wait(record, TAKEN_BACK, [`I take back the chief's decision: ${record.question}`, `It chose "${record.choice}". That no longer stands.`], "queue-if-active");
  }

  /**
   * The press that stands on the item a record names. While a new answer is kept, the page still names the record of an
   * older one: what the user takes back is the answer the task holds, so the presses under way are waited for first.
   */
  async function standingPress(named: DecisionRecord): Promise<DecisionRecord> {
    const { threadId, item } = named;
    // One already taken back names no press that stands: a late second tap never takes the next answer back.
    if (!threadId || !item || named.overruled) return named;
    await deps.pressesKept(threadId);
    return pressedOn((await records.all()).filter((each) => !each.overruled), threadId, item, named.at) ?? named;
  }

  /** The user takes back a press of their own, until what it set off is done. The session hears of it in its running turn, as it heard of the press. */
  async function takeBack(recordId: string): Promise<void> {
    const named = await recordOf(recordId);
    if (named?.by !== "user") throw new Error("That is not a decision of yours");
    const record = await standingPress(named);
    const over = record.threadId ? setsOff(await deps.readTask(record.threadId), record) : null;
    if (over) throw new Error(over);
    await wait(record, TAKEN_BACK, [`I take back what I decided: ${record.question}`, `I chose "${record.choice}". That no longer stands.`], "steer-if-active");
  }

  return {
    id: () => chiefId,
    async setId(threadId: string): Promise<void> {
      chiefId = threadId;
      await bb.storage.kv.set(CHIEF_KEY, { threadId });
    },
    carry: () => carry,
    async setCarry(next: string[]): Promise<void> {
      carry = next;
      await bb.storage.kv.set(CARRY_KEY, next);
    },
    talk: () => talk,
    async setTalk(next: TalkLine[]): Promise<void> {
      talk = next;
      await bb.storage.kv.set(TALK_KEY, next);
    },
    asks,
    woken,
    setWoken,
    brought,
    bring,
    unbring,
    hear,
    takeHeard,
    state,
    standing,
    standingOrGone,
    mayOf,
    resumesOf,
    hold,
    pause,
    rest,
    handHoldsToUser,
    overrule,
    takeBack,
    async setAutomatic(on: boolean): Promise<void> {
      await bb.storage.kv.set(AUTOMATIC_KEY, on);
    },
  };
}
export type ChiefStore = Awaited<ReturnType<typeof createState>>;
