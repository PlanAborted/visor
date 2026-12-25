// What stands between a session at rest and its next turn, as the host reads it from bb's queue: the app asks for it
// with turn_waits, since bb's sidebar says only that a message waits.
import { z } from "zod";

/** Why a session's next turn waits: bb tries a failed one again, a message waits for a place, or the laptop's sleep cut it. */
export const TurnWaitKind = { retry: "retry", place: "place", asleep: "asleep" } as const;
export const turnWaitSchema = z.object({
  threadId: z.string(),
  kind: z.enum([TurnWaitKind.retry, TurnWaitKind.place, TurnWaitKind.asleep]),
  /** What the plugin that holds the message says of it, in its own words; null when bb gives none. */
  reason: z.string().nullable(),
  /** When the turn starts by itself, in ms; null when bb gives no time. */
  until: z.number().nullable(),
});
export type TurnWait = z.infer<typeof turnWaitSchema>;
