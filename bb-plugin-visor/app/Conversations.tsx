// The parts of the Messages page and of a task's Messages tab, laid out as chat apps lay them out: a list of
// conversations, the open one as a stream of messages with its composer pinned under it, a new message with a To
// field, and the people list. A message the user typed goes out on one press of Send.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useBbNavigate, useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { NOT_LISTED, SLACK_CHANGED, SlackHow, TASKS_CHANGED, type OutgoingArtifact, type SlackColleague, type SlackPerson, type SlackTalkPost, type SlackTalkRow, type SlackTask, type SlackThreadPost } from "../model";
import { nameHolds } from "../read/slack";
import { useRead, useTaskClosed } from "./data";
import { ago, ClosedLine, Reading, ReadFailed } from "./frame";
import { SendCard } from "./Messages";
import {
  Avatar,
  Button,
  ComposerFrame,
  DropDown,
  DropDownLabel,
  EmptyState,
  Failed,
  Field,
  fill,
  ink,
  line,
  ListRow,
  Message,
  SendBox,
  StreamEnd,
  surface,
  NARROW_ONLY,
  radius,
  reasonOf,
  space,
  Text,
  TextLink,
  type,
  useAct,
} from "./ui";
export { TwoPanes } from "./ui";

/** Save a change of the people list: the list as it then stands. */
export type Save = (list: Promise<SlackColleague[]>) => Promise<void>;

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
  useRealtime(SLACK_CHANGED, load);
  useRealtime(TASKS_CHANGED, load);
  return { list, failed, retry: load };
}

/** A label the plugin writes, "Name (role)", as its name and its role; the role is null with none. */
export function splitLabel(label: string): { name: string; role: string | null } {
  const match = /^(.*?) \((.*)\)$/.exec(label);
  return match ? { name: match[1]!, role: match[2]! } : { name: label, role: null };
}

const KIND_WORD: Record<string, string> = { im: "DM", mpim: "Group DM", channel: "Channel", group: "Private channel" };
/** Who a conversation is with and its kind: what its row and header are named from. */
type Named = Pick<SlackTalkRow, "people" | "kind">;
const kindOf = (conversation: Named) => KIND_WORD[conversation.kind] ?? "Conversation";

/** Who a conversation is with, as its row and header name them: one person with their role, or the first names of several. */
export function titleOf(conversation: Named): { name: string; role: string | null } {
  const people = conversation.people.map(splitLabel);
  if (people.length === 0) return { name: `A ${kindOf(conversation)}`, role: null };
  if (people.length === 1) return people[0]!;
  const MAX_NAMED = 2;
  const named = people.slice(0, MAX_NAMED).map((person) => person.name.split(" ")[0]).join(", ");
  return { name: people.length > MAX_NAMED ? `${named} +${people.length - MAX_NAMED}` : named, role: null };
}

/** The line under a conversation's name: its last post, the user's as You. */
const previewOf = (conversation: Pick<SlackTalkRow, "last">) => {
  const { last } = conversation;
  if (!last) return "Open it to read it";
  const who = last.mine ? "You" : splitLabel(last.author).name;
  return last.text === null ? `${who} wrote last` : `${who}: ${last.text}`;
};

/** Whether a search's words are in a conversation: its people, its tasks' titles and keys, or its last line. */
export const talkHolds = (talk: SlackTalkRow, words: string) =>
  words.trim() === "" || nameHolds(words, ...talk.people, ...talk.tasks.flatMap((task) => [task.title, ...task.keys]), talk.last?.text ?? "");

/** A task as a label names it: its first ticket key, else its title. */
const taskWord = (task: SlackTask) => task.keys[0] ?? task.title;

