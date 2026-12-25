// The task list's frame. What goes on scrolls in the room above, and each group that stays shut has its name at the foot,
// always in sight. A press opens a group upward: its name rises with its rows under it, and the room above only gets
// shorter from its end, so no row in it moves. A press on the way turns it back from where it stands, as the height
// itself is what moves. The gallery holds it (measureDock in ui-gallery/checks.mjs).
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { AsOfLine } from "./AsOf";
import { control, corner, frame, line, sheetInk, sheetType } from "./tokens";

/** A group at the foot of the list. */
export interface DockGroup {
  key: string;
  label: string;
  count: number;
  /** Asked for at the first press, and kept drawn from then on, so the group slides shut whole. */
  rows: () => ReactNode;
}

/** How high an open group's rows can stand: under half of the list, so what needs the user keeps the larger part. Longer ones scroll on their own. */
const ROWS = "max-h-[44cqh] overflow-y-auto overscroll-contain pb-1 [scrollbar-width:thin]";
/** One motion for a group's height, the group it closes and its arrow, so they move as one. */
const MOTION = "duration-[220ms] ease-out motion-reduce:transition-none";

/** The row of a group's name, and of a page that stands among the groups. */
const NAME = cn("flex h-8 w-full cursor-pointer items-center gap-1.5 px-2 text-left font-semibold max-md:h-11", sheetType.small, sheetInk[2], corner.row, control.focus, frame.hover, frame.letters);

function Docked({ label, count, rows, open, onTurn, name, down = false }: DockGroup & { open: boolean; onTurn: () => void; name: string; /** It stands in what scrolls, so its rows open under it at their full height. */ down?: boolean }) {
  const [drawn, setDrawn] = useState(open);
  if (open && !drawn) setDrawn(true);
  return (
    <section data-dock-group={name} aria-label={label}>
      <h2>
        <button type="button" aria-expanded={open} onClick={onTurn} className={NAME}>
          <span>{label}</span>
          <Icon name={down ? "ChevronDown" : "ChevronUp"} aria-hidden="true" className={cn("size-3.5 transition-transform", MOTION, open && "rotate-180")} />
          <span className="ml-auto font-medium tabular-nums">{count}</span>
        </button>
      </h2>
      <div data-dock-rows className={cn("grid transition-[grid-template-rows,visibility]", MOTION, open ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr]")}>
        <div className="min-h-0 overflow-hidden"><div className={down ? "pb-1" : ROWS}>{drawn ? rows() : null}</div></div>
      </div>
    </section>
  );
}

/** `open` is the key of the one group that is open. A group with nothing in it has no name here. `onPointer`: the user's pointer moves or presses on the list. */
export function DockedList({ groups, open, onOpen, onPointer, children }: { groups: readonly DockGroup[]; open: string | null; onOpen: (key: string | null) => void; onPointer: () => void; children: ReactNode }) {
  const kept = groups.filter((group) => group.count > 0);
  return (
    <div onPointerMove={onPointer} onPointerDownCapture={onPointer} className="flex min-h-0 flex-1 flex-col [container-type:size]">
      <div data-list-live className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain [scrollbar-width:thin]"><div className="flex shrink-0 flex-col px-2 pt-2 pb-3">{children}</div></div>
      <AsOfLine on="list" />
      {kept.length > 0 ? (
        <div data-dock className={cn("shrink-0 px-2 py-1", line.top)}>
          {kept.map((group) => <Docked {...group} key={group.key} name={group.key} open={group.key === open} onTurn={() => onOpen(group.key === open ? null : group.key)} />)}
        </div>
      ) : null}
    </div>
  );
}

/** The same list inside a page that scrolls: no group stands at the foot, which belongs to the page's press. */
export function FlatList({ groups, open, onOpen, onPointer, end = null, children }: { groups: readonly DockGroup[]; open: string | null; onOpen: (key: string | null) => void; onPointer: () => void; end?: ReactNode; children: ReactNode }) {
  return (
    <div onPointerMove={onPointer} onPointerDownCapture={onPointer} data-list-flat className="flex flex-col px-2 pb-4">
      {children}
      <div className="mt-3">
        {groups.filter((group) => group.count > 0).map((group) => <Docked {...group} key={group.key} name={group.key} down open={group.key === open} onTurn={() => onOpen(group.key === open ? null : group.key)} />)}
        {end}
      </div>
    </div>
  );
}

/** A page among the groups of a flat list, by its name, with what it holds in a word. */
export function PageRow({ label, holds, onClick }: { label: string; holds: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className={NAME}><span>{label}</span><Icon name="ChevronRight" aria-hidden="true" className="size-3.5" /><span className="ml-auto font-medium tabular-nums">{holds}</span></button>;
}
