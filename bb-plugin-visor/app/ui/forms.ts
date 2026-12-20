// The five forms a pane draws its content in, and no other: the user's mental model of a pane stays five shapes.
// Each section row of a pane (app/sections.ts) names its form, and test/sections.test.ts refuses a row without one.
export const Form = {
  /** One line that says the goal or the answer. */
  headline: "headline",
  /** A numbered question with its press: an answer, a Go, Approve, Accept, Open, Post or Merge. */
  ask: "ask",
  /** Rows, each with a mark: done or not, met or not, holds or not. */
  checklist: "checklist",
  /** A drawing of where, what code, what data, or how it flows. */
  diagram: "diagram",
  /** A labelled row that opens on text, a diff or output. */
  fold: "fold",
} as const;
export type Form = (typeof Form)[keyof typeof Form];
