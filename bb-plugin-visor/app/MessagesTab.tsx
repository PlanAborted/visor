// A task's Messages tab: the Slack conversations its posts went to, each with only the posts of this task, and the
// message its session drafted. A message written here goes through the task, so its session sees it and the answers come
// back to it. The tab shows only on a task that holds a conversation or a draft, on the laptop whose Slack link runs.
import { useState } from "react";
import { useRpc, type ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import type { SlackColleague, SlackPerson } from "../model";
import { NEW_DM, titleOf } from "../read/slack";
import { slackPlain } from "../read/slackmark";
import { askSheet } from "./asks";
import { useRead, useTask, useTaskClosed } from "./data";
import { Reading } from "./frame";
import { NewTalkSheet, TaskPostsRead, TaskTalkSheet, useTalks } from "./Conversations";
import type { Save } from "./People";
import { TalkColumn } from "./TalkColumn";
import { BackRow, ColumnRow, PageRoom, Sheet, SheetAround, TaskFrame } from "./ui";

const HEAD = "This task's conversations";
/** What is open besides a conversation, which its channel names: the message the session drafted, or a first message to someone. */
const DRAFT = "draft";
const WRITE = "write";

function Loaded({ threadId, initial }: { threadId: string; initial: SlackColleague[] }) {
  const task = useTask(threadId);
  const [people, setPeople] = useState(initial);
  const save: Save = async (list) => setPeople(await list);
  const talks = useTalks();
  const [opened, setOpened] = useState<string | null>(null);
  const [person, setPerson] = useState<SlackPerson | null>(null);
  const mine = (talks.list ?? []).filter((each) => each.tasks.some((held) => held.threadId === threadId));
  // A closed task's session takes no message: its conversations stay to read, with no draft and no first message.
  const closed = useTaskClosed(threadId);
  const drafted = task?.outgoing?.status === "waiting" && !closed ? task.outgoing : null;
  const talk = mine.find((each) => each.channel === opened) ?? null;
  const answered = mine.find((each) => each.channel === drafted?.body.channel) ?? null;
  // The conversation a draft answers opens on the draft, so one message is written there at a time. A draft shows beside the list from the start where both fit.
  const onDraft = drafted !== null && (opened === DRAFT || opened === null || (talk !== null && talk === answered));
  const open =
    onDraft && task ? (
      <SheetAround.Provider value={{ over: <BackRow onClick={() => setOpened(null)}>{HEAD}</BackRow>, behind: answered ? [{ title: "The conversation", ahead: true, body: <TaskPostsRead threadId={threadId} channel={answered.channel} people={people} save={save} /> }] : [] }}>
        {askSheet("send", threadId, task)}
      </SheetAround.Provider>
    ) : (
      <SheetAround.Provider value={opened === null ? null : { over: <BackRow onClick={() => setOpened(null)}>{HEAD}</BackRow> }}>
        {opened === WRITE && person && !closed ? <NewTalkSheet key={person.id} person={person} threadId={threadId} onSent={() => setOpened(null)} />
        : talk ? <TaskTalkSheet key={talk.channel} talk={talk} threadId={threadId} people={people} save={save} closed={closed} />
        : <Sheet calm quiet={["Slack"]} question={HEAD} why={closed ? "Open one to read it. This task is closed: it sends no message." : "Open one to read it and answer, or find someone to write to."} bar={null} />}
      </SheetAround.Provider>
    );
  const nothingOpen = opened === null || (opened === DRAFT ? drafted === null : opened === WRITE ? person === null : talk === null);
  return (
    <PageRoom>
      <TaskFrame
        label={HEAD}
        side={nothingOpen}
        wide={false}
        column={
          <TalkColumn
            head={HEAD}
            read={talks}
            list={mine}
            people={people}
            opened={talk?.channel ?? null}
            empty="No Slack conversation reached this task yet."
            writes={!closed}
            over={drafted ? <ul><ColumnRow mark="you" name={`Draft to ${answered ? titleOf(answered).name : drafted.body.to.replace(NEW_DM, "")}`} say={slackPlain(drafted.body.text)} fact="" loud chosen={onDraft} label="The message Claude drafted" onOpen={() => setOpened(DRAFT)} /></ul> : null}
            onOpen={setOpened}
            onWrite={(to) => (setPerson(to), setOpened(WRITE))}
          />
        }
      >
        {open}
      </TaskFrame>
    </PageRoom>
  );
}

export function MessagesTab({ threadId }: ExperimentalThreadTabProps) {
  const rpc = useRpc<typeof rpcContract>();
  const people = useRead(() => rpc.call("people_list", {}), [rpc]);
  return (
    <div className="h-full">
      <Reading read={people} what="The people list">
        {(list) => <Loaded key={threadId} threadId={threadId} initial={list} />}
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
