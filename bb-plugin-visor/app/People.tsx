// The colleagues the plugin names in Slack and on GitHub: each one's role and GitHub login, edited in place, the press
// that takes one off, and the search that puts one from the workspace on the list.
import { useRef, useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import type { SlackColleague, SlackPerson } from "../model";
import { nameHolds } from "../read/slack";
import { useRead } from "./data";
import { Reading } from "./frame";
import { Button, EmptyState, Failed, Field, Fold, Named, Sheet, SheetItems, SheetLink, SheetPart, useAct, useHere, Words } from "./ui";

/** Save a change of the people list: the list as it then stands. */
export type Save = (list: Promise<SlackColleague[]>) => Promise<void>;

/** The fields of one colleague. An empty login clears it, and an empty role changes nothing. */
export function PersonFields({ person, save }: { person: SlackColleague; save: Save }) {
  const rpc = useRpc<typeof rpcContract>();
  const act = useAct();
  const [role, setRole] = useState(person.role);
  const [github, setGithub] = useState(person.github ?? "");
  const [leaving, setLeaving] = useState(false);
  // What the list last took, and what it must hold next: null takes them off. A field left while a save runs waits its
  // turn, so no save writes the other field's old value back, and the fields stay open to type in. What a failed save
  // still owes goes with the next one.
  const taken = useRef<SlackColleague | null>(person);
  const next = useRef<SlackColleague | null>(person);
  const keep = (to: SlackColleague | null) => {
    if (to === taken.current) return;
    next.current = to;
    setLeaving(to === null);
    act.run(async () => {
      while (next.current !== taken.current) {
        const now = next.current;
        try {
          await save(now ? rpc.call("people_set", now) : rpc.call("people_remove", { id: person.id }));
          taken.current = now;
        } catch (cause) {
          // The user asked for something else since: that is what decides.
          if (next.current !== now) continue;
          if (now === null) next.current = taken.current;
          setLeaving(false);
          throw cause;
        }
      }
      // The list holds the answer already. A press held any longer would drop what is asked once this loop ended.
    }, { ownResult: true });
  };
  const keepRole = () => {
    const held = next.current;
    const typed = role.trim();
    if (held) keep(typed === "" || typed === held.role ? held : { ...held, role: typed });
  };
  const keepGithub = () => {
    const held = next.current;
    const login = github.trim();
    if (!held) return;
    const { github: _cleared, ...rest } = held;
    keep(login === (held.github ?? "") ? held : login === "" ? rest : { ...rest, github: login });
  };
  return (
    <SheetItems>
      <Named label="Role">
        <Field value={role} onChange={(event) => setRole(event.target.value)} onBlur={keepRole} onKeyDown={(event) => event.key === "Enter" && keepRole()} aria-label={`${person.name}'s role`} />
      </Named>
      <Named label="GitHub login">
        <Field value={github} onChange={(event) => setGithub(event.target.value)} onBlur={keepGithub} onKeyDown={(event) => event.key === "Enter" && keepGithub()} aria-label={`${person.name}'s GitHub login`} />
      </Named>
      <p>
        <SheetLink disabled={leaving} onClick={() => keep(null)}>Take {person.name} off the list</SheetLink>
      </p>
      <Failed reason={act.error} />
    </SheetItems>
  );
}

/** Puts someone on the list with the role the user writes. A colleague already there keeps what they hold, such as their GitHub login. */
export function AddPerson({ person, listed, save, onDone }: { person: Pick<SlackPerson, "id" | "name">; listed?: SlackColleague; save: Save; onDone: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const act = useAct();
  const [role, setRole] = useState("");
  const isHere = useHere();
  const add = () =>
    act.run(async () => {
      await save(rpc.call("people_set", { ...listed, id: person.id, name: person.name, role }));
      if (isHere()) onDone();
    });
  return (
    <SheetItems>
      <Named label={`What ${person.name} does, such as PO`}>
        <Field value={role} onChange={(event) => setRole(event.target.value)} onKeyDown={(event) => event.key === "Enter" && role.trim() !== "" && add()} aria-label={`${person.name}'s role`} disabled={act.pending} autoFocus />
      </Named>
      <div><Button pending={act.pending} disabled={act.pending || role.trim() === ""} onClick={add}>Add</Button></div>
      <Failed reason={act.error} />
    </SheetItems>
  );
}

/** The most people of the workspace listed for a name: a longer name narrows it. */
const MOST_FOUND = 8;

/** The workspace's people a name matches, each drawn as `row` says; read once while the search shows, never on each key typed. */
export function WorkspaceFound({ words, skip, row }: { words: string; skip: ReadonlySet<string>; row: (person: SlackPerson, handle: string) => ReactNode }) {
  const rpc = useRpc<typeof rpcContract>();
  const workspace = useRead(() => rpc.call("slack_people", {}), [rpc]);
  return (
    <Reading read={workspace} what="The workspace's people">
      {(all) => {
        const found = all.filter((person) => !skip.has(person.id) && nameHolds(words, person.name, person.handle, person.realName)).slice(0, MOST_FOUND);
        if (found.length === 0) return <EmptyState>No one else is named so.</EmptyState>;
        return found.map((person) => row(person, [`@${person.handle}`, person.realName !== person.name ? person.realName : ""].filter(Boolean).join(", ")));
      }}
    </Reading>
  );
}

export function PeopleSheet({ people, save }: { people: readonly SlackColleague[]; save: Save }) {
  const [words, setWords] = useState("");
  const [adding, setAdding] = useState<SlackPerson | null>(null);
  return (
    <Sheet
      calm
      quiet={["Slack and GitHub"]}
      question="Your people"
      why="Each author of a Slack message is named from this list, and each reviewer of a pull request by their GitHub login."
      proof={
        <>
          <SheetPart label="Add someone from Slack">
            <Named label="Their name">
              <Field value={words} onChange={(event) => { setWords(event.target.value); setAdding(null); }} aria-label="A colleague's name" />
            </Named>
            {adding ? (
              <AddPerson person={adding} listed={people.find((each) => each.id === adding.id)} save={save} onDone={() => { setAdding(null); setWords(""); }} />
            ) : words.trim() === "" ? null : (
              <WorkspaceFound words={words.trim()} skip={new Set(people.map((person) => person.id))} row={(person, handle) => <Words key={person.id} quiet><SheetLink onClick={() => setAdding(person)}>{person.name}</SheetLink> {handle}</Words>} />
            )}
          </SheetPart>
          <SheetPart label="On the list">
            {people.length === 0 ? <EmptyState>No one is on the list yet.</EmptyState> : people.map((person) => <Fold key={person.id} title={person.name} holds={person.github ? `${person.role}, ${person.github} on GitHub` : person.role}><PersonFields person={person} save={save} /></Fold>)}
          </SheetPart>
        </>
      }
      bar={null}
    />
  );
}
