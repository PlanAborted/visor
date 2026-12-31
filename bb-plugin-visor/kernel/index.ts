// The kernel: what every domain of the plugin uses and no domain owns. It holds who takes a decision, how the
// plugin speaks to a session, and the log of what leaves the laptop. createKernel runs once per plugin instance,
// so two instances in one process (the tests make many) never share its state.
import { AsyncLocalStorage } from "node:async_hooks";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { messageOf, type Command } from "./cli.js";
import { typedEverywhere, wordsKeeper } from "./said.js";
import { createPresses } from "./presses.js";
import { noticePart, noticeSender, type AgentText, type Notice, type SendRule } from "./notice.js";

export * from "./said.js";
export * from "./notice.js";
export * from "./push.js";
export * from "./cli.js";
export * from "./database.js";
export * from "./rpc.js";
export * from "./bounded.js";
export * from "./serial.js";
export * from "./presses.js";
export * from "./threads.js";
export * from "./installed.js";
export * from "./service.js";
export * from "./voice.js";

/**
 * How long the plugin waits before each new try of a call to bb or a tracker that failed in the background. The
 * failures seen (2026-12-08: fetch failed, terminated, Server session is not open, bb's 75 s request timeout) came
 * while bb was busy for minutes, so the tries spread over about two and a half minutes.
 */
export const RETRY_MS = [5_000, 30_000, 120_000];

/**
 * When the plugin reads what only a service it cannot hear from reports: GitHub's pull requests, checks and review
 * requests, the tickets in flight, main's health, and bb's runs of each routine. No event of bb or git carries them, so they are read every 30
 * minutes, fewer reads over an earlier word: a change there reaches a task up to 30 minutes late.
 */
export const SLOW_READ_CRON = "*/30 * * * *";

/** Who decides in the user's place, and why in one line: the chief under the user's Automatic switch, or a swarm's lead on a part. */
export type StandIn = {
  by: "chief" | "lead";
  reason: string;
  /** Whether the lead passes on what the user answered it, so it can change what only the user changes. */
  passesOn?: boolean;
};
/**
 * Who takes a pane's decision when it is not the user's own press: the user's words said to the chief (quote),
 * or who stands in for them (standIn). Set while that decision runs.
 */
export type Said = AsyncLocalStorage<{ quote: string; standIn?: undefined } | { standIn: StandIn; quote?: undefined }>;

export const deciderOf = (said: Said): "user" | StandIn["by"] => said.getStore()?.standIn?.by ?? "user";
const DECIDED_BY: Record<StandIn["by"], string> = {
  chief: "The chief decides this in the user's place, under their Automatic switch",
  lead: "The lead of your swarm decides this",
};

/** One step of an outward act: its start, its end, or its failure. */
export type Act = { at: number; act: string; target: string; phase: string };
/** An image sent with a message by its project attachment's stored name, as a paste is: a show's frame. */
export type LocalImage = { type: "localImage"; path: string };
/** What a user's message carries after its text when they showed something: a show's frames, and its detail for the session. */
export type ShownPart = LocalImage | AgentText;

/** How much of a command's output a reader gets: its last lines, cut to a length a notice holds. */
const LAST_LINES = 20;
const LAST_CHARS = 1500;
export const lastLines = (output: string): string => output.trimEnd().split("\n").slice(-LAST_LINES).join("\n").slice(-LAST_CHARS);

/** The first two lines of a failure, without the shell's "Command failed" line, for a pane or a notice. */
export const short = (cause: unknown) =>
  messageOf(cause)
    .split("\n")
    .map((text) => text.trim())
    .filter((text) => text !== "" && !text.startsWith("Command failed"))
    .slice(0, 2)
    .join(" ")
    .slice(0, 240) || "The tracker did not answer.";

export const refuse = (text: string) => ({ content: [{ type: "text" as const, text }], isError: true });

