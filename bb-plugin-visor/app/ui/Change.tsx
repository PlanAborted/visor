// The page of a task's change: the list of its files, and one file beside it. In a narrow place one shows at a time, and
// the list keeps its place while a file is open. The list stands on a sheet's edges (columns.ts), so its folds work as there.
import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { InBar } from "./Button";
import { SIDES_NARROW } from "./columns";
import { OnSheet } from "./Field";
import { ScrollBody } from "./Sheet";
import { control, corner, frame, line, sheetInk, sheetType, tone, type } from "./tokens";

/** How many lines a file, or many, gained and lost. */
export function Counts({ added, removed }: { added: number; removed: number }) {
  return (
    <>
      {added > 0 ? <span className={tone.ok}>+{added}</span> : null}
      {removed > 0 ? <span className={tone.bad}>-{removed}</span> : null}
    </>
  );
}

/** `open`: the address names a file. Else a narrow place shows the list, and a wide one the first file beside it. */
export function ChangeFrame({ list, foot, file, open }: { list: ReactNode; /** What stands under the list while it scrolls. */ foot: ReactNode; file: ReactNode; open: boolean }) {
  return (
    <div className={cn("@container/change h-full min-h-0 bg-background", frame.letters)}>
      <div className="grid h-full min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)] @3xl/change:grid-cols-[336px_minmax(0,1fr)] @3xl/change:divide-x @3xl/change:divide-border">
        <section data-sheet="change" aria-label="The change" className={cn("@container min-h-0 min-w-0 flex-col @3xl/change:flex", open ? "hidden" : "flex")}>
          <OnSheet.Provider value={true}><ScrollBody sides={SIDES_NARROW}>{list}</ScrollBody>{foot}</OnSheet.Provider>
        </section>
        <div className={cn("min-h-0 min-w-0 flex-col @3xl/change:flex", open ? "flex" : "hidden")}>{file}</div>
      </div>
    </div>
  );
}

/** The foot under the list, or under a file while a note is written: as wide as its place. */
export function ChangeFoot({ children }: { children: ReactNode }) {
  return <OnSheet.Provider value={true}><InBar.Provider value={true}><footer className={cn("flex shrink-0 flex-col gap-2 px-4 pt-3 pb-3 max-md:pb-[max(12px,env(safe-area-inset-bottom))]", line.top, sheetType.aside, sheetInk[2], "[&>button]:w-full [&>button]:justify-start [&>button]:py-2")}>{children}</footer></InBar.Provider></OnSheet.Provider>;
}

/** The head of the list: its name, and how large the change is. */
export function ChangeTitle({ size, says }: { size: string; /** What the change does, in the report's words. */ says: string | null }) {
  return (
    <div>
      <h3 className={cn(sheetType.question, sheetInk[1])}>The change</h3>
      <p className={cn("mt-1", sheetType.aside, sheetInk[2])}>{size}</p>
      {says ? <p className={cn("mt-4 text-pretty", sheetType.body, sheetInk[1])}>{says}</p> : null}
    </div>
  );
}

/** One repo's files under its name and size. */
export function ChangeRepo({ name, size, aside, away, children }: { name: string; size: string; aside: ReactNode; /** Out of view and kept, so its folds stand as the reader left them. */ away: boolean; children: ReactNode }) {
  return (
    <section data-change-repo={name} className={cn("min-w-0 flex-col", away ? "hidden" : "flex")}>
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h4 className={cn("min-w-0 [overflow-wrap:anywhere]", sheetType.part, sheetInk[1])}>{name} <span className={cn("ml-1 font-normal", sheetType.aside, sheetInk[2])}>{size}</span></h4>
        {aside}
      </div>
      {children}
    </section>
  );
}

const folderOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf("/"), 0));
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** What stands under the groups that tell the change: the ones that say little of it. */
export function ChangeAside({ children }: { children: string }) {
  return <p className={cn("mt-5 mb-1", sheetType.aside, sheetInk[2])}>{children}</p>;
}

