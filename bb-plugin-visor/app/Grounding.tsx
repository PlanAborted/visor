// What the brief and the questions rest on: who uses the task's outcome, who the person at the end of the chain
// is (what they see today and after opens the brief), how it works today, and each source Claude opened. The Intent tab opens it,
// and each question of the user's names the parts it rests on.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Grounding, GroundingSource, Ticket } from "../model";
import { pictureOf, type Rest } from "../read/grounding";
import { ticketUrlOf } from "../read/tickets";
import { CitedPath, usePathRoots, type PathRoots } from "./CitedPath";
import { useTask } from "./data";
import { ExternalLink, ink, Line, Lines, Picture, Section, space, TicketKey, type } from "./ui";

const KIND: Record<GroundingSource["kind"], string> = { ticket: "Ticket", file: "File", page: "Page" };

/** Where a source is: a page opens in the browser, a file in bb, and a ticket shows its key. */
function SourceRef({ source, tickets, roots }: { source: GroundingSource; tickets: readonly Ticket[]; roots: PathRoots }) {
  if (source.kind === "page") return <ExternalLink url={source.ref}>{source.ref}</ExternalLink>;
  if (source.kind === "ticket") return <TicketKey ticketKey={source.ref} url={ticketUrlOf(tickets, source.ref)} />;
  return <CitedPath cited={source.ref} roots={roots} font={type.mono} ink={ink[2]} />;
}

/** A source's picture is an absolute path: bb resolves it on the thread's machine, so its root is the machine's. */
const MACHINE_ROOT = "/";

/** The picture a source shows (a page's screenshot, or a picture file), open; null for a source that shows none. */
export function SourcePicture({ threadId, source }: { threadId: string; source: GroundingSource }) {
  const picture = pictureOf(source);
  return picture ? (
    <span data-picture className={cn("block", space.pt[2])}>
      <Picture key={picture} threadId={threadId} root={MACHINE_ROOT} file={picture} caption={`What Claude saw at ${source.ref}`} />
    </span>
  ) : null;
}

/** One source on its line, and under it the picture it shows, unless the pane draws that picture elsewhere. */
function SourceLine({ threadId, source, tickets, roots }: { threadId: string; source: GroundingSource; tickets: readonly Ticket[]; roots: PathRoots }) {
  return (
    <Line>
      <span className={ink[3]}>{KIND[source.kind]}: </span>
      <SourceRef source={source} tickets={tickets} roots={roots} />
      <span className={cn("block", ink[1])}>{source.seen}</span>
      <SourcePicture threadId={threadId} source={source} />
    </Line>
  );
}

/** What shows a claim, beside it on a sheet: what Claude saw in each source and its picture, unless the claim or a line above shows them, and where it read it. */
export function SourceProof({ threadId, claim, sources }: { threadId: string; claim: string; sources: Rest["sources"] }) {
  const tickets = useTask(threadId)?.tickets ?? [];
  const roots = usePathRoots(threadId);
  return sources.map((source) => (
    <div key={source.id} data-shows-picture={(!source.again && pictureOf(source) !== null) || undefined}>
      {source.again || source.seen === claim ? null : <span className="block">{source.seen}</span>}
      Read in{" "}
      {source.kind === "file" ? (
        // The file's name alone: a whole path breaks inside a word in a narrow column, and the press opens it.
        <CitedPath cited={source.ref} roots={roots} font={type.mono} ink={ink[2]}>{source.ref.split("/").filter(Boolean).at(-1) ?? source.ref}</CitedPath>
      ) : (
        <SourceRef source={source} tickets={tickets} roots={roots} />
      )}
      {source.again ? null : <SourcePicture threadId={threadId} source={source} />}
    </div>
  ));
}

/** The grounding whole, as a section of the Intent tab; null for a task with none. */
export function groundingOf(threadId: string, grounding: Grounding | null, tickets: readonly Ticket[], roots: PathRoots): ReactNode {
  if (!grounding) return null;
  const { end, consumers, facts, sources, dismissed } = grounding;
  return (
    <div className={cn("flex flex-col", space.gap[4])}>
      <Section label="The person at the end">
        <Lines>
          <Line>{end.who}</Line>
        </Lines>
      </Section>
      <Section label="Who uses it">
        <Lines>
          {consumers.map((consumer) => (
            <Line key={consumer.id}>{consumer.who}<span className={ink[2]}>, through {consumer.via}</span></Line>
          ))}
        </Lines>
      </Section>
      <Section label="How it works today">
        <Lines>
          {facts.map((fact) => <Line key={fact.id}>{fact.text}</Line>)}
        </Lines>
      </Section>
      <Section label={`What Claude opened, ${sources.length}`}>
        <Lines>
          {sources.map((source) => <SourceLine key={source.id} threadId={threadId} source={source} tickets={tickets} roots={roots} />)}
        </Lines>
      </Section>
      {dismissed.length > 0 ? (
        <Section label="Linked tickets left out">
          <Lines>
            {dismissed.map((each, index) => (
              <Line key={index}><TicketKey ticketKey={each.key} url={ticketUrlOf(tickets, each.key)} /> {each.why}</Line>
            ))}
          </Lines>
        </Section>
      ) : null}
    </div>
  );
}

/** The sources among ids that show a picture, in the order named. */
export function picturedOf(grounding: Grounding | null, ids: readonly string[]): GroundingSource[] {
  return [...new Set(ids)].flatMap((id) => {
    const source = grounding?.sources.find((each) => each.id === id);
    return source && pictureOf(source) ? [source] : [];
  });
}
