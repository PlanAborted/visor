// The user's Slack conversations, as the Messages page and a task's Messages tab draw them: a row in the list, and a
// sheet that holds what was said, where each post went, and the field that writes there. A message the user typed goes
// out on one press.
import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { NOT_LISTED, SLACK_CHANGED, SlackHow, TASKS_CHANGED, type SlackColleague, type SlackPerson, type SlackTalkPost, type SlackTalkRow, type SlackTask, type SlackThreadPost } from "../model";
import { pagePath, TASK_PAGE_PATH } from "../read/page";
import { nameHolds } from "../read/slack";
import { titleKeysOf } from "../read/tickets";
import { agoAt, leftSaid } from "../read/time";
import { useMinute, useReadAgain, useTaskClosed, type Read } from "./data";
import { useDraft } from "./draft";
import { ClosedLine, Reading } from "./frame";
import { useLive } from "./live";
import { AddPerson, PersonFields, type Save } from "./People";
import { Button, ColumnRow, EmptyState, Failed, Fold, LastPost, NoteField, Post, Posts, reasonOf, Sheet, SheetBar, SheetItems, SheetLink, SheetPart, SheetSays, TellLine, useAct, Words, type FoldPart } from "./ui";

/** The conversations bb received, one per DM, group DM or channel, read again on each change of a task or of Slack's record. */
export function useTalks() {
  const rpc = useRpc<typeof rpcContract>();
  const [list, setList] = useState<SlackTalkRow[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const load = useCallback(() => {
    rpc.call("slack_talks", {}).then(
      (read) => {
        setList(read);
        setFailed(null);
      },
      (cause) => setFailed(reasonOf(cause)),
    );
  }, [rpc]);
  useEffect(load, [load]);
  useLive([SLACK_CHANGED, TASKS_CHANGED], load);
  return { list, failed, retry: load };
}

/** A label the plugin writes, "Name (role)", as its name and its role; the role is null with none. */
function splitLabel(label: string): { name: string; role: string | null } {
  const match = /^(.*?) \((.*)\)$/.exec(label);
  return match ? { name: match[1]!, role: match[2]! } : { name: label, role: null };
}

const DM = "im";
const KIND_SAID: Record<string, string> = { im: "Direct message", mpim: "Group message", channel: "Channel", group: "Private channel" };
/** Who a conversation is with and its kind: what it is named from. */
type Named = Pick<SlackTalkRow, "people" | "kind">;
const kindOf = (talk: Named): string => KIND_SAID[talk.kind] ?? "Conversation";
/** Whether everyone in a channel reads what is written there. */
const isChannel = (talk: Named): boolean => talk.kind === "channel" || talk.kind === "group";

/** How many people a conversation of several is named by. */
const MAX_NAMED = 2;
/** Who a conversation is with, as its row and its sheet name them: one person with their role, or the first names of several. */
export function titleOf(talk: Named): { name: string; role: string | null } {
  const people = talk.people.map(splitLabel);
  if (people.length === 0) return { name: kindOf(talk), role: null };
  if (people.length === 1) return people[0]!;
  const named = people.slice(0, MAX_NAMED).map((person) => person.name.split(" ")[0]).join(", ");
  return { name: people.length > MAX_NAMED ? `${named} and ${people.length - MAX_NAMED} more` : named, role: null };
}

/** The last words of a conversation, the user's as You. */
function lastSaid({ last }: Pick<SlackTalkRow, "last">): string {
  if (!last) return "Open it to read it";
  const who = last.mine ? "You" : splitLabel(last.author).name;
  if (last.text === null) return `${who} wrote last`;
  return last.mine ? `You: ${last.text}` : last.text;
}

/** Whether a search's words are in a conversation: its people, its tasks' titles and keys, or its last line. */
export const talkHolds = (talk: SlackTalkRow, words: string): boolean =>
  words.trim() === "" || nameHolds(words, ...talk.people, ...talk.tasks.flatMap((task) => [task.title, ...task.keys]), talk.last?.text ?? "");

/** A task as a line names it, without its keys. */
const taskName = (task: SlackTask): string => titleKeysOf(task.title, task.keys).rest || task.title;

/** The conversations as rows. */
export function TalkRows({ list, opened, onOpen }: { list: readonly SlackTalkRow[]; opened: string | null; onOpen: (channel: string) => void }) {
  const now = useMinute();
  return (
    <ul>
      {list.map((talk) => {
        const { name, role } = titleOf(talk);
        return <ColumnRow key={talk.channel} mark={talk.waits ? "you" : "none"} name={name} aside={role} say={lastSaid(talk)} fact={talk.at > 0 ? agoAt(talk.at, now) : ""} loud={talk.waits} chosen={talk.channel === opened} label={`${name}, ${kindOf(talk)}`} onOpen={() => onOpen(talk.channel)} />;
      })}
    </ul>
  );
}

const MS_PER_SECOND = 1000;
const msOf = (ts: string): number => Number(ts) * MS_PER_SECOND;

/** Who wrote a post and when; a stranger is said to be one. */
function whoSaid(post: SlackThreadPost, now: number): string {
  const { name, role } = post.mine ? { name: "You", role: null } : splitLabel(post.author);
  return [name, post.known ? (role === NOT_LISTED ? null : role) : "not on your list", leftSaid(msOf(post.ts), now)].filter(Boolean).join(", ");
}

/** Where a top-level post went, and the press that moves it, with its thread, to another open task or to none. The task it leaves and the one it reaches are both told. */
function Went({ channel, post, tasks, onMoved }: { channel: string; post: SlackTalkPost; tasks: readonly SlackTask[]; onMoved: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const act = useAct();
  const [open, setOpen] = useState(false);
  const id = useId();
  const route = post.route!;
  const { task } = route;
  const move = (to: string | null) =>
    act.run(async () => {
      await rpc.call("slack_route", { channel, root: post.ts, task: to });
      setOpen(false);
      onMoved();
    });
  const others = tasks.filter((each) => each.threadId !== task?.threadId);
  const toNone = task !== null || route.how === SlackHow.Chief;
  return (
    <SheetItems>
      <div>
        {task ? <p><SheetLink onClick={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(task.threadId) })}>{post.mine ? "From" : "To"} {taskName(task)}</SheetLink></p> : <p>{route.how === SlackHow.Chief ? "To the chief" : "To no task"}</p>}
        {others.length > 0 || toNone ? <SheetLink aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{open ? "Leave it there" : "Move it"}</SheetLink> : null}
      </div>
      {open ? (
        <div id={id} data-move-to>
          <SheetItems>
            {others.map((each) => <p key={each.threadId}><SheetLink disabled={act.pending} onClick={() => move(each.threadId)}>To {taskName(each)}</SheetLink></p>)}
            {toNone ? <p><SheetLink disabled={act.pending} onClick={() => move(null)}>To no task</SheetLink></p> : null}
          </SheetItems>
        </div>
      ) : null}
      <Failed reason={act.error} />
    </SheetItems>
  );
}

