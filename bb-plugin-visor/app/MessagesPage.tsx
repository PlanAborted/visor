// The Messages page on bb's rail: the user's Slack conversations as a chat app shows them, the list beside the open
// one, and the people list. A conversation is a DM, a group DM or a channel, whole, newest first, with the keys of the
// tasks its posts went to; one waits on the user while its last post is a colleague's they did not open, and the
// rail's icon counts those, with no notice. Opened, each post says where it went, and a press on that moves it. A reply in a post's thread goes
// through its task, else in the user's name with its replies reaching the chief, as a new message does.
import { useState } from "react";
import { useRpc, type PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { SlackColleague } from "../model";
import { useRead } from "./data";
import { Reading } from "./frame";
import { ConversationsRead, NewMessage, NothingOpen, PeopleList, talkHolds, TalkList, TalkView, TwoPanes, useTalks, type Save } from "./Conversations";
import { Button, EmptyState, Field, space, Toggle } from "./ui";

/** How many conversations wait on the user's reply: a quiet count on the rail's icon, never a notice. */
export function useMessagesBadge() {
  const { list } = useTalks();
  const count = list?.filter((each) => each.waits).length ?? 0;
  return count > 0 ? { count, label: `${count} ${count === 1 ? "conversation waits" : "conversations wait"} on your reply` } : null;
}

const View = { All: "all", Waits: "waits", People: "people" } as const;
type View = (typeof View)[keyof typeof View];
/** What the open side holds besides a conversation: a new message. */
const NEW = "new";

/** The page once Slack runs here and the people list is read; start is a conversation to open first, by its channel. */
function Loaded({ initial, start }: { initial: SlackColleague[]; start: string | null }) {
  const rpc = useRpc<typeof rpcContract>();
  const [people, setPeople] = useState(initial);
  const save: Save = async (list) => setPeople(await list);
  const conversations = useTalks();
  const [view, setView] = useState<View>(View.All);
  const [words, setWords] = useState("");
  const [opened, setOpened] = useState<string | null>(start);
  const close = () => setOpened(null);
  const waits = conversations.list?.filter((each) => each.waits).length ?? 0;
  const conversation = conversations.list?.find((each) => each.channel === opened) ?? null;
  const open =
    opened === NEW ? (
      <NewMessage people={people} then="Its replies reach the chief." send={(person, text) => rpc.call("slack_write", { thread: null, channel: null, person, text })} onBack={close} />
    ) : conversation ? (
      <TalkView key={conversation.channel} talk={conversation} save={save} onBack={close} />
    ) : (
      <NothingOpen>Open a conversation, or write a new message.</NothingOpen>
    );
  const list = (
    <div className={cn("flex flex-col", space.gap[2], space.py[2])}>
      <div className={cn("flex items-center", space.gap[2], space.px[2])}>
        <Field value={words} onChange={(event) => setWords(event.target.value)} placeholder="Search" aria-label="Search people and conversations" className="min-w-0 flex-1" />
        <Button kind="quiet" iconOnly aria-label="New message" onClick={() => setOpened(NEW)}>
          <Icon name="MessageSquarePlus" aria-hidden="true" className="size-3.5" />
        </Button>
      </div>
      <div role="radiogroup" aria-label="What the list shows" className={cn("flex flex-wrap", space.gap[1], space.px[2])}>
        <Toggle chosen={view === View.All} onClick={() => setView(View.All)}>All</Toggle>
        <Toggle chosen={view === View.Waits} onClick={() => setView(View.Waits)}>Waits on you{waits > 0 ? ` · ${waits}` : ""}</Toggle>
        <Toggle chosen={view === View.People} onClick={() => setView(View.People)}>People · {people.length}</Toggle>
      </div>
      {view === View.People ? (
        <PeopleList people={people} save={save} words={words} />
      ) : (
        <ConversationsRead read={conversations}>
          {(all) => (
            <TalkList
              list={all.filter((each) => (view === View.All || each.waits) && talkHolds(each, words))}
              opened={opened}
              onOpen={setOpened}
              empty={view === View.Waits ? "No conversation waits on your reply." : all.length === 0 ? "No Slack conversation reached bb yet." : "Nothing is named so."}
            />
          )}
        </ConversationsRead>
      )}
    </div>
  );
  // A conversation that left the list (its task closed) leaves the list in view, never an empty pane with no way back.
  return <TwoPanes list={list} open={open} showOpen={opened === NEW || conversation !== null} />;
}

/** The page; a subPath names a conversation to open, by its channel, as a task's tab links to it. */
export function MessagesPage({ subPath }: PluginNavPanelProps) {
  const rpc = useRpc<typeof rpcContract>();
  const on = useRead(() => rpc.call("slack_on", {}), [rpc]);
  const people = useRead(() => rpc.call("people_list", {}), [rpc]);
  return (
    <div className="h-full">
      <Reading read={on} what="Whether Slack runs on this laptop">
        {(running) =>
          running ? (
            <Reading read={people} what="The people list">
              {(list) => <Loaded key={subPath} initial={list} start={subPath ? decodeURIComponent(subPath) : null} />}
            </Reading>
          ) : (
            <EmptyState className={space.page}>Slack is off on this laptop: your conversations and people live on the laptop whose Slack link runs.</EmptyState>
          )
        }
      </Reading>
    </div>
  );
}
