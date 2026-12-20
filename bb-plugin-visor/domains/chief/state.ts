// What the chief keeps: its thread, what it brought to the user, the user's
// Automatic switch, its notes, and each task's hold. Also how a task reads to the chief, and the
// user's Take it back on a decision the chief took in their place.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import {
  broughtSchema,
  CHIEF_CHANGED,
  INTENT_ITEM,
  itemKey,
  parseItem,
  type Brought,
  type ChiefState,
  type DecisionRecord,
  HoldHow,
  type Hold,
  type Task,
} from "../../model/index.js";
import { agreeKey, answerKey } from "../../read/asks.js";
import { alreadySent, isWorking, itemOf, moveOf, type Move } from "../../read/move.js";
import { chiefMay, type ChiefMay } from "../../read/chief.js";
import { messageOf } from "../../kernel/cli.js";
import { Speaker, type TalkLine } from "../../kernel/said.js";
import { push } from "../../kernel/push.js";
import { AGREED_BY_CHIEF } from "../intent/index.js";
import { sentOnKey } from "../sessions/index.js";
import { writeAgain } from "../../read/withdraw.js";
import type { ChiefDeps } from "./index.js";
import { TaskEvent } from "./events.js";

const CHIEF_KEY = "chief";
const BROUGHT_KEY = "brought";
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
/** What a held session is told resumes it, unless its holder says otherwise. */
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
/** The user's attention switch: Off until they press it. */
export async function automaticOf(bb: BbPluginApi): Promise<boolean> {
  return (await bb.storage.kv.get<boolean>(AUTOMATIC_KEY)) === true;
}

/** Why an item the user took back from the chief waits on them. */
export const TAKEN_BACK = "You took back the chief's decision";
/** The kinds of record Take it back reopens; a plan's choices and a report's departures go with them, and Decided for you hides them. */
const GROUP: Partial<Record<DecisionRecord["kind"], string>> = { plan: "plan", built: "built" };

/**
 * What the task becomes once the user takes back a decision of the chief: the decision waits on
 * them again, under key (the item On you shows), and waits says where. task is null when the task
 * moved on since (a newer version, an answer given again); refusal says why it cannot be taken back.
 */
export function reopen(task: Task, record: DecisionRecord): { task: Task | null; key: string; waits: string; refusal: string | null } {
  const none = { task: null, key: "", waits: "", refusal: null };
  const { kind: what, id: which } = parseItem(record.item ?? "");
  switch (GROUP[record.kind] ?? record.kind) {
    case "question": {
      // A record kept before items were recorded names its question only by its words.
      const decision = task.decisions.find(
        (each) => each.answeredBy === "chief" && each.status === "answered" && (record.item ? each.id === which : each.question === record.question),
      );
      if (!decision) return none;
      return {
        task: {
          ...task,
          decisions: task.decisions.map((each) =>
            each.id === decision.id ? { ...each, status: "waiting" as const, answeredBy: null, choice: null, answeredAt: null } : each,
          ),
        },
        key: itemKey("question", decision.id),
        waits: "The question is open again in the Intent tab.",
        refusal: null,
      };
    }
    case "plan":
      if (task.plan?.by !== "chief" || what !== "plan" || String(task.plan.version) !== which) return none;
      return {
        task: { ...task, plan: { ...task.plan, status: "waiting", by: "user" } },
        key: itemKey("plan", task.plan.version),
        waits: "The plan waits on me again in the Build tab.",
        refusal: null,
      };
    case "built":
      if (task.built?.by !== "chief" || what !== "built" || String(task.built.version) !== which) return none;
      if (task.land && task.land.state !== "stopped") {
        return { ...none, refusal: "That report landed on main, or is landing: a press cannot take a landing back. Ask the chief for a revert." };
      }
      return {
        task: { ...task, built: { ...task.built, status: "waiting", by: "user" }, land: null },
        key: itemKey("built", task.built.version),
        waits: "What was built waits on me again in the Evaluate tab.",
        refusal: null,
      };
    case "intent": {
      const interview = task.interview;
      if (!interview) return none;
      if (what === INTENT_ITEM) {
        if (interview.agreed?.quote !== AGREED_BY_CHIEF) return none;
        return { task: { ...task, interview: { ...interview, agreed: null } }, key: agreeKey(interview.statedAt), waits: "The intent waits for my yes in the Intent tab.", refusal: null };
      }
      const branch = interview.branches.find(
        (each) => what === "branch" && each.id === which && each.state === "answered" && each.answeredBy === "chief" && each.answer === record.choice,
      );
      if (!branch) return none;
      // Its answer goes, and so does the agreement built on it: the tree changed.
      return {
        task: {
          ...task,
          interview: {
            ...interview,
            agreed: null,
            changedAt: Date.now(),
            branches: interview.branches.map((each) =>
              each.id === branch.id ? { ...each, state: "open" as const, answer: null, settledAt: null, answeredBy: null } : each,
            ),
          },
        },
        key: answerKey(branch),
        waits: "That question of the interview is open again in the Intent tab.",
        refusal: null,
      };
    }
    default:
      return none;
  }
}

