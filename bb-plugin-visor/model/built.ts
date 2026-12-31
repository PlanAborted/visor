import { z } from "zod";
import { frame } from "./artifact.js";
import { line, repoName } from "./line.js";
import { MAX_REAL_SYSTEMS } from "./plan.js";
import { actorSchema, approverSchema } from "./records.js";
import { rulesSchema } from "./rules.js";
import { erSchema, flowSchema, outlineSchema, statesSchema, structureSchema } from "./structure.js";

/** The agents, in ~/.claude/agents, that review a diff in the builder's session. */
export const reviewAgentSchema = z.enum(["verification-skeptic", "correctness-critic", "security-reviewer"]);
/** The most reviews a report lists: each agent once, and the last pass on the finished code. */
const MAX_REVIEWS = reviewAgentSchema.options.length + 1;
export type ReviewAgent = z.infer<typeof reviewAgentSchema>;

/**
 * The most internal choices a report lists: a report carries about 4, and 6 leaves room.
 */
const MAX_INTERNALS = 6;
/** The most approach lines a report gives: the page reads how the work did it at a glance, beside the diff. */
export const MAX_APPROACH = 3;

const mediaFile = z
  .string()
  .trim()
  .regex(/^[\w][\w./ -]*\.(png|jpe?g|gif|webp|mp4|mov|webm)$/i, "A picture or a recording, by its path inside the thread's storage folder.")
  .refine((file) => !file.split("/").includes(".."), "A path inside the storage folder, with no '..'.");

/** A document in the thread's storage folder, by its path inside it. */
export const storageMarkdown = z
  .string()
  .trim()
  .regex(/^[\w][\w./ -]*\.md$/i, "A Markdown file, by its path inside the thread's storage folder.")
  .refine((file) => !file.split("/").includes(".."), "A path inside the storage folder, with no '..'.");

/** The most rows a result holds: with more, the page no longer opens on what came out at a glance. */
export const MAX_RESULT = 6;
/** One thing that came out of the work: what it is, what it is now, and what it was before; was is null when nothing stood there. */
export const resultSchema = z.object({ what: line, now: line, was: line.nullable().default(null) });
export type Result = z.infer<typeof resultSchema>;

export const mediaSchema = z
  .object({
    file: mediaFile,
    caption: line,
    /** The same view before the work, captured on the base branch: the pane draws the two as a pair. */
    before: mediaFile.nullable().default(null),
    /** The view did not exist before the work, so it has no before picture. */
    new: z.boolean().default(false),
    /** Captured on the running app with a real record, never seeds or sample data. */
    real: z.boolean().default(false),
  })
  .refine((item) => !(item.new && item.before), "A new view has no before picture: give before, or mark it new, not both.");

export const MAX_MEDIA = 8;

export const mediaFiles = (media: readonly z.infer<typeof mediaSchema>[]): string[] => media.flatMap((each) => (each.before ? [each.file, each.before] : [each.file]));

/**
 * What shows a done-when line holds, by the kind of check behind it. Every
 * check a task can hold either prints (a script, a job, a request to a server,
 * a read of what the work wrote), shows on a screen, or cannot run on the
 * laptop. A test is kept apart: it shows the code agrees with its specs, never
 * that the thing itself works, so it proves no line alone (provenRefusal).
 */
export const evidenceSchema = z.discriminatedUnion("kind", [
  /** The real thing ran on the laptop: the command and what it printed. */
  z.object({ kind: z.literal("run"), command: z.string().trim().min(1), output: z.string().trim().min(1) }),
  /** It was seen working: a picture or recording named in media. */
  z.object({ kind: z.literal("seen"), file: mediaFile }),
  z.object({ kind: z.literal("test"), command: z.string().trim().min(1), output: z.string().trim().min(1) }),
  z.object({ kind: z.literal("cannot"), why: line }),
]);
export type Evidence = z.infer<typeof evidenceSchema>;

/** A project's rule for the squash title a Built report gives (read/title.ts): the types it takes, and its longest length, the card key counted. */
export const landTitleRuleSchema = z
  .object({
    types: z.array(z.string().regex(/^[a-z]+$/, "A type reads like feat.")).min(1),
    maxLength: z.number().int().min(1),
  })
  .strict();
export type LandTitleRule = z.infer<typeof landTitleRuleSchema>;

