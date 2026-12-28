// The user's Slack conversations, as the Messages page and a task's Messages tab draw them: a row in the list, and a
// sheet that holds what was said, where each post went, and the field that writes there. A message the user typed goes
// out on one press.
import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { NOT_LISTED, SLACK_CHANGED, SlackHow, TASKS_CHANGED, type SlackColleague, type SlackPerson, type SlackTalkPost, type SlackTalkRow, type SlackTask, type SlackThreadPost } from "../model";
import { pagePath, TASK_PAGE_PATH } from "../read/page";
import { kindOf, lastSaid, nameHolds, splitLabel, titleOf, type NamedTalk } from "../read/slack";
import { titleKeysOf } from "../read/tickets";
import { agoAt, leftSaid } from "../read/time";
import { useMinute, useRead, useReadAgain, useTaskClosed } from "./data";
import { useDraft } from "./draft";
import { ClosedLine, Reading } from "./frame";
import { useLastRead, useLive } from "./live";
import { AddPerson, PersonFields, type Save } from "./People";
import { Button, ColumnRow, EmptyState, Failed, Fold, LastPost, NoteField, Post, Posts, reasonOf, Sheet, SheetBar, SheetItems, SheetLink, SheetPart, SheetSays, still, TellLine, useAct, useStay, Words, type FoldPart } from "./ui";

