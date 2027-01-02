import { z } from "zod";
import { answerArtifactSchema, replacedSchema } from "./answer.js";
import { briefSchema } from "./brief.js";
import { groundingSchema } from "./grounding.js";
import { builtArtifactSchema, builtSchema, landEntrySchema, landSchema, ranSchema } from "./built.js";
import { decisionSchema } from "./decisions.js";
import { pullsArtifactSchema, repliesArtifactSchema } from "./drafts.js";
import { interviewSchema } from "./interview.js";
import { planArtifactSchema } from "./plan.js";
import { pullSchema, repoSchema } from "./repos.js";
import { actorSchema } from "./records.js";
import { outgoingArtifactSchema, slackNoteSchema } from "./slack.js";
import { pictureSizesSchema } from "./pictures.js";
import { partSchema, swarmSchema, UNREAD_PART, UNREAD_SWARM } from "./split.js";
import { stepSchema } from "./steps.js";
import { cardStepsSchema, cardTextSchema, landingSchema, ticketSchema } from "./tickets.js";
import { tierSchema } from "./tier.js";

/** A message the chief sent a task's session: the user's own words, or the chief's steering. */
export const messageSchema = z.object({
  /** user: words the user wrote to the chief, quoted exactly. chief: the chief's own. */
  by: actorSchema,
  text: z.string(),
  at: z.number(),
});

/**
 * What a task does: change a repo; answer (research, a question, a draft, a discussion) and change none; or mechanic, an
 * ask that names every act and changes no repo, run at once with no intent, plan or steps. Only one change of kind
 * exists: an answer task becomes a change task on the user's word (visor_switch), before they agreed with its answer.
 */
export const taskKindSchema = z.enum(["change", "answer", "mechanic"]);
export type TaskKind = z.infer<typeof taskKindSchema>;

export const KIND_NAME: Record<TaskKind, string> = { change: "a change task", answer: "an answer task", mechanic: "a mechanic task" };

/** How a mechanic task ended: its short report, which its closed row shows, and what of its ask is left undone. */
export const finishedSchema = z.object({ report: z.string(), at: z.number(), left: z.array(z.string()).default([]) });

/** States of a Built report's check: it runs, it passed and the report is recorded, or it refused the report. */
export const CheckingState = { running: "running", passed: "passed", refused: "refused" } as const;

/** One repo's check job of a Built report: where it runs, what, on which commit, and the swarm's branch a part's change counts from; command "none" when the project names none on purpose. */
export const checkedRepoSchema = z.object({ repo: z.string(), path: z.string(), command: z.string(), commit: z.string(), timeoutMs: z.number(), base: z.string().nullable().default(null), swarm: z.boolean().default(false) });
export type CheckedRepo = z.infer<typeof checkedRepoSchema>;

/**
 * A Built report and its check: the plugin records body once every repo's check passes, and at names this report
 * among later ones. It stays on the task once the check ended, with its outcome, so the session and the user see it.
 */
export const checkingSchema = z.object({
  body: builtSchema,
  at: z.number(),
  hostId: z.string().nullable().default(null),
  commits: z.array(checkedRepoSchema).default([]),
  state: z.enum([CheckingState.running, CheckingState.passed, CheckingState.refused]).default(CheckingState.running),
  endedAt: z.number().nullable().default(null),
  /** What the session heard at the end: the record's answer or the refusal. */
  outcome: z.string().nullable().default(null),
  ran: z.array(ranSchema).default([]),
  /** The last line the running check printed, as the host last read it. */
  line: z.string().nullable().default(null),
});
export type Checking = z.infer<typeof checkingSchema>;

/**
 * A landed task opened again. quote keeps the user's words asking for a change; reason keeps the session's own
 * reason when it opened the task with no words, to fix its own work within the agreed intent.
 */
export const reopenedSchema = z.object({ quote: z.string().nullable().default(null), reason: z.string().nullable().default(null), at: z.number() });

/**
 * A held task. stopped: the chief stopped its session, or the user pressed stop in its thread.
 * paused: the chief told its session to end its turn at a safe point. deferred: the user put the task off,
 * by their press or their words to the chief: it asks nothing of them or the chief. The user's word always
 * resumes it; a hold the chief took under Automatic the chief resumes too, with its own word.
 */