/** The most lines a session gives in each list of what is left: past three, the change is not the one asked for. */
export const MAX_LEFT = 3;

/** Files of the change that do one thing, which the page of the change opens together. */
export const chapterSchema = z.object({
  title: line,
  /** What these files do, in one sentence. */
  why: line,
  /** Files, or folders that hold them, from the repo's root; a linked repo's start with its name. */
  files: z.array(z.string().trim().min(1)).min(1),
});
export type Chapter = z.infer<typeof chapterSchema>;

export const builtSchema = z.object({
  /** What was found or built, in one sentence: the title of the page of finished work. */
  outcome: line,
  /** What came out of the work, the first thing its page draws; empty on a report stored before it was kept. */
  result: z.array(resultSchema).max(MAX_RESULT).default([]),
  /** The document that is the work's result, drawn whole in a fold; null when the work left none. */
  document: storageMarkdown.nullable().default(null),
  /** What the work is, as the words that complete "Accept ...?" and "Merge ... into main?", such as "the double booking fix"; null on a report that gives none. */
  names: line.nullable().default(null),
  /** What changed, in the session's words: no pane draws it, as the diagrams and the diff say it. A stored report may hold it. */
  changes: z
    .array(z.object({ text: line, repo: repoName.nullable().default(null) }))
    .max(5)
    .default([]),
  /** A stored report's How it flows, as Mermaid source: a new report gives flow, and its tool takes no diagram. */
  diagram: z.string().nullable().default(null),
  /** How it flows: the messages between the parts its C4 diagrams and outline name, as built. */
  flow: flowSchema.nullable().default(null),
  /** The plan's rule as built, every planned case kept: each case serves a done-when line. */
  rules: rulesSchema.nullable().default(null),
  /** The plan's state diagrams as built, each checked against this report's ER diagram. */
  states: statesSchema,
  structure: structureSchema,
  outline: outlineSchema.nullable().default(null),
  /** The ER diagram of the stored data as built, when the plan changed data. */
  er: erSchema.nullable().default(null),
  /** Each done-when line of the agreed intent, by number, with whether it is met and the proof. */
  doneWhen: z
    .array(
      z.object({
        line: z.number().int().min(1).max(4),
        met: z.boolean(),
        /** What was shown, in one plain line with no log in it (read/plain.ts); or why it is not met. An old record's line may hold log prose: the page reads it as raw detail. */
        proof: line,
        /** What it rests on: a met line holds a run, a picture or why it cannot run locally. */
        evidence: z.array(evidenceSchema).max(4).default([]),
      }),
    )
    .max(4)
    .default([]),
  /**
   * Where the work departs from the plan or the ticket in a way that matters: it changes what someone sees or does,
   * adds or drops scope against the agreed intent, or breaks a written rule. The user reads them; the chief judges them
   * under Automatic.
   */
  drifts: z.array(z.object({ text: line, why: line })).max(4).default([]),
  /** The choices the work made that the plan did not fix and that are no drift: read folded, never decided. */
  internals: z.array(z.object({ text: line, why: line })).max(MAX_INTERNALS).default([]),
  /** How the work did it, in 1 to 3 plain lines: the approach the user reads beside the diff. Empty on a report stored before it was kept. */
  approach: z.array(line).max(MAX_APPROACH).default([]),
  /** The change in chapters, the one to read first at the top; empty on a small change, in a swarm, and on a report stored before they were kept. */
  chapters: z.array(chapterSchema).default([]),
  /** What the user does to see it work; empty when nothing can be run or seen, and the diff shows the change. */
  tryIt: z.array(line).max(6).default([]),
  /** Whether the change shows on a screen. A change that does needs a picture of it. */
  visible: z.boolean(),
  /** What the session ran beyond the project's check, in its own account: kept in the record, never drawn as proof. */
  checks: z
    .array(
      z.object({
        command: z.string().trim().min(1),
        passed: z.boolean(),
        saw: line,
      }),
    )
    .max(6)
    .default([]),
  media: z.array(mediaSchema).max(MAX_MEDIA).default([]),
  /**
   * The real-system changes the plan left with no step (read/plan.ts realLeftOf), which the plugin writes: the session
   * gives none. A report stored before it kept unverified and followUps apart may hold the session's own lines too.
   */
  notDone: z.array(line).max(MAX_LEFT + MAX_REAL_SYSTEMS).default([]),
  /** What the session did not see work beyond the done-when lines: a judge reads it before Accept. */
  unverified: z.array(line).max(MAX_LEFT).default([]),
  /** Work for later that the agreed intent does not ask for: a known limit, a follow-up. Read, never decided. */
  followUps: z.array(line).max(MAX_LEFT).default([]),
  /** The title of the one commit main gets from the task's own repo (read/title.ts); null when nothing of it lands on main. */
  landTitle: z.string().trim().min(1).nullable().default(null),
  /** The same title for each linked repo the plugin makes one commit of, by the repo's name. */
  landTitles: z.array(z.object({ repo: repoName, title: z.string().trim().min(1) })).default([]),
  /**
   * The review agents the builder ran on its diff, and what each concluded. finished marks the last pass: a new
   * agent that read the code after every fix was committed.
   */
  reviewedBy: z.array(z.object({ agent: reviewAgentSchema, verdict: line, finished: z.boolean().default(false) })).max(MAX_REVIEWS).default([]),
});
export type Built = z.infer<typeof builtSchema>;