/** How the text of a tool that fills a pane is written: each such tool's description ends with it. */
export const WRITING_RULES = [
  "Everything here is read by the user on a sheet, in one minute, and then decided on.",
  "- Every field is ONE short sentence: keep it short. No length is refused, so a field that needs more words takes them.",
  "- Simplified Technical English: active voice, present tense, the subject first, one idea per sentence, one name for one thing.",
  "- Plain words a non-engineer follows. No filler, no hedging, no 'we' or 'I will', no em dash.",
].join("\n");

/** How the notice of an answer the user pressed themselves starts, and how a tool names that notice to the session. */
export const USER_ANSWERED = "The user answered";

/** Who decides a pane the chief may take in the user's place while their Automatic switch is On (asks.ts, automatic). */
export const USER_OR_CHIEF = "the decision of the user, or of the chief under Automatic";

/** What a tool that fills a stage's sheet answers when the sheet waits on a decision, by default the user's: the session ends its turn. */
export const waiting = (what: string, stage: string, version: number, decider = "the user's decision") => waitingIn(what, `the ${stage} stage`, version, decider);
/** waiting, for what waits elsewhere than in a stage: `where` names the place, as "the task's list". */
export const waitingIn = (what: string, where: string, version: number, decider = "the user's decision") =>
  `${what} v${version} is in ${where}, waiting for ${decider}. End your turn now with one line saying so. Change nothing until the decision arrives as your next message.`;

/** bb's queuedWork for a message queued behind a running turn. */
const QUEUED_WAITING = "waiting";
/** Whether a message waits queued behind the thread's turn: bb starts it as the next turn, and reads the thread as idle in between. */
export async function queuedBehind(bb: BbPluginApi, threadId: string): Promise<boolean> {
  const [thread] = await bb.sdk.threads.list({ threadIds: [threadId], includeHidden: true, limit: 1 });
  return thread?.queuedWork === QUEUED_WAITING;
}

const ACTS_KEY = "acts";
type PermissionMode = NonNullable<Parameters<BbPluginApi["sdk"]["threads"]["send"]>[0]["permissionMode"]>;

