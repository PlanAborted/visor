// A message to Slack in the user's name. The session drafts it (visor_propose_message); it waits in the task's Messages
// tab, On you and the task's list, under the stage in hand (read/workflow.ts's messageStage), where the user edits it, and the user writes their own on the Messages
// page or tab; a draft goes out only on the user's two presses (outgoing_decide), one they type on their press of Send (outgoing_write, slack_write). It goes into a conversation the task holds, or as a new DM to a colleague of the
// workspace, opened only when it is sent; the pane names where it goes from the plugin's record or from Slack, and the
// thread it starts or answers is followed: its replies come back to the task.
//
// A draft the user does not want never comes back. Drop ends it: nothing is sent, and no other is drafted for the same
// post until a colleague posts again or the user's own words ask for one. A draft for a post the user already answered
// is refused, unless it says what it adds, and one that waits when they answer is withdrawn (read/withdraw.ts).
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { DraftTool, messageOf, quoted, refuse, typedSince, unvoiced, VOICE_FIRST, waitingIn, WRITING_RULES, type Kernel } from "../../kernel/index.js";
import { decidable } from "../../read/asks.js";
import { messageStage } from "../../read/workflow.js";
import { DIRECT_KINDS, lastLine, markAnswered, markDropped, noteAnswered, noteRepeated, placeLabel, placeRefusal, slackTime, YOU, type OwnPost } from "../../read/slack.js";
import { asksSomething, triedRefusal } from "../../read/tried.js";
import { draftSchema, itemKey, NOT_LISTED, outgoingSchema, SLACK_REFUSED, type ChiefThread, type SlackMembers, type Draft, type SlackColleague, type SlackLast, type SlackSetting, type HostClient, type Outgoing, type RpcInput, type SlackNote, type Task } from "../../model/index.js";
import type { Decisions } from "../decisions/index.js";
import type { Tasks } from "../tasks/index.js";
import { threadKey } from "./count.js";

export interface OutgoingDeps {
  host: HostClient;
  hostId(): Promise<string>;
  readTask(threadId: string): Promise<Task | null>;
  requireTask(threadId: string): Promise<Task>;
  updateTask(threadId: string, change: (task: Task) => Task): Promise<Task>;
  propose: Tasks["propose"];
  remember: Decisions["remember"];
  tell: Kernel["tell"];
  outward: Kernel["outward"];
  /** The chief's thread, whose words from the user count as asking for a dropped message again. */
  chiefId(): string | null;
  /** Follow the conversation a message went to; drafted says it is a session's draft that started its thread. */
  follow(threadId: string, message: { channel: string; kind: string; root: string; last: SlackLast; members: SlackMembers; drafted: boolean }): Promise<void>;
  /** The last post bb received of the DM with a colleague, by their Slack id, or null when it received none. */
  lastWith(person: string): Promise<SlackLast | null>;
  /** The user wrote a post from a task's page: each open task's note it answers shows it last, so another task's draft it answers is withdrawn. */
  wroteInTask(post: OwnPost): Promise<void>;
  /** Know a message as the plugin's own post while it goes out: its own event, coming back, is the user's, already told. */
  posting(channel: string, text: string): void;
  /** The slack setting: whether the link runs on this laptop. */
  setting(): Promise<SlackSetting>;
  /** The user's people list, which labels a colleague with their role. */
  people(): Promise<SlackColleague[]>;
  /** A thread that went to no task, by its key, or null: the only thread a message with no task answers. */
  chiefThread(key: string): Promise<ChiefThread | null>;
  /** A conversation bb received, by its channel, or null: where a new message with no task can go. */
  conversation(channel: string): Promise<{ kind: string; people: string[] } | null>;
  /**
   * The user wrote in a thread with no task: its replies count from now on and reach the chief, which keeps it with
   * the user's post last.
   */
  wroteAtChief(key: string, thread: { kind: string; members: SlackMembers; ts: string }): Promise<void>;
}