/** One conversation in the list: initials, name and role, when it moved, its tasks' keys and last line, and a dot while it waits on the user. */
function TalkRow({ talk, chosen, onOpen }: { talk: SlackTalkRow; chosen: boolean; onOpen: () => void }) {
  const { name, role } = titleOf(talk);
  const { tasks, at, waits } = talk;
  return (
    <li>
      <ListRow chosen={chosen} onClick={onOpen}>
        <Avatar name={name} />
        <span className={cn("flex min-w-0 flex-1 flex-col", space.gap[1])}>
          <span className={cn("flex items-baseline", space.gap[2])}>
            <span className={cn("min-w-0 flex-1 truncate", type.ask, ink[1])}>
              {name}
              {role ? <span className={cn("font-normal", ink[3])}> · {role}</span> : null}
            </span>
            {at > 0 ? <span className={cn("shrink-0", type.label, ink[3])}>{ago(at)}</span> : null}
          </span>
          {tasks.length > 0 ? <span className={cn("truncate", type.code, ink[3])}>{tasks.map(taskWord).join(" · ")}</span> : null}
          <span className={cn("flex min-w-0 items-center", space.gap[2])}>
            <span className={cn("min-w-0 flex-1 truncate", type.body, waits ? ink[1] : ink[3])}>{previewOf(talk)}</span>
            {waits ? <span role="img" aria-label="Waits on your reply" className={cn("size-2 shrink-0", radius.dot, fill.you)} /> : null}
          </span>
        </span>
      </ListRow>
    </li>
  );
}

/** The list of conversations, one per DM, group DM or channel, or why it is empty. */
export function TalkList({ list, opened, onOpen, empty }: { list: readonly SlackTalkRow[]; opened: string | null; onOpen: (channel: string) => void; empty: string }) {
  if (list.length === 0) return <EmptyState className={space.row}>{empty}</EmptyState>;
  return (
    <ul className="flex flex-col">
      {list.map((talk) => (
        <TalkRow key={talk.channel} talk={talk} chosen={talk.channel === opened} onOpen={() => onOpen(talk.channel)} />
      ))}
    </ul>
  );
}

const MS_PER_SECOND = 1000;
const dayOf = (ts: string) => new Date(Number(ts) * MS_PER_SECOND).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const timeOf = (ts: string) => new Date(Number(ts) * MS_PER_SECOND).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

/** The press that puts a post's author, a stranger, on the people list, with the role the user writes. */
function AddStranger({ post, save, onAdded }: { post: SlackThreadPost; save: Save; onAdded: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const act = useAct();
  const [role, setRole] = useState("");
  const add = () =>
    act.run(async () => {
      await save(rpc.call("people_set", { id: post.user, name: post.name, role }));
      onAdded();
    });
  return (
    <div className={cn("flex flex-col", space.gap[1])}>
      <div className={cn("flex max-w-md items-center", space.gap[2])}>
        <Field value={role} onChange={(event) => setRole(event.target.value)} placeholder={`${post.name}'s role, such as PO`} aria-label={`${post.name}'s role`} className="min-w-0 flex-1" disabled={act.pending} autoFocus />
        <Button kind="primary" pending={act.pending} disabled={act.pending || role.trim() === ""} onClick={add}>
          Add
        </Button>
      </div>
      <Failed reason={act.error} />
    </div>
  );
}

/** Where the user writes, pinned under a stream: a press of Send posts it to Slack in the user's name. */
export function Composer({
  to,
  then,
  placeholder,
  label,
  send,
}: {
  to: string | null;
  then: string;
  placeholder: string;
  label: string;
  send: (text: string) => Promise<unknown>;
}) {
  return (
    <SendBox
      placeholder={placeholder}
      label={label}
      send={send}
      ready={to !== null}
      note={(text) => (to && text.trim() !== "" ? `Goes to Slack in your name: ${to}. ${then}` : then)}
    />
  );
}

/**
 * The message a task's session drafted, in the place of the composer of the conversation it answers: the same card as
 * On you and the stage's ask, which edits it and sends it, or sends it back, on two presses.
 */
export function DraftComposer({ threadId, artifact }: { threadId: string; artifact: OutgoingArtifact }) {
  return (
    <ComposerFrame>
      <SendCard threadId={threadId} artifact={artifact} />
    </ComposerFrame>
  );
}

/** A drafted message that answers no conversation the task lists, as a new message or a new DM: where it goes, then its composer. */
export function DraftView({ threadId, artifact, onBack }: { threadId: string; artifact: OutgoingArtifact; onBack: () => void }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Header onBack={onBack} title={`To ${artifact.body.to}`} />
      <div className="flex-1" />
      <div className={space.bar}>
        <DraftComposer threadId={threadId} artifact={artifact} />
      </div>
    </div>
  );
}

