// The one fold of visor: a row of the page like its neighbours, on the columns of a claim (columns.ts). The whole row
// presses. Its title says what is inside and `holds` how much, and the same chevron turns wherever something opens in
// place. The lint rule design-system/one-fold refuses another one, and the gallery's fold check reads its size.
import { useState, type ReactNode } from "react";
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

/** The words of such a row, after its icon: its title, and what it holds. */
export function FoldWords({ title, holds = null }: { title: ReactNode; holds?: ReactNode }) {
  return (
    <>
      <span className={cn("min-w-0 [overflow-wrap:anywhere]", !holds && "@xl:col-span-2", sheetType.body, sheetInk[1])}>{title}</span>
      {holds ? <span className={cn(PROOF, "text-pretty", sheetType.aside, sheetInk[2])}>{holds}</span> : null}
    </>
  );
}

export function Fold({ title, holds = null, defaultOpen = false, children }: {
  title: ReactNode;
  /** What is inside in a few words, or how much: beside the title, or under it where the place is narrow. */
  holds?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="min-w-0">
      <button
        type="button"
        data-fold-row
        aria-expanded={open}
        onClick={() => setOpen((now) => !now)}
        className={FOLD_ROW}
      >
        <Icon name="ChevronRight" aria-hidden="true" className={cn("mt-0.5 size-4 transition-transform duration-[180ms] motion-reduce:transition-none", sheetInk[2], open && "rotate-90")} />
        <FoldWords title={title} holds={holds} />
      </button>
      {/* On a phone a fold inside a fold takes no second indent: its content needs the width. */}
      {open ? <div data-fold-body className={cn("flex min-w-0 flex-col gap-3 pb-3 pl-7 max-md:[[data-fold-body]_&]:pl-0", sheetType.aside, sheetInk[1])}>{children}</div> : null}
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
    <Fold key={open ? "selected" : "shut"} title="Everything behind this" holds={behindSaid(kept.map((part) => part.title))} defaultOpen={open}>
      <div>{folds}</div>
    </Fold>
  );
}
