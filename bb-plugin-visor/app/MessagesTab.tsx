// A task's Messages tab: the Slack conversations its posts went to, each showing only the posts that went to this task
// with the posts before them greyed, and a press that opens the whole conversation on the Messages page; and the
// message its session drafted. A reply or a new message goes through the task, so its session sees it and its replies
// come back to it. The tab shows only on a task that holds a conversation or a draft, on the laptop whose Slack link runs.
import { useState } from "react";
import { useRpc, type ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { SlackColleague } from "../model";
import { NEW_DM } from "../read/slack";
import { useRead, useTask, useTaskClosed } from "./data";
import { ClosedLine, Reading } from "./frame";
import { titleOf, ConversationsRead, DraftComposer, DraftView, NewMessage, NothingOpen, TalkList, TaskTalkView, TwoPanes, useTalks, type Save } from "./Conversations";
import { Avatar, Button, fill, ink, ListRow, radius, space, Text, type } from "./ui";

const NEW = "new";
/** The open side holds the message the session drafted. */
const DRAFT = "draft";
const THROUGH_TASK = "It goes through this task: its session sees it, and the replies come back here.";

function Loaded({ threadId, initial }: { threadId: string; initial: SlackColleague[] }) {
  const rpc = useRpc<typeof rpcContract>();
  const task = useTask(threadId);
  const [people, setPeople] = useState(initial);
  const save: Save = async (list) => setPeople(await list);
  const talks = useTalks();
  const [opened, setOpened] = useState<string | null>(null);
  const close = () => setOpened(null);
  const mine = (talks.list ?? []).filter((each) => each.tasks.some((held) => held.threadId === threadId));
  // A closed task's session takes no message: its conversations stay to read, with no draft, composer or New message.
  const closed = useTaskClosed(threadId);
  const drafted = task?.outgoing?.status === "waiting" && !closed ? task.outgoing : null;
  // A draft opens on its own where nothing else is: in the conversation it answers, else as where it goes. Once it
  // is sent or sent back, nothing stays open on it: the list shows again.
  const chosen = opened === DRAFT && !drafted ? null : opened;
  const showing = chosen ?? (drafted ? DRAFT : null);
  const draftChannel = drafted?.body.channel ?? null;
  const answered = mine.find((each) => each.channel === draftChannel);
  const draftTo = answered ? titleOf(answered).name : drafted?.body.to.replace(NEW_DM, "");
  const conversation = mine.find((each) => each.channel === (showing === DRAFT ? draftChannel : showing)) ?? null;
  // The draft takes the composer of the conversation it answers, however that conversation was opened.
  const draftComposer = task && drafted && conversation && conversation.channel === draftChannel ? <DraftComposer threadId={threadId} task={task} /> : undefined;
  const open =
    showing === DRAFT && task && drafted && !conversation ? (
      <DraftView threadId={threadId} task={task} to={drafted.body.to} onBack={close} />
    ) : opened === NEW && !closed ? (
      <NewMessage people={people} then={THROUGH_TASK} send={(person, text) => rpc.call("outgoing_write", { threadId, channel: null, thread: null, person, text })} onBack={close} />
    ) : conversation ? (
      <TaskTalkView
        // A draft sent or sent back draws the conversation again: its posts read Slack, and show the message sent.
        key={`${conversation.channel}:${drafted?.version ?? "sent"}`}
        talk={conversation}
        threadId={threadId}
        save={save}
        then={THROUGH_TASK}
        onBack={close}
        composer={closed ? <ClosedLine /> : draftComposer}
      />
    ) : (
      <NothingOpen>{closed ? "Open a conversation to read it. This task is closed: it sends no message." : "Open a conversation, or write a new message."}</NothingOpen>
    );
  const list = (
    <div className={cn("flex flex-col", space.gap[2], space.py[2])}>
      {drafted ? (
        <ListRow chosen={showing === DRAFT} onClick={() => setOpened(DRAFT)}>
          <Avatar name="Draft" />
          <span className={cn("flex min-w-0 flex-1 flex-col", space.gap[1])}>
            <span className={cn("truncate", type.ask, ink[1])}>Draft to {draftTo}</span>
            <span className={cn("flex items-center", space.gap[2])}>
              <span className={cn("min-w-0 flex-1 truncate", type.body, ink[1])}>{drafted.body.text}</span>
              <span role="img" aria-label="Waits on your send" className={cn("size-2 shrink-0", radius.dot, fill.you)} />
            </span>
          </span>
        </ListRow>
      ) : null}
      <div className={cn("flex items-center", space.gap[2], space.px[3])}>
        <Text role="section" className="min-w-0 flex-1">This task's conversations</Text>
        {closed ? null : (
          <Button kind="quiet" iconOnly aria-label="New message" onClick={() => setOpened(NEW)}>
            <Icon name="MessageSquarePlus" aria-hidden="true" className="size-3.5" />
          </Button>
        )}
      </div>
      <ConversationsRead read={talks}>
        {() => <TalkList list={mine} opened={showing === DRAFT ? draftChannel : showing} onOpen={setOpened} empty="No Slack conversation reached this task yet." />}
      </ConversationsRead>
    </div>
  );
  const somethingOpen = (showing === DRAFT && drafted !== null) || chosen === NEW || conversation !== null;
  return <TwoPanes list={list} open={open} showOpen={chosen !== null && somethingOpen} />;
}

export function MessagesTab({ threadId }: ExperimentalThreadTabProps) {
  const rpc = useRpc<typeof rpcContract>();
  const people = useRead(() => rpc.call("people_list", {}), [rpc]);
  return (
    <div className="h-full">
      <Reading read={people} what="The people list">
        {(list) => <Loaded threadId={threadId} initial={list} />}
      </Reading>
    </div>
  );
}

/** The tab shows on a task that holds a Slack conversation or a drafted message, where the Slack link runs. */
export function useMessagesTabVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  const rpc = useRpc<typeof rpcContract>();
  const task = useTask(threadId);
  const on = useRead(() => rpc.call("slack_on", {}), [rpc]);
  return on.at === "ready" && on.data && !!task && (task.slack.length > 0 || task.outgoing?.status === "waiting");
}