/** How much of a check's output the host keeps: the end of it, this many characters. */
export const CHECK_OUTPUT_KEPT = 4000;

/** The check commands that run nothing: the project names none on purpose, or crunch mode skips it. */
export const NoCheck = { none: "none", crunch: "crunch" } as const;
export const runsNoCheck = (command: string) => command === NoCheck.none || command === NoCheck.crunch;
export const noCheckSaid = (command: string) => (command === NoCheck.crunch ? "Crunch mode: no check ran" : "The project names no check");

/** A commit as people read it: the 7 characters of git's own short form. */
const SHORT_COMMIT = 7;
export const shortCommit = (commit: string) => commit.slice(0, SHORT_COMMIT);

/** A project's check, as the plugin ran it on the reported commit: never the session's account. */
export const ranSchema = z.object({
  repo: repoName,
  /** The command the project names, "none" when it names none on purpose, or "crunch" when crunch mode skipped it. */
  command: z.string(),
  commit: z.string(),
  exit: z.number().int().nullable(),
  /** The end of what it printed. */
  output: z.string(),
  at: z.number(),
});
export type Ran = z.infer<typeof ranSchema>;

/** One repo a landing put on its main: the head it landed, and the commit its main held before, null when the host could not read it. */
export const landedCommitSchema = z.object({ repo: z.string(), commit: z.string(), base: z.string().nullable().default(null) });
export type LandedCommit = z.infer<typeof landedCommitSchema>;

/**
 * The stages of a landing on main, in their order: the plugin's wait for the session to rest, then the host's job,
 * which waits for its turn on the repo, rebases and checks each repo, runs a project's land command, and
 * fast-forwards each main checkout.
 */
export const LandStage = { rest: "rest", turn: "turn", rebase: "rebase", check: "check", land: "land", fastForward: "fast-forward" } as const;
/**
 * The lines a project's land command prints to name its own stages: one that declares its list, once at its start,
 * and one as each stage starts. The plugin follows them in place of the one land stage, as `land:` and the name.
 */
export const LandMark = { stages: "bb-land-stages:", stage: "bb-land-stage:", prefix: "land:", separator: "|" } as const;
/** How many of the last lines a landing stage's command printed its entry keeps. */
export const LAND_LINES_KEPT = 20;
/** How many of the last lines the running landing stage's command printed the Land view shows, read at each wait. */
export const LAND_LINES_LIVE = 10;
/**
 * One stage a landing entered, with when, and once it ends what it did: the command it ran, what came of it, and the
 * last lines that command printed. A stop's cause is the landing's detail, not its stage's result.
 */
export const landEntrySchema = z.object({
  stage: z.string(),
  at: z.number(),
  command: z.string().optional(),
  result: z.string().optional(),
  lines: z.array(z.string()).max(LAND_LINES_KEPT).optional(),
});
export type LandEntry = z.infer<typeof landEntrySchema>;
/**
 * Where a landing job stands: the stages it plans, each one it entered, oldest first, the job it waits behind while
 * queued, and the last line and last lines its running check or land command printed.
 */
export const landProgressSchema = z.object({
  stages: z.array(z.string()),
  trail: z.array(landEntrySchema),
  ahead: z.string().optional(),
  line: z.string().optional(),
  lines: z.array(z.string()).max(LAND_LINES_LIVE).optional(),
});
export type LandProgress = z.infer<typeof landProgressSchema>;
/** The job's progress, on each answer of the host that holds the job. */
const progress = { progress: landProgressSchema.optional() };

