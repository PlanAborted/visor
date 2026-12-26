// The brief: what a task is about, in plain words, behind the sheets of its asks and of its Intent. On an ask it is open
// until the intent is settled (agreed, or taken as stated): the user reads it before they answer, and finds it again on
// one press.
import type { ReactNode } from "react";
import type { Brief, Grounding, Task, TaskKind, Ticket } from "../model";
import { briefOpensOf } from "../read/brief";
import { intentYes } from "../read/presses";
import { ticketUrlOf } from "../read/tickets";
import { ClaimRow, Claims, ExternalLink, SheetPart, TicketKey, Words, type FoldPart } from "./ui";

/** What the person at the end sees today and after; null where the sheet says it itself. */
type End = Grounding["end"] | null;

function Where({ brief, tickets }: { brief: Brief; tickets: readonly Ticket[] }) {
  const { epic, screen, before, after } = brief.where;
  const neighbours = [...before.map((each) => ({ ...each, side: "Before" })), ...after.map((each) => ({ ...each, side: "After" }))];
  if (!epic && !screen && neighbours.length === 0) return null;
  return (
    <SheetPart label="Where it sits">
      {epic ? <Words>Epic: {epic}</Words> : null}
      {screen ? <Words>Screen: {screen.figma ? <ExternalLink url={screen.figma} dense>{screen.name}</ExternalLink> : screen.name}</Words> : null}
      {neighbours.map((each, index) => (
        <Words key={index}>{each.side}: <TicketKey ticketKey={each.key} url={ticketUrlOf(tickets, each.key)} dense /> {each.what}</Words>
      ))}
    </SheetPart>
  );
}

/** What the brief says: today and after, the problem, the work, where it sits, its words and links. */
function BriefBody({ brief, kind, tickets, end }: { brief: Brief; kind: TaskKind; tickets: readonly Ticket[]; end: End }) {
  // The task's own ticket stands with the task's name.
  const links = brief.links.filter((link) => !tickets.some((ticket) => link.url.endsWith(`/${ticket.key}`)));
  return (
    <>
      {brief.revision ? <Words quiet>Written again: {brief.revision}</Words> : null}
      {end ? (
        <SheetPart label={end.who}>
          <Words>Today: {end.today}</Words>
          <Words>After: {end.after}</Words>
        </SheetPart>
      ) : null}
      <SheetPart label="The problem"><Words>{brief.problem}</Words></SheetPart>
      <SheetPart label={intentYes(kind).work}><Words>{brief.build}</Words></SheetPart>
      <Where brief={brief} tickets={tickets} />
      {brief.words.length > 0 ? (
        <SheetPart label="What the words mean">
          <Claims>{brief.words.map((each, index) => <ClaimRow key={index} state="said" claim={each.word} proof={each.meaning} />)}</Claims>
        </SheetPart>
      ) : null}
      {links.length > 0 ? (
        <SheetPart label="Links">
          {links.map((each, index) => <Words key={index}><ExternalLink url={each.url} dense>{each.label}</ExternalLink></Words>)}
        </SheetPart>
      ) : null}
    </>
  );
}

/** The brief behind an ask in On you; null for a task with none (a mechanic task, or one whose session has not written it yet). */
export function briefPart(task: Pick<Task, "kind" | "brief" | "grounding" | "interview" | "tickets">): FoldPart | null {
  const { brief } = task;
  if (!brief) return null;
  return {
    title: "What this task is about",
    holds: brief.version > 1 ? `Version ${brief.version}` : null,
    open: briefOpensOf(task),
    body: <BriefBody brief={brief} kind={task.kind} tickets={task.tickets} end={task.grounding?.end ?? null} />,
  };
}

/** The brief's body in a part of the Intent; null for a task with none. */
export const briefOf = ({ brief, kind, tickets }: Pick<Task, "kind" | "brief" | "tickets">, end: End): ReactNode => (brief ? <BriefBody brief={brief} kind={kind} tickets={tickets} end={end} /> : null);
