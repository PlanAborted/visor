// Who took a decision or an act, as the user reads it.
import type { Actor } from "../model/index.js";

/** Each actor at a sentence's start. */
export const DECIDER: Record<Actor, string> = { user: "You", chief: "The chief", lead: "The lead" };
