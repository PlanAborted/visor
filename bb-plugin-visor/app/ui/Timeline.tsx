// The timeline as a tape deck: a row per open task with its tape and what it does now, then each project's done tasks
// packed in lanes, over one time axis, nights shaded. The tapes are drawings, never controls: a pointer over a done
// tape shows its facts, and its project's band opens a list of them as rows.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { control, ink, radius, space, surface, type } from "./tokens";

export type TapeTone = "claude" | "you" | "other" | "stop";
export type LiveTone = "you" | "claude" | "other" | "bad" | "warn";

/** Each move's fill on a tape, and a live end's. */
const TAPE_FILL: Record<TapeTone, string> = { claude: "fill-pr-merged", you: "fill-attention", other: "fill-subtle-foreground", stop: "fill-destructive" };
const LIVE_FILL: Record<LiveTone, string> = { you: "fill-attention", claude: "fill-pr-merged", other: "fill-subtle-foreground", bad: "fill-destructive", warn: "fill-warning" };
/** A circle's centre and a bar's middle are half its size. */
const HALF = 2;
/** A tape's corner: as round as half its height, at most 2 px. */
const CORNER = 2;
/** A span drawn narrower than this still shows as a sliver. */
const SLIVER = 1.5;
/**
 * An open tape's geometry, in px: the bar and the room above and below it for the live dot's halo; the late line runs
 * 3.5 under the bar, and its start mark reaches 2 above it. A landing's dot is 0.8 wider than its bar; a lane's name
 * starts 6 past its tape's end, its baseline 3.5 under the bar's middle. The axis's ticks are 4 long, their words on a
 * baseline 14 down, 2 past the tick, in an 18 px band whose hairline sits on the half pixel.
 */
const OPEN = { bar: 8, top: 4, under: 2, late: 3.5, lateTop: 2 } as const;
const LANE = { landedGrow: 0.8, labelGap: 6, baseline: 3.5 } as const;
const AXIS = { height: 18, tick: 4, baseline: 14, pad: 2, hairline: 0.5 } as const;
const LATE_STROKE = 1.5;

export interface TapeSpan {
  x0: number;
  x1: number;
  who: TapeTone;
}

/** The width of a box, kept as it is resized: the tapes are drawn in its pixels. */
export function useWidth<E extends HTMLElement>(): [React.RefObject<E | null>, number] {
  const ref = useRef<E>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry?.contentRect.width ?? 0)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

const rect = (span: TapeSpan, y: number, height: number, key: string | number) => (
  <rect key={key} x={span.x0} y={y} width={Math.max(SLIVER, span.x1 - span.x0)} height={height} rx={Math.min(CORNER, height / HALF)} className={TAPE_FILL[span.who]} />
);

/** The nights behind a drawing, as faint bands. */
function Nights({ nights, height }: { nights: readonly { x0: number; x1: number }[]; height: number }) {
  return (
    <>
      {nights.map((night) => (
        <rect key={night.x0} x={night.x0} y={0} width={Math.max(0, night.x1 - night.x0)} height={height} className="fill-foreground/[0.05]" />
      ))}
    </>
  );
}

/** The room a tape leaves at its end for the live dot of an open task. */
export const LIVE_ROOM = 7;
const LIVE_R = 4;
const LIVE_HALO = 7;
/** The live dot's halo: a quarter of its tone. */
const HALO_OPACITY = 0.25;
const DONE_R = 3;

/** One open task's tape: its spans, a live dot in its state's tone at now, and a dotted line under it past its project's usual time. */
export function OpenTape({ width, spans, nights, live, lateX }: { width: number; spans: readonly TapeSpan[]; nights: readonly { x0: number; x1: number }[]; live: LiveTone; lateX: number | null }) {
  const { bar, top } = OPEN;
  const height = bar + top * HALF + OPEN.under;
  const end = width - LIVE_ROOM;
  const mid = top + bar / HALF;
  return (
    <svg aria-hidden="true" width={width} height={height} className="block overflow-visible">
      <Nights nights={nights} height={height} />
      {spans.map((span, index) => rect(index === spans.length - 1 ? { ...span, x1: end } : span, top, bar, index))}
      {lateX !== null ? (
        <g className="stroke-foreground">
          <line x1={Math.max(lateX, 0)} x2={end} y1={top + bar + OPEN.late} y2={top + bar + OPEN.late} strokeWidth={LATE_STROKE} strokeDasharray="1 2.5" />
          <line x1={Math.max(lateX, 0)} x2={Math.max(lateX, 0)} y1={top - OPEN.lateTop} y2={top + bar + OPEN.late} strokeWidth={LATE_STROKE} />
        </g>
      ) : null}
      <circle cx={end} cy={mid} r={LIVE_HALO} className={LIVE_FILL[live]} fillOpacity={HALO_OPACITY} />
      <circle cx={end} cy={mid} r={LIVE_R} className={LIVE_FILL[live]} />
    </svg>
  );
}