/** The top of a conversation or a new message: back to the list on a phone, a title, and what sits under it. */
function Header({ onBack, title, children }: { onBack: () => void; title: ReactNode; children?: ReactNode }) {
  return (
    <header className={cn("flex items-center", space.gap[2], space.bar, line.bottom)}>
      <Button kind="quiet" iconOnly aria-label="All conversations" onClick={onBack} className={NARROW_ONLY}>
        <Icon name="ArrowLeft" aria-hidden="true" className="size-3.5" />
      </Button>
      <div className={cn("flex min-w-0 flex-1 flex-col", space.gap[1])}>
        <div className={cn("min-w-0 truncate", type.ask, ink[1])}>{title}</div>
        {children}
      </div>
    </header>
  );
}

/** What a post's label says: the task it went to, the chief that holds it, or no task. */
const routeWord = (route: NonNullable<SlackTalkPost["route"]>) => (route.task ? taskWord(route.task) : route.how === SlackHow.Chief ? "With the chief" : "No task");

/**
 * Where a top-level post went, as a press: it opens the open tasks and no task, and a choice moves the post, with its
 * thread, there. The task it leaves and the task it reaches are both told.
 */
function RouteLabel({ channel, post, tasks, onMoved }: { channel: string; post: SlackTalkPost; tasks: readonly SlackTask[]; onMoved: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const act = useAct();
  const [open, setOpen] = useState(false);
  const route = post.route!;
  const move = (task: string | null) =>
    act.run(async () => {
      await rpc.call("slack_route", { channel, root: post.ts, task });
      setOpen(false);
      onMoved();
    });
  const others = tasks.filter((task) => task.threadId !== route.task?.threadId);
  const toNoTask = route.task !== null || route.how === SlackHow.Chief;
  // With no open task and no task already, it has nowhere to move: its label is no press.
  if (others.length === 0 && !toNoTask) return <Text role="label" ink={3} className={type.code}>{routeWord(route)}</Text>;
  return (
    <div className={cn("relative flex flex-col", space.gap[1])}>
      <TextLink onClick={() => setOpen((was) => !was)} aria-expanded={open} aria-label={`Went to: ${routeWord(route)}. Move it`} className={cn("w-fit", type.code)}>
        {routeWord(route)}
      </TextLink>
      {open ? (
        <DropDown>
          <DropDownLabel>Move it to</DropDownLabel>
          {others.map((task) => (
            <ListRow key={task.threadId} onClick={() => move(task.threadId)} disabled={act.pending}>
              <span className={cn("min-w-0 flex-1 truncate", type.body, ink[1])}>
                {task.keys.length > 0 ? <span className={cn(type.code, ink[3])}>{task.keys.join(" ")} </span> : null}
                {task.title}
              </span>
            </ListRow>
          ))}
          {toNoTask ? (
            <ListRow onClick={() => move(null)} disabled={act.pending}>
              <span className={cn(type.body, ink[1])}>No task</span>
            </ListRow>
          ) : null}
        </DropDown>
      ) : null}
      <Failed reason={act.error} />
    </div>
  );
}

/**
 * A post's thread, folded open: its replies read from Slack, and a reply that goes through the post's task, else with
 * no task, in the user's name.
 */
function Replies({ channel, post, onSent }: { channel: string; post: SlackTalkPost; onSent: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const thread = `${channel}:${post.ts}`;
  const task = post.route?.task ?? null;
  // A reply through a closed task would post to Slack, then fail on bb's refusal to tell its session.
  const closed = useTaskClosed(task?.threadId ?? null);
  // A reply sent reads the thread again: the new reply shows.
  const [round, setRound] = useState(0);
  return (
    <div className={cn("flex flex-col", space.gap[3], space.px[3], space.py[2], radius.box, surface.box)}>
      <ThreadReplies key={round} thread={thread} />
      {closed ? (
        <ClosedLine />
      ) : (
        <Composer
          to={`the thread of ${timeOf(post.ts)}`}
          then={task ? `It goes through the task ${task.title}, whose session sees it.` : post.route?.how === SlackHow.None ? "It goes to no task: its replies wait here." : "It goes to no task: its replies reach the chief."}
          placeholder="Reply in the thread"
          label="Your reply in the thread"
          send={async (text) => {
            if (task) await rpc.call("outgoing_write", { threadId: task.threadId, channel, thread: post.ts, person: null, text });
            else await rpc.call("slack_write", { thread, channel: null, person: null, text });
            setRound((each) => each + 1);
            onSent();
          }}
        />
      )}
    </div>
  );
}

/** A thread's replies, read from Slack as it is now: its posts after the first. */
function ThreadReplies({ thread }: { thread: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead(() => rpc.call("slack_thread", { thread }), [rpc, thread]);
  return (
    <Reading read={read} what="The thread">
      {(posts) => (
        <ul className={cn("flex flex-col", space.gap[3])}>
          {posts.slice(1).map((reply) => {
            const { name, role } = reply.mine ? { name: "You", role: null } : splitLabel(reply.author);
            return (
              <Message key={reply.ts} mine={reply.mine} author={name} role={!reply.known || role === NOT_LISTED ? null : role} time={timeOf(reply.ts)}>
                {reply.text}
              </Message>
            );
          })}
        </ul>
      )}
    </Reading>
  );
}

/** One top-level post of an opened conversation: its author, where it went, its text, and its thread folded under it. */
function TalkPost({ channel, post, tasks, save, onChange }: { channel: string; post: SlackTalkPost; tasks: readonly SlackTask[]; save: Save; onChange: () => void }) {
  const [adding, setAdding] = useState(false);
  const [folded, setFolded] = useState(true);
  const { name, role } = post.mine ? { name: "You", role: null } : splitLabel(post.author);
  const stranger = !post.known;
  const replies = post.replies === 1 ? "1 reply" : `${post.replies} replies`;
  return (
    <ul>
      <Message
        mine={post.mine}
        author={name}
        role={stranger || role === NOT_LISTED ? null : role}
        time={timeOf(post.ts)}
        extra={stranger && !adding ? <TextLink onClick={() => setAdding(true)} className={type.label}>+ Add to people</TextLink> : null}
        below={
          <span className={cn("flex w-full flex-col", space.gap[2], post.mine && "items-end")}>
            {post.route ? <RouteLabel channel={channel} post={post} tasks={tasks} onMoved={onChange} /> : null}
            {stranger && adding ? <AddStranger post={post} save={save} onAdded={onChange} /> : null}
            {post.replies > 0 ? (
              <TextLink onClick={() => setFolded((was) => !was)} aria-expanded={!folded} className={cn("w-fit", type.label)}>
                {folded ? replies : `Fold the ${replies}`}
              </TextLink>
            ) : null}
            {!folded ? <Replies channel={channel} post={post} onSent={onChange} /> : null}
          </span>
        }
      >
        {post.text}
      </Message>
    </ul>
  );
}

/** A conversation's top-level posts, read from Slack as it is now, oldest first, by day, each with where it went. */
function TalkStream({ channel, save, onChange }: { channel: string; save: Save; onChange: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead(() => rpc.call("slack_conversation", { channel }), [rpc, channel]);
  return (
    <Reading read={read} what="The conversation">
      {({ posts, tasks }) => (
        <ol className={cn("flex flex-col", space.gap[4])}>
          {posts.map((post, index) => {
            const day = dayOf(post.ts);
            const newDay = index === 0 || dayOf(posts[index - 1]!.ts) !== day;
            return (
              <li key={post.ts} className={cn("flex flex-col", space.gap[4])}>
                {newDay ? <Text role="label" ink={3} className="text-center">{day}</Text> : null}
                <TalkPost channel={channel} post={post} tasks={tasks} save={save} onChange={onChange} />
              </li>
            );
          })}
          <StreamEnd />
        </ol>
      )}
    </Reading>
  );
}

/**
 * The posts of a conversation that went to one task, oldest first, each under the posts right before it, greyed as
 * context.
 */
function TaskStream({ threadId, channel, save, onChange }: { threadId: string; channel: string; save: Save; onChange: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead(() => rpc.call("slack_task_conversation", { threadId, channel }), [rpc, threadId, channel]);
  return (
    <Reading read={read} what="The task's messages">
      {({ posts, tasks }) =>
        posts.length === 0 ? (
          <EmptyState>No message of this conversation went to this task.</EmptyState>
        ) : (
          <ol className={cn("flex flex-col", space.gap[6])}>
            {posts.map(({ post, before }) => (
              <li key={post.ts} className={cn("flex flex-col", space.gap[3])}>
                {before.length > 0 ? (
                  <ul aria-label="The posts before it" className={cn("flex flex-col", space.gap[3])}>
                    {before.map((each) => {
                      const { name, role } = each.mine ? { name: "You", role: null } : splitLabel(each.author);
                      return (
                        <Message key={each.ts} quiet mine={each.mine} author={name} role={!each.known || role === NOT_LISTED ? null : role} time={timeOf(each.ts)}>
                          {each.text}
                        </Message>
                      );
                    })}
                  </ul>
                ) : null}
                <TalkPost channel={channel} post={post} tasks={tasks} save={save} onChange={onChange} />
              </li>
            ))}
            <StreamEnd />
          </ol>
        )
      }
    </Reading>
  );
}

/**
 * A conversation as a task's tab shows it: only the posts that went to the task, each with the posts before it
 * greyed, the press that opens it whole on the Messages page, and a composer that writes through the task.
 */
export function TaskTalkView({ talk, threadId, save, then, onBack, composer }: { talk: SlackTalkRow; threadId: string; save: Save; then: string; onBack: () => void; composer?: ReactNode }) {
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const { name, role } = titleOf(talk);
  // A move, a person added or a message sent reads the posts again.
  const [round, setRound] = useState(0);
  const again = () => setRound((each) => each + 1);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Header onBack={onBack} title={<>{name}{role ? <span className={cn("font-normal", ink[3])}> · {role}</span> : null}</>}>
        <span className={cn("flex min-w-0 items-baseline", space.gap[2])}>
          <Text role="label" ink={3} className="shrink-0">{kindOf(talk)}</Text>
          <TextLink onClick={() => navigate.toPluginPanel("messages", { subPath: talk.channel })} className={cn("truncate", type.label)}>
            Open the whole conversation
          </TextLink>
        </span>
      </Header>
      <div className={cn("min-h-0 flex-1 overflow-y-auto", space.pane)}>
        <TaskStream key={round} threadId={threadId} channel={talk.channel} save={save} onChange={again} />
      </div>
      <div className={space.bar}>
        {composer ?? (
          <Composer
            to={newMessageTo(talk)}
            then={then}
            placeholder={`Message ${name}`}
            label="Your message in the conversation"
            send={async (text) => {
              await rpc.call("outgoing_write", { threadId, channel: talk.channel, thread: null, person: null, text });
              again();
            }}
          />
        )}
      </div>
    </div>
  );
}

/** Where a new message in a conversation goes, which the composer names under it: who reads it. */
const newMessageTo = (talk: SlackTalkRow) => {
  const people = talk.people.length > 0 ? talk.people.join(", ") : "its people";
  return talk.kind === "channel" || talk.kind === "group" ? `a new message in this channel, which everyone in it can read` : `a new message to ${people}`;
};

/**
 * An opened conversation, whole: who it is with and the tasks its posts went to, its top-level posts read from Slack
 * with where each went and its thread folded, and the composer of a new message in it, which goes to no task.
 */
export function TalkView({ talk, save, onBack }: { talk: SlackTalkRow; save: Save; onBack: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const { name, role } = titleOf(talk);
  // A move, a person added or a message sent reads the conversation again: new labels and the new post show.
  const [round, setRound] = useState(0);
  const again = () => setRound((each) => each + 1);
  // Opened, a conversation is seen up to the last post it held then, which its stream reads: it waits on the user no
  // more until a colleague posts after it. A post that comes while it is open is not in the stream, so it still waits.
  const [unmarked, setUnmarked] = useState<string | null>(null);
  const [unseen] = useState(talk.waits ? talk.last?.ts : undefined);
  useEffect(() => {
    if (!unseen) return;
    rpc.call("slack_seen", { channel: talk.channel, ts: unseen }).then(
      () => setUnmarked(null),
      (cause) => setUnmarked(`It still shows as waiting on you: ${reasonOf(cause)}`),
    );
  }, [rpc, talk.channel, unseen]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Header onBack={onBack} title={<>{name}{role ? <span className={cn("font-normal", ink[3])}> · {role}</span> : null}</>}>
        <Text role="label" ink={3} className="truncate">
          {kindOf(talk)}
          {talk.tasks.length > 0 ? ` · ${talk.tasks.map(taskWord).join(" · ")}` : ""}
        </Text>
        <Failed reason={unmarked} />
      </Header>
      <div className={cn("min-h-0 flex-1 overflow-y-auto", space.pane)}>
        <TalkStream key={round} channel={talk.channel} save={save} onChange={again} />
      </div>
      <div className={space.bar}>
        <Composer
          to={newMessageTo(talk)}
          then="It goes to no task: its replies reach the chief."
          placeholder={`Message ${name}`}
          label="Your message in the conversation"
          send={async (text) => {
            await rpc.call("slack_write", { thread: null, channel: talk.channel, person: null, text });
            again();
          }}
        />
      </div>
    </div>
  );
}

/**
 * A colleague as the user tells two of a name apart: by their Slack handle and real name from the workspace, or by
 * their role from the people list (which ToField carries in realName, with no handle).
 */
const whoOf = (person: SlackPerson) =>
  person.handle ? `${person.name} (@${person.handle}${person.realName && person.realName !== person.name ? `, ${person.realName}` : ""})` : `${person.name} (${person.realName})`;

/** The workspace's people a name matches, read once while the drop-down shows, never on each key typed. */
function WorkspaceMatches({ words, skip, onChoose }: { words: string; skip: ReadonlySet<string>; onChoose: (person: SlackPerson) => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const workspace = useRead(() => rpc.call("slack_people", {}), [rpc]);
  const MAX_MATCHES = 8;
  return (
    <Reading read={workspace} what="The workspace's people">
      {(all) => {
        const found = all.filter((person) => !skip.has(person.id) && nameHolds(words, person.name, person.handle, person.realName)).slice(0, MAX_MATCHES);
        if (found.length === 0) return <EmptyState className={space.row}>No one else is named so.</EmptyState>;
        return found.map((person) => (
          <ListRow key={person.id} onClick={() => onChoose(person)}>
            <Avatar name={person.name} small />
            <span className={cn(type.body, ink[1])}>
              {person.name} <span className={ink[3]}>@{person.handle}{person.realName && person.realName !== person.name ? ` · ${person.realName}` : ""}</span>
            </span>
          </ListRow>
        ));
      }}
    </Reading>
  );
}

/** Whom a message goes to: a colleague as a token once chosen, else a search of the people list first, then the workspace. */
export function ToField({ people, chosen, onChoose }: { people: readonly SlackColleague[]; chosen: SlackPerson | null; onChoose: (person: SlackPerson | null) => void }) {
  const [query, setQuery] = useState("");
  const words = query.trim();
  if (chosen)
    return (
      <span className={cn("inline-flex w-fit items-center", space.gap[1], space.px[2], radius.box, line.all, type.body, ink[1])}>
        {whoOf(chosen)}
        <Button kind="quiet" iconOnly aria-label={`Not ${chosen.name}`} onClick={() => onChoose(null)}>
          <Icon name="X" aria-hidden="true" className="size-3" />
        </Button>
      </span>
    );
  const listed = people.filter((person) => nameHolds(words, person.name, person.role));
  const ids = new Set(people.map((person) => person.id));
  const choose = (person: SlackPerson) => {
    onChoose(person);
    setQuery("");
  };
  return (
    <div className="relative">
      <Field value={query} onChange={(event) => setQuery(event.target.value)} placeholder="A colleague's name" aria-label="A colleague's name" autoFocus />
      {words === "" ? null : (
        <DropDown>
          {listed.length > 0 ? <DropDownLabel>Your people</DropDownLabel> : null}
          {listed.map((person) => (
            <ListRow key={person.id} onClick={() => choose({ id: person.id, name: person.name, handle: "", realName: person.role })}>
              <Avatar name={person.name} small />
              <span className={cn(type.body, ink[1])}>
                {person.name} <span className={ink[3]}>· {person.role}</span>
              </span>
            </ListRow>
          ))}
          <DropDownLabel>Workspace</DropDownLabel>
          <WorkspaceMatches words={words} skip={ids} onChoose={choose} />
        </DropDown>
      )}
    </div>
  );
}

/** A new message: To, then the composer. send gets the chosen person's Slack id. */
export function NewMessage({ people, then, send, onBack }: { people: readonly SlackColleague[]; then: string; send: (person: string, text: string) => Promise<unknown>; onBack: () => void }) {
  const [person, setPerson] = useState<SlackPerson | null>(null);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Header onBack={onBack} title="New message" />
      <div className={cn("flex items-start", space.gap[2], space.bar, line.bottom)}>
        <Text role="label" ink={3} className={space.pt[2]}>To</Text>
        <div className="min-w-0 flex-1">
          <ToField people={people} chosen={person} onChoose={setPerson} />
        </div>
      </div>
      <div className="flex-1" />
      <div className={space.bar}>
        <Composer
          to={person ? `a new DM with ${whoOf(person)}` : null}
          then={person ? then : "Choose whom it goes to."}
          placeholder={person ? `Message ${person.name}` : "Write a message"}
          label="Your message"
          send={async (text) => {
            await send(person!.id, text);
            onBack();
          }}
        />
      </div>
    </div>
  );
}

/**
 * One colleague: their initials, their name, their role edited in place, and the press that takes them off; under it,
 * their GitHub login edited in place, which names them on a reply to their review comment. An empty login clears it.
 */
function PersonRow({ person, save }: { person: SlackColleague; save: Save }) {
  const rpc = useRpc<typeof rpcContract>();
  const act = useAct();
  const [role, setRole] = useState(person.role);
  const [github, setGithub] = useState(person.github ?? "");
  const keep = () => {
    if (role.trim() !== "" && role.trim() !== person.role) act.run(() => save(rpc.call("people_set", { ...person, role })));
  };
  const keepGithub = () => {
    const login = github.trim();
    if (login === (person.github ?? "")) return;
    const { github: _cleared, ...rest } = person;
    act.run(() => save(rpc.call("people_set", login === "" ? rest : { ...person, github: login })));
  };
  return (
    <li className={cn("flex flex-col", space.gap[1], space.py[1])}>
      <div className={cn("flex items-center", space.gap[2])}>
        <Avatar name={person.name} small />
        <span className={cn("min-w-0 flex-1 truncate", type.ask, ink[1])}>{person.name}</span>
        <Field
          value={role}
          onChange={(event) => setRole(event.target.value)}
          onBlur={keep}
          onKeyDown={(event) => event.key === "Enter" && keep()}
          aria-label={`${person.name}'s role`}
          className="w-32 shrink-0"
          disabled={act.pending}
        />
        <Button kind="quiet" iconOnly aria-label={`Remove ${person.name}`} disabled={act.pending} onClick={() => act.run(() => save(rpc.call("people_remove", { id: person.id })))}>
          <Icon name="Trash2" aria-hidden="true" className="size-3.5" />
        </Button>
      </div>
      <Field
        value={github}
        onChange={(event) => setGithub(event.target.value)}
        onBlur={keepGithub}
        onKeyDown={(event) => event.key === "Enter" && keepGithub()}
        placeholder="GitHub login"
        aria-label={`${person.name}'s GitHub login`}
        className={cn("w-48 max-w-[calc(100%-2rem)]", space.ml[8])}
        disabled={act.pending}
      />
      <Failed reason={act.error} />
    </li>
  );
}

/** A colleague from the workspace, with the role the user writes, put on the list. */
function AddPerson({ people, save, onDone }: { people: readonly SlackColleague[]; save: Save; onDone: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const act = useAct();
  const [person, setPerson] = useState<SlackPerson | null>(null);
  const [role, setRole] = useState("");
  return (
    <div className={cn("flex flex-col", space.gap[2], space.row)}>
      <ToField people={people} chosen={person} onChoose={setPerson} />
      {person ? (
        <div className={cn("flex items-center", space.gap[2])}>
          <Field value={role} onChange={(event) => setRole(event.target.value)} placeholder="Their role, such as PO" aria-label="Their role" className="min-w-0 flex-1" disabled={act.pending} />
          <Button
            kind="primary"
            pending={act.pending}
            disabled={act.pending || role.trim() === ""}
            onClick={() =>
              act.run(async () => {
                // A colleague already on the list keeps what they hold there, such as their GitHub login.
                const listed = people.find((each) => each.id === person.id);
                await save(rpc.call("people_set", { ...listed, id: person.id, name: person.name, role }));
                onDone();
              })
            }
          >
            Add
          </Button>
        </div>
      ) : null}
      <Failed reason={act.error} />
    </div>
  );
}

/** The people list: each colleague on one line, and the press that adds one from Slack. */
export function PeopleList({ people, save, words }: { people: readonly SlackColleague[]; save: Save; words: string }) {
  const [adding, setAdding] = useState(false);
  const shown = people.filter((person) => nameHolds(words, person.name, person.role));
  return (
    <div className={cn("flex flex-col", space.gap[2])}>
      <Text as="p" role="label" ink={3} className={space.px[3]}>
        Each author of a Slack message is named from this list with their role, and each reviewer of a pull request by their GitHub login.
      </Text>
      {shown.length === 0 ? <EmptyState className={space.row}>{people.length === 0 ? "No one is on the list yet." : "No one on the list is named so."}</EmptyState> : null}
      <ul className={cn("flex flex-col", space.px[3])}>
        {shown.map((person) => (
          <PersonRow key={`${person.id}:${person.role}`} person={person} save={save} />
        ))}
      </ul>
      {adding ? (
        <AddPerson people={people} save={save} onDone={() => setAdding(false)} />
      ) : (
        <div className={space.px[1]}>
          <Button kind="quiet" onClick={() => setAdding(true)}>
            <Icon name="UserRoundPlus" aria-hidden="true" className="size-3.5" />
            Add someone from Slack
          </Button>
        </div>
      )}
    </div>
  );
}

/** What the open side says while nothing is open. */
export function NothingOpen({ children }: { children: ReactNode }) {
  return (
    <div className="grid h-full place-items-center">
      <EmptyState>{children}</EmptyState>
    </div>
  );
}

/** The conversations' read, or why it failed. */
export function ConversationsRead<T>({ read, children }: { read: { list: T[] | null; failed: string | null; retry: () => void }; children: (list: T[]) => ReactNode }) {
  if (read.failed) return <ReadFailed what="The conversations" why={read.failed} onRetry={read.retry} className={space.m[2]} />;
  if (!read.list) return null;
  return <>{children(read.list)}</>;
}

