// The marks: 16 px drawings that say how a thing stands, the same on the task list, a task's stages and a sheet. A
// filled one is the user's move, an open one is not, and each state has its own shape, so none is told by its colour alone.
// Every round mark ends on one same edge, whatever its line's width: a list of them reads as one size.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fillInk, sheetInk, tone } from "./tokens";

const TICK = <path d="M3.2 8.6l3.1 3.1 6.5-7" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />;
/** The radius each round mark's outer edge stands on, its line included. */
const EDGE = 6;
/** A line is drawn half inside its circle and half outside. */
const INSIDE = 0.5;
const DISC = <circle cx="8" cy="8" r={EDGE} fill="currentColor" />;
function Ring({ line, dashes }: { line: number; dashes?: string }) {
  return <circle cx="8" cy="8" r={EDGE - line * INSIDE} fill="none" stroke="currentColor" strokeWidth={line} strokeDasharray={dashes} />;
}

const MARK = {
  you: { label: "Needs you", ink: tone.you, draw: DISC },
  saw: { label: "Needs you, seen", ink: tone.you, draw: <Ring line={1.6} /> },
  stop: {
    label: "Stopped, needs you",
    ink: tone.bad,
    draw: (
      <>
        {DISC}
        <path d="M5.9 5.9l4.2 4.2M10.1 5.9l-4.2 4.2" className={fillInk.ground} strokeWidth="1.6" strokeLinecap="round" />
      </>
    ),
  },
  work: {
    label: "Claude works on it",
    ink: tone.claude,
    draw: (
      <>
        <Ring line={1.5} />
        <circle cx="8" cy="8" r="2" fill="currentColor" />
      </>
    ),
  },
  wait: {
    label: "Waits on someone",
    ink: sheetInk[2],
    draw: (
      <>
        <Ring line={1.3} />
        <path d="M8 5v3.2l2 1.3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  thinks: {
    label: "",
    ink: tone.claude,
    draw: (
      <>
        <circle cx="8" cy="8" r="7" fill="currentColor" opacity="0.25" />
        <circle cx="8" cy="8" r="3.8" fill="currentColor" />
      </>
    ),
  },
  waits: { label: "", ink: tone.warn, draw: <circle cx="8" cy="8" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.8" /> },
  ok: { label: "Checked", ink: tone.ok, draw: <g strokeWidth="2">{TICK}</g> },
  bad: { label: "Not met", ink: tone.bad, draw: <path d="M4.4 4.4l7.2 7.2M11.6 4.4l-7.2 7.2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /> },
  gap: { label: "Not checked", ink: sheetInk[1], draw: <Ring line={1.5} dashes="2.4 1.8" /> },
  todo: { label: "Not begun", ink: sheetInk[3], draw: <Ring line={1.2} /> },
  past: { label: "Done", ink: sheetInk[2], draw: <g strokeWidth="1.5">{TICK}</g> },
  here: {
    label: "Now",
    ink: sheetInk[1],
    draw: (
      <>
        <Ring line={1.5} />
        <path d="M8 2a6 6 0 0 0 0 12z" fill="currentColor" />
      </>
    ),
  },
  none: { label: "", ink: sheetInk[3], draw: <circle cx="8" cy="8" r="1.6" fill="currentColor" /> },
  lock: {
    label: "Cannot be undone",
    ink: sheetInk[1],
    draw: (
      <g fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="3.4" y="7.2" width="9.2" height="6" rx="1.4" />
        <path d="M5.4 7V5.2a2.6 2.6 0 0 1 5.2 0V7" />
      </g>
    ),
  },
  seen: {
    label: "Others see it",
    ink: sheetInk[1],
    draw: (
      <g fill="none" stroke="currentColor" strokeWidth="1.4">
        <path d="M1.7 8c1.7-2.8 3.8-4.2 6.3-4.2s4.6 1.4 6.3 4.2c-1.7 2.8-3.8 4.2-6.3 4.2S3.4 10.8 1.7 8z" />
        <circle cx="8" cy="8" r="1.9" />
      </g>
    ),
  },
  chief: {
    label: "Decided by the chief",
    ink: sheetInk[2],
    draw: <path d="M8 2.4l1.7 3.6 3.9.5-2.9 2.7.8 3.9L8 11.2l-3.5 1.9.8-3.9L2.4 6.5l3.9-.5z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />,
  },
  lead: {
    label: "Decided by the lead",
    ink: sheetInk[2],
    draw: (
      <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="8" cy="3.8" r="1.7" />
        <circle cx="3.6" cy="12.2" r="1.7" />
        <circle cx="12.4" cy="12.2" r="1.7" />
        <path d="M8 5.5V8M3.6 10.5V8h8.8v2.5" />
      </g>
    ),
  },
  me: {
    label: "Yours to decide",
    ink: sheetInk[2],
    draw: (
      <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
        <circle cx="8" cy="5.4" r="2.5" />
        <path d="M3.4 13.2a4.6 4.6 0 0 1 9.2 0" />
      </g>
    ),
  },
  aside: { label: "Left for later", ink: sheetInk[2], draw: <path d="M6 4.6v6.8M10 4.6v6.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /> },
} as const satisfies Record<string, { label: string; ink: string; draw: ReactNode }>;
export type MarkName = keyof typeof MARK;

/**
 * One mark. A row's is as tall as one line of the row's text, which centres it on the first line of the words; `small`,
 * a square of 14 px, stands in a line of words.
 */
export function Mark({ name, small = false, className }: { name: MarkName; small?: boolean; className?: string }) {
  const { label, ink, draw } = MARK[name];
  return (
    <svg viewBox="0 0 16 16" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} className={cn("block shrink-0", small ? "size-3.5" : "h-[1lh] w-4 max-md:w-[18px]", ink, className)}>
      {draw}
    </svg>
  );
}
