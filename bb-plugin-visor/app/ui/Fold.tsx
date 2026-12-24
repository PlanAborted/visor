// The one fold of visor: a row of the page like its neighbours, on the columns of a claim (columns.ts). The whole row
// presses. Its title says what is inside and `holds` how much, and the same chevron turns wherever something opens in
// place. The lint rule design-system/one-fold refuses another one, and the gallery's fold check reads its size.
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { behindSaid } from "./behind";
import { COLUMNS, PROOF } from "./columns";
import { control, corner, frame, sheetInk, sheetType } from "./tokens";

/** A row that opens something: the columns of its neighbours, a hairline over it, one press across its width. */
export const FOLD_ROW = cn(
  COLUMNS,
  "relative -mx-2 min-h-11 w-[calc(100%+16px)] cursor-pointer px-2 py-3 text-left max-md:min-h-12",
  "before:absolute before:inset-x-2 before:top-0 before:h-px before:bg-border",
  corner.row,
  control.focus,
  frame.hover,
);

/** The words of such a row, after its icon: its title, bold once it heads what it opened, and what it holds. */
export function FoldWords({ title, holds = null, heads = false }: { title: ReactNode; holds?: ReactNode; heads?: boolean }) {
  return (
    <>
      <span data-fold-title className={cn("min-w-0 [overflow-wrap:anywhere]", heads && "font-semibold", !holds && "@xl:col-span-2", sheetType.body, sheetInk[1])}>{title}</span>
      {holds ? <span className={cn(PROOF, "text-pretty", sheetType.aside, sheetInk[2])}>{holds}</span> : null}
    </>
  );
}

/** How many open folds stand around what is drawn: the content of one is quieter than a sheet's own rows (Sheet.tsx). */
export const FoldDepth = createContext(0);

interface FoldProps {
  title: ReactNode;
  /** What is inside in a few words, or how much: beside the title, or under it where the place is narrow. */
  holds?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}

const Chevron = ({ open }: { open: boolean }) => (
  <Icon name="ChevronRight" aria-hidden="true" className={cn("mt-0.5 size-4 transition-transform duration-[180ms] motion-reduce:transition-none", sheetInk[2], open && "rotate-90")} />
);

/**
 * Open, a fold is one box: its title, bold, over its content, which is quieter and has no line between its items. The
 * box ends where the content does. The title of a long one stays in sight at the top of the sheet, so the press that
 * shuts it is always there.
 */
export function Fold({ title, holds = null, defaultOpen = false, children }: FoldProps) {
  const [open, setOpen] = useState(defaultOpen);
  const press = useRef<HTMLButtonElement>(null);
  const depth = useContext(FoldDepth);
  const shut = useRef(false);
  // Shut from the middle of a long part, its row stands above the screen: it comes back in sight.
  useLayoutEffect(() => {
    if (shut.current) press.current?.scrollIntoView({ block: "nearest" });
    shut.current = false;
  }, [open]);
  const turn = () => {
    shut.current = open;
    setOpen(!open);
  };
  return (
    <div
      data-fold-open={open ? "" : undefined}
      className={cn("min-w-0", open && cn("my-2 border max-md:my-2.5", depth === 0 && "-mx-2", corner.row, frame.edge, frame.open[depth % frame.open.length]))}
    >
      {/* The title's own ground: what scrolls under it does not show, under the pointer either. */}
      <div className={cn("min-w-0", open && depth === 0 && cn("[[data-sheet-body]_&]:sticky [[data-sheet-body]_&]:-top-7 max-md:[[data-sheet-body]_&]:-top-4 [[data-sheet-body]_&]:z-10", corner.row, frame.open[0]))}>
        <button ref={press} type="button" data-fold-row aria-expanded={open} onClick={turn} className={cn(FOLD_ROW, open ? "mx-0 w-full before:hidden" : "[[data-fold-open]+*>*>&]:before:hidden")}>
          <Chevron open={open} />
          <FoldWords title={title} holds={holds} heads={open} />
        </button>
      </div>
      {open ? (
        <FoldDepth.Provider value={depth + 1}>
          <div data-fold-body className={cn("flex min-w-0 flex-col gap-3 px-2 pt-1 max-md:[&>p]:pl-7", depth === 0 ? "pb-4 md:pl-9" : "pb-2", sheetType.aside, sheetInk[1])}>{children}</div>
        </FoldDepth.Provider>
      ) : null}
    </div>
  );
}

/** The fold over a list of folds: open, it is the heading of that list, which stands on the sheet itself, so no box holds another. */
function FoldList({ title, holds, defaultOpen = false, children }: FoldProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="min-w-0">
      <button type="button" data-fold-row data-fold-list aria-expanded={open} onClick={() => setOpen(!open)} className={cn(FOLD_ROW, open && "before:hidden")}>
        <Chevron open={open} />
        <FoldWords title={title} holds={open ? null : holds} heads={open} />
      </button>
      {open ? <div>{children}</div> : null}
    </div>
  );
}

/** One part of what a sheet is not decided on. `open`: it holds the row the user selected. */
export interface FoldPart {
  title: string;
  holds?: ReactNode;
  open?: boolean;
  body: ReactNode;
}

/** All that a sheet is not decided on, behind one fold: a lone part is that fold itself, and none draws nothing. */
export function Behind({ parts }: { parts: readonly (FoldPart | null)[] }) {
  const kept = parts.filter((part) => part !== null);
  // A part that comes to hold the selected row mounts again, open, under a key of its own.
  const folds = kept.map((part, index) => (
    <Fold key={`${index} ${part.open ? "selected" : "shut"}`} title={part.title} holds={part.holds} defaultOpen={part.open}>{part.body}</Fold>
  ));
  if (folds.length <= 1) return <>{folds}</>;
  const open = kept.some((part) => part.open);
  return (
    <FoldList key={open ? "selected" : "shut"} title="Everything behind this" holds={behindSaid(kept.map((part) => part.title))} defaultOpen={open}>
      {folds}
    </FoldList>
  );
}
