// The one fold of visor: a row on the columns of its neighbours (columns.ts), one press across its width. The row is the
// same open and closed: only its chevron turns. What it holds slides out a step in from the title, ends on more space
// than stands between two rows in it, and nothing above the row ever moves. On a sheet, the title of an open fold stays
// at the top of what scrolls until the fold ends (Pinned). The lint rule design-system/one-fold refuses another one,
// and the gallery measures this one closed, half open and open (measureFold in ui-gallery/checks.mjs).
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { useStill } from "./Button";
import { BLED, BLEED, COLUMNS, INSET, PROOF } from "./columns";
import { control, corner, edge, frame, rhythm, sheetInk, sheetType } from "./tokens";

/** How many folds stand around what is drawn: the content of one is quieter than a sheet's own rows (Sheet.tsx). */
export const FoldDepth = createContext(0);

/** The box that scrolls (Sheet.tsx), what keeps it where it stands while a fold shuts, and what brings a row to its top; null outside a sheet. */
export const HoldPlace = createContext<{ box: RefObject<HTMLElement | null>; hold: () => void; toTop: (row: HTMLElement) => void } | null>(null);

/** Room for the signs of the rows it holds, for a place that is no sheet: their words stand past it, as on a sheet. */
export function Hung({ children }: { children: ReactNode }) {
  return <div className="min-w-0 pl-7">{children}</div>;
}

/** A row that opens something: its sign hangs before the words' edge (HANG), and its ground reaches 8 px past both sides. */
export const FOLD_ROW = cn(COLUMNS, "-mr-2 -ml-9 min-h-11 w-[calc(100%+44px)] cursor-pointer px-2 py-3 text-left max-md:py-[11px]", sheetType.body, corner.row, control.focus, frame.hover);
const FOLD_SIGN = cn("h-[1lh] w-4 max-md:w-[18px]", sheetInk[2]);

/** The words of such a row, after its icon, on the row's own line height, which centres its sign: its title, in the style of a part's title, and what it holds, on the same line where the place is narrow. */
export function FoldWords({ title, holds = null, under = null }: { title: ReactNode; holds?: ReactNode; under?: ReactNode }) {
  const inner = useContext(FoldDepth) > 0;
  return (
    <span className="min-w-0 [overflow-wrap:anywhere] @xl:contents">
      <span data-fold-title className={cn("mr-2 min-w-0 @xl:mr-0", !holds && "@xl:col-span-2", inner ? cn("font-semibold", sheetType.aside, "leading-[inherit] max-md:leading-[inherit]") : sheetType.part, sheetInk[1])}>{title}</span>
      {holds ? <span className={cn(PROOF, "inline-block pt-0 text-pretty @xl:block", sheetType.aside, sheetInk[2])}>{holds}</span> : null}
      {under ? <span className={cn("block text-pretty @xl:col-span-2 @xl:col-start-2", sheetType.aside, sheetInk[2])}>{under}</span> : null}
    </span>
  );
}

/** A row laid on a part of a pixel still stands at the top: past it is half a pixel further. */
const PART_PX = 0.5;

/**
 * The title of an open fold on one line at the top of the sheet, once its row went past it. It is the row again for the
 * eye and the finger alone, 44 px tall over its hairline: the row itself keeps its place, so the pin moves nothing, and stays the one stop of the Tab key.
 */
function Pinned({ row, title, holds, onShut }: { row: RefObject<HTMLButtonElement | null>; title: ReactNode; holds: ReactNode; onShut: () => void }) {
  const box = useContext(HoldPlace)?.box;
  const [past, setPast] = useState(false);
  useEffect(() => {
    const [from, at] = [box?.current, row.current];
    if (!from || !at) return;
    const look = () => setPast(at.getBoundingClientRect().top < from.getBoundingClientRect().top - PART_PX);
    // The observer hears what moves the row with no scroll, and says nothing of a jump from under the box to over it, which the scroll tells.
    const watch = new IntersectionObserver(look, { root: from, threshold: [0, 1] });
    watch.observe(at);
    from.addEventListener("scroll", look, { passive: true });
    return () => {
      watch.disconnect();
      from.removeEventListener("scroll", look);
    };
  }, [box, row]);
  return (
    <div data-fold-pin aria-hidden="true" className={cn("sticky top-0 z-10 -mb-[45px] h-[45px] border-b", BLEED, edge.plain, frame.sheet, !past && "invisible")}>
      <button type="button" tabIndex={-1} onClick={onShut} className={cn("flex size-full cursor-pointer items-center gap-3 text-left max-md:gap-2.5", BLED, sheetType.body, frame.hover)}>
        <Icon name="ChevronRight" className={cn("size-4 shrink-0 rotate-90 max-md:size-[18px]", sheetInk[2])} />
        <span className="min-w-0 truncate">
          <span className={cn("mr-2", sheetType.part, sheetInk[1])}>{title}</span>
          {holds ? <span className={cn(sheetType.aside, sheetInk[2])}>{holds}</span> : null}
        </span>
      </button>
    </div>
  );
}