/** What a landing did: every repo landed, or why none did. */
export const landResultSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("landed"), commits: z.array(landedCommitSchema), ...progress }),
  z.object({
    state: z.literal("stopped"),
    ...progress,
    repo: z.string(),
    why: z.string(),
    output: z.string(),
    /** Who can fix it: the session in its worktree, or the user, whose main checkout or setting it is. */
    whose: z.enum(["session", "user"]).default("session"),
    /** The file that holds all the failed command printed, where output keeps only its end; null when no command ran. */
    log: z.string().optional(),
    /** The command's timeout ended it after a sleep of the machine, which the timeout counts: the landing runs again after a full wake. */
    slept: z.boolean().optional(),
  }),
]);
export type LandResult = z.infer<typeof landResultSchema>;

/** A landing job's end, or where it stands: queued behind another job on its repo, running, or lost with no job and nothing on main. */
export const landWaitSchema = z.discriminatedUnion("state", [
  ...landResultSchema.options,
  z.object({ state: z.literal("queued"), ...progress }),
  /** budgetMs: how long its commands may run, when a batch, or a check run again on a moved base, makes it longer than its repos' timeouts. */
  z.object({ state: z.literal("running"), budgetMs: z.number().optional(), ...progress }),
  z.object({ state: z.literal("lost"), ...progress }),
]);
export type LandWait = z.infer<typeof landWaitSchema>;

/** The detail of a landing a hold stopped, before the hold's reason. */
export const HELD_DETAIL = "held";

/** How many times the plugin tries a landing before it stops and waits on the user. */
export const LAND_TRIES = 3;

export const landSchema = z.object({
  /** landing: the plugin runs it. blocked: the session fixes what stopped it, or a press on a stop asked for another run, and it runs when the session rests with no command of its own running. stopped: it failed three times, and waits on the user. landed: main holds it. */
  state: z.enum(["landing", "blocked", "stopped", "landed"]),
  tries: z.number().int().min(0),
  detail: z.string().nullable(),
  commits: z.array(landedCommitSchema).default([]),
  /** Who asked for this run after a stop, or null for the run an Accept started: a stop on the chief's run is the user's. */
  ranBy: actorSchema.nullable().default(null),
  /** Whose the last stop is to fix, as the host read it: the session's (its work), or the user's (their main checkout, a setting). Null when it never stopped, or on a stop stored before this was kept. */
  whose: z.enum(["session", "user"]).nullable().default(null),
  /** The stages the host's job of this try plans, from its turn on; empty until the host answered. */
  stages: z.array(z.string()).default([]),
  /** The task whose landing holds the repo while this one waits its turn: its thread and its title; null when none does. */
  ahead: z.object({ threadId: z.string(), title: z.string() }).nullable().default(null),
  /** The last line the running stage's command printed, read at the plugin's last wait on the job; null while none runs. */
  line: z.string().nullable().default(null),
  /** Its last lines, the last one being line, read at the same wait; empty while none runs. */
  lines: z.array(z.string()).max(LAND_LINES_LIVE).default([]),
  at: z.number(),
});
export type Land = z.infer<typeof landSchema>;

export const builtArtifactSchema = z.object({
  kind: z.literal("built"),
  ...frame,
  /** Who let it proceed: the user's press, the chief under their Automatic switch, a part's lead, or the plugin, when nothing in it was the user's. */
  by: approverSchema.default("user"),
  body: builtSchema,
  /** The checks the plugin ran before the report reached anyone. */
  ran: z.array(ranSchema).default([]),
  /** The repos whose branch holds commits ahead of its base, as the plugin read them with the report: only these get a pull request. Null when the plugin did not read them. */
  ahead: z.array(repoName).nullable().default(null),
  /** The titles of the steps marked afterLanding when the report was made: they run once the task landed, and the plugin sends the session on to them then. */
  after: z.array(z.string()).default([]),
  /** The report the user last decided, with what they said: this one is read against it. Null on a first report. */
  before: z.object({ version: z.number().int(), note: z.string().nullable(), body: builtSchema, ran: z.array(ranSchema) }).nullable().default(null),
});
export type BuiltArtifact = z.infer<typeof builtArtifactSchema>;
