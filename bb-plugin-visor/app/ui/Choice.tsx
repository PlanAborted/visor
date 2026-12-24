// The controls that are not a press: a choice among options, a link that goes
// somewhere, and the mark of a kept item.
import { type ComponentProps, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { control, edge, ink, line, mark, radius, space, surface, tone, type } from "./tokens";

/** A row that picks one value in a visible container: an option, a view, a kind. 44 px tall under a finger. */
const CHOICE_ROW = cn(
  "flex w-full items-start text-left max-md:min-h-11",
  space.gap[3],
  space.row,
  radius.box,
  line.all,
  control.focus,
  "transition-colors",
);

/** A press that picks one value in a choice row. It carries its own state: `chosen` and `locked`. */
export function ChoiceRow({ chosen = false, locked = false, className, ...props }: ComponentProps<"button"> & { chosen?: boolean; locked?: boolean }) {
  return (
    <button
      type="button"
      disabled={locked}
      className={cn(
        CHOICE_ROW,
        chosen && cn(edge.chosen, surface.chosen),
        locked ? "cursor-default" : cn("cursor-pointer", surface.hover),
        locked && !chosen && "opacity-50",
        className,
      )}
      {...props}
    />
  );
}

/** A small choice among a few values, side by side: a view switch, a filter. */
export function Toggle({ chosen, className, ...props }: ComponentProps<"button"> & { chosen: boolean }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={chosen}
      className={cn(
        control.height,
        control.focus,
        radius.box,
        type.label,
        "inline-flex cursor-pointer items-center gap-1.5 px-2",
        chosen ? cn(surface.chosen, ink[1]) : cn(ink[2], surface.hover, "hover:text-foreground"),
        className,
      )}
      {...props}
    />
  );
}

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

/** Whether one item of a list is kept: the mark of a checkbox row, filled when kept. */
export function KeepMark({ kept }: { kept: boolean }) {
  return (
    <span
      className={cn(
        "mt-0.5 inline-flex size-4 shrink-0 items-center justify-center border",
        radius.box,
        kept ? mark.kept : mark.keptOff,
      )}
    >
      {kept ? <Icon name="Check" aria-hidden="true" className="size-3" /> : null}
    </span>
  );
}