/** What a sent message's replies do: only a reply in its own thread comes back; a plain answer goes to the chief to file. */
const REPLIES_BACK = "Replies in its thread come back to this task. A colleague's answer posted right below it, outside the thread, comes back too within a day, while no one else, no other task and no post of the user's own sits between; any other answer outside the thread goes to the chief, which files it by subject. In a channel an answer counts only when it mentions the user.";
/** Why no message is drafted or written on a laptop where the link does not run. */
const SLACK_OFF = "Slack is off on this laptop (the slack setting): no message goes out from here, as no reply could come back.";
/** Slack's channel_type of a 1:1 DM. */
const DM_KIND = "im";
/** How a new DM's place reads, before the person's name. */
const NEW_DM = "a new DM with ";

/** How long Slack may take to post: chat.postMessage answers in well under a second. */
const POST_MS = 30_000;

/** How long the host may take to open a DM and read the person's name: two Web API calls, each well under a second. */
const OPEN_MS = 30_000;

const parsed = (message: Outgoing): Outgoing => {
  const checked = outgoingSchema.safeParse(message);
  if (!checked.success) throw new Error(checked.error.issues.map((issue) => issue.message).join(" "));
  return checked.data;
};

/** Where the task's list holds a drafted message, for the session: under the stage in hand, as the list draws it. */
function messagePlace(task: Task): string {
  const stage = messageStage(task);
  return stage ? `the task's list, under its ${stage} stage, with its Send press` : "the task's list, with its Send press";
}

