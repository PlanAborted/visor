// What the plugin itself tells a thread, and from whom. bb draws a message that names a sender thread as a
// card headed "Message from <that thread's title>": its first line alone until the user opens it, its
// Markdown in full once opened. So a notice's title comes first, and every notice names a sender: the
// Visor plugin thread, which the plugin makes once and in which no model ever runs, or the task a chief
// notice is about. A notice for the agent alone (noticePart), as every notice to the chief is (wake.ts#toChief),
// gets no card: the user sees only the agent's reply. An agent receives such a message prefixed with its sender's
// id, so it can try to answer that thread: the dispatch hook refuses every message to the Visor plugin thread after its first,
// which it holds unsent, since bb undoes a spawn whose first message is refused.
import type { BbPluginApi, MessageDispatchHookContext, MessageDispatchHookDecision } from "@get-bb/plugin-sdk";

/** bb's visibility of a message part only its session reads: bb leaves it out of the user's sight. */
const AGENT_ONLY = "agent-only";
/** A text part of a message, in the user's sight. */
type VisibleText = { type: "text"; text: string; mentions: [] };
/** A text part of a message only its session reads. */
export type AgentText = VisibleText & { visibility: typeof AGENT_ONLY };

/** How every notice ends, so neither a session nor the user takes it for the user's words. */
export const NOTICE_SIGN = "From the visor plugin, not from the user.";
/** The title of the thread every notice is sent from, which each card names. */
export const SENDER_TITLE = "Visor plugin";
/** The Visor plugin thread's first message: bb makes a thread with one, and the dispatch hook holds it unsent. */
export const SENDER_PROMPT = "The visor plugin sends its notices from this thread. Nothing runs here.";
/** What bb shows the user who writes in the Visor plugin thread. */
export const SENDER_REFUSAL = "The Visor plugin thread only sends the visor plugin's notices: nothing runs here.";
/** bb's kind of its implicit personal project: the only one a thread with no worktree, a personal workspace, can be in. */
const PERSONAL_KIND = "personal";
/** bb's error code for a thread it does not hold: only then is the Visor plugin thread made again. */
export const THREAD_NOT_FOUND = "thread_not_found";
/** The code of bb's refusal to read a terminal it no longer holds. */
export const TERMINAL_NOT_FOUND = "terminal_not_found";
/** Where the Visor plugin thread's id is kept. */
export const SENDER_KEY = "notice-sender";

/**
 * One notice: its title on the card's one closed line, plain lines (ids and commands in code()), outside text
 * such as colleagues' Slack posts quoted as code under an intro, and the move the reader makes next.
 */
export type Notice = {
  title: string;
  lines?: readonly string[];
  data?: { intro: string; lines: readonly string[] };
  next?: string;
};

