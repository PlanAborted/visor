// One cause is said once on a sheet: beside the first part that it stopped, in the order of the page. Every other part
// says that it did not load for the same reason, beside its own press where it has one. The first one and not a line over them all: a
// part that fails far down then moves nothing over it, and its reason stands beside it. No JSX here, so node tests it.
import { createContext, useContext, useId, useLayoutEffect, useRef, type RefObject } from "react";

/** How a part says its cause: whole, in the words "the same reason", or nothing of it, as the same part said it already. */
export const Cause = { whole: "whole", same: "same", said: "said" } as const;
export type Cause = (typeof Cause)[keyof typeof Cause];

/** A part that says a cause. Two places that draw one `read` under one name are one part: two parts can come from one read. */
export interface Teller {
  id: string;
  at: RefObject<HTMLElement | null>;
  part: string;
  read: unknown;
  why: string;
}

/** How one of the tellers, in the order of the page, says its cause. One that is not among them yet says it whole. */
export function causeOf(tellers: readonly Teller[], id: string): Cause {
  const at = tellers.findIndex((each) => each.id === id);
  const own = tellers[at];
  const before = own ? tellers.slice(0, at).filter((each) => each.why === own.why) : [];
  if (before.length === 0) return Cause.whole;
  return before.some((each) => each.part === own?.part && each.read === own.read) ? Cause.said : Cause.same;
}

/** The tellers in the order of the page: one in a fold opened late stands over those that failed before it. */
export const inPageOrder = (tellers: readonly Teller[]): Teller[] =>
  [...tellers].sort(({ at: { current: one } }, { at: { current: other } }) => (one && other && one.compareDocumentPosition(other) & other.DOCUMENT_POSITION_PRECEDING ? 1 : -1));

export const Tellers = createContext<{ tellers: readonly Teller[]; tell: (teller: Teller) => () => void } | null>(null);

/** Whether what is drawn stands in a fold that is shut (Fold.tsx): nobody reads a reason there, so no part may point at it. */
export const InShutFold = createContext(false);

/** How a part that failed says why, and the ref of the element it stands in, which it draws however it says it. */
export function useCause<E extends HTMLElement>(part: string, read: unknown, why: string): [Cause, RefObject<E | null>] {
  const id = useId();
  const at = useRef<E>(null);
  const around = useContext(Tellers);
  const shut = useContext(InShutFold);
  const tell = around?.tell;
  // Before the browser paints, so no reason shows and goes.
  useLayoutEffect(() => (tell && !shut ? tell({ id, at, part, read, why }) : undefined), [tell, shut, id, part, read, why]);
  return [causeOf(around?.tellers ?? [], id), at];
}
