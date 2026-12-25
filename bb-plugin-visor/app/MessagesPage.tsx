// The Messages page on bb's rail: the user's Slack conversations, those that wait on them first, beside the sheet of the
// open one, and the people the plugin names. A conversation waits while its last post is a colleague's they did not
// open; the rail's icon counts those, with no notice. The address names what is open: a conversation by its channel, or
// the people list.
import { useState } from "react";
import { useBbNavigate, useRpc, type PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import type { rpcContract } from "../server";
import { count, type SlackColleague, type SlackPerson } from "../model";
import { ChiefTell } from "./ChiefTell";
import { useRead } from "./data";
import { Reading } from "./frame";
import { MESSAGES_PATH, NewTalkSheet, TalkSheet, useTalks } from "./Conversations";
import { PeopleSheet, type Save } from "./People";
import { TalkColumn } from "./TalkColumn";
import { BackRow, EmptyState, Fold, GoRow, Hung, PageRoom, PageWord, Sheet, SheetAround, space, TaskFrame, TellPress, Words } from "./ui";

/** How many conversations wait on the user's reply: a quiet count on the rail's icon, never a notice. */
export function useMessagesBadge() {
  const { list } = useTalks();
  const count = list?.filter((each) => each.waits).length ?? 0;
  return count > 0 ? { count, label: `${count} ${count === 1 ? "conversation waits" : "conversations wait"} on your reply` } : null;
}

const HEAD = "Slack";
/** The addresses that name no conversation. */
const At = { list: "list", people: "people", write: "write" } as const;

/** The page once Slack runs here and the people list is read. */
function Loaded({ initial, at }: { initial: SlackColleague[]; at: string }) {
  const compact = useIsCompactViewport();
  const navigate = useBbNavigate();
  const [people, setPeople] = useState(initial);
  const save: Save = async (list) => setPeople(await list);
  const talks = useTalks();
  // Whom a first message goes to: the page forgets them once it is left, and its address then shows the list.
  const [person, setPerson] = useState<SlackPerson | null>(null);
  const go = (path?: string) => navigate.toPluginPanel(MESSAGES_PATH, path === undefined ? undefined : { subPath: path });
  const talk = talks.list?.find((each) => each.channel === at) ?? null;
  const waits = talks.list?.filter((each) => each.waits).length ?? 0;
  const open =
    at === At.people ? <PeopleSheet people={people} save={save} />
    : at === At.write && person ? <NewTalkSheet key={person.id} person={person} onSent={() => go()} />
    : talk ? <TalkSheet key={talk.channel} talk={talk} people={people} save={save} />
    : null;
  // A desk opens none by itself: to open a conversation is to see it, and it would wait on the user no more.
  const side = compact ? open === null : at === At.list;
  return (
    <PageRoom>
      {compact ? null : <PageWord><TellPress aria-pressed={side} onClick={() => go(side ? undefined : At.list)}>{HEAD}</TellPress></PageWord>}
      <div className="min-h-0 flex-1">
        <TaskFrame
          label="The conversations"
          side={side}
          wide={false}
          column={
            <>
              <TalkColumn
                head={HEAD}
                read={talks}
                list={talks.list ?? []}
                people={people}
                opened={talk?.channel ?? null}
                empty="No Slack conversation reached bb yet."
                onOpen={go}
                onWrite={(to) => (setPerson(to), go(At.write))}
                after={
                  <Hung>
                    <GoRow title="Your people" holds={String(people.length)} onClick={() => go(At.people)} />
                    <Fold title="Which messages come here"><Words quiet>A message to you, one that names you, an answer where you or a task wrote, and an answer a task waits for. Every other one stays in Slack.</Words></Fold>
                  </Hung>
                }
              />
              <ChiefTell />
            </>
          }
        >
          <SheetAround.Provider value={compact ? { over: <BackRow onClick={() => go()}>Messages</BackRow> } : null}>
            {open ?? <Sheet calm quiet={[HEAD]} question={talks.list === null ? "Reading Slack" : waits > 0 ? `${count(waits, "conversation")} ${waits === 1 ? "waits" : "wait"} on your reply` : "No conversation waits on your reply"} why="Open one to read it and answer, or find someone to write to." bar={null} />}
          </SheetAround.Provider>
        </TaskFrame>
      </div>
    </PageRoom>
  );
}

export function MessagesPage({ subPath }: PluginNavPanelProps) {
  const rpc = useRpc<typeof rpcContract>();
  const on = useRead(() => rpc.call("slack_on", {}), [rpc]);
  const people = useRead(() => rpc.call("people_list", {}), [rpc]);
  if (on.at === "ready" && !on.data) {
    return <PageRoom><EmptyState className={space.m[4]}>Slack is off on this laptop: your conversations and people live on the laptop whose Slack link runs.</EmptyState></PageRoom>;
  }
  if (on.at === "ready" && people.at === "ready") return <Loaded initial={people.data} at={decodeURIComponent(subPath ?? "")} />;
  return (
    <PageRoom>
      <div className={space.m[4]}>
        <Reading read={on} what="Whether Slack runs on this laptop">{() => <Reading read={people} what="The people list">{() => null}</Reading>}</Reading>
      </div>
    </PageRoom>
  );
}
