// On you as a deck of cards: the next decision on top, raised in the user's colour with its press, and the rest of
// the queue behind it as the cards' edges, each a row that opens its task. A glyph says how an item is taken (one
// press, or a read first), and pips the steps it holds.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { control, edge, fill, ink, radius, space, surface, type } from "./tokens";

export type DeckHow = "press" | "read";

/** How an item is taken: a dot for one press, a page for a read before the press. */
export function AskGlyph({ how }: { how: DeckHow }) {
  return how === "press" ? (
    <span aria-hidden="true" className={cn("inline-block size-2 shrink-0", radius.dot, fill.you)} />
  ) : (
    <span aria-hidden="true" className="inline-flex h-2.5 w-2 shrink-0 items-start justify-center rounded-[2px] border-[1.5px] border-attention pt-[2px]">
      <span className={cn("block h-px w-1", fill.you)} />
    </span>
  );
}

/** The most pips a row draws: more steps read as many, and the count says how many. */
const PIPS_SHOWN = 6;

/** The steps an item holds, as rings in Claude's colour: its session takes them once the item is decided. */
export function Pips({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span aria-label={`holds ${count} ${count === 1 ? "step" : "steps"}`} className="inline-flex shrink-0 items-center gap-0.5">
      {Array.from({ length: Math.min(count, PIPS_SHOWN) }, (_, index) => (
        <span key={index} aria-hidden="true" className={cn("block size-1.5 border-[1.5px] border-pr-merged", radius.dot)} />
      ))}
    </span>
  );
}

/** The top card: what it asks, the task it is of, a line of what it holds and how long it waits, and its press. */
export function DeckTop({ ask, of, meta, press, children }: { ask: ReactNode; of: ReactNode; meta: ReactNode; press: ReactNode; children?: ReactNode }) {
  return (
    <div className={cn("relative z-[1] flex min-w-0 flex-col", space.gap[3], space.px[3], space.py[3], radius.box, "border", edge.you, surface.raised)}>
      <div className={cn("flex min-w-0 items-center", space.gap[3])}>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className={cn("[overflow-wrap:anywhere]", type.ask, ink[1])}>{ask}</span>
          <span className={cn("flex min-w-0 items-center", space.gap[2], type.body, ink[2])}>{of}</span>
          <span className={cn("flex min-w-0 flex-wrap items-center", space.gap[2], type.label, ink[3])}>{meta}</span>
        </div>
        <div className="shrink-0">{press}</div>
      </div>
      {children}
    </div>
  );
}

/** How far each card behind the top one steps in, by its place behind it: the deck narrows three times, then stays. */
const INSET = ["mx-1.5", "mx-3", "mx-[18px]"] as const;

/** A card behind the top one, drawn as its edge under the card before it: a row that opens what it names. */
export function DeckSliver({ depth, onOpen, children, trailing }: { depth: number; onOpen: () => void; children: ReactNode; trailing?: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex min-w-0 cursor-pointer items-center rounded-b border border-t-0 text-left",
        INSET[Math.min(depth, INSET.length - 1)],
        control.minHeight,
        control.focus,
        space.gap[2],
        space.px[2],
        edge.plain,
        surface.box,
        surface.hover,
        type.body,
      )}
    >
      <span className={cn("flex min-w-0 flex-1 items-center truncate", space.gap[2])}>{children}</span>
      {trailing ? <span className={cn("flex shrink-0 items-center", space.gap[2])}>{trailing}</span> : null}
    </button>
  );
}

/** The deck: the top card, then the cards behind it. */
export function Deck({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-col">{children}</div>;
}

/** A row of a person who waits on the user: their initials, their name, what they wrote, how long ago; it opens the conversation. */
export function PersonRow({ avatar, name, text, age, onOpen }: { avatar: ReactNode; name: string; text: string; age: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn("-mx-1 flex min-w-0 cursor-pointer items-center text-left", control.minHeight, control.focus, space.gap[2], space.px[1], radius.box, surface.hover, type.body)}
    >
      {avatar}
      <span className="min-w-0 flex-1 truncate">
        <span className={cn("font-semibold", ink[1])}>{name}</span> <span className={ink[3]}>{text}</span>
      </span>
      <span className={cn("shrink-0", type.code, ink[3])}>{age}</span>
    </button>
  );
}

/** What a tile's marks mean, in a row that wraps. */
export function Legend({ items }: { items: readonly { mark: ReactNode; label: string }[] }) {
  return (
    <div className={cn("flex flex-wrap items-center", space.gapX[5], space.gapY[1], type.label, ink[3])}>
      {items.map(({ mark, label }) => (
        <span key={label} className={cn("inline-flex items-center", space.gap[2])}>
          {mark}
          {label}
        </span>
      ))}
    </div>
  );
}

/** A line of a tile that says it holds nothing, or of what it could not read, with its mark. */
export function TileNote({ mark, children }: { mark?: ReactNode; children: ReactNode }) {
  return (
    <p className={cn("flex items-center", space.gap[2], type.body, ink[2])}>
      {mark}
      <span className="min-w-0">{children}</span>
    </p>
  );
}
