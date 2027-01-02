// The timeline as a tape deck: a row per open task with its tape and a dot in the tone of its state, then each project's done tasks
// packed in lanes, over one time axis, nights shaded. The tapes are drawings, never controls: a pointer over a done
// tape shows its facts.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { control, corner, frame, rhythm, sheetInk, sheetType, space } from "./tokens";

export type TapeTone = "claude" | "you" | "other" | "stop";
export type LiveTone = "you" | "claude" | "other" | "bad";

const TAPE_FILL: Record<TapeTone, string> = { claude: "fill-pr-merged", you: "fill-attention", other: "fill-subtle-foreground", stop: "fill-destructive" };
const LIVE_FILL: Record<LiveTone, string> = { you: "fill-attention", claude: "fill-pr-merged", other: "fill-subtle-foreground", bad: "fill-destructive" };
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
const OPEN = { bar: 8, wait: 2, top: 4, under: 2, late: 3.5, lateTop: 2 } as const;
const LANE = { landedGrow: 0.8, labelGap: 6, baseline: 3.5 } as const;
const AXIS = { height: 18, tick: 4, baseline: 14, pad: 2, hairline: 0.5 } as const;
const LATE_STROKE = 1.5;

export interface TapeSpan {
  x0: number;
  x1: number;
  who: TapeTone;
  /** A long wait: an open tape draws it as a thin line, so the work on it stays the thick part. */
  long: boolean;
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
const HALO_OPACITY = 0.25;
const DONE_R = 3;

/** One open task's tape: its spans, a long wait as a thin line, a live dot in its state's tone at now, and a dotted line under it past its project's usual time. */
export function OpenTape({ width, spans, nights, live, lateX }: { width: number; spans: readonly TapeSpan[]; nights: readonly { x0: number; x1: number }[]; live: LiveTone; lateX: number | null }) {
  const { bar, top } = OPEN;
  const height = bar + top * HALF + OPEN.under;
  const end = width - LIVE_ROOM;
  const mid = top + bar / HALF;
  return (
    <svg aria-hidden="true" width={width} height={height} className="block overflow-visible">
      <Nights nights={nights} height={height} />
      {spans.map((span, index) => {
        const thick = span.long ? OPEN.wait : bar;
        return rect(span, mid - thick / HALF, thick, index);
      })}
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
              <text x={tape.endX + LANE.labelGap} y={mid + LANE.baseline} className={cn("fill-muted-foreground", "text-[11px]")}>
                {tape.label}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

export function TimeAxis({ width, ticks }: { width: number; ticks: readonly { x: number; label: string }[] }) {
  return (
    <svg aria-hidden="true" width={width} height={AXIS.height} className="block overflow-visible">
      <line x1={0} x2={width} y1={AXIS.hairline} y2={AXIS.hairline} className="stroke-border" />
      {ticks.map((tick) => (
        <g key={`${tick.x}:${tick.label}`}>
          <line x1={tick.x} x2={tick.x} y1={0} y2={AXIS.tick} className="stroke-border" />
          <text x={tick.x + AXIS.pad} y={AXIS.baseline} className="fill-subtle-foreground font-mono text-[11px]">
            {tick.label}
          </text>
        </g>
      ))}
      <text x={width - AXIS.pad} y={AXIS.baseline} textAnchor="end" className="fill-foreground font-mono text-[11px]">
        now
      </text>
    </svg>
  );
}

export function TapeRow({ name, tape }: { name: ReactNode; tape: ReactNode }) {
  return (
    <div className="grid min-w-0 grid-cols-1 items-center gap-x-5 gap-y-1 @xl:grid-cols-[minmax(0,200px)_minmax(0,1fr)] [&>*]:min-w-0">
      <div className={name ? undefined : "hidden @xl:block"}>{name}</div>
      <div>{tape}</div>
    </div>
  );
}

/** The name of a group of tapes, the open tasks or a project, with what it holds: bold, where a task's name is plain and stands in under it. */
export function TapeHead({ holds, children }: { holds?: string; children: string }) {
  return (
    <p className={cn("flex min-w-0", space.gap[2], sheetType.aside, sheetInk[1])}>
      <span className="min-w-0 truncate font-semibold" title={children}>{children}</span>
      {holds ? <span className={cn("shrink-0", sheetInk[2])}>{holds}</span> : null}
    </p>
  );
}

export function TapeName({ onOpen, children }: { onOpen: () => void; children: string }) {
  return (
    <button type="button" data-tape-name onClick={onOpen} title={children} className={cn("flex w-full min-w-0 cursor-pointer items-center pr-2 pl-4 text-left", corner.row, control.minHeight, control.focus, frame.hover, sheetType.aside, sheetInk[1])}>
      <span className="min-w-0 truncate">{children}</span>
    </button>
  );
}

export function Legend({ items }: { items: readonly { mark: ReactNode; label: string }[] }) {
  return (
    <figcaption className={cn("flex flex-wrap items-center", space.gapX[5], space.gapY[1], sheetType.aside, sheetInk[2])}>
      {items.map(({ mark, label }) => (
        <span key={label} className={cn("inline-flex items-center", space.gap[2])}>
          {mark}
          {label}
        </span>
      ))}
    </figcaption>
  );
}

export function Drawing({ children }: { children: ReactNode }) {
  return <figure className={cn("flex min-w-0 flex-col", rhythm.item)}>{children}</figure>;
}
