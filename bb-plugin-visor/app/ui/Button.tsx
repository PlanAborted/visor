// The one button shape, in three kinds, and the two-press act that confirms in place.
import { useCallback, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { CONTROL_HOVER_TRANSITION } from "@/components/ui/motion";
import { cn } from "@/lib/utils";
import { reasonOf } from "./reason";
import { control, ink, line, radius, space, surface, tone, type } from "./tokens";

// The kinds of press. Nothing else on a pane looks pressable.
// primary: the one act a pane or card exists for, at most one per card.
// secondary: any other act that changes something.
// quiet: a small act beside content (read again, show more), no fill at rest.
const KIND = {
  primary: "min-w-[92px] bg-foreground text-background hover:bg-foreground/90",
  secondary: cn("min-w-[92px]", line.all, surface.raised, ink[1], surface.hover),
  quiet: cn(ink[2], surface.hover, "hover:text-foreground"),
} as const;
export type ButtonKind = keyof typeof KIND;

// Every press: its label centred, and a pressed or open one (a switch, a menu's trigger) drawn chosen.
const SHAPE = cn(
  "inline-flex cursor-pointer items-center justify-center text-center gap-2 disabled:pointer-events-none disabled:opacity-50",
  "[&_[data-icon-root]]:pointer-events-none [&_[data-icon-root]]:size-4 [&_[data-icon-root]]:shrink-0",
  "aria-pressed:bg-state-active aria-pressed:text-foreground aria-pressed:hover:bg-state-active",
  "data-[state=open]:bg-state-active data-[state=open]:text-foreground data-[state=open]:hover:bg-state-active",
  CONTROL_HOVER_TRANSITION,
);
// A labelled press grows to wrap a label longer than its room; a press of an icon alone keeps the square of a control.
const LABELLED = cn(control.minHeight, control.pad, "px-2.5");
const ICON_ONLY = cn(control.height, "w-[26px] px-0 max-md:w-11");

export interface ButtonProps extends ComponentProps<"button"> {
  kind?: ButtonKind;
  /** A quiet press shows an icon alone, in a square the size of a control's height; it carries an aria-label. */
  iconOnly?: boolean;
  /** The first of two presses was taken: the label reads Confirm, in the same box. */
  armed?: boolean;
  /** The press is under way: the label reads Working…, in the same box. */
  pending?: boolean;
}

/**
 * A press. A button that can arm or work reserves the width of its longest label, so it never moves or
 * resizes under the finger between its presses.
 */
export function Button({ kind = "secondary", iconOnly = false, armed, pending, className, children, ...props }: ButtonProps) {
  const states = armed !== undefined || pending !== undefined;
  return (
    <button
      data-icon-only={iconOnly || undefined}
      className={cn(SHAPE, iconOnly ? ICON_ONLY : LABELLED, control.focus, radius.box, type.ask, KIND[kind], className)}
      {...props}
    >
      {states ? (
        <Labels items={[children, "Confirm", "Working…"]} shown={pending ? 2 : armed ? 1 : 0} />
      ) : (
        children
      )}
    </button>
  );
}

/**
 * Presses that sit together, as one bar: the same height, at its end on a desk. Under a finger each labelled press
 * grows to share the row, and a press whose label does not fit beside the others takes a row of its own, at full
 * width: the bar stacks before a label wraps. A press of an icon alone keeps its square.
 */
export function ButtonBar({ children }: { children: ReactNode }) {
  return (
    <div className={cn("flex flex-wrap items-stretch justify-end max-md:[&>:not([data-icon-only])]:grow", space.gap[2])}>
      {children}
    </div>
  );
}

/**
 * Labels a press can take, laid in one cell: the press keeps the width of the longest, so a label that changes
 * between presses moves nothing. `shown` is the index of the label in view. `start` lays them from the left, as text.
 */
export function Labels({ items, shown, start = false }: { items: readonly ReactNode[]; shown: number; start?: boolean }) {
  return (
    <span className="inline-grid">
      {items.map((item, index) => (
        <Stacked key={index} shown={index === shown} start={start}>
          {item}
        </Stacked>
      ))}
    </span>
  );
}

function Stacked({ shown, start, children }: { shown: boolean; start: boolean; children: ReactNode }) {
  return (
    <span aria-hidden={!shown} className={cn("col-start-1 row-start-1 inline-flex items-center gap-2", !start && "justify-center", !shown && "invisible")}>
      {children}
    </span>
  );
}

/**
 * The line that says what a two-press act does, over the act. Its text is laid out at all times and shown only
 * once the act is armed, so arming moves nothing on the pane. An error takes its place, in the fault tone.
 */
export function ConfirmHint({ armed, text, error = null }: { armed: boolean; text: string | null; error?: string | null }) {
  if (error) {
    return (
      <p role="alert" className={cn(type.body, tone.bad)}>
        {error}
      </p>
    );
  }
  if (!text) return null;
  return (
    <p aria-hidden={!armed} className={cn(type.body, ink[2], !armed && "invisible")}>
      {text}
    </p>
  );
}

/** Why a one-press act failed, under its press. A two-press act says it in its ConfirmHint, in the hint's place. */
export function Failed({ reason, className }: { reason: string | null; className?: string }) {
  if (!reason) return null;
  return (
    <p role="alert" className={cn(type.label, tone.bad, className)}>
      {reason}
    </p>
  );
}

/**
 * The first of two presses on an act that leaves the laptop. It holds for a few seconds only: a press left armed
 * must never turn a later single press, meant for something else, into the act.
 */
export function useArming<T>(idle: T, holdMs = 8000, initial: T = idle): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    if (Object.is(value, idle)) return;
    const timer = setTimeout(() => setValue(idle), holdMs);
    return () => clearTimeout(timer);
  }, [value, idle, holdMs]);
  return [value, setValue];
}

