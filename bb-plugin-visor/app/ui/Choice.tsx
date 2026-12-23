// The controls that are not a press: a choice among options, a fold that opens in place, a link that goes
// somewhere, and the mark of a kept item.
import { useState, type ComponentProps, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { control, edge, ink, line, mark, radius, space, surface, tone, type } from "./tokens";

/** A row that picks one value in a visible container: an option, a view, a kind. 44 px tall under a finger. */
export const CHOICE_ROW = cn(
  "flex w-full items-start text-left max-md:min-h-11",
  space.gap[3],
  space.row,
  radius.box,
  line.all,
  control.focus,
  "transition-colors",
);

/** The mark of one option among a few: a ring, with its dot once picked. */
export function RadioMark({ chosen, large = false }: { chosen: boolean; large?: boolean }) {
  return (
    <span className={cn("inline-flex items-center justify-center border", large ? "size-4" : "size-3.5", radius.dot, chosen ? mark.ring : mark.ringOff)}>
      {chosen ? <span className={cn(large ? "size-2" : "size-1.5", mark.dot, radius.dot)} /> : null}
    </span>
  );
}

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

/**
 * One choice among a few options: a plan's decision or a question's answers. Options
 * that carry an effect read as a table, the option beside what it changes under one header. The recommended option,
 * when one is, carries the word (recommendedLabel). What an option draws below (a picture of it) sits under its row,
 * outside the press.
 */
export function Choice({
  label,
  options,
  recommended = null,
  recommendedLabel = "Recommended",
  choice,
  locked,
  onChoose,
}: {
  label: string;
  options: readonly { label: string; effect?: string; below?: ReactNode }[];
  recommended?: number | null;
  recommendedLabel?: string;
  /** The option picked; null when none is. */
  choice: number | null;
  locked: boolean;
  onChoose: (index: number) => void;
}) {
  const table = options.some((option) => option.effect);
  const columns = cn("min-w-0 flex-1", table && cn("grid grid-cols-2", space.gap[3]));
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col gap-1">
      {table ? (
        // The header sits over the columns: a blank the width of the radio mark, then the two labels.
        <div aria-hidden="true" className={cn("flex", space.gap[3], space.px[3], type.label, ink[3])}>
          <span className="w-3.5 shrink-0" />
          <span className={columns}>
            <span>If you choose</span>
            <span>What changes</span>
          </span>
        </div>
      ) : null}
      {options.map((option, index) => {
        const chosen = index === choice;
        return (
          <div key={index} className="flex flex-col gap-1">
            <ChoiceRow role="radio" aria-checked={chosen} chosen={chosen} locked={locked} onClick={() => onChoose(index)}>
              <span className="inline-flex h-[18px] shrink-0 items-center max-md:h-5">
                <RadioMark chosen={chosen} />
              </span>
              <span className={columns}>
                <span className={cn("flex flex-wrap items-center gap-2 self-start [overflow-wrap:anywhere]", type.body, table && "font-semibold", ink[1])}>
                  {option.label}
                  {index === recommended ? <Tag tone="ok">{recommendedLabel}</Tag> : null}
                </span>
                {option.effect ? <span className={cn("block [overflow-wrap:anywhere]", type.body, ink[1])}>{option.effect}</span> : null}
              </span>
            </ChoiceRow>
            {option.below}
          </div>
        );
      })}
    </div>
  );
}

/** A one-word mark beside a label: Recommended, Yours, a state. */
export function Tag({ tone: t, children }: { tone: "ok" | "you" | "warn" | "bad" | "other"; children: ReactNode }) {
  return <span className={cn("px-1.5 py-px", radius.box, line.all, type.label, tone[t])}>{children}</span>;
}

/** A row that is one press across its width, its mark and label inset to line up with the text around it. */
export const FOLD_ROW = cn("-mx-1.5 flex cursor-pointer gap-2 px-1.5 py-1 text-left max-md:min-h-11", radius.box, surface.hover, control.focus);

/** A fold that opens in place: a caret beside its label. */
export function Disclosure({
  label,
  trailing,
  defaultOpen = false,
  children,
}: {
  label: ReactNode;
  trailing?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={cn(FOLD_ROW, "items-center")}
      >
        <Icon name="ChevronRight" aria-hidden="true" className={cn("size-3.5 shrink-0 transition-transform", ink[3], open && "rotate-90")} />
        <span className={cn("flex min-w-0 flex-1 items-center gap-2", type.body, ink[1])}>{label}</span>
        {trailing}
      </button>
      {open ? children : null}
    </div>
  );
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

/** A list's heading that folds what is under it: its label and its count, brighter than anything it heads. */
export function FoldHeading({ label, count, open, onToggle }: { label: string; count: number; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className={cn("flex w-full cursor-pointer items-center gap-1.5 px-2 py-0.5 max-md:min-h-11", radius.box, type.section, ink[1], surface.hover, control.focus)}
    >
      <Icon name="ChevronRight" aria-hidden="true" className={cn("size-3 shrink-0 transition-transform", open && "rotate-90")} />
      <span className="min-w-0 flex-1 text-left">{label}</span>
      <span className={type.mono}>{count}</span>
    </button>
  );
}