export function createKernel(bb: BbPluginApi) {
  const said: Said = new AsyncLocalStorage();
  /**
   * What the user showed with a pane's press (a show's frames and detail): every tell and notice the press makes carries it.
   * `own` are the user's words in the show (their note and what they said): a tell keeps them as theirs (said.ts, wordsKeeper).
   */
  type Shown = { threadId: string; parts: readonly ShownPart[]; own: readonly string[] };
  const shown = new AsyncLocalStorage<Shown>();
  const showing = <T>(threadId: string, parts: readonly ShownPart[], own: readonly string[], run: () => Promise<T>): Promise<T> =>
    shown.run({ threadId, parts, own }, run);
  /** A press's show, for a message to the thread it was pressed in: work the press set off for another thread carries none. */
  const shownTo = (threadId: string): Shown | null => {
    const store = shown.getStore();
    return store?.threadId === threadId ? store : null;
  };
  const presses = createPresses();
  const keepWords = wordsKeeper(bb);
  const sendRules: SendRule[] = [];
  const { senderId } = noticeSender(bb, sendRules);
  /** Refuse a message bb is about to send, or hold it in bb's queue, when the rule says so: a domain adds its rule once, at its start. */
  const gateSends = (rule: SendRule) => void sendRules.push(rule);

  // ── The log of outward acts ────────────────────────────────────────────
  //
  // Everything that leaves the laptop through this plugin is written down when
  // it starts and when it ends, so that what happened, and when, is never a
  // question: a merge, an open, a post, a resolve, a ticket move.

  let actQueue: Promise<unknown> = Promise.resolve();
  function noteAct(entry: Act): Promise<void> {
    const next = actQueue.then(async () => {
      const all = (await bb.storage.kv.get<Act[]>(ACTS_KEY)) ?? [];
      await bb.storage.kv.set(ACTS_KEY, [...all, entry].slice(-400));
    });
    actQueue = next.catch(() => undefined);
    bb.log.warn(`outward act: ${entry.act} for ${entry.target}: ${entry.phase}`);
    return next;
  }
  async function outward<T>(act: string, target: string, run: () => Promise<T>): Promise<T> {
    await noteAct({ at: Date.now(), act, target, phase: "started" });
    try {
      const result = await run();
      await noteAct({ at: Date.now(), act, target, phase: "done" });
      return result;
    } catch (cause) {
      await noteAct({ at: Date.now(), act, target, phase: `failed: ${messageOf(cause).slice(0, 200)}` });
      throw cause;
    }
  }
  /** Every outward act logged, oldest first. */
  async function acts(): Promise<Act[]> {
    return (await bb.storage.kv.get<Act[]>(ACTS_KEY)) ?? [];
  }

  /**
   * The user's click in a pane is the user's word: it reaches the thread as their message, with what they
   * showed (a show's frames, and its detail for the session alone) after the text. steer puts it in a running
   * turn; queue waits for the turn's end.
   */
  async function tell(threadId: string, lines: readonly string[], mode: "queue-if-active" | "steer-if-active" = "queue-if-active"): Promise<void> {
    const quote = said.getStore()?.quote;
    const standIn = said.getStore()?.standIn;
    const text = [
      ...(standIn ? [`${DECIDED_BY[standIn.by]}: ${standIn.reason}`] : []),
      ...lines,
      ...(quote ? [`(I said this to the chief: "${quote}")`] : []),
    ].join("\n");
    const show = shownTo(threadId);
    await keepWords(threadId, text, show?.own);
    presses.leaving(threadId);
    await bb.sdk.threads.send({
      threadId,
      mode,
      input: [{ type: "text", text, mentions: [] }, ...(show?.parts ?? [])],
    });
    presses.arrived(threadId);
  }

  /**
   * What the plugin itself tells a thread: a card from the Visor plugin thread, or from the task it is about
   * (`about`, for a notice to the chief), signed as the plugin's and never the user's word.
   * steer reaches a working session in its running turn; queue waits for the turn's end. permissionMode keeps a
   * thread, such as the chief, on the mode it runs in. agentOnly sends the text for the agent alone: bb leaves it out
   * of the user's view of the thread.
   */
  async function notice(
    threadId: string,
    content: Notice,
    {
      mode = "queue-if-active",
      about,
      permissionMode,
      agentOnly = false,
    }: { mode?: "queue-if-active" | "steer-if-active"; about?: string; permissionMode?: PermissionMode; agentOnly?: boolean } = {},
  ): Promise<void> {
    const senderThreadId = about ?? (await senderId());
    presses.leaving(threadId);
    await bb.sdk.threads.send({
      threadId,
      mode,
      ...(permissionMode ? { permissionMode } : {}),
      originPluginId: bb.pluginId,
      senderThreadId,
      input: [noticePart(content, agentOnly), ...(shownTo(threadId)?.parts ?? [])],
    });
    presses.arrived(threadId);
  }

  const commands: Command[] = [
    {
      name: "acts",
      usage: [["bb visor acts", "Print every act that left the laptop through the plugin, with its time"]],
      reads: true,
      thread: false,
      run: async () => ({
        exitCode: 0,
        stdout: (await acts()).map((each) => `${new Date(each.at).toISOString()}  ${each.act}  ${each.target}  ${each.phase}`).join("\n") || "No outward act yet.",
      }),
    },
    {
      // What a routine that logs the day reads: the user's own words, never a notice, a send-on or another thread's message.
      name: "typed",
      usage: [["bb visor typed <since>", "Print what the user typed in every bb thread since a date, with its time and thread"]],
      reads: true,
      thread: false,
      async run([date]) {
        const since = date === undefined ? Number.NaN : Date.parse(date);
        if (Number.isNaN(since)) return { exitCode: 1, stderr: `Not a date: ${date ?? "none given"}. Give it as YYYY-MM-DD or YYYY-MM-DD HH:MM.` };
        const words = await typedEverywhere(bb, since);
        return { exitCode: 0, stdout: JSON.stringify(words.map((each) => ({ ...each, at: new Date(each.at).toISOString() })), null, 2) };
      },
    },
  ];

  return { said, showing, presses, outward, acts, tell, notice, senderId, keepWords, gateSends, commands };
}

export type Kernel = ReturnType<typeof createKernel>;
