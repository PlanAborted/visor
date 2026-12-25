// The one fold of visor: a row on the columns of its neighbours (columns.ts), one press across its width. The row is the
// same open and closed: only its chevron turns. What it holds slides out on the words' edge, set apart by its type
// and by space alone, and nothing above the row ever moves. The lint rule design-system/one-fold refuses another one,
// and the gallery measures this one closed, half open and open (measureFold in ui-gallery/checks.mjs).
import { createContext, useContext, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { COLUMNS, PROOF } from "./columns";
import { control, corner, frame, rhythm, sheetInk, sheetType } from "./tokens";

/** How many folds stand around what is drawn: the content of one is quieter than a sheet's own rows (Sheet.tsx). */
export const FoldDepth = createContext(0);

/** Keeps the page where it stands while a fold shuts, given by the box that scrolls (Sheet.tsx); null outside one. */
export const HoldPlace = createContext<(() => void) | null>(null);

/** Room for the signs of the rows it holds, for a place that is no sheet: their words stand past it, as on a sheet. */
export function Hung({ children }: { children: ReactNode }) {
  return <div className="min-w-0 pl-7">{children}</div>;
}

/** A row that opens something: its sign hangs before the words' edge (HANG), and its ground reaches 8 px past both sides. */
export const FOLD_ROW = cn(COLUMNS, "-mr-2 -ml-9 min-h-11 w-[calc(100%+44px)] cursor-pointer px-2 py-3 text-left max-md:py-[11px]", sheetType.body, corner.row, control.focus, frame.hover);
/** The icon of such a row, in the sign's column. */
export const FOLD_SIGN = cn("h-[1lh] w-4 max-md:w-[18px]", sheetInk[2]);

/** The words of such a row, after its icon, on the row's own line height, which centres its sign: its title, in the style of a part's title, and what it holds, on the same line where the place is narrow. */
export function FoldWords({ title, holds = null }: { title: ReactNode; holds?: ReactNode }) {
  const inner = useContext(FoldDepth) > 0;
  return (
    <span className="min-w-0 [overflow-wrap:anywhere] @xl:contents">
      <span data-fold-title className={cn("mr-2 min-w-0 @xl:mr-0", !holds && "@xl:col-span-2", inner ? cn("font-semibold", sheetType.aside, "leading-[inherit] max-md:leading-[inherit]") : sheetType.part, sheetInk[1])}>{title}</span>
      {holds ? <span className={cn(PROOF, "inline-block pt-0 text-pretty @xl:block", sheetType.aside, sheetInk[2])}>{holds}</span> : null}
    </span>
  );
}

export function Fold({ title, holds = null, defaultOpen = false, ahead = false, children }: {
  title: ReactNode;
  /** What is inside in a few words, or how much. */
  holds?: ReactNode;
  defaultOpen?: boolean;
  /** Its content is drawn before the first press: it reads something, and would grow after it opened. */
  ahead?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  // Drawn at the first press, and kept from then on: it slides shut whole, and what was opened in it stays so.
  const [drawn, setDrawn] = useState(defaultOpen || ahead);
  const depth = useContext(FoldDepth);
  const holdPlace = useContext(HoldPlace);
  const turn = () => {
    if (open) holdPlace?.();
    setDrawn(true);
    setOpen(!open);
  };
  return (
    <div data-fold-part className="min-w-0">
      <button type="button" data-fold-row aria-expanded={open} onClick={turn} className={FOLD_ROW}>
        <Icon name="ChevronRight" aria-hidden="true" className={cn(FOLD_SIGN, "transition-transform duration-[180ms] motion-reduce:transition-none", open && "rotate-90")} />
        <FoldWords title={title} holds={holds} />
      </button>
      {/* The rows under it slide with its height, which a transform cannot give them: it moves what it is set on alone. */}
      <div data-fold-body className={cn("-mr-2 -ml-9 grid transition-[grid-template-rows,opacity,visibility] duration-[180ms] ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr] opacity-0")}>
        {/* Clipped, not hidden: a hidden box still scrolls sideways when a row in it is brought into view, and shifts every row. */}
        <div className="min-h-0 min-w-0 overflow-clip pr-2 pl-9">
          {drawn ? (
            <FoldDepth.Provider value={depth + 1}>
              <div className={cn("flex min-w-0 flex-col pb-3", rhythm.inner, sheetType.aside, sheetInk[1])}>{children}</div>
            </FoldDepth.Provider>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** One part of what a sheet is not decided on. `open`: it holds the row the user selected. */
export interface FoldPart {
  title: string;
  holds?: ReactNode;
  open?: boolean;
  ahead?: boolean;
  /** Its content is rows that fold themselves (the files of a diff): it stands open under its title, so no fold stands in another. */
  spread?: boolean;
  body: ReactNode;
}

/** All that a sheet is not decided on, one row for each part, at its end; the spread ones last. */
export function Behind({ parts }: { parts: readonly (FoldPart | null)[] }) {
  const kept = parts.flatMap((part, index) => (part ? [{ ...part, index }] : []));
  if (kept.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col">
      {/* A part that comes to hold the selected row mounts again, open, under a key of its own. The rows' own padding is the space over them. */}
      <div className="-my-3 empty:hidden">
        {kept.filter((part) => !part.spread).map((part) => (
          <Fold key={`${part.index} ${part.open ? "selected" : "shut"}`} title={part.title} holds={part.holds} defaultOpen={part.open} ahead={part.ahead}>{part.body}</Fold>
        ))}
      </div>
      {kept.filter((part) => part.spread).map((part) => (
        <section key={part.index} className={cn("mt-8 flex min-w-0 flex-col first:mt-0", rhythm.title)}>
          <h4 className={cn(sheetType.part, sheetInk[1])}>{part.title}{part.holds ? <span className={cn("ml-2 font-normal", sheetType.aside, sheetInk[2])}>{part.holds}</span> : null}</h4>
          <FoldDepth.Provider value={1}><div className={cn("min-w-0", sheetType.aside, sheetInk[1])}>{part.body}</div></FoldDepth.Provider>
        </section>
      ))}
    </div>
  );
}