export const HoldHow = { stopped: "stopped", paused: "paused", deferred: "deferred" } as const;
export const holdSchema = z.object({
  how: z.enum([HoldHow.stopped, HoldHow.paused, HoldHow.deferred]),
  by: actorSchema,
  /** Why, in one line: the chief's reason, or the user's stop. */
  why: z.string(),
  at: z.number(),
  /** Whose word resumes it: the user's, the chief's own for a hold it took under Automatic, or the lead's for one it placed on a part. The user's always does. */
  resumes: actorSchema.default("user"),
  /** A deferral's words: the user's own, as they told the chief; null for their press. */
  quote: z.string().nullable().default(null),
  /** On a swarm's part: the hold of its lead reached it, and ends with that one. */
  whole: z.boolean().optional(),
  /** On a deferral: the task was saved for later as it was given, so its session never ran and bb still holds its ask. */
  saved: z.boolean().optional(),
  /** On a saved task: the user's word took it up, and its ask is on its way to its session. */
  takenUp: z.boolean().optional(),
});
export type Hold = z.infer<typeof holdSchema>;

/**
 * bb could not set up the task's workspace, so a message to its session starts no turn: why, in bb's words, since
 * when, and whether the chief was told.
 */
export const setupFailedSchema = z.object({ reason: z.string(), at: z.number(), told: z.boolean().default(false) });
export type SetupFailed = z.infer<typeof setupFailedSchema>;

/**
 * What a task saved for later waits for first, in the user's words or the chief's: on is the bb thread that makes it
 * true, by its landing or its close, or null when only the chief can tell; metAt is when it happened.
 */
export const firstSchema = z.object({ text: z.string(), on: z.string().nullable(), onName: z.string().nullable(), metAt: z.number().nullable().default(null) });
export type First = z.infer<typeof firstSchema>;

/**
 * What the chief started a task on: the user's own words or, for their press on a card, the plugin's line of what they
 * chose, in quote (null for a fault the chief found under Automatic), its ask,
 * and what the task does, in a sentence or two for the user; null on a task started with no summary. `brainstorm`: the
 * ask is to see what is possible, so rounds of scenes find its intent.
 */
export const askedSchema = z.object({ quote: z.string().nullable(), ask: z.string(), summary: z.string().nullable().default(null), first: firstSchema.nullable().optional(), brainstorm: z.boolean().default(false) });
export type Asked = z.infer<typeof askedSchema>;

/**
 * What a wait ends on. lands: the other task landed on main, its pull requests merged, or its accepted report
 * changed no repo. closes: the other task's thread is closed. rests: a thread with no task ends its turn.
 * step: one step of the other task is done, or leaves its plan.
 * Each of these also ends when its thread closes or is deleted, so none waits for ever.
 */
const THREAD_UNTIL = ["lands", "closes", "rests", "step"] as const;
export const UNTIL_TIME = "time";
export const waitUntilSchema = z.enum([...THREAD_UNTIL, UNTIL_TIME]);
export type WaitUntil = z.infer<typeof waitUntilSchema>;

const heldSchema = z.object({
  /** The title of the session's own step this wait holds, as a revision renumbers steps; null when it holds an act that is no step. */
  holds: z.string().nullable().default(null),
  /** What the session holds back until then, in its words. */
  reason: z.string(),
  since: z.number(),
});
const threadWaitSchema = heldSchema.extend({
  /** The bb thread waited on. */
  on: z.string(),
  /** The thread's task keys, or its title, as the chief names who the wait is on. */
  onName: z.string().nullable(),
  until: z.enum(THREAD_UNTIL),
  /** With until step: the title of the other task's step, as a revision of its plan renumbers its steps. */
  step: z.string().nullable().default(null),
});
const timeWaitSchema = heldSchema.extend({
  until: z.literal(UNTIL_TIME),
  /** The moment that ends the wait, in ms. */
  at: z.number(),
  on: z.null().default(null),
  onName: z.null().default(null),
  step: z.null().default(null),
});
/** A wait a session tied with visor_wait, outside its steps, to another thread or to a time: the plugin tells it when the wait ends. */
export const waitSchema = z.discriminatedUnion("until", [threadWaitSchema, timeWaitSchema]);
export type Wait = z.infer<typeof waitSchema>;
export type ThreadWait = z.infer<typeof threadWaitSchema>;
export type TimeWait = z.infer<typeof timeWaitSchema>;

