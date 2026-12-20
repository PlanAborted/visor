// The brief: what a task is about, in plain words, first under For reference on every pane of the task, and folded
// after the ask on its cards in On you. A card's fold is open until the intent is settled (agreed, or taken as
// stated): the user reads it before they answer, and finds it again on one press.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Brief, Grounding, Task, Ticket } from "../model";
import { briefOpensOf } from "../read/brief";
import { ticketUrlOf } from "../read/tickets";
import { Disclosure, ExternalLink, ink, Lines, PairTable, Section, space, Text, TicketKey, type } from "./ui";

function Where({ brief, tickets }: { brief: Brief; tickets: readonly Ticket[] }) {
  const { epic, screen, before, after } = brief.where;
  const neighbours = [...before.map((each) => ({ ...each, side: "Before" })), ...after.map((each) => ({ ...each, side: "After" }))];
  if (!epic && !screen && neighbours.length === 0) return null;
  return (
    <Section label="Where it sits">
      <Lines>
        {epic ? <li className={cn(type.body, ink[1])}><span className={ink[3]}>Epic: </span>{epic}</li> : null}
        {screen ? (
          <li className={cn(type.body, ink[1])}>
            <span className={ink[3]}>Screen: </span>
            {screen.figma ? <ExternalLink url={screen.figma}>{screen.name}</ExternalLink> : screen.name}
          </li>
        ) : null}
        {neighbours.map((each, index) => (
          <li key={index} className={cn(type.body, ink[1])}>
            <span className={ink[3]}>{each.side}: </span>
            <TicketKey ticketKey={each.key} url={ticketUrlOf(tickets, each.key)} /> {each.what}
          </li>
        ))}
      </Lines>
    </Section>
  );
}

/** What the person at the end of the chain sees today and after the work, side by side. */
function TodayAfter({ end }: { end: Grounding["end"] }) {
  return (
    <Section label={end.who}>
      <PairTable head={["Today", "After"]} rows={[{ key: "end", left: end.today, right: end.after }]} caseNames={false} />
    </Section>
  );
}

/** What the brief says: today and after, the problem, what we build, where it sits, its words and links. */
function BriefBody({ brief, tickets, end, pad }: { brief: Brief; tickets: readonly Ticket[]; end: Grounding["end"] | null; pad: boolean }) {
  return (
    <div className={cn("flex flex-col", space.gap[4], pad && space.pl[5])}>
      {brief.revision ? <Text as="p" role="label" ink={2}>Written again: {brief.revision}</Text> : null}
      {end ? <TodayAfter end={end} /> : null}
      <Section label="The problem">
        <Text as="p">{brief.problem}</Text>
      </Section>
      <Section label="What we build">
        <Text as="p">{brief.build}</Text>
      </Section>
      <Where brief={brief} tickets={tickets} />
      {brief.words.length > 0 ? (
        <Section label="Words the questions use">
          <dl className={cn("flex flex-col", space.gap[1], type.body)}>
            {brief.words.map((each, index) => (
              <div key={index}>
                <dt className={cn("inline font-medium", ink[1])}>{each.word}: </dt>
                <dd className={cn("inline", ink[2])}>{each.meaning}</dd>
              </div>
            ))}
          </dl>
        </Section>
      ) : null}
      {brief.links.length > 0 ? (
        <Section label="Links">
          <ul className={cn("flex flex-wrap", space.gapX[5], type.body)}>
            {brief.links.map((each, index) => (
              <li key={index}>
                <ExternalLink url={each.url}>{each.label}</ExternalLink>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}

/** The brief's fold on a card in On you, or nothing for a task with none (a mechanic task, or one whose session has not written it yet). */
export function BriefFold({ task }: { task: Pick<Task, "brief" | "grounding" | "interview" | "tickets"> }) {
  const { brief } = task;
  if (!brief) return null;
  return (
    <Disclosure
      label={<Text role="label" ink={2}>What this task is about</Text>}
      trailing={brief.version > 1 ? <Text role="label" ink={3}>v{brief.version}</Text> : undefined}
      // The fold mounts again when the intent settles, so it closes in a pane already open.
      key={String(briefOpensOf(task))}
      defaultOpen={briefOpensOf(task)}
    >
      <BriefBody brief={brief} tickets={task.tickets} end={task.grounding?.end ?? null} pad />
    </Disclosure>
  );
}

/** The brief as a pane's first part under For reference, folded with it; null for a task with none. */
export function briefOf(task: Pick<Task, "brief" | "grounding" | "tickets">): ReactNode {
  const { brief } = task;
  if (!brief) return null;
  return (
    <Section label="What this task is about" trailing={brief.version > 1 ? `v${brief.version}` : undefined}>
      <BriefBody brief={brief} tickets={task.tickets} end={task.grounding?.end ?? null} pad={false} />
    </Section>
  );
}