export function createOutgoing(bb: BbPluginApi, deps: OutgoingDeps) {
  /**
   * A message with where it goes, named from the plugin's own record: a conversation the task holds, or a new DM with
   * a person, which the host opens and names as Slack does.
   */
  /** A colleague as Slack names them, with their role from the people list: only a read, as the DM opens on the presses. */
  /** who tells the person apart where a message goes; name is the name Slack shows, which their conversation keeps. */
  async function whoIs(user: string): Promise<{ id: string; who: string; name: string }> {
    const person = await deps.host.call("slackPerson", { user }, { hostId: await deps.hostId(), timeoutMs: OPEN_MS });
    const listed = (await deps.people()).find((each) => each.id === person.id);
    const real = person.realName && person.realName !== person.name ? `, ${person.realName}` : "";
    return {
      id: person.id,
      who: `${person.name} (@${person.handle}${real}, ${listed ? listed.role : NOT_LISTED})`,
      name: person.name,
    };
  }

  /** A new DM's colleague, by Slack id, with the name Slack shows; none for a message into a conversation bb holds. */
  async function colleagueOf(message: Outgoing): Promise<SlackMembers> {
    if (!message.person) return {};
    const { id, name } = await whoIs(message.person);
    return { [id]: name };
  }

  async function placed(task: Task, draft: Draft): Promise<Outgoing> {
    if (draft.person) {
      const { id, who } = await whoIs(draft.person);
      return parsed({ channel: null, thread: null, person: id, to: `${NEW_DM}${who}`, text: draft.text });
    }
    const place = { channel: draft.channel ?? "", thread: draft.thread };
    const refusal = placeRefusal(task, place);
    if (refusal) throw new Error(refusal);
    return parsed({ ...place, person: null, to: placeLabel(task, place), text: draft.text });
  }


  /** Why no message is drafted for the post it would answer, or null: the user dropped one for it, or answered it. */
  async function answeredRefusal(threadId: string, note: SlackNote | null, last: SlackLast | null, draft: Draft): Promise<string | null> {
    if (note?.dropped) {
      const chief = deps.chiefId();
      const threads = chief && chief !== threadId ? [threadId, chief] : [threadId];
      const words = draft.quote === null ? [] : (await Promise.all(threads.map((each) => typedSince(bb, each, note.dropped!)))).flat();
      if (draft.quote === null || !quoted(words, draft.quote, true))
        return "The user dropped a message for this post: nothing is sent, and no other is drafted for it. Go on with the task. A colleague's new post there frees it, and so do the user's own words, typed after the drop, that ask for a message again: give them in quote, exactly as they wrote them.";
    }
    if (last?.mine && draft.adds === null)
      return `The user already wrote there themselves, at ${slackTime(last.ts)}, and no one posted since: no message is needed. Go on with the task. Only a message that adds something to what they wrote is drafted: say what it adds in adds, one line the user reads on its card. To answer a post in another thread there, give its thread.`;
    return null;
  }

  bb.agents.registerTool({
    name: DraftTool.Message,
    description: `Draft a message to Slack in the user's name, in the task's Messages tab, in the conversation it answers. The user edits it or not and sends it with two presses; you never send. It goes into a conversation of a Slack thread this task holds (visor_show's fromSlack), or as a new DM to a colleague, and the task's list shows it, with where it goes, under the stage in hand. ${VOICE_FIRST} Write in Slack's formatting, with @mentions as <@USER_ID>.\n\n${WRITING_RULES}\n- channel: the channel id, as in fromSlack's thread (C123:1700000000.000100 is channel C123); null for a new DM.\n- thread: the thread's root ts to reply in it, or null for a new message.\n- person: the colleague's Slack user id for a new DM (U0123ABCD), from the user's words or a thread; null otherwise.\n- text: the message, exactly as it goes out.\n- tried and whyNot: on a message that asks something, what you tried to settle it yourself and why that cannot, or why it asks no fact (read/tried.ts).\n- adds: only when the user's own post is the last one there: what this adds to what they wrote, in one line, which its card shows. With nothing to add, propose no message.\n- quote: only after the user dropped a message for the same post: their own words, typed since, that ask for one again.`,
    presentation: { label: { pending: "Drafting the message", completed: "Drafted the message" } },
    parameters: draftSchema,
    async execute(draft, { threadId }) {
      const task = await deps.readTask(threadId);
      if (!task) return refuse("This thread carries no task.");
      if (!(await deps.setting()).enabled) return refuse(SLACK_OFF);
      const unwritten = await unvoiced(bb, threadId, DraftTool.Message);
      if (unwritten) return refuse(unwritten);
      const untried = asksSomething(draft.text) ? triedRefusal("The message", draft.tried, draft.whyNot) : null;
      if (untried) return refuse(untried);
      let message: Outgoing;
      try {
        message = await placed(task, draft);
      } catch (cause) {
        return refuse(cause instanceof Error ? cause.message : String(cause));
      }
      const note = noteRepeated(task, message) ?? noteAnswered(task, message);
      const withPerson = !note && message.person ? await deps.lastWith(message.person) : null;
      // A first DM answers no post, but one taken back over the user's own post is not drafted again for it.
      const takenBack = task.outgoing?.status === "withdrawn" && task.outgoing.body.person === message.person;
      const last = note ? note.last : takenBack ? withPerson : null;
      const answered = await answeredRefusal(threadId, note, last, draft);
      if (answered) return refuse(answered);
      // seen comes from the task as checked: a post of the user's kept since then withdraws the draft on this write.
      const seen = (note ? note.last : withPerson)?.ts ?? null;
      const adds = last?.mine ? draft.adds : null;
      const version = await deps.propose(threadId, "outgoing", (current, next) => ({
        ...current,
        // The user's words that ask for a message again end the drop, so a version they send back can be written again.
        slack: note?.dropped ? markDropped(current.slack, note, null) : current.slack,
        outgoing: { kind: "outgoing", version: next, status: "waiting", body: message, note: null, answers: note?.thread ?? null, seen, adds },
        messageTexts: [...current.messageTexts, message.text],
      }));
      const written = (await deps.readTask(threadId))?.outgoing;
      if (written?.version === version && written.status === "withdrawn") return refuse(`The message v${version} is withdrawn. ${written.note}`);
      return waitingIn("The message", messagePlace(task), version);
    },
  });

  /**
   * Post a message as the user, opening a new DM first: the calls that leave the laptop, run only after the presses.
   * target names, in the log of outward acts, the task it goes out for, or its place when it has none.
   */
  async function post(target: string, message: Outgoing): Promise<{ ts: string; channel: string }> {
    return deps.outward("slackPost", target, async () => {
      const hostId = await deps.hostId();
      const channel = message.channel ?? (await deps.host.call("slackOpen", { user: message.person! }, { hostId, timeoutMs: OPEN_MS })).channel;
      deps.posting(channel, message.text);
      const { ts } = await deps.host.call("slackPost", { channel, thread: message.thread, text: message.text }, { hostId, timeoutMs: POST_MS });
      return { ts, channel };
    });
  }

  /** Follow the conversation a posted message went to, and keep it on its thread's note. */
  async function kept(threadId: string, task: Task, message: Outgoing, { ts, channel }: { ts: string; channel: string }, colleague: SlackMembers, drafted: boolean): Promise<Task> {
    const root = message.thread ?? ts;
    const key = threadKey(channel, root);
    const known = task.slack.find((note) => note.thread.startsWith(`${channel}:`));
    const kind = message.person ? DM_KIND : (known?.kind ?? "channel");
    const last: SlackLast = { author: YOU, text: lastLine(message.text), mine: true, ts };
    // A new DM keeps its colleague, so its conversation shows who it is with before they answer.
    await deps.follow(threadId, { channel, kind, root, last, members: colleague, drafted: drafted && message.thread === null });
    const line = `[${slackTime(ts)}] ${YOU}: ${JSON.stringify(message.text)}`;
    return deps.updateTask(threadId, (latest) => {
      const held = latest.slack.find((note) => note.thread === key);
      const note: SlackNote = held
        ? { ...held, text: `${held.text}\n${line}`, at: Date.now(), last, dropped: null }
        : { thread: key, kind, people: message.person ? [message.to.replace(NEW_DM, "")] : (known?.people ?? []), authors: message.person ? [message.person] : (known?.authors ?? []), text: line, at: Date.now(), last, dropped: null };
      const others = latest.slack.filter((each) => each.thread !== key);
      return { ...latest, slack: [...markAnswered(others, { channel, kind, root, ts }, last), note] };
    });
  }

  /**
   * A message the user writes on the Messages page with no task: into a thread that went to no task, as a new message
   * in a conversation bb received, or as a new DM. It goes out in their name on their press of Send; its replies count
   * and reach the chief, which can route them.
   */
  async function slack_write({ thread, channel: into, person, text }: RpcInput<"slack_write">): Promise<{ to: string }> {
    if (!(await deps.setting()).enabled) throw new Error(SLACK_OFF);
    if ([thread, into, person].filter((each) => each !== null).length !== 1)
      throw new Error("Give thread, for a thread with no task, channel, for a new message in a conversation, or person, for a new DM: one of the three.");
    let message: Outgoing;
    // A conversation bb received keeps its people already: only a new DM brings one.
    let at: { kind: string; members: SlackMembers };
    if (into !== null) {
      const known = await deps.conversation(into);
      if (!known) throw new Error(`${into} is not a Slack conversation bb received.`);
      const people = known.people.filter((each) => each !== YOU);
      const direct = DIRECT_KINDS.has(known.kind);
      const where = `a new message in ${direct ? `the ${known.kind === DM_KIND ? "DM" : "group DM"}` : "channel"} ${into}`;
      message = parsed({ channel: into, thread: null, person: null, to: direct ? `${where}${people.length > 0 ? `, with ${people.join(", ")}` : ""}` : `${where}, which everyone in the channel reads`, text });
      at = { kind: known.kind, members: {} };
    } else if (thread !== null) {
      const known = await deps.chiefThread(thread);
      if (!known) throw new Error(`${thread} is not a Slack thread with no task: write into a task's thread through its task.`);
      const [channel, root] = thread.split(":") as [string, string];
      const people = known.people.filter((each) => each !== YOU);
      message = parsed({ channel, thread: root, person: null, to: `the thread ${thread}${people.length > 0 ? `, with ${people.join(", ")}` : ""}`, text });
      at = { kind: known.kind, members: {} };
    } else {
      const { id, who, name } = await whoIs(person!);
      message = parsed({ channel: null, thread: null, person: id, to: `${NEW_DM}${who}`, text });
      at = { kind: DM_KIND, members: { [id]: name } };
    }
    const sent = await post(message.to, message);
    await deps.wroteAtChief(threadKey(sent.channel, message.thread ?? sent.ts), { ...at, ts: sent.ts });
    return { to: message.to };
  }

  const handlers = {
    slack_write,
    outgoing_decide: async ({ threadId, version, decision, text, note }: RpcInput<"outgoing_decide">) => {
      const task = await deps.requireTask(threadId);
      const drafted = decidable(task, "outgoing", version, decision, note);
      const record = (choice: string) =>
        deps.remember(threadId, task, [
          { item: itemKey("outgoing", version), kind: "outgoing", question: `Message v${version} to ${drafted.body.to}`, choice, recommended: choice === "Sent", note, reversible: false },
        ]);
      if (decision === "send-back") {
        const written = await deps.updateTask(threadId, (latest) => ({ ...latest, outgoing: { ...drafted, status: "sent-back", note } }));
        await record("Sent back");
        await deps.tell(threadId, [`The message (v${version}) is sent back.`, `Change: ${note ?? "see the conversation"}`, "Revise it and propose it again with visor_propose_message."]);
        return written;
      }
      if (decision === "drop") {
        const written = await deps.updateTask(threadId, (latest) => {
          const { outgoing } = latest;
          if (outgoing?.version !== version || outgoing.status !== "waiting") throw new Error(`Message v${version} is already decided`);
          // A post newer than the one the draft answered is another post: it stays free to be answered.
          const answers = latest.slack.find((note) => note.thread === outgoing.answers);
          const slack = answers && Number(answers.last?.ts ?? 0) <= Number(outgoing.seen ?? 0) ? markDropped(latest.slack, answers, Date.now()) : latest.slack;
          return { ...latest, slack, outgoing: { ...outgoing, status: "dropped", note: null } };
        });
        await record("Dropped");
        await deps.tell(threadId, [`I dropped the message (v${version}) to ${drafted.body.to}: nothing was sent.`, "Do not propose another for the same post. Only a colleague's new post there, or my own words, can lead to one. Go on with the task."]);
        return written;
      }
      // The place was named when it was drafted: the user's press sends to that place, with the text as they left it.
      const message = parsed({ ...drafted.body, text });
      // The colleague is named before the post: a failed read sends nothing, never a message the task does not follow.
      const colleague = await colleagueOf(message);
      // The draft is claimed before it leaves: a second press elsewhere, as on the phone and the desk at once, finds it decided.
      await deps.updateTask(threadId, (latest) => {
        if (latest.outgoing?.version !== version || latest.outgoing.status !== "waiting") throw new Error(`Message v${version} is already decided`);
        return { ...latest, outgoing: { ...latest.outgoing, body: message, status: "approved", note: null }, messageTexts: [...latest.messageTexts, message.text] };
      });
      let sent: { ts: string; channel: string };
      try {
        sent = await post(threadId, message);
      } catch (cause) {
        // Only a post Slack refused gives the draft back, as the user edited it, and only while no newer draft replaced it.
        // Any other failure, a timeout included, may have posted: the draft stays sent, and the user reads Slack first.
        if (!messageOf(cause).includes(SLACK_REFUSED)) throw new Error(`Slack did not answer, so the message may be posted: read the conversation in Slack before you write it again. ${messageOf(cause)}`);
        await deps.updateTask(threadId, (latest) =>
          latest.outgoing?.version === version ? { ...latest, outgoing: { ...latest.outgoing, body: message, status: "waiting" } } : latest,
        );
        throw cause;
      }
      const written = await kept(threadId, task, message, sent, colleague, true);
      await record("Sent");
      const edited = message.text !== drafted.body.text;
      await deps.tell(threadId, [`I sent the message to ${message.to}${edited ? ", as I edited it" : ""}:`, message.text, REPLIES_BACK]);
      return written;
    },
    outgoing_write: async ({ threadId, channel, thread, person, text }: RpcInput<"outgoing_write">) => {
      const task = await deps.requireTask(threadId);
      if (!(await deps.setting()).enabled) throw new Error(SLACK_OFF);
      const draft = draftSchema.safeParse({ channel, thread, person, text });
      if (!draft.success) throw new Error(draft.error.issues.map((issue) => issue.message).join(" "));
      const message = await placed(task, draft.data);
      // The colleague is named before the post: a failed read sends nothing, never a message the task does not follow.
      const colleague = await colleagueOf(message);
      const sent = await post(threadId, message);
      const written = await kept(threadId, task, message, sent, colleague, false);
      const root = message.thread ?? sent.ts;
      const { kind } = written.slack.find((note) => note.thread === threadKey(sent.channel, root))!;
      await deps.wroteInTask({ channel: sent.channel, kind, root, ts: sent.ts });
      await deps.remember(threadId, task, [{ kind: "outgoing", question: `A message the user wrote to ${message.to}`, choice: "Sent", recommended: null, note: null, reversible: false }]);
      await deps.tell(threadId, [`I wrote to ${message.to} on Slack myself:`, message.text, REPLIES_BACK]);
      return written;
    },
  };

  return { handlers };
}