const BACKTICK_RUN = /`+/g;
const NEW_LINE = /\r?\n/;

/**
 * Text as Markdown inline code, shown as written: its fence is one backtick longer than the longest run
 * inside, and a space pads text that starts or ends with a backtick or a space, or is empty, as CommonMark
 * strips one such space from each side.
 */
export function code(text: string): string {
  const longest = Math.max(0, ...(text.match(BACKTICK_RUN) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  const pad = text === "" || /^[` ]|[` ]$/.test(text) ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

/**
 * A notice as the Markdown bb renders: the bold title alone on the first line, then blocks apart: the plain
 * lines, the outside text (each of its lines quoted as inline code, so no line of it stands as the plugin's
 * own), the bold Next line, and the sign last in italics.
 */
export function noticeText(notice: Notice): string {
  const lines = notice.lines ?? [];
  const data = notice.data;
  const blocks = [
    `**${notice.title.replace(/\s+/g, " ").trim()}**`,
    ...(lines.length > 0 ? [lines.join("\n")] : []),
    ...(data ? [[`*${data.intro}*`, ...data.lines.flatMap((line) => line.split(NEW_LINE)).map((line) => `> ${code(line)}`)].join("\n")] : []),
    ...(notice.next ? [`**Next:** ${notice.next}`] : []),
    `*${NOTICE_SIGN}*`,
  ];
  return blocks.join("\n\n");
}

/**
 * A notice as the text part of a message. One for the agent alone (agentOnly) carries bb's agent-only visibility:
 * bb gives it to the thread's session and leaves it out of the user's view of the thread.
 */
export function noticePart(notice: Notice, agentOnly: boolean): VisibleText | AgentText {
  const text = noticeText(notice);
  return agentOnly ? { type: "text", text, mentions: [], visibility: AGENT_ONLY } : { type: "text", text, mentions: [] };
}

/** What a rule answers to hold a message in bb's queue: why, as bb shows it, and when bb asks again by itself. */
type SendWait = { wait: string; recheckAt: number };
/** A domain's rule on a message bb is about to send: the refusal bb shows its sender, a wait in bb's queue, or null to let it go. */
export type SendRule = (context: MessageDispatchHookContext) => Promise<string | SendWait | null>;

/**
 * The Visor plugin thread: made once in bb's personal project, archived, and refused every message, so no
 * model runs in it and no worktree is made for it. senderId makes it on first use.
 */
export function noticeSender(bb: BbPluginApi, rules: readonly SendRule[]) {
  let making: Promise<string> | null = null;
  const stored = () => bb.storage.kv.get<string>(SENDER_KEY);

  /** bb asks one handler per plugin: each domain's rule is read in turn, and the first refusal or wait answers. */
  async function decidedBy(context: MessageDispatchHookContext): Promise<MessageDispatchHookDecision> {
    for (const rule of rules) {
      const answer = await rule(context);
      if (typeof answer === "string") return { action: "reject", message: answer };
      if (answer) return { action: "wait", reason: answer.wait, recheckAt: answer.recheckAt };
    }
    return { action: "proceed" };
  }

  bb.experimental_hooks.on("message.dispatch", async (context) => {
    const { thread } = context;
    if (thread.id === (await stored())) return { action: "reject", message: SENDER_REFUSAL };
    // Its first message is decided before bb returns its id, so its title and origin name it. A refusal there
    // would undo the spawn, so it waits, never sent.
    if (thread.originPluginId === bb.pluginId && thread.title === SENDER_TITLE) return { action: "wait", reason: SENDER_REFUSAL };
    return decidedBy(context);
  });

  async function make(): Promise<string> {
    const personal = (await bb.sdk.projects.list({ includePersonal: true })).find((project) => project.kind === PERSONAL_KIND);
    if (!personal) throw new Error("bb lists no personal project to make the Visor plugin thread in.");
    const thread = await bb.sdk.threads.spawn({
      projectId: personal.id,
      title: SENDER_TITLE,
      originPluginId: bb.pluginId,
      environment: { type: "host", workspace: { type: "personal" } },
      prompt: SENDER_PROMPT,
    });
    // Kept first, so the hook refuses the thread by its id even when a step below fails.
    await bb.storage.kv.set(SENDER_KEY, thread.id);
    // Its first message waits, queued by the dispatch hook: dropped, it never reaches the thread's timeline.
    for (const queued of await bb.sdk.threads.queuedMessages.list({ threadId: thread.id })) {
      await bb.sdk.threads.queuedMessages.delete({ threadId: thread.id, queuedMessageId: queued.id });
    }
    await bb.sdk.threads.archive({ threadId: thread.id });
    return thread.id;
  }

  /** The Visor plugin thread's id, made when none is stored or bb no longer holds it, and retitled when its title is not SENDER_TITLE. A failed read fails the notice. */
  async function senderId(): Promise<string> {
    const id = await stored();
    if (id) {
      const live = await bb.sdk.threads.get({ threadId: id }).catch((cause: { code?: string }) => {
        if (cause.code === THREAD_NOT_FOUND) return null;
        throw cause;
      });
      if (live && !live.deletedAt) {
        // A thread made under an earlier title takes the current one, which each card is headed with.
        if (live.title !== SENDER_TITLE) await bb.sdk.threads.update({ threadId: id, title: SENDER_TITLE });
        return id;
      }
    }
    making ??= make().finally(() => {
      making = null;
    });
    return making;
  }

  return { senderId };
}
