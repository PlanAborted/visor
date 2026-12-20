// A fault, as Stuck or at risk draws it: a dot in its tone ringed by a dot for each task it holds up, what it is and
// why, and a chip for what ends it (the user, nothing, or a fix under way). A fault of one task is a row that opens it.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { control, edge, ink, radius, space, surface, tone, type } from "./tokens";

export type FaultTone = "bad" | "warn";
export type FateKind = "you" | "clears" | "fix";

/** The most tasks a ring draws: more read as a full ring, and the row's line counts them. */
const RING_MOST = 8;
const SIZE = 24;
/** A circle's centre is half its box, and a full turn is two half turns (pi each). */
const HALVES = 2;
const CENTRE = SIZE / HALVES;
const CORE = 5;
const ORBIT = 10;
const MOON = 1.6;

/** The fault's dot, ringed by a dot for each task it holds up. */
export function BlastDot({ tone: t, holds }: { tone: FaultTone; holds: number }) {
  const moons = Math.min(holds, RING_MOST);
  return (
    <svg aria-hidden="true" width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className={cn("shrink-0", tone[t])}>
      {moons > 0 ? <circle cx={CENTRE} cy={CENTRE} r={ORBIT} fill="none" stroke="currentColor" strokeOpacity={0.3} strokeDasharray="1 3" /> : null}
      <circle cx={CENTRE} cy={CENTRE} r={CORE} fill="currentColor" />
      {Array.from({ length: moons }, (_, index) => {
        // The first dot stands at the top: a quarter turn back from the right.
        const angle = (index / moons) * HALVES * Math.PI - Math.PI / HALVES;
        return <circle key={index} cx={CENTRE + ORBIT * Math.cos(angle)} cy={CENTRE + ORBIT * Math.sin(angle)} r={MOON} fill="currentColor" />;
      })}
    </svg>
  );
}

const FATE_LOOK: Record<FateKind, string> = {
  you: cn("border-attention", tone.you),
  clears: cn(edge.plain, ink[3]),
  fix: cn("border-pr-merged/60", tone.claude),
};

/** What ends a fault, as a chip: needs you, clears by itself, or a fix under way. */
export function FateChip({ kind, children }: { kind: FateKind; children: ReactNode }) {
  return <span className={cn("inline-flex shrink-0 items-center whitespace-nowrap border px-2 py-px", radius.bubble, FATE_LOOK[kind], type.label)}>{children}</span>;
}

/** A fault's row: its dot, what it is with its line under it, and its chip. With onOpen, the row is one press that opens its task. */
export function FaultLine({ mark, what, detail, chip, onOpen }: { mark: ReactNode; what: string; detail: ReactNode; chip: ReactNode; onOpen?: () => void }) {
  const body = (
    <>
      {mark}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn("[overflow-wrap:anywhere]", type.body, "font-semibold", ink[1])}>{what}</span>
        <span className={cn("min-w-0 truncate", type.label, ink[3])}>{detail}</span>
      </span>
      {/* Under a finger the chip takes the line under the words, in line with them, so a fault's words keep the row's width. */}
      <span className="shrink-0 max-md:order-last max-md:basis-full max-md:pl-9">{chip}</span>
    </>
  );
  const shape = cn("-mx-1 flex min-w-0 items-center text-left max-md:flex-wrap", space.gap[3], space.px[1], space.py[1], radius.box, control.minHeight);
  return onOpen ? (
    <button type="button" onClick={onOpen} className={cn(shape, "cursor-pointer", surface.hover, control.focus)}>
      {body}
    </button>
  ) : (
    <div className={shape}>{body}</div>
  );
}