/** The waits on another thread: a time wait names none, and holds back no stopped landing that waits on a fix. */
export const threadWaits = (waits: readonly Wait[]): ThreadWait[] => waits.filter((wait) => wait.until !== UNTIL_TIME);
/** When a wait on a time ends, in ms; null for a wait on a thread. */
export const timeOf = (wait: Wait): number | null => (wait.until === UNTIL_TIME ? wait.at : null);

/** The ticket reads the plugin runs in the background for a session it told to wait on them: its reads-ended notice clears them. */
export const readsSchema = z.object({
  keys: z.array(z.string()),
  since: z.number(),
});
export type Reads = z.infer<typeof readsSchema>;

/** Whose word or act ends a rest: the user's, the chief's (a swarm lead's on its part), or someone or something no link names. */
export const RestOn = { user: "user", chief: "chief", other: "other" } as const;
/** The most characters of a rest's needs: "Your reaction to the new drawings" fits it, and a row of a rest on the user holds nothing else. */
export const NEEDS_MAX = 32;
/**
 * Why a session rests where its record alone would send it on, as the session said it with visor_rest or the chief as it
 * brought the task. It explains one move of the task: once the record shows another, it is over (read/rest.ts).
 */
export const restSchema = z.object({
  on: z.enum([RestOn.user, RestOn.chief, RestOn.other]),
  /** What the task waits for, in the words of its row: "Your reaction to round two". */
  needs: z.string(),
  /** Why, in one sentence, as its sheet shows it. */
  why: z.string(),
  by: z.enum(["session", "chief"]),
  at: z.number(),
  /** The move at rest it explains, as the plugin names a move it sends (sentKeyOf). */
  move: z.string(),
});
export type Rest = z.infer<typeof restSchema>;

/** Where a task's time goes: its session builds, it waits on the user, the plugin lands it, a landing stopped, or it landed. */
export const PHASES = ["building", "user", "landing", "stop", "landed"] as const;
/**
 * A phase entered at a time. A building entry marked on others is a wait on someone else (a review, checks, another
 * task, a ticket, a colleague): the mark is a key of its own, so a reader that knows only the five phases reads it as
 * building (read/flow.ts, partOf). An entry marked held is time the task was on hold or set aside, which is nobody's
 * move: no sum counts it (read/flow.ts, withHeld).
 */
export const phaseSchema = z.object({ phase: z.enum(PHASES), at: z.number(), on: z.literal("others").optional(), held: z.literal(true).optional() });
export type Phase = z.infer<typeof phaseSchema>;