export async function createState(deps: ChiefDeps) {
  const { bb, records } = deps;
  // The chief's thread is read when the plugin loads: tool selection is synchronous.
  let chiefId = (await bb.storage.kv.get<{ threadId: string }>(CHIEF_KEY))?.threadId ?? null;
  // Its notes and its last talk with the user are read then too: they go into its instructions, which are built synchronously.
  let carry = carrySchema.parse((await bb.storage.kv.get<unknown>(CARRY_KEY)) ?? []);
  let talk: TalkLine[] = talkSchema.parse((await bb.storage.kv.get<unknown>(TALK_KEY)) ?? []);

  async function brought(): Promise<Brought[]> {
    return z.array(broughtSchema).catch([]).parse((await bb.storage.kv.get<unknown>(BROUGHT_KEY)) ?? []);
  }
  /** Take an item out of the user's queue where the chief kept it. */
  async function unbring(threadId: string, item: string): Promise<void> {
    await bb.storage.kv.set(BROUGHT_KEY, (await brought()).filter((one) => !(one.threadId === threadId && one.item === item)));
  }
  /** Keep an item in the user's queue, in place of what was kept for that task's same item. */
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
  /** Keep a task event for the chief's next read of its tasks. */
  function hear(entry: Heard): Promise<void> {
    return onHeard(async () => {
      const kept = heardSchema.parse((await bb.storage.kv.get<unknown>(HEARD_KEY)) ?? []);
      await bb.storage.kv.set(HEARD_KEY, [...kept, entry].slice(-HEARD_KEPT));
    });
  }
  /** The task events since the chief's last read, cleared as they are given. */
  function takeHeard(): Promise<Heard[]> {
    return onHeard(async () => {
      const kept = heardSchema.parse((await bb.storage.kv.get<unknown>(HEARD_KEY)) ?? []);
      if (kept.length > 0) await bb.storage.kv.delete(HEARD_KEY);
      return kept;
    });
  }
  async function state(): Promise<ChiefState> {
    // What the plugin already sent each session on is added by the server, which reads the tasks.
    return {
      threadId: chiefId,
      brought: await brought(),
      carry,
      sent: {},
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
    const task = await deps.readTask(threadId);
    const thread = await bb.sdk.threads.get({ threadId });
    const working = isWorking(thread);
    // A held task stays held for the chief until the user's word resumes it (domains/sessions, resumeOnWord),
    // or, for a hold the chief took under Automatic, until the chief's own word does.
    const held = task?.hold?.how ?? null;
    const state = { working, pending: false, archived: Boolean(thread.archivedAt) };
    const atRest: Move = moveOf(task, state);
    // Only a send-on waits on a background command: no other move reads it.
    const move = atRest.action && (await deps.waitsOnBackground(threadId)) ? moveOf(task, { ...state, background: true }) : atRest;
    const item = itemOf(task, move);
    // A task whose workspace bb could not set up takes no message: the chief neither presses nor decides on it.
    return { task, thread, move, item, held, may: held || task?.setupFailed ? null : chiefMay(task, move, (await automaticOf(bb)) && thread.parentThreadId === chiefId) };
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
  /** What the chief may do, in its own words: a move the plugin sends on is the chief's to steer once the session stopped on it again. */
  const mayOf = async (id: string, each: { may: ChiefMay | null; move: Move }) =>
    each.may !== "press" ? each.may : alreadySent(await bb.storage.kv.get<string>(sentOnKey(id)), each.move) ? "steer" : null;
  /** Whose word a new hold of the chief's waits on: under Automatic, the chief's own. */
  const resumesOf = async (): Promise<Hold["resumes"]> => ((await automaticOf(bb)) ? "chief" : "user");

  async function handHoldsToUser(): Promise<void> {
    for (const id of await deps.openThreads()) {
      if ((await deps.readTask(id))?.hold?.resumes !== "chief") continue;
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
   * The user takes back a decision the chief took in their place: it waits on them again, and the
   * session is told to stop what depends on it. An intent that waits again refuses the session's
   * next step (visor_step), and so does a plan on a medium or heavy task. A report that landed on
   * main stays landed: a revert is a new ask to the chief.
   */
  async function overrule(recordId: string): Promise<void> {
    const record: DecisionRecord | undefined = (await records.all()).find((each) => each.id === recordId);
    if (!record || record.by !== "chief") throw new Error("That is not a decision of the chief");
    if (record.overruled) return;
    const task = record.threadId ? await deps.readTask(record.threadId) : null;
    const reopened = task ? reopen(task, record) : null;
    if (reopened?.refusal) throw new Error(reopened.refusal);
    if (!record.threadId || !reopened?.task) throw new Error("The task moved on since the chief decided: nothing waits there to take back.");
    await records.change(recordId, { overruled: true });
    const written = await deps.updateTask(record.threadId, (latest) => reopen(latest, record).task ?? latest);
    // A decision that waits again is a step back: what came after it is withdrawn, for the session to write again.
    const again = writeAgain(written, task);
    // What the user took back is theirs from now on, Automatic or not: it is brought to them, and the chief may not take it again.
    await bring({ threadId: record.threadId, item: reopened.key, guess: null, why: TAKEN_BACK, at: Date.now() });
    const text = [
      `I take back the chief's decision: ${record.question}`,
      `It chose "${record.choice}". That no longer stands.`,
      `Stop what depends on it and end your turn. ${reopened.waits} My decision arrives as my next message.`,
      ...(again ? [again] : []),
    ].join("\n");
    // The user's press, in the plugin's words around the session's question: never the user's words.
    await deps.keepWords(record.threadId, text);
    await bb.sdk.threads.send({ threadId: record.threadId, mode: "queue-if-active", input: [{ type: "text", text, mentions: [] }] });
    bb.realtime.publish(CHIEF_CHANGED, {});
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
    async setAutomatic(on: boolean): Promise<void> {
      await bb.storage.kv.set(AUTOMATIC_KEY, on);
    },
  };
}
export type ChiefStore = Awaited<ReturnType<typeof createState>>;