/**
 * Where a press stands: at rest, armed by the first of two presses, running (confirmed: on its second press), done
 * (an act taken once), or failed with its reason. A key names which of a few presses on one card it is.
 */
export type Press =
  | { at: "idle" }
  | { at: "armed"; key: string }
  | { at: "pending"; key: string; confirmed: boolean }
  | { at: "done"; key: string }
  | { at: "failed"; reason: string };

const IDLE: Press = { at: "idle" };

/**
 * A press that runs an act and says how it went. run takes it at once; confirm arms on the first press and takes it
 * on the second, and an armed press falls back to rest after a few seconds, as useArming does. A failure keeps its
 * reason until the next press. keep: a press that succeeded stays done, for an act taken once.
 */
export function useAct(holdMs = 8000) {
  const [act, setAct] = useState<Press>(IDLE);
  useEffect(() => {
    if (act.at !== "armed") return;
    const timer = setTimeout(() => setAct(IDLE), holdMs);
    return () => clearTimeout(timer);
  }, [act, holdMs]);
  const run = useCallback(
    (task: () => Promise<unknown>, { key = "", keep = false, confirmed = false }: { key?: string; keep?: boolean; confirmed?: boolean }) => {
      setAct({ at: "pending", key, confirmed });
      // An answer for a press the pane has since reset (its move changed) leaves the new state alone.
      task().then(
        () => setAct((now) => (now.at === "pending" && now.key === key ? (keep ? { at: "done", key } : IDLE) : now)),
        (cause: unknown) => setAct((now) => (now.at === "pending" && now.key === key ? { at: "failed", reason: reasonOf(cause) } : now)),
      );
    },
    [],
  );
  const pending = act.at === "pending";
  return {
    act,
    pending,
    error: act.at === "failed" ? act.reason : null,
    /** Armed on key, and still while its confirmed run is under way: the line that says what it does stays. */
    armedOn: (key = "") => (act.at === "armed" || (act.at === "pending" && act.confirmed)) && act.key === key,
    pendingOn: (key = "") => act.at === "pending" && act.key === key,
    doneOn: (key = "") => act.at === "done" && act.key === key,
    run: (task: () => Promise<unknown>, options: { key?: string; keep?: boolean } = {}) => {
      if (!pending) run(task, options);
    },
    confirm: (task: () => Promise<unknown>, { key = "", keep = false }: { key?: string; keep?: boolean } = {}) => {
      if (pending) return;
      if (act.at === "armed" && act.key === key) run(task, { key, keep, confirmed: true });
      else setAct({ at: "armed", key });
    },
    reset: () => setAct(IDLE),
  };
}