/** The conversations bb received, one per DM, group DM or channel, read again on each change of a task or of Slack's record. */
export function useTalks() {
  const rpc = useRpc<typeof rpcContract>();
  const [list, setList] = useState<SlackTalkRow[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const lastRead = useLastRead();
  const load = useCallback(() => {
    lastRead(() => rpc.call("slack_talks", {})).then(
      (read) => {
        setList(read);
        setFailed(null);
      },
      (cause) => setFailed(reasonOf(cause)),
    );
  }, [rpc, lastRead]);
  useEffect(load, [load]);
  useLive([SLACK_CHANGED, TASKS_CHANGED], load);
  return { list, failed, retry: load };
}

const DM = "im";
/** Whether everyone in a channel reads what is written there. */
const isChannel = (talk: NamedTalk): boolean => talk.kind === "channel" || talk.kind === "group";

export const talkHolds = (talk: SlackTalkRow, words: string): boolean =>
  words.trim() === "" || nameHolds(words, ...talk.people, ...talk.tasks.flatMap((task) => [task.title, ...task.keys]), talk.last?.text ?? "");

const taskName = (task: SlackTask): string => titleKeysOf(task.title, task.keys).rest || task.title;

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
      await still();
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

/** Saves a change of the people list, then reads again what names its people. */
const thenAgain = (save: Save, again: () => void): Save => async (list) => {
  await save(list);
  again();
};

function TalkPost({ channel, post, tasks, people, save, onChange }: { channel: string; post: SlackTalkPost; tasks: readonly SlackTask[]; people: readonly SlackColleague[]; save: Save; onChange: () => void }) {
  const now = useMinute();
  const [adding, setAdding] = useState(false);
  // The conversation is read again as the list changes: until then the post still says its author is not on it.
  const listed = post.known || people.some((person) => person.id === post.user);
  return (
    <Post
      who={whoSaid(post, now)}
      went={post.route ? <Went channel={channel} post={post} tasks={tasks} onMoved={onChange} /> : null}
      under={
        <>
          {adding ? <AddPerson person={{ id: post.user, name: post.name }} listed={people.find((person) => person.id === post.user)} save={save} onDone={() => setAdding(false)} /> : listed ? null : <SheetLink onClick={() => setAdding(true)}>Put {post.name} on your list</SheetLink>}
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

export const quietOf = (talk: SlackTalkRow, now: number): string[] => [titleOf(talk).role, kindOf(talk), talk.at > 0 ? agoAt(talk.at, now) : null].filter((part) => part !== null);

/** The colleague a direct message is with, their role and login to edit; null for a stranger, and for several people. */
function whoPart(talk: SlackTalkRow, id: string | null, people: readonly SlackColleague[], save: Save): FoldPart | null {
  if (talk.kind !== DM) return null;
  const person = people.find((each) => each.id === id);
  return person ? { title: `Who ${person.name.split(" ")[0]} is`, holds: person.role, body: <PersonFields person={person} save={save} /> } : null;
}

/** An opened conversation, whole: its top-level posts, oldest first, read from Slack as they are now. A message written here goes to no task. */
export function TalkSheet({ talk, people, save }: { talk: SlackTalkRow; people: readonly SlackColleague[]; save: Save }) {
  const rpc = useRpc<typeof rpcContract>();
  const now = useMinute();
  // A move, a message sent or a change of the people list reads the conversation again.
  const [read, again] = useReadAgain(() => rpc.call("slack_conversation", { channel: talk.channel }), [rpc, talk.channel]);
  const keep = thenAgain(save, again);
  // Who wrote stays known while a later read fails: what is typed of them would go with their fields.
  const [author, setAuthor] = useState<string | null>(null);
  const wrote = read.at === "ready" ? read.data.posts.find((post) => !post.mine)?.user : undefined;
  if (wrote && wrote !== author) setAuthor(wrote);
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
          {({ posts, tasks }) => <SaidPart last={posts.at(-1)?.ts}>{posts.map((post) => <TalkPost key={post.ts} channel={talk.channel} post={post} tasks={tasks} people={people} save={keep} onChange={again} />)}</SaidPart>}
        </Reading>
      }
      behind={[whoPart(talk, author, people, keep)]}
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

const useTaskPosts = (threadId: string, channel: string) => {
  const rpc = useRpc<typeof rpcContract>();
  return useReadAgain(() => rpc.call("slack_task_conversation", { threadId, channel }), [rpc, threadId, channel]);
};

/** The posts of a conversation that went to one task, oldest first, each under the posts right before it, in quiet ink. */
function TaskPosts({ channel, read, people, save, onChange }: { channel: string; people: readonly SlackColleague[]; read: ReturnType<typeof useTaskPosts>[0]; save: Save; onChange: () => void }) {
  const now = useMinute();
  return (
    <Reading read={read} what="The task's messages">
      {({ posts, tasks }) =>
        posts.length === 0 ? <EmptyState>No message of this conversation went to this task.</EmptyState> : (
          <SaidPart last={posts.at(-1)?.post.ts}>
            {posts.flatMap(({ post, before }) => [
              ...before.map((each) => <Post key={`${post.ts} ${each.ts}`} quiet who={whoSaid(each, now)}>{each.text}</Post>),
              <TalkPost key={post.ts} channel={channel} post={post} tasks={tasks} people={people} save={save} onChange={onChange} />,
            ])}
          </SaidPart>
        )
      }
    </Reading>
  );
}

/** The same on its own, as it stands behind a draft that answers there. */
export function TaskPostsRead({ threadId, channel, people, save }: { threadId: string; channel: string; people: readonly SlackColleague[]; save: Save }) {
  const [read, again] = useTaskPosts(threadId, channel);
  return <TaskPosts channel={channel} read={read} people={people} save={thenAgain(save, again)} onChange={again} />;
}

const THROUGH_TASK = "It goes through this task: its session sees it, and the answers come back here.";

/** A conversation as a task's tab shows it: only the posts that went to the task, and the way to the whole of it. A message written here goes through the task. */
export function TaskTalkSheet({ talk, threadId, people, save, closed }: { talk: SlackTalkRow; threadId: string; people: readonly SlackColleague[]; save: Save; closed: boolean }) {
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
      proof={<TaskPosts channel={talk.channel} read={read} people={people} save={thenAgain(save, again)} onChange={again} />}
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
  const stay = useStay();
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
            if (await stay()) onSent();
          }}
        />
      }
    />
  );
}

/** The first message to someone the people list does not hold: the workspace names them. */
function FirstToStranger({ id, onSent }: { id: string; onSent: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const workspace = useRead(() => rpc.call("slack_people", {}), [rpc]);
  const person = workspace.at === "ready" ? workspace.data.find((each) => each.id === id) : undefined;
  if (person) return <NewTalkSheet person={person} onSent={onSent} />;
  return <Sheet calm quiet={["A new message"]} question="Who it goes to" proof={<Reading read={workspace} what="The workspace's people">{() => <EmptyState>No one in the workspace has this address.</EmptyState>}</Reading>} bar={null} />;
}

/** The first message to someone by their Slack id, which the page's address holds. */
export function FirstMessage({ id, people, onSent }: { id: string; people: readonly SlackColleague[]; onSent: () => void }) {
  const colleague = people.find((each) => each.id === id);
  return colleague ? <NewTalkSheet key={id} person={personOf(colleague)} onSent={onSent} /> : <FirstToStranger key={id} id={id} onSent={onSent} />;
}

/** A colleague on the list, as the workspace's search gives a person: their role stands for their real name. */
export const personOf = ({ id, name, role }: SlackColleague): SlackPerson => ({ id, name, handle: "", realName: role });
