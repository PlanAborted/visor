// The list of Slack conversations beside an open one, with the search that finds one, or someone to write to first.
import { useState, type ReactNode } from "react";
import type { SlackColleague, SlackPerson, SlackTalkRow } from "../model";
import { nameHolds } from "../read/slack";
import { personOf, talkHolds, TalkRows, type useTalks } from "./Conversations";
import { ReadFailed } from "./frame";
import { WorkspaceFound } from "./People";
import { ColumnBody, ColumnHead, ColumnRow, EmptyState, SearchBox } from "./ui";

/** Those that wait on the user first, and each part as the server orders it: by the last post. */
const waitingFirst = (list: readonly SlackTalkRow[]): SlackTalkRow[] => [...list.filter((talk) => talk.waits), ...list.filter((talk) => !talk.waits)];

export function TalkColumn({ head, read, list, people, opened, empty, writes = true, over = null, after = null, onOpen, onWrite }: {
  head: string;
  read: ReturnType<typeof useTalks>;
  /** The conversations of this list, once read. */
  list: readonly SlackTalkRow[];
  people: readonly SlackColleague[];
  opened: string | null;
  empty: string;
  /** Whether a first message can be written from here. */
  writes?: boolean;
  over?: ReactNode;
  after?: ReactNode;
  onOpen: (channel: string) => void;
  onWrite: (person: SlackPerson) => void;
}) {
  const [words, setWords] = useState("");
  const searched = words.trim() !== "";
  const found = list.filter((talk) => talkHolds(talk, words));
  const listed = searched && writes ? people.filter((person) => nameHolds(words, person.name, person.role)) : [];
  const write = (person: SlackPerson) => {
    setWords("");
    onWrite(person);
  };
  return (
    <ColumnBody>
      <ColumnHead>{head}</ColumnHead>
      {over}
      <SearchBox top label={writes ? "Find or write to someone..." : "Find someone..."} value={words} onType={setWords} />
      {read.failed ? <ReadFailed what="The conversations" why={read.failed} onRetry={read.retry} /> : null}
      {read.list === null ? null : found.length > 0 ? <TalkRows list={waitingFirst(found)} opened={opened} onOpen={(channel) => (setWords(""), onOpen(channel))} /> : <EmptyState>{list.length === 0 ? empty : "No conversation is named so."}</EmptyState>}
      {searched && writes ? (
        <>
          <ColumnHead>Write to someone</ColumnHead>
          {listed.length > 0 ? <ul>{listed.map((person) => <ColumnRow key={person.id} mark="none" name={person.name} say={person.role} fact="" loud={false} chosen={false} label={`Write to ${person.name}`} onOpen={() => write(personOf(person))} />)}</ul> : null}
          <ul><WorkspaceFound words={words.trim()} skip={new Set(people.map((person) => person.id))} row={(person, handle) => <ColumnRow key={person.id} mark="none" name={person.name} say={handle} fact="" loud={false} chosen={false} label={`Write to ${person.name}`} onOpen={() => write(person)} />} /></ul>
        </>
      ) : after}
    </ColumnBody>
  );
}