export function Fold({ title, holds = null, under = null, defaultOpen = false, selected = false, ahead = false, children }: {
  title: ReactNode;
  /** What is inside in a few words, or how much. */
  holds?: ReactNode;
  /** One sentence under the title, in view open and shut. */
  under?: ReactNode;
  defaultOpen?: boolean;
  /** It holds the row the user selected: it opens each time it comes to hold it, and stands as they leave it. */
  selected?: boolean;
  /** Its content is drawn before the first press: it reads something, and would grow after it opened. */
  ahead?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen || selected);
  // Drawn at the first press, and kept from then on: it slides shut whole, and what was opened in it stays so.
  const [drawn, setDrawn] = useState(defaultOpen || selected || ahead);
  const [held, setHeld] = useState(selected);
  if (held !== selected) {
    setHeld(selected);
    if (selected) {
      setDrawn(true);
      setOpen(true);
    }
  }
  const depth = useContext(FoldDepth);
  const place = useContext(HoldPlace);
  const row = useRef<HTMLButtonElement>(null);
  // It can come under the finger where the press that redrew the sheet stood, as "Send the new answer".
  const still = useStill();
  const turn = () => {
    if (open) place?.hold();
    setDrawn(true);
    setOpen(!open);
  };
  // The row takes the place of its pin before the fold shuts, so the title stays under the finger.
  const shutFromPin = () => {
    if (row.current) place?.toTop(row.current);
    turn();
  };
  return (
    <div data-fold-part className="min-w-0">
      {open && place ? <Pinned row={row} title={title} holds={holds} onShut={shutFromPin} /> : null}
      <button ref={row} type="button" data-fold-row inert={still} aria-expanded={open} onClick={turn} className={FOLD_ROW}>
        <Icon name="ChevronRight" aria-hidden="true" className={cn(FOLD_SIGN, "transition-transform duration-[180ms] motion-reduce:transition-none", open && "rotate-90")} />
        <FoldWords title={title} holds={holds} under={under} />
      </button>
      {/* An item brought into view stops under the pin (scroll-mt). The rows under it slide with its height, which a transform cannot give them: it moves what it is set on alone. */}
      <div data-fold-body className={cn("-mr-2 -ml-9 grid transition-[grid-template-rows,opacity,visibility] duration-[180ms] ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr] opacity-0")}>
        {/* Clipped, not hidden: a hidden box still scrolls sideways when a row in it is brought into view, and shifts every row. */}
        <div className="min-h-0 min-w-0 overflow-clip pr-2 pl-9">
          {drawn ? (
            <FoldDepth.Provider value={depth + 1}>
              {/* A pointer over the row lays a ground behind it (FOLD_ROW), and the first line stands clear of it. */}
              <div data-fold-inside className={cn("flex min-w-0 flex-col pb-9 md:pt-2 [&_[data-item]]:scroll-mt-14", INSET, rhythm.inner, sheetType.aside, sheetInk[1])}>{children}</div>
            </FoldDepth.Provider>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** A row on the columns of the folds that goes to another page: its sign stands on the right, as a fold's stands on the left. */
export function GoRow({ title, holds = null, onClick }: { title: string; holds?: ReactNode; onClick: () => void }) {
  // As a fold: it can come under the finger, and would take the user to its page.
  const still = useStill();
  return (
    <button type="button" inert={still} onClick={onClick} className={cn(FOLD_ROW, "relative pr-8")}>
      <span aria-hidden="true" />
      <FoldWords title={title} holds={holds} />
      <Icon name="ChevronRight" aria-hidden="true" className={cn("absolute top-3 right-2 h-[1lh] w-4", sheetInk[2])} />
    </button>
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
  /** It stands on a page of its own: its row, after the others, goes there, and no body is drawn here. */
  go?: () => void;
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
        {kept.filter((part) => !part.spread && !part.go).map((part) => (
          <Fold key={`${part.index} ${part.open ? "selected" : "shut"}`} title={part.title} holds={part.holds} defaultOpen={part.open} ahead={part.ahead}>{part.body}</Fold>
        ))}
        {kept.map((part) => (part.go ? <GoRow key={part.index} title={part.title} holds={part.holds} onClick={part.go} /> : null))}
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