export const taskSchema = z.object({
  kind: taskKindSchema.default("change"),
  /** Ticket keys the task carries; none for work without a ticket. */
  keys: z.array(z.string()).default([]),
  /** Each key's ticket as the tracker last showed it. */
  tickets: z.array(ticketSchema).default([]),
  /** Whether the QA plan went to the tickets, which happens once. */
  qaPosted: z.boolean().default(false),
  /** Whether the merge's one ticket move and QA plan ran: after it the plugin reads the task's pull requests and tickets no more. */
  mergeHandled: z.boolean().default(false),
  /** The description the plugin last wrote on the task's own card; null until it wrote one. */
  cardText: cardTextSchema.nullable().default(null),
  /** The Steps checklist the plugin last wrote on the task's own card; null until it wrote one. */
  cardSteps: cardStepsSchema.nullable().default(null),
  /** What is true for the product's user when the work is done. */
  intent: z.string().nullable().default(null),
  /** What the chief started the task on; null for a task started another way, or before it was kept. */
  asked: askedSchema.nullable().default(null),
  /** How the intent was found: the ask, its branches and the user's agreement; null for a task sized before interviews. */
  interview: interviewSchema.nullable().default(null),
  /** What the task is about, written once by the session after it grounds the task; null until then, and for a mechanic task. */
  brief: briefSchema.nullable().default(null),
  /** Who uses the task's outcome and the sources the session opened for each, recorded before the brief; null until then. */
  grounding: groundingSchema.nullable().default(null),
  steps: z.array(stepSchema).default([]),
  /** The waits the session tied to other threads or to a time with visor_wait, oldest first; a step's own wait stays on the step. */
  waits: z.array(waitSchema).default([]),
  /** Set while the session waits on the plugin's background ticket reads; null otherwise. */
  reads: readsSchema.nullable().default(null),
  /** Why the session rests, once it or the chief said so; null while the record alone says it. */
  rest: restSchema.nullable().default(null),
  decisions: z.array(decisionSchema).default([]),
  /** When a question last stopped waiting beside a report, an answer or drafts, until the session rests on it: they are held meanwhile (read/held.ts). */
  settling: z.number().nullable().default(null),
  plan: planArtifactSchema.nullable().default(null),
  built: builtArtifactSchema.nullable().default(null),
  answer: answerArtifactSchema.nullable().default(null),
  /** The research of an answer task that became a change task, kept for reading: no one agrees with its answer any more. */
  replaced: replacedSchema.nullable().default(null),
  pulls: pullsArtifactSchema.nullable().default(null),
  replies: repliesArtifactSchema.nullable().default(null),
  /** The size of each picture the task shows, by its file as the record names it, so a page holds its room before it loads; a file whose size was not read has none. */
  pictures: pictureSizesSchema.default({}),
  /** The message to Slack the session drafted last, waiting or decided. */
  outgoing: outgoingArtifactSchema.nullable().default(null),
  /** Each text a message to Slack held when the session proposed it or the user sent it, so a report can name an earlier one. */
  messageTexts: z.array(z.string()).default([]),
  /** Pull requests that exist, one per repo. */
  opened: z.array(pullSchema).default([]),
  /** Repos linked to the task beyond the thread's own. */
  repos: z.array(repoSchema).default([]),
  /** What the session kept for itself across a context reset: what the rest of the record does not hold. */
  carry: z.array(z.string()).default([]),
  /** How many times the thread's context was reset. */
  resets: z.number().int().min(0).default(0),
  /** The user's last messages before the latest reset, oldest first: the notes are the session's, these are the user's words. */
  lastWords: z.array(z.string()).default([]),
  /** The swarm the task leads; null for a task one session builds. */
  swarm: swarmSchema.nullable().default(null),
  /** The part of a swarm the task builds, under its lead; null for any other task. */
  part: partSchema.nullable().default(null),
  /** How the task's project lands, read from the projects setting each time the task is read; null when it names none. */
  landing: landingSchema.nullable().default(null),
  /** Whether the task's project is a work folder, read from the projects setting each time the task is read; null when the setting could not be read. */
  work: z.boolean().nullable().default(null),
  /** The ceremony the task gets; null for a task sized before tiers. */
  tier: tierSchema.nullable().default(null),
  /** The plugin's landing on main, once the user accepted what was built. */
  land: landSchema.nullable().default(null),
  /** Set while a landed task is open again for a change; its next Built report clears it, and that report lands anew. */
  reopened: reopenedSchema.nullable().default(null),
  /** What the chief told the session, oldest first. */
  messages: z.array(messageSchema).default([]),
  /** The Slack threads the plugin brought to the task, oldest first. */
  slack: z.array(slackNoteSchema).default([]),
  /** Set while the task is held: only the user's word resumes it, and the plugin sends it on no more. */
  hold: holdSchema.nullable().default(null),
  /** Set while bb's setup of the task's workspace has failed: the plugin sends it nothing until the setup clears. */
  setupFailed: setupFailedSchema.nullable().default(null),
  /** Set once the chief was told that work left in a worktree keeps the finished task open: it is told once. */
  leftTold: z.boolean().default(false),
  /** Set once a mechanic task's session reported it done: the task then closes by itself. */
  finished: finishedSchema.nullable().default(null),
  /** When the user ended the task with visor's own press, in ms: finished work that never landed then asks nothing more. Null for a thread closed in bb. */
  ended: z.number().nullable().default(null),
  /** The last Built report's check: the report is recorded once the check passes, even after a reload of the plugin. */
  checking: checkingSchema.nullable().default(null),
  /** When a step first left todo, in ms; null before. It never goes back, so the Build sheet, once shown, stays. */
  buildStarted: z.number().nullable().default(null),
  /** Each phase the task entered, oldest first, with when: written by the store as the task changes. */
  phases: z.array(phaseSchema).default([]),
  /** Each stage of the task's landing on main it entered, with when, oldest first: its wait for the session to rest, then its try's job. */
  landTrail: z.array(landEntrySchema).default([]),
});
export type Task = z.infer<typeof taskSchema>;

