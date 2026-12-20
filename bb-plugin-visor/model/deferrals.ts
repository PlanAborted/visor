// A thread the user set aside until a date, from its right-click menu.
import { z } from "zod";

/**
 * Until when a thread stays set aside: epoch ms of the local midnight that starts the day it returns. A thread with no
 * task has bb's own notices muted while it is aside: `ownLevel` is the level it had of its own, restored at its return.
 * `at` is epoch ms of when the user set it aside: its task's next change of phase after it brings the thread back. A
 * deferral stored with no `at` holds until its date.
 */
export const deferralSchema = z.object({
  until: z.number().int(),
  ownLevel: z.string().nullable().default(null),
  at: z.number().int().nullable().default(null),
});
export type Deferral = z.infer<typeof deferralSchema>;
