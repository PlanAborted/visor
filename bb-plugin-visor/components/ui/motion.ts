// How visor moves: what opens, shuts or lands moves in the one way written here, short, and only to show where it came
// from or went. It delays no press and no result. STILL_CSS takes every movement out for a person who asked for less.
export const CONTROL_HOVER_TRANSITION =
  "transition-colors duration-150 hover:duration-0";

export const LIST_HOVER_TRANSITION = "transition-none";

/** How a press that is off dims: as late as the sign of a wait (app/ui/late.ts), as most presses are off only while an act runs. */
export const DIM_LATE = "disabled:transition-opacity disabled:delay-300 disabled:duration-0";

/** One length and one curve for every movement, so parts that move together stay together. */
const MOVES = "duration-[180ms] ease-out";
export const motion = {
  /** The arrow of what opens, as it turns. */
  turn: `transition-transform ${MOVES}`,
  /** What opens in place: its height grows, and what stands under it moves with it. */
  slide: `transition-[grid-template-rows,opacity,visibility] ${MOVES}`,
  /** A menu that comes from the foot of the screen. It leaves at once, as the page under it is what the user goes on with. */
  rise: `transition-[translate,opacity] ${MOVES} starting:translate-y-6 starting:opacity-0`,
  /** A dialog, which comes from no one place: it fades where it stands, so its presses never move. It leaves at once. */
  fade: `transition-opacity ${MOVES} starting:opacity-0`,
  /** The mark of what was just done, as it lands in its place. */
  land: `transition-transform ${MOVES} starting:scale-75`,
} as const;

/** No movement in visor for a person who asked for less, a spinner's included. A delay stays, as DIM_LATE is one. */
export const STILL_CSS = `@media (prefers-reduced-motion: reduce) {
  [data-bb-plugin="visor"] *, [data-bb-plugin="visor"] *::before, [data-bb-plugin="visor"] *::after { transition-duration: 0s !important; animation: none !important; }
}`;
