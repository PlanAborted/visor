// The parts of a page of tiles (the Overview): the sentence of state over the tiles, a tile, and the figure a tile is
// about. A tile's title is a label, not a heading: the figure under it is larger, and a heading is never smaller than
// what it heads.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ink, line, radius, space, surface, tone, type } from "./tokens";

/** A part of a sentence of state: words, and the tone that marks them, or null for plain words. */
export interface LeadPart {
  text: string;
  tone: "you" | "ok" | "bad" | null;
}

/** The page's one sentence of state: its marked parts in their tone and weight, the rest in the second ink. */
export function LeadLine({ parts }: { parts: readonly LeadPart[] }) {
  return (
    <p className={cn(type.lead, ink[2])}>
      {parts.map((part, index) =>
        part.tone === null ? (
          <span key={index}>{part.text}</span>
        ) : (
          <span key={index} className={cn("font-semibold", tone[part.tone])}>
            {part.text}
          </span>
        ),
      )}
    </p>
  );
}

/** A tile: its title and a note at its right on one line, then what it shows. */
export function Tile({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className={cn("flex min-w-0 flex-col", space.gap[3], space.px[4], space.py[4], radius.box, line.all, surface.box)}>
      <div className={cn("flex min-w-0 items-baseline", space.gap[2])}>
        <span className={cn("min-w-0 flex-1 truncate", type.label, ink[2])}>{title}</span>
        {note ? <span className={cn("shrink-0", type.code, ink[3])}>{note}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** The number a tile is about, in its tone, and the words that split it beside it. */
export function Figure({ value, tone: t, children }: { value: ReactNode; tone: keyof typeof tone; children?: ReactNode }) {
  return (
    <div className={cn("flex min-w-0 items-end", space.gap[3])}>
      <span className={cn("shrink-0", type.figure, tone[t])}>{value}</span>
      {children ? <span className={cn("min-w-0", type.body, ink[3])}>{children}</span> : null}
    </div>
  );
}