/** What becomes of an answer to a message that goes to no task. */
const ANSWERS_CHIEF = "Its answers reach the chief.";

/** A post's thread, read from Slack as it is now, and the line that answers there: through the post's task, else with no task. */
function Thread({ channel, post, onSent }: { channel: string; post: SlackTalkPost; onSent: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const now = useMinute();
  const thread = `${channel}:${post.ts}`;
  const task = post.route?.task ?? null;
  // An answer through a closed task would post to Slack, then fail on bb's refusal to tell its session.
  const closed = useTaskClosed(task?.threadId ?? null);
  const [read, again] = useReadAgain(() => rpc.call("slack_thread", { thread }), [rpc, thread]);
  const send = async (text: string) => {
    if (task) await rpc.call("outgoing_write", { threadId: task.threadId, channel, thread: post.ts, person: null, text });
    else await rpc.call("slack_write", { thread, channel: null, person: null, text });
    again();
    onSent();
  };
  return (
    <>
      <Reading read={read} what="The thread">
        {(posts) => <Posts>{posts.slice(1).map((reply) => <Post key={reply.ts} who={whoSaid(reply, now)}>{reply.text}</Post>)}</Posts>}
      </Reading>
      {closed ? <ClosedLine /> : (
        <SheetItems>
          <TellLine placeholder="Answer in the thread..." send={send} />
          <Words quiet>On Slack, under your name. {task ? `It goes through ${taskName(task)}, whose session sees it.` : post.route?.how === SlackHow.None ? "It goes to no task: its answers wait here." : ANSWERS_CHIEF}</Words>
        </SheetItems>
      )}
    </>
  );
}

/** One top-level post: its thread folded under it, and the press that puts a stranger on the people list. */
function TalkPost({ channel, post, tasks, save, onChange }: { channel: string; post: SlackTalkPost; tasks: readonly SlackTask[]; save: Save; onChange: () => void }) {
  const now = useMinute();
  const [adding, setAdding] = useState(false);
  return (
    <Post
      who={whoSaid(post, now)}
      went={post.route ? <Went channel={channel} post={post} tasks={tasks} onMoved={onChange} /> : null}
      under={
        <>
          {post.known ? null : adding ? <AddPerson person={{ id: post.user, name: post.name }} save={save} onDone={onChange} /> : <SheetLink onClick={() => setAdding(true)}>Put {post.name} on your list</SheetLink>}
          {post.replies > 0 ? <Fold title={post.replies === 1 ? "1 answer" : `${post.replies} answers`}><Thread channel={channel} post={post} onSent={onChange} /></Fold> : null}
        </>
      }
    >
      {post.text}
    </Post>
  );
}

/** What was said, beside where it went. `last` names the last post, which comes into view once it changes. */
const SaidPart = ({ last, children }: { last: string | undefined; children: ReactNode }) => <SheetPart table label="What was said" seen="Where it went"><Posts>{children}<LastPost key={last} /></Posts></SheetPart>;

/** The foot of a conversation: the field, who sees it and what becomes of an answer, and the press that sends it. What is typed is kept on this device until it is sent. */
export function WriteBar({ keep, name, to, follows, send }: { keep: string; name: string; to: string; follows: string; send: (text: string) => Promise<unknown> }) {
  const act = useAct();
  const [text, setText] = useDraft(`visor.talk:${keep}`);
  const empty = text.trim() === "";
  const press = () =>
    act.run(async () => {
      await send(text);
      setText("");
    });
  return (
    <SheetBar
      field={<NoteField value={text} onChange={(event) => setText(event.target.value)} placeholder={`Write to ${name}...`} aria-label="Your message" disabled={act.pending} />}
      lines={[`On Slack, under your name. ${follows}`]}
      error={act.error}
    >
      {empty && !act.pending ? <Button aria-disabled="true">Send it to {to}</Button> : <Button kind="primary" pending={act.pending} disabled={act.pending} onClick={press}>Send it to {to}</Button>}
    </SheetBar>
  );
}

/** Whom a message in a conversation is for, as its press names them, and who sees it. */
function readers(talk: SlackTalkRow): { name: string; to: string; sees: string } {
  const { name } = titleOf(talk);
  if (isChannel(talk)) return { name: "the channel", to: "the channel", sees: "Everyone in the channel can read it." };
  if (talk.people.length > 1) return { name, to: "them all", sees: "They all see it at once." };
  const first = name.split(" ")[0]!;
  return { name: first, to: first, sees: `${first} sees it at once.` };
}

const quietOf = (talk: SlackTalkRow, now: number): string[] => [titleOf(talk).role, kindOf(talk), talk.at > 0 ? agoAt(talk.at, now) : null].filter((part) => part !== null);

/** The colleague a direct message is with, their role and login to edit; null for a stranger, and for several people. */
function whoPart(talk: SlackTalkRow, read: Read<{ posts: SlackTalkPost[] }>, people: readonly SlackColleague[], save: Save): FoldPart | null {
  if (talk.kind !== DM || read.at !== "ready") return null;
  const id = read.data.posts.find((post) => !post.mine)?.user;
  const person = people.find((each) => each.id === id);
  return person ? { title: `Who ${person.name.split(" ")[0]} is`, holds: person.role, body: <PersonFields key={person.role} person={person} save={save} /> } : null;
}

/** An opened conversation, whole: its top-level posts, oldest first, read from Slack as they are now. A message written here goes to no task. */
export function TalkSheet({ talk, people, save }: { talk: SlackTalkRow; people: readonly SlackColleague[]; save: Save }) {
  const rpc = useRpc<typeof rpcContract>();
  const now = useMinute();
  // A move, a person added or a message sent reads the conversation again.
  const [read, again] = useReadAgain(() => rpc.call("slack_conversation", { channel: talk.channel }), [rpc, talk.channel]);
  // Opened, a conversation is seen up to the last post it held then, which its sheet reads: it waits on the user no more
  // until a colleague posts after it. A post that comes while it is open is not on the sheet, so it still waits.
  const [unmarked, setUnmarked] = useState<string | null>(null);
  const [unseen] = useState(talk.waits ? talk.last?.ts : undefined);
  useEffect(() => {
    if (!unseen) return;
    rpc.call("slack_seen", { channel: talk.channel, ts: unseen }).then(
      () => setUnmarked(null),
      (cause) => setUnmarked(`It still shows as waiting on you: ${reasonOf(cause)}`),
    );
  }, [rpc, talk.channel, unseen]);
  const { name, to, sees } = readers(talk);
  return (
    <Sheet
      calm
      quiet={quietOf(talk, now)}
      question={titleOf(talk).name}
      why={unmarked ? <Failed reason={unmarked} /> : null}
      proof={
        <Reading read={read} what="The conversation">
          {({ posts, tasks }) => <SaidPart last={posts.at(-1)?.ts}>{posts.map((post) => <TalkPost key={post.ts} channel={talk.channel} post={post} tasks={tasks} save={save} onChange={again} />)}</SaidPart>}
        </Reading>
      }
      behind={[whoPart(talk, read, people, save)]}
      bar={
        <WriteBar
          keep={talk.channel}
          name={name}
          to={to}
          follows={`${sees} ${ANSWERS_CHIEF}`}
          send={async (text) => {
            await rpc.call("slack_write", { thread: null, channel: talk.channel, person: null, text });
            again();
          }}
        />
      }
    />
  );
}

/** What a task's tab reads of a conversation, and the way to read it again. */
const useTaskPosts = (threadId: string, channel: string) => {
  const rpc = useRpc<typeof rpcContract>();
  return useReadAgain(() => rpc.call("slack_task_conversation", { threadId, channel }), [rpc, threadId, channel]);
};

/** The posts of a conversation that went to one task, oldest first, each under the posts right before it, in quiet ink. */
function TaskPosts({ channel, read, save, onChange }: { channel: string; read: ReturnType<typeof useTaskPosts>[0]; save: Save; onChange: () => void }) {
  const now = useMinute();
  return (
    <Reading read={read} what="The task's messages">
      {({ posts, tasks }) =>
        posts.length === 0 ? <EmptyState>No message of this conversation went to this task.</EmptyState> : (
          <SaidPart last={posts.at(-1)?.post.ts}>
            {posts.flatMap(({ post, before }) => [
              ...before.map((each) => <Post key={`${post.ts} ${each.ts}`} quiet who={whoSaid(each, now)}>{each.text}</Post>),
              <TalkPost key={post.ts} channel={channel} post={post} tasks={tasks} save={save} onChange={onChange} />,
            ])}
          </SaidPart>
        )
      }
    </Reading>
  );
}

/** The same on its own, as it stands behind a draft that answers there. */
export function TaskPostsRead({ threadId, channel, save }: { threadId: string; channel: string; save: Save }) {
  const [read, again] = useTaskPosts(threadId, channel);
  return <TaskPosts channel={channel} read={read} save={save} onChange={again} />;
}

/** What a message written through a task sets off. */
const THROUGH_TASK = "It goes through this task: its session sees it, and the answers come back here.";

/** A conversation as a task's tab shows it: only the posts that went to the task, and the way to the whole of it. A message written here goes through the task. */
export function TaskTalkSheet({ talk, threadId, save, closed }: { talk: SlackTalkRow; threadId: string; save: Save; closed: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const now = useMinute();
  const navigate = useBbNavigate();
  const [read, again] = useTaskPosts(threadId, talk.channel);
  const { name, to } = readers(talk);
  return (
    <Sheet
      calm
      quiet={quietOf(talk, now)}
      question={titleOf(talk).name}
      why={<SheetLink onClick={() => navigate.toPluginPanel(MESSAGES_PATH, { subPath: talk.channel })}>Open the whole conversation</SheetLink>}
      proof={<TaskPosts channel={talk.channel} read={read} save={save} onChange={again} />}
      bar={
        closed ? <SheetSays says="This task is closed: it sends no message." /> : (
          <WriteBar
            keep={`${threadId}:${talk.channel}`}
            name={name}
            to={to}
            follows={THROUGH_TASK}
            send={async (text) => {
              await rpc.call("outgoing_write", { threadId, channel: talk.channel, thread: null, person: null, text });
              again();
            }}
          />
        )
      }
    />
  );
}

export const MESSAGES_PATH = "messages";

/** The first message to someone. With `threadId` it goes through that task. */
export function NewTalkSheet({ person, threadId = null, onSent }: { person: SlackPerson; threadId?: string | null; onSent: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const first = person.name.split(" ")[0]!;
  return (
    <Sheet
      calm
      quiet={["A new message", person.handle ? `@${person.handle}` : person.realName]}
      question={person.name}
      why={person.realName && person.handle && person.realName !== person.name ? person.realName : null}
      bar={
        <WriteBar
          keep={`${threadId ?? "new"}:${person.id}`}
          name={first}
          to={first}
          follows={`${first} sees it at once. ${threadId ? THROUGH_TASK : ANSWERS_CHIEF}`}
          send={async (text) => {
            await (threadId ? rpc.call("outgoing_write", { threadId, channel: null, thread: null, person: person.id, text }) : rpc.call("slack_write", { thread: null, channel: null, person: person.id, text }));
            onSent();
          }}
        />
      }
    />
  );
}

/** A colleague on the list, as the workspace's search gives a person: their role stands for their real name. */
export const personOf = ({ id, name, role }: SlackColleague): SlackPerson => ({ id, name, handle: "", realName: role });
