// The controls that are not a press: a mark beside a label, and a link that goes somewhere.
import { type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { control, ink, line, radius, tone, type } from "./tokens";

/** A one-word mark beside a label: Recommended, Yours, a state. */
export function Tag({ tone: t, children }: { tone: "ok" | "you" | "warn" | "bad" | "other"; children: ReactNode }) {
  return <span className={cn("px-1.5 py-px", radius.box, line.all, type.label, tone[t])}>{children}</span>;
}

/** A press that goes somewhere: its own colour and an underline, at rest. */
// Under a finger a link is 44 px tall, as a press is: its padding grows, not its text.
/** A link inside a line that must keep its height: a row that is itself a press, a chip, a title. */
export const INLINE_LINK = cn("cursor-pointer text-primary underline underline-offset-2 hover:text-primary/80", radius.box, control.focus);
export const LINK = cn(INLINE_LINK, "max-md:inline-block", control.fingerPad);
/** A web address that opens in the browser, its words wrapping anywhere. A dense one, in a line of prose, keeps the line's height on a phone. */
export function ExternalLink({ url, dense = false, children }: { url: string; dense?: boolean; children: ReactNode }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className={cn(dense ? INLINE_LINK : LINK, "[overflow-wrap:anywhere]")}>
      {children}
    </a>
  );
}
/**
 * A ticket key: a link that opens the ticket in its tracker, or the key as plain text when no url is known. A dense
 * key, in a title or a chip, keeps the line's height on a phone: it takes no finger padding.
 */
export function TicketKey({ ticketKey, url, dense = false }: { ticketKey: string; url: string | null; dense?: boolean }) {
  return url ? (
    <a href={url} target="_blank" rel="noreferrer" className={cn(dense ? INLINE_LINK : LINK, type.mono)}>
      {ticketKey}
    </a>
  ) : (
    <span className={cn(type.mono, ink[2])}>{ticketKey}</span>
  );
}
export function TextLink({ className, ...props }: ComponentProps<"button">) {
  return <button type="button" className={cn(LINK, "text-left", className)} {...props} />;
}