/** A file of the list: its name over its folder, and its size. It has no sign but the check of a file read, as its press opens it beside the list. `word`: "new" or "removed". */
export function ChangeRow({ path, word, counts, chosen, read, notes, onOpen }: { path: string; word: string | null; counts: { added: number; removed: number }; chosen: boolean; read: boolean; /** How many notes the user left on it. */ notes: number; onOpen: () => void }) {
  const row = useRef<HTMLButtonElement>(null);
  // A step to the next file from the file's own foot moves the list with it.
  useEffect(() => {
    const at = row.current;
    if (!chosen || !at) return;
    let live = true;
    const toView = () => void (live && at.scrollIntoView({ block: "nearest" }));
    toView();
    // In a fold that opens for it the row has no height yet: it comes into view once the fold stands open.
    const opening = at.closest("[data-fold-body]")?.getAnimations() ?? [];
    if (opening.length > 0) void Promise.allSettled(opening.map((each) => each.finished)).then(toView);
    return () => {
      live = false;
    };
  }, [chosen]);
  return (
    <button ref={row} type="button" data-item data-change-row={path} data-read={read || undefined} aria-current={chosen || undefined} onClick={onOpen} className={cn("relative -mx-2 flex min-h-11 w-[calc(100%+16px)] cursor-pointer items-start gap-3 px-2 py-1.5 text-left", sheetType.aside, corner.row, control.focus, chosen ? "@3xl/change:bg-[color-mix(in_oklab,var(--foreground)_9%,transparent)]" : "", frame.hover)}>
      <span className={cn("min-w-0 flex-1 [overflow-wrap:anywhere]", read ? sheetInk[2] : sheetInk[1])}>
        {read ? <><Icon name="Check" aria-hidden="true" className={cn("absolute -left-4 h-[1lh] w-3.5", sheetInk[2])} /><span className="sr-only">Read: </span></> : null}
        {nameOf(path)}{word ? <span className={sheetInk[2]}> {word}</span> : null}
        {notes > 0 ? <span className={tone.you}> {notes} {notes === 1 ? "note" : "notes"}</span> : null}
        {folderOf(path) ? <span className={cn("block", sheetInk[2])}>{folderOf(path)}</span> : null}
      </span>
      <span className={cn("flex shrink-0 gap-2", type.mono)}><Counts {...counts} /></span>
    </button>
  );
}

const ICON_PRESS = cn("grid size-7 shrink-0 cursor-pointer place-items-center max-md:size-11", corner.row, control.focus, frame.hover, sheetInk[2]);

/** One file, under its name, which stays in view: its lines scroll, and the files before and after it stand at the foot. */
export function ChangeFile({ path, word, counts, wrap, onWrap, onClose, foot, children }: { path: string; word: string | null; counts: { added: number; removed: number }; wrap: boolean; onWrap: () => void; onClose: () => void; foot: ReactNode; children: ReactNode }) {
  return (
    <section data-change-file={path} aria-label={path} className="flex min-h-0 flex-1 flex-col">
      <header className={cn("flex min-h-[52px] shrink-0 items-center gap-2 py-1 pr-2 pl-1.5 @3xl/change:pl-5", line.bottom)}>
        <button type="button" aria-label="Close the file" onClick={onClose} className={cn(ICON_PRESS, "@3xl/change:hidden")}><Icon name="X" aria-hidden="true" className="size-[18px]" /></button>
        <h3 className={cn("min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]", sheetType.aside, sheetInk[1])}>
          {nameOf(path)}{word ? <span className={cn("font-normal", sheetInk[2])}> {word}</span> : null}
          {folderOf(path) ? <span className={cn("block font-normal", sheetInk[2])}>{folderOf(path)}</span> : null}
        </h3>
        <span className={cn("flex shrink-0 gap-2", sheetType.aside, type.mono)}><Counts {...counts} /></span>
        <button type="button" aria-label="Wrap long lines" aria-pressed={wrap} onClick={onWrap} className={cn(ICON_PRESS, wrap && sheetInk[1])}><Icon name="TextWrap" aria-hidden="true" className="size-[18px]" /></button>
      </header>
      <div key={path} data-change-lines className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">{children}</div>
      {foot}
    </section>
  );
}

/** The files before and after the open one, and where it stands. */
export function ChangeSteps({ before, after, at, of, onStep }: { before: string | null; after: string | null; at: number; of: number; onStep: (by: -1 | 1) => void }) {
  // Two files of one name (index.ts) say their folder too.
  const alike = before !== null && after !== null && nameOf(before) === nameOf(after);
  const said = (path: string) => (alike && folderOf(path) ? `${nameOf(folderOf(path))}/${nameOf(path)}` : nameOf(path));
  const press = (by: -1 | 1, path: string | null) => (
    <button type="button" disabled={!path} onClick={() => onStep(by)} className={cn("flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-1.5 disabled:cursor-default disabled:opacity-60", by > 0 && "justify-end text-right", control.focus, sheetInk[1])}>
      {by < 0 ? <Icon name="ArrowLeft" aria-hidden="true" className="size-4 shrink-0" /> : null}
      <span className="truncate">{path ? said(path) : by < 0 ? "First file" : "Last file"}</span>
      {by > 0 ? <Icon name="ArrowRight" aria-hidden="true" className="size-4 shrink-0" /> : null}
    </button>
  );
  return (
    <nav aria-label="Files" className={cn("flex shrink-0 items-center gap-2 px-3.5 py-0.5 max-md:pb-[max(2px,env(safe-area-inset-bottom))] @3xl/change:px-5", line.top, sheetType.aside)}>
      {press(-1, before)}
      <span className={cn("shrink-0 tabular-nums", sheetInk[2])}>{at} of {of}</span>
      {press(1, after)}
    </nav>
  );
}