export interface LaneTape {
  key: string;
  spans: TapeSpan[];
  lane: number;
  endX: number;
  ended: "landed" | "closed";
  /** Its name, drawn after it where its lane has room; null where none. */
  label: string | null;
  /** Its facts, shown on a pointer over it. */
  facts: string;
}

/** A project's done tasks, packed in lanes: each tape ends in a dot, full for a landing, hollow for a close. */
export function LaneTapes({ width, lanes, pitch, bar, tapes, nights }: { width: number; lanes: number; pitch: number; bar: number; tapes: readonly LaneTape[]; nights: readonly { x0: number; x1: number }[] }) {
  const height = Math.max(lanes, 1) * pitch;
  return (
    <svg width={width} height={height} className="block overflow-visible">
      <Nights nights={nights} height={height} />
      {tapes.map((tape) => {
        const y = tape.lane * pitch + (pitch - bar) / HALF;
        const mid = y + bar / HALF;
        return (
          <g key={tape.key}>
            <title>{tape.facts}</title>
            {tape.spans.map((span, index) => rect(span, y, bar, index))}
            {tape.ended === "landed" ? (
              <circle cx={tape.endX} cy={mid} r={bar / HALF + LANE.landedGrow} className="fill-success" />
            ) : (
              <circle cx={tape.endX} cy={mid} r={Math.max(DONE_R, bar / HALF)} className="fill-background stroke-subtle-foreground" />
            )}
            {tape.label ? (
              <text x={tape.endX + LANE.labelGap} y={mid + LANE.baseline} className={cn("fill-muted-foreground", "text-[10px]")}>
                {tape.label}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

/** The time axis: a tick and a word for each mark, and now at its end. */
export function TimeAxis({ width, ticks }: { width: number; ticks: readonly { x: number; label: string }[] }) {
  return (
    <svg aria-hidden="true" width={width} height={AXIS.height} className="block overflow-visible">
      <line x1={0} x2={width} y1={AXIS.hairline} y2={AXIS.hairline} className="stroke-border" />
      {ticks.map((tick) => (
        <g key={`${tick.x}:${tick.label}`}>
          <line x1={tick.x} x2={tick.x} y1={0} y2={AXIS.tick} className="stroke-border" />
          <text x={tick.x + AXIS.pad} y={AXIS.baseline} className="fill-subtle-foreground font-mono text-[10px]">
            {tick.label}
          </text>
        </g>
      ))}
      <text x={width - AXIS.pad} y={AXIS.baseline} textAnchor="end" className="fill-foreground font-mono text-[10px]">
        now
      </text>
    </svg>
  );
}

/**
 * The deck's grid: a name, the tape and what the task does now, side by side at a desk; under a finger the name and
 * its state on one line over the tape. `tapeRef` is set on the axis row's tape cell, whose width every tape takes.
 */
export function TapeRow({ name, tape, state, tapeRef }: { name: ReactNode; tape: ReactNode; state?: ReactNode; tapeRef?: React.RefObject<HTMLDivElement | null> }) {
  return (
    <div className={cn("grid min-w-0 grid-cols-[minmax(0,13.5rem)_minmax(0,1fr)_minmax(0,16rem)] items-center max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-y-1", space.gap[3])}>
      <div className="min-w-0">{name}</div>
      <div ref={tapeRef} className="min-w-0 max-md:order-last max-md:col-span-2">
        {tape}
      </div>
      <div className="min-w-0 max-md:max-w-[48vw]">{state}</div>
    </div>
  );
}

/** A section of the deck: In flight, Done, with its count. */
export function TapeSection({ label, count }: { label: string; count: number }) {
  return (
    <div className={cn("uppercase tracking-wide", type.label, ink[3])}>
      {label} <span className={cn(type.mono, "normal-case")}>{count}</span>
    </div>
  );
}

/** A name in the deck that opens what it names (a task), or folds a list open (`expanded`): 44 px tall under a finger. */
export function TapeName({ onOpen, expanded, children }: { onOpen: () => void; expanded?: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-expanded={expanded} onClick={onOpen} className={cn("flex w-full min-w-0 cursor-pointer items-center text-left", space.gap[2], radius.box, control.minHeight, control.focus, surface.hover, type.body)}>
      {children}
    </button>
  );
}
