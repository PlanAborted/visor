// Who took a decision or an act, as the user reads it.
import type { Actor } from "../model/index.js";

/** Each actor at a sentence's start. */
export const DECIDER: Record<Actor, string> = { user: "You", chief: "The chief", lead: "The lead" };

/** What someone let proceed, in a sentence: "You accepted it", or "The chief accepted it for you". */
export const didFor = (by: Actor, did: string): string => `${DECIDER[by]} ${did}${by === "user" ? "" : " for you"}`;
