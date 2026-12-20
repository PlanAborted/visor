// A task's title as the lists print it: its leading ticket keys, each a link to its ticket, then the rest of the title.
// The rest is drawn by the caller, as a link to the task cannot hold the links to its tickets.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import type { Ticket } from "../model";
import { ticketUrlOf, titleKeysOf } from "../read/tickets";
import { TextLink, TicketKey } from "./ui";

/** `rest` gets the title past its keys: the whole title when no key leads it. */
export function KeyedTitle({
  title,
  keys,
  tickets,
  rest,
}: {
  title: string;
  keys: readonly string[];
  tickets: readonly Ticket[];
  rest: (text: string) => ReactNode;
}) {
  const split = titleKeysOf(title, keys);
  return (
    <>
      {split.keys.map((key) => (
        <span key={key} className="shrink-0">
          <TicketKey ticketKey={key} url={ticketUrlOf(tickets, key)} dense />{" "}
        </span>
      ))}
      {rest(split.rest)}
    </>
  );
}

/**
 * A task's title as the lists print it, the rest a link that opens the task's thread. `grow` gives the link the room
 * left on the keys' last line, and a line of its own only when less than its least width is left. `linkClassName`
 * styles the link alone, apart from the keys before it.
 */
export function KeyedTaskLink({ threadId, title, keys, tickets, grow = false, linkClassName }: { threadId: string; title: string; keys: readonly string[]; tickets: readonly Ticket[]; grow?: boolean; linkClassName?: string }) {
  const navigate = useBbNavigate();
  return (
    <KeyedTitle
      title={title}
      keys={keys}
      tickets={tickets}
      rest={(text) => {
        const link = <TextLink className={cn("min-w-0 truncate", linkClassName)} onClick={() => navigate.toThread(threadId)}>{text || "Open the task"}</TextLink>;
        return grow ? <span className="flex min-w-16 flex-1">{link}</span> : link;
      }}
    />
  );
}