/** A done-when answer written when a line named its picture as file: the picture becomes its seen evidence. */
function evidenceOfFile(answer: unknown): unknown {
  if (!answer || typeof answer !== "object") return answer;
  const { file, ...rest } = answer as { file?: unknown; evidence?: unknown };
  if (typeof file !== "string" || rest.evidence !== undefined) return rest;
  return { ...rest, evidence: [{ kind: "seen", file }] };
}

/**
 * How a task is read back from the store. Each part stands alone: a part
 * written in an older shape is dropped, and the rest of the task is kept.
 */
export const storedTaskSchema = z.object({
  // The store still holds tasks under "quick", the mechanic kind's older name.
  kind: z.preprocess((value) => (value === "quick" ? "mechanic" : value), taskKindSchema).catch("change"),
  keys: z.array(z.string()).catch([]),
  tickets: z.array(ticketSchema).catch([]),
  qaPosted: z.boolean().catch(false),
  mergeHandled: z.boolean().catch(false),
  cardText: cardTextSchema.nullable().catch(null),
  cardSteps: cardStepsSchema.nullable().catch(null),
  intent: z.string().nullable().catch(null),
  asked: askedSchema.nullable().catch(null),
  interview: interviewSchema.nullable().catch(null),
  brief: briefSchema.nullable().catch(null),
  grounding: groundingSchema.nullable().catch(null),
  steps: z.array(stepSchema).catch([]),
  waits: z.array(waitSchema).catch([]),
  reads: readsSchema.nullable().catch(null),
  rest: restSchema.nullable().catch(null),
  decisions: z.array(decisionSchema).catch([]),
  plan: planArtifactSchema.nullable().catch(null),
  // A report a review thread held when reviews moved into the builder's session waits on the user,
  // and a done-when line's picture, once its file, is its seen evidence.
  built: z
    .preprocess((value) => {
      if (!value || typeof value !== "object") return value;
      const held = value as { status?: unknown; body?: { doneWhen?: unknown } };
      const body = held.body && Array.isArray(held.body.doneWhen) ? { ...held.body, doneWhen: held.body.doneWhen.map(evidenceOfFile) } : held.body;
      return { ...held, status: held.status === "reviewing" ? "waiting" : held.status, body };
    }, builtArtifactSchema.nullable())
    .catch(null),
  answer: answerArtifactSchema.nullable().catch(null),
  replaced: replacedSchema.nullable().catch(null),
  pulls: pullsArtifactSchema.nullable().catch(null),
  replies: repliesArtifactSchema.nullable().catch(null),
  pictures: pictureSizesSchema.catch({}),
  outgoing: outgoingArtifactSchema.nullable().catch(null),
  messageTexts: z.array(z.string()).catch([]),
  opened: z.array(pullSchema).catch([]),
  repos: z.array(repoSchema).catch([]),
  carry: z.array(z.string()).catch([]),
  resets: z.number().int().min(0).catch(0),
  lastWords: z.array(z.string()).catch([]),
  swarm: swarmSchema.nullable().catch(({ value }) => (value == null ? null : UNREAD_SWARM)),
  part: partSchema.nullable().catch(({ value }) => (value == null ? null : UNREAD_PART)),
  landing: landingSchema.nullable().catch(null),
  work: z.boolean().nullable().catch(null),
  tier: tierSchema.nullable().catch(null),
  land: landSchema.nullable().catch(null),
  reopened: reopenedSchema.nullable().catch(null),
  messages: z.array(messageSchema).catch([]),
  slack: z.array(slackNoteSchema).catch([]),
  hold: holdSchema.nullable().catch(null),
  setupFailed: setupFailedSchema.nullable().catch(null),
  leftTold: z.boolean().catch(false),
  finished: finishedSchema.nullable().catch(null),
  ended: z.number().nullable().catch(null),
  checking: checkingSchema.nullable().catch(null),
  buildStarted: z.number().nullable().catch(null),
  settling: z.number().nullable().catch(null),
  phases: z.array(phaseSchema).catch([]),
  landTrail: z.array(landEntrySchema).catch([]),
});
export type ArtifactKind = "plan" | "built" | "answer" | "pulls" | "replies" | "outgoing";
