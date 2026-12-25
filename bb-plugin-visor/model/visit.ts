// The user's visits to visor, on any of their devices: when the one before this one ended, which "since you left" counts from.
import { z } from "zod";

const VISIT_GAP_MINUTES = 30;
const MINUTE_MS = 60_000;
/** With no touch for this long, a visit is over and the next touch starts another: the length web analytics ends a session at (Google Analytics' default). */
export const VISIT_GAP_MS = VISIT_GAP_MINUTES * MINUTE_MS;

export const visitSchema = z.object({
  /** The last touch of a window in view. */
  last: z.number(),
  /** When the visit before this one ended; null in the first. */
  left: z.number().nullable(),
});
export type Visit = z.infer<typeof visitSchema>;

/** The visit after a touch at `now`. */
export function touched(visit: Visit | null, now: number): Visit {
  if (visit === null) return { last: now, left: null };
  return now - visit.last > VISIT_GAP_MS ? { last: now, left: visit.last } : { ...visit, last: Math.max(now, visit.last) };
}
