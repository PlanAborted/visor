// What the brief and the questions rest on: who uses the task's outcome, who the person at the end of the chain
// is (what they see today and after opens the brief), how it works today, and each source Claude opened. A part of the Intent holds it,
// and each question of the user's names the parts it rests on.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Grounding, GroundingSource, Ticket } from "../model";
import { pictureOf, type Rest } from "../read/grounding";
import { ticketUrlOf } from "../read/tickets";
import { CitedPath, usePathRoots, type PathRoots } from "./CitedPath";
import { useTask } from "./data";
import { ClaimRow, Claims, ExternalLink, ink, Picture, SheetPart, space, TicketKey, type, Words } from "./ui";

/** Where a source is: a page opens in the browser, a file in bb, and a ticket shows its key. */
function SourceRef({ source, tickets, roots }: { source: GroundingSource; tickets: readonly Ticket[]; roots: PathRoots }) {
  if (source.kind === "page") return <ExternalLink url={source.ref} dense>{source.ref}</ExternalLink>;
  if (source.kind === "ticket") return <TicketKey ticketKey={source.ref} url={ticketUrlOf(tickets, source.ref)} dense />;
  return <CitedPath cited={source.ref} roots={roots} font={type.mono} ink={ink[2]} dense />;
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
        <CitedPath cited={source.ref} roots={roots} font={type.mono} ink={ink[2]} dense>{source.ref.split("/").filter(Boolean).at(-1) ?? source.ref}</CitedPath>
      ) : (
        <SourceRef source={source} tickets={tickets} roots={roots} />
      )}
      {source.again ? null : <SourcePicture threadId={threadId} source={source} />}
    </div>
  ));
}

/** The grounding whole, as a part of the Intent; null for a task with none. `end`: whether it says who the person at the end is, which the brief says where there is one. */
export function groundingOf(threadId: string, grounding: Grounding | null, tickets: readonly Ticket[], end: boolean): ReactNode {
  if (!grounding) return null;
  const { consumers, facts, sources, dismissed } = grounding;
  return (
    <>
      {end && !consumers.some((consumer) => consumer.who === grounding.end.who) ? <SheetPart label="The person at the end"><Words>{grounding.end.who}</Words></SheetPart> : null}
      {consumers.length > 0 ? (
        <SheetPart label="Who uses it">
          <Claims>{consumers.map((consumer) => <ClaimRow key={consumer.id} state="said" claim={consumer.who} proof={`Through ${consumer.via}`} />)}</Claims>
        </SheetPart>
      ) : null}
      {facts.length > 0 ? (
        <SheetPart label="How it works today">
          <Claims>{facts.map((fact) => <ClaimRow key={fact.id} state="known" claim={fact.text} />)}</Claims>
        </SheetPart>
      ) : null}
      {sources.length > 0 ? (
        <SheetPart label="What Claude opened">
          <Claims>
            {sources.map((source) => <ClaimRow key={source.id} state="known" claim={source.seen} proof={<SourceProof threadId={threadId} claim={source.seen} sources={[{ ...source, again: false }]} />} />)}
          </Claims>
        </SheetPart>
      ) : null}
      {dismissed.length > 0 ? (
        <SheetPart label="Linked tickets left out">
          <Claims>{dismissed.map((each, index) => <ClaimRow key={index} state="said" claim={<TicketKey ticketKey={each.key} url={ticketUrlOf(tickets, each.key)} dense />} proof={each.why} />)}</Claims>
        </SheetPart>
      ) : null}
    </>
  );
}

/** The sources among ids that show a picture, in the order named. */
export function picturedOf(grounding: Grounding | null, ids: readonly string[]): GroundingSource[] {
  return [...new Set(ids)].flatMap((id) => {
    const source = grounding?.sources.find((each) => each.id === id);
    return source && pictureOf(source) ? [source] : [];
  });
}
