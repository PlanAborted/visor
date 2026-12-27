// Who took a decision or an act, as the user reads it.
import type { Actor } from "../model/index.js";

export const DECIDER: Record<Actor, string> = { user: "You", chief: "The chief", lead: "The lead" };

export const didFor = (by: Actor, did: string): string => `${DECIDER[by]} ${did}${by === "user" ? "" : " for you"}`;
