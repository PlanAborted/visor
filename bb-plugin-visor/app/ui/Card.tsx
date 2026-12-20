// A card: one thing a pane frames on its own (an ask, a draft, a pull request, a review), softly filled and rounded
// in a 1 px grey line. A card that waits on the user says so on its first line, in a chip; one that does not shows none.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Chip } from "./Box";
import { Tag } from "./Choice";
import { fill, ink, line, radius, space, surface, type } from "./tokens";

/** The chip on a card's first line while it waits on the user: a yellow dot and its words, as a Tag. */
function WaitsChip() {
  return (
    <Tag tone="you">
      <span aria-hidden="true" className={cn("inline-block size-1.5 align-middle", space.mr[2], radius.dot, fill.you)} />
      Waits on you
    </Tag>
  );
}

/**
 * A card. With a title, the title is its first line, an ask's heading: its position among its kind ("1 of 5") and,
 * when it waits, the Waits on you chip follow it, side by side, and wrap as one. Without one, the children draw
 * their own first line, and the card draws no chip.
 */
export function Card({
  as: Tag = "div",
  title = null,
  position = null,
  waits = false,
  item,
  children,
}: {
  /** The key of the list's row that shows this card: a row's press scrolls to it. */
  item?: string;
  as?: "div" | "li" | "section";
  title?: ReactNode;
  position?: string | null;
  waits?: boolean;
  children?: ReactNode;
}) {
  return (
    <Tag data-item={item} className={cn("flex min-w-0 flex-col", space.gap[2], space.px[3], space.py[3], radius.box, line.all, surface.box)}>
      {title !== null ? (
        <h3 className={cn(type.ask, ink[1])}>
          {title}
          {position || waits ? (
            <span className={cn("inline-flex items-center whitespace-nowrap align-middle", space.gap[2], space.ml[2])}>
              {position ? <Chip>{position}</Chip> : null}
              {waits ? <WaitsChip /> : null}
            </span>
          ) : null}
        </h3>
      ) : null}
      {children}
    </Tag>
  );
}
