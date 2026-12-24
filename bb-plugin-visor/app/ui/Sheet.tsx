// The sheet: the one shape every ask takes. Nine slots, always in this order: the quiet line, the question, why it is
// asked, what nobody checked, the choice, the proof, what was decided for the user, what follows the press, and the
// presses. The last two are the bar, which stays in view at the sheet's foot while the rest scrolls. The row a one-way
// act has ticked first stands above the bar and scrolls with the rest, after all that goes out: the bar covers none of it.
// An empty slot draws nothing. On a row, what is claimed stands first and what shows it second: beside it where the sheet is wide
// enough, under it where it is not.
import { Fragment, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { Button, Labels } from "./Button";
import { KeepMark, RadioMark } from "./Choice";
import { control, edge, line, radius, sheetInk, sheetType, surface, tone } from "./tokens";

/** The columns of a row: its mark, what it claims, and what shows it. */
const COLUMNS = "grid w-full grid-cols-[16px_minmax(0,1fr)] items-start gap-x-3 gap-y-1 @md:grid-cols-[16px_minmax(0,1fr)_minmax(0,38%)]";
/** The second column of a row, which goes under the first where the sheet is narrow. Its links keep its ink, as a theme's link colour may not read at this size. */
const PROOF = cn("col-start-2 min-w-0 [overflow-wrap:anywhere] @md:col-start-3 [&_a]:text-inherit [&_button]:text-inherit", sheetType.aside, sheetInk[2]);

/** An item scrolled to stops above the bar, whose tallest is the two presses of a report on a phone, 200 px with its line. */
const CLEAR_OF_BAR = "[&_[data-item]]:scroll-mb-[200px]";

export interface SheetSlots {
  /** The kind, how long it has waited, whether it can be undone: short parts on one line. */
  quiet: readonly ReactNode[];
  question: string;
  why?: ReactNode;
  /** What nobody checked, as large and as bright as what was. */
  unchecked?: ReactNode;
  choice?: ReactNode;
  proof?: ReactNode;
  decided?: ReactNode;
  /** What follows the press and the presses: a SheetBar. */
  bar: ReactNode;
}

export function Sheet({ quiet, question, why = null, unchecked = null, choice = null, proof = null, decided = null, bar }: SheetSlots) {
  return (
    <section data-sheet aria-label={question} className={cn("@container flex min-w-0 flex-col border", CLEAR_OF_BAR, edge.you, radius.box, surface.pane)}>
      <div className="flex flex-col gap-6 px-5 pt-5 pb-6 max-md:px-4 max-md:pt-4">
        <header className="flex flex-col gap-2">
          <p className={cn("flex flex-wrap items-center gap-x-2", sheetType.quiet, sheetInk[2])}>
            {quiet.map((part, index) => (
              <Fragment key={index}>
                {index > 0 ? <span aria-hidden="true">·</span> : null}
                <span className="inline-flex items-center gap-1">{part}</span>
              </Fragment>
            ))}
          </p>
          <h3 className={cn("text-balance [overflow-wrap:anywhere]", sheetType.question, sheetInk[1])}>{question}</h3>
          {why ? <div className={cn(sheetType.body, sheetInk[2])}>{why}</div> : null}
          {unchecked ? <div className={cn(sheetType.body, sheetInk[1])}>{unchecked}</div> : null}
        </header>
        {choice}
        {proof}
        {decided}
      </div>
      {bar}
    </section>
  );
}

/** One part of a sheet under its own heading. */
export function SheetPart({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h4 className={cn(sheetType.part, sheetInk[1])}>{label}</h4>
      {children}
    </section>
  );
}

/** How a claim stands: seen to be so, not checked by anyone, seen not to be so, or said and with nothing to check yet. */
const CLAIM = {
  seen: { icon: "Check", label: "Seen", ink: sheetInk[2] },
  unchecked: { icon: "Circle", label: "Not checked", ink: tone.warn },
  unmet: { icon: "X", label: "Not so", ink: tone.bad },
  said: { icon: "Minus", label: "Said", ink: sheetInk[2] },
} as const;

/** A list of claims, each beside its proof. */
export function Claims({ children }: { children: ReactNode }) {
  return <ul className={cn("flex flex-col divide-y divide-border", line.top)}>{children}</ul>;
}

/** One claim and what shows it. `mark` stands in place of its state's icon, on a row that claims nothing seen: a step's number. */
export function ClaimRow({ state = "seen", mark: own = null, item, claim, proof = null }: {
  state?: keyof typeof CLAIM;
  mark?: ReactNode;
  /** The key of the task list's row this row is the item of. */
  item?: string;
  claim: ReactNode;
  proof?: ReactNode;
}) {
  const { icon, label, ink } = CLAIM[state];
  return (
    <li data-item={item} className={cn(COLUMNS, "py-2.5")}>
      <span className="inline-flex h-5 items-center max-md:h-[22px]">
        {own ?? <Icon name={icon} aria-label={label} className={cn("size-4", ink)} />}
      </span>
      <div className={cn("min-w-0 [overflow-wrap:anywhere]", sheetType.body, sheetInk[1])}>{claim}</div>
      {proof ? <div className={PROOF}>{proof}</div> : null}
    </li>
  );
}

/** The options of an ask, one effect each. None is picked until the user picks it: the recommended one carries the word, and why. */
export function SheetChoice({ label, options, recommended = null, reason = null, choice, locked = false, onChoose }: {
  label: string;
  options: readonly { label: string; effect?: string }[];
  recommended?: number | null;
  /** Why the recommended option is, after the word. */
  reason?: string | null;
  choice: number | null;
  locked?: boolean;
  onChoose: (index: number) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex flex-col divide-y divide-border", line.top, line.bottom)}>
      {options.map((option, index) => {
        const chosen = index === choice;
        return (
          <button
            key={index}
            type="button"
            role="radio"
            aria-checked={chosen}
            disabled={locked}
            onClick={() => onChoose(index)}
            className={cn(COLUMNS, "min-h-11 px-2 py-2.5 text-left transition-colors", control.focus, chosen && surface.chosen, locked ? "cursor-default" : cn("cursor-pointer", surface.hover))}
          >
            <span className="inline-flex h-5 items-center max-md:h-[22px]">
              <RadioMark chosen={chosen} large />
            </span>
            <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
              <span className={cn("font-semibold", sheetType.body, sheetInk[1])}>{option.label}</span>
              {option.effect ? <span className={cn(sheetType.aside, sheetInk[2])}>{option.effect}</span> : null}
            </span>
            {index === recommended ? (
              <span className={PROOF}>
                <span className="font-semibold">{reason ? "Recommended:" : "Recommended"}</span>
                {reason ? ` ${reason}` : null}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The row that names what a one-way act reaches ("on production"), ticked before the press acts: the first of the two
 * presses, in a place of its own. It ends what the sheet says (SheetBar's target), and the press waits until it is ticked.
 */
export function TargetRow({ label, name, detail = null, ticked, locked = false, onTick }: {
  /** The words before the name, such as "Run it on". */
  label: string;
  /** The target itself. */
  name: string;
  /** What the running setup calls the target, what the act does there, or what follows it. */
  detail?: ReactNode;
  ticked: boolean;
  locked?: boolean;
  onTick: (ticked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      data-target
      aria-checked={ticked}
      disabled={locked}
      onClick={() => onTick(!ticked)}
      className={cn("flex min-h-11 w-full items-start gap-3 px-3 py-2 text-left", line.all, radius.box, control.focus, locked ? "cursor-default" : cn("cursor-pointer", surface.hover))}
    >
      <KeepMark kept={ticked} />
      <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
        <span className={cn(sheetType.body, sheetInk[2])}>
          {label} <span className={cn("font-semibold", sheetInk[1])}>{name}</span>
        </span>
        {detail ? <span className={cn(sheetType.aside, sheetInk[2])}>{detail}</span> : null}
      </span>
    </button>
  );
}

/** In place of the press of an act whose row is not ticked yet: it goes to that row, which can be far below on a phone. The text above it stays one scroll away. */
export function TickFirst() {
  const show = (press: HTMLElement) => {
    const row = press.closest("[data-sheet]")?.querySelector<HTMLElement>("[data-target]");
    row?.scrollIntoView({ block: "center" });
    row?.focus({ preventScroll: true });
  };
  return (
    <Button data-tick-first onClick={(event) => show(event.currentTarget)}>
      Tick it first
    </Button>
  );
}

/** The bar's words keep a readable width: a press too wide to stand beside them takes a row of its own. */
const TOLD = "grow shrink basis-48 max-md:basis-full";

/**
 * The foot of a sheet, always in view: what follows the press, then one quiet press and the one that acts. `lines`
 * holds every sentence the bar can say between two presses, laid in one cell, so a change moves nothing; a failure
 * takes their place. `target` is the TargetRow of an act that names where it runs, which scrolls with the sheet: in the bar it
 * would be in reach while the bar covers what goes out. `field` is where the user types, in the bar.
 */
export function SheetBar({ target = null, field = null, lines = [], shown = 0, error = null, quiet = null, children }: {
  target?: ReactNode;
  field?: ReactNode;
  lines?: readonly ReactNode[];
  shown?: number;
  error?: string | null;
  quiet?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      {target ? <div className="px-5 pb-4 max-md:px-4">{target}</div> : null}
      <footer
        data-sheet-bar
        className={cn("sticky -bottom-4 z-10 flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 rounded-b px-5 py-3 max-md:px-4", line.top, surface.pane)}
      >
        {field ? <div className="min-w-0 basis-full">{field}</div> : null}
        {error ? (
          <p role="alert" className={cn("min-w-0 [overflow-wrap:anywhere]", TOLD, sheetType.aside, tone.bad)}>{error}</p>
        ) : (
          <div className={cn("min-w-0", lines.length > 0 ? TOLD : "flex-1 max-md:hidden", sheetType.aside, sheetInk[2])}>
            <Labels start items={lines} shown={shown} />
          </div>
        )}
        <div className="ml-auto flex min-w-0 items-stretch gap-2 [&>button]:min-h-9 max-md:w-full max-md:[&>button]:min-h-11 max-md:[&>:last-child]:grow @2xs:[&>:not(:last-child)]:shrink-0">
          {quiet}
          {children}
        </div>
      </footer>
    </>
  );
}
