import { z } from "zod";

/** The artifacts a pane shows for the user's decision, in the order the user meets them. */
export const DECIDED_KINDS = ["plan", "built", "answer", "pulls", "replies", "outgoing"] as const;
export type DecidedKind = (typeof DECIDED_KINDS)[number];

/** What a thing that waits on the user is, and its key's prefix: the key names a version, a question's or a branch's id, when a round of scenes was shown, or a move's words. */
export const ITEM_KINDS = ["question", "move", "branch", "round", ...DECIDED_KINDS] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
/** The key of the agreed intent, which has no id. */
export const INTENT_ITEM = "intent";

export const itemKey = (kind: ItemKind, id: string | number) => `${kind}:${id}`;

/** An item key's kind and id; INTENT_ITEM has an empty id. A move's words may hold a colon: the id is all after the first. */
export function parseItem(item: string): { kind: string; id: string } {
  const at = item.indexOf(":");
  return at < 0 ? { kind: item, id: "" } : { kind: item.slice(0, at), id: item.slice(at + 1) };
}

/** Who acts on a decision or a message: the user, the chief in their place, or a swarm's lead on one of its parts. */
export const actorSchema = z.enum(["user", "chief", "lead"]);
export type Actor = z.infer<typeof actorSchema>;
/** Who let a plan or a Built report proceed: an actor, or the plugin, when nothing in it was anyone's to decide. */
export const approverSchema = z.enum([...actorSchema.options, "plugin"]);

export const recordKindSchema = z.enum([
  "question",
  /** An answer to the intent interview, or the yes to the intent, the user's or the chief's under Automatic. */
  "intent",
  "plan",
  "plan-choice",
  "built",
  "answer",
  "drift",
  "pulls",
  "replies",
  "reply",
  /** A message to Slack the session drafted, posted, sent back or dropped; or one the user wrote. */
  "outgoing",
  /** What the user decided in words to the chief, on nothing that waited. */
  "typed",
]);
export type RecordKind = z.infer<typeof recordKindSchema>;
/** What a swarm's lead decides for its part that the user reads as decided for them: the plans it lets through and the work it takes in are the part's own progress. */
export const DECIDED_BY_LEAD: readonly RecordKind[] = ["question", "plan-choice"];

export const recordSchema = z.object({
  id: z.string(),
  at: z.number(),
  /** The task's thread; null for a decision carried over from before bb. */
  threadId: z.string().nullable().default(null),
  /** The task's name when the decision was taken. */
  task: z.string().default(""),
  keys: z.array(z.string()).default([]),
  kind: recordKindSchema,
  question: z.string(),
  /** The labels offered; empty when the choice was approve or send back. */
  options: z.array(z.string()).default([]),
  /** What was chosen, as shown. */
  choice: z.string(),
  /** Whether the choice was the recommended one; null when nothing was recommended. */
  recommended: z.boolean().nullable().default(null),
  /** The user's own words, when they added any. */
  note: z.string().nullable().default(null),
  reversible: z.boolean().nullable().default(null),
  by: actorSchema.default("user"),
  /** For a decision of the chief: the user's earlier decision it rests on. */
  precedent: z.string().nullable().default(null),
  /** The earlier decision this one took the place of, by its id; that one stands again once this one is taken back. */
  replaces: z.string().nullable().default(null),
  reason: z.string().nullable().default(null),
  /** What the chief would have chosen, said before the user answered. */
  guess: z.string().nullable().default(null),
  /** A decision of the chief the user took back. */
  overruled: z.boolean().default(false),
  /** On a typed decision, until the user pressed that the chief kept it right: nobody decides in their place by it. */
  unpressed: z.boolean().default(false),
  /** What it decided on its task, so Take it back reopens that one: an itemKey, or INTENT_ITEM. */
  item: z.string().nullable().default(null),
  /** Where a carried-over decision was read. */
  source: z.string().nullable().default(null),
});
export type DecisionRecord = z.infer<typeof recordSchema>;

/** A decision as it is brought in from outside: the plugin gives it its id. */
export const importedRecordSchema = recordSchema
  .omit({ id: true, at: true, precedent: true, replaces: true, reason: true, guess: true, overruled: true, unpressed: true })
  .extend({ at: z.union([z.number(), z.string().min(4)]), by: z.literal("user").default("user") });
