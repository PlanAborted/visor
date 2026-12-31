import { z } from "zod";
import { actorSchema } from "./records.js";
import { groundingId } from "./grounding.js";
import { line } from "./line.js";

/** The phases of a task's work, in order: a step back to one withdraws the waiting asks of every later one (read/withdraw.ts). */
export const askPhaseSchema = z.enum(["intent", "plan", "build", "evaluate", "land"]);
export type AskPhase = z.infer<typeof askPhaseSchema>;

/** The most checks a go card lists: they are read before each press, often on a phone. */
const MAX_GO_CHECKS = 6;

/** A question gives a real choice, and few enough to read on a phone. */
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 3;
export const optionSchema = z.object({ label: line, effect: line });
export const offeredSchema = optionSchema.extend({
  /** Whether it changes what the question's precedent decided: the answer then takes that decision's place. */
  replaces: z.boolean().default(false),
});

/** The password stores a command can need, as the real-system hook names them (claude/guards/hooks/varlock_stores.py). */
export const StoreKind = {
  onePassword: "1password",
  /** 1Password with a service account token, which needs no app and asks nothing. */
  onePasswordToken: "1password-token",
  /** Bitwarden's password manager, which asks for the master password. */
  bitwarden: "bitwarden",
  /** Bitwarden with a token or a password varlock is given, which asks nothing. */
  bitwardenToken: "bitwarden-token",
  /** What varlock keeps encrypted on the Mac: a keychain item, a saved session, a cached value. */
  mac: "mac",
  /** A command of the project's own that prints a secret. */
  command: "command",
  /** A plugin of varlock visor knows only by its name. */
  other: "other",
  /** The files that name the store could not be read. */
  unread: "unread",
} as const;

export const storeNeedSchema = z.object({
  store: z.enum(StoreKind),
  /** The plugin's name, on `other` alone. */
  name: line.nullable(),
  /** False when only some environments load it. */
  sure: z.boolean(),
});
export type StoreNeed = z.infer<typeof storeNeedSchema>;

/** What a go card says of its command beside the command itself. The session gives all of it but `at`, and the plugin reads the target. */
export const goSchema = z.object({
  target: z.object({
    /** The system in words the user knows: "the staging database". */
    name: line,
    /** What the running setup calls it: a host, an account's number, a ticket's key. */
    id: line,
    /** The command that printed the id. What it printed is never kept: it may hold a password. */
    read: line,
    /** When the plugin ran the read. */
    at: z.number(),
  }),
  changes: line,
  /** How long it takes, as in "about 4 minutes". */
  takes: line,
  /** How the change is taken back; null when nothing takes it back. */
  wayBack: line.nullable(),
  /** What the session checked before it asked, each with what showed it; a null proof is a thing it did not check. */
  checks: z.array(z.object({ claim: line, proof: line.nullable() })).max(MAX_GO_CHECKS),
});
export type GoFacts = z.infer<typeof goSchema>;

export const decisionSchema = z.object({
  id: z.string(),
  question: line,
  /** The question in plain words, drawn above it; null on a go card, whose command is the question, and on one asked before it. */
  plain: line.nullable().default(null),
  /** The question in a few words, as the task's row says it; null on a go card, which names its target, and on a card asked before it was kept. */
  short: line.nullable().default(null),
  /** The first option is the recommended one. */
  options: z.array(offeredSchema).min(MIN_OPTIONS).max(MAX_OPTIONS),
  /** Why it is asked now, drawn under the question; null on a card asked before it was kept, and on a switch card. */
  whyNow: line.nullable().default(null),
  /** Why the first option is the recommended one; null on a go card, which recommends nothing, and on a card asked before it was kept. */
  reason: line.nullable().default(null),
  /** Whether a revert undoes the choice; null when it changes no code. */
  reversible: z.boolean().nullable().default(null),
  /** Whether only the user can see or do what it asks, such as a look at a screen: neither the chief nor a swarm's lead answers it for them. */
  inPerson: z.boolean().default(false),
  /** waiting: on the Build sheet. answered: the user or the chief answered it. withdrawn: the session took it back, and why says why. */
  status: z.enum(["waiting", "answered", "withdrawn"]),
  /** The ids of the grounding's facts, consumers or sources the question rests on; empty on a go card. */
  rests: z.array(groundingId).max(6).default([]),
  /** The earlier decision, whoever took it, that the user must know of to answer this one, by its id in the record; null when none matters. */
  precedent: z.string().nullable().default(null),
  answeredBy: actorSchema.nullable().default(null),
  choice: z.number().int().min(0).nullable().default(null),
  note: z.string().nullable().default(null),
  /** The user's own words that answered it: their note on the card, their words in the thread, or their words to the chief that it passed on. */
  quote: z.string().nullable().default(null),
  /** Why the session withdrew it, or the step back that did: the user reads it on the Build sheet. */
  why: z.string().nullable().default(null),
  /** The phase the task stood in when it was asked; null on a card asked before phases were stamped, which no step back withdraws. */
  phase: askPhaseSchema.nullable().default(null),
  askedAt: z.number(),
  answeredAt: z.number().nullable().default(null),
  /** A go card's exact command, which the user's press on Go runs in the thread's bb terminal. */
  command: z.string().nullable().default(null),
  /** What a go card says of its command; null on every other card, and on a Go asked before its target was read. */
  go: goSchema.nullable().default(null),
  /** The password stores a go card's command needs, read when the card was put; empty when it needs none. */
  stores: z.array(storeNeedSchema).default([]),
  /** The exact words a go card posts in the user's name, shown on the card; the command reads them from the file $GO_TEXT names. */
  text: z.string().nullable().default(null),
  /** The bb terminal the user's Go press ran the command in, for the session to read its end. */
  terminal: z.string().nullable().default(null),
  /**
   * The Go command's end the plugin told the session: its exit code, or "closed" for a terminal that closed with no
   * end line. A new Go writes null. A Go stored before the plugin followed its end reads "closed", as told: following
   * it after a restart would wake its session for a command that ended long before.
   */
  goEnd: z.union([z.number().int(), z.literal("closed")]).nullable().default("closed"),
  /** What the running Go's terminal waits for the user to type (a password, a yes), and since when; null while it asks nothing. */
  goAsks: z.object({ text: z.string(), at: z.number() }).nullable().default(null),
  /** On a question a swarm's lead asks for one of its parts, that part's name; null on every other card. */
  part: line.nullable().default(null),
  /** On such a question, the plan or the report that waited in that part when it was asked, by its item: the answer decides on that version alone. */
  about: z.array(z.string()).default([]),
  /** On a switch card (visor_switch), the change its first option makes the answer task into; null on every other card. */
  toChange: line.nullable().default(null),
});
export type Decision = z.infer<typeof decisionSchema>;
