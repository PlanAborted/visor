// A card: one thing a pane frames on its own (a choice, a pull request, a review), softly filled and rounded
// in a 1 px grey line. A card that waits on the user says so on its first line, in a chip; one that does not shows none.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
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
 * A card. With a title, the title is its first line, and the Waits on you chip follows
 * it when it waits. Without one, the children draw
 * their own first line, and the card draws no chip.
 */
export function Card({
  as: Tag = "div",
  title = null,
  waits = false,
  item,
  children,
}: {
  /** The key of the list's row that shows this card: a row's press scrolls to it. */
  item?: string;
  as?: "div" | "li" | "section";
  title?: ReactNode;
  waits?: boolean;
  children?: ReactNode;
}) {
  return (
    <Tag data-item={item} className={cn("flex min-w-0 flex-col", space.gap[2], space.px[3], space.py[3], radius.box, line.all, surface.box)}>
      {title !== null ? (
        <h3 className={cn(type.ask, ink[1])}>
          {title}
          {waits ? (
            <span className={cn("inline-flex items-center whitespace-nowrap align-middle", space.ml[2])}>
              <WaitsChip />
            </span>
          ) : null}
        </h3>
      ) : null}
      {children}
    </Tag>
  );
}
