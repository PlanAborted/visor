// What works on a thread right now, as the host folds it from the thread's events (read/now.ts) and the task page
// draws it on a stage's sheet: Claude's last line, its latest thought, what its turn runs, its background work, its lines
// before. A sheet that waits, is paused or put off, or leads a swarm draws
// what runs too, but only while background work is part of it.
import { z } from "zod";

export const RunningWhat = { command: "command", helper: "helper", tool: "tool", thinking: "thinking", writing: "writing", other: "other" } as const;
export type RunningWhat = (typeof RunningWhat)[keyof typeof RunningWhat];

/** The turn runs, or Claude rests while its background work runs. */
export const TurnState = { running: "running", resting: "resting" } as const;
export type TurnState = (typeof TurnState)[keyof typeof TurnState];

/** One thing that runs: bb's id of it, whether it outlives the turn (`background`), what it is, bb's words or its session's description for it, its command when it is one, and since when (epoch ms). */
export const runningSchema = z.object({
  id: z.string(),
  background: z.boolean(),
  what: z.enum([RunningWhat.command, RunningWhat.helper, RunningWhat.tool, RunningWhat.thinking, RunningWhat.writing, RunningWhat.other]),
  label: z.string(),
  code: z.string().nullable(),
  since: z.number(),
});
export type Running = z.infer<typeof runningSchema>;

/**
 * One line Claude said in its chat, at its time (epoch ms): its message as short plain sentences (spokenOf, spoken.ts), and
 * the message's seq in the thread where it holds more than the line and bb can still open it, for the press that opens it.
 */
export const saidLineSchema = z.object({ text: z.string(), at: z.number(), messageSeq: z.number().nullable() });
export type SaidLine = z.infer<typeof saidLineSchema>;

/** What Claude thinks about, as the end of its latest thought says it (thoughtOf, spoken.ts), and when that thought ended (epoch ms). */
export const thoughtSchema = z.object({ text: z.string(), at: z.number() });
export type Thought = z.infer<typeof thoughtSchema>;

export const nowSchema = z.object({
  turn: z.enum([TurnState.running, TurnState.resting]),
  /** bb's id of the turn that runs: null at rest. */
  turnId: z.string().nullable(),
  /** Since when the turn runs, or Claude rests (epoch ms): null when that began before the events read. */
  since: z.number().nullable(),
  said: saidLineSchema.nullable(),
  doing: runningSchema.nullable(),
  /** The latest thought of the turn that runs, and no other: null at rest, and until the turn's first thought ends. */
  thought: thoughtSchema.nullable(),
  /** What runs beside the turn's own line: the helper agents it waits on, its background work, then the commands it started before that line. */
  jobs: z.array(runningSchema),
  /** Claude's lines before the last one, newest first. */
  earlier: z.array(saidLineSchema),
});
export type Now = z.infer<typeof nowSchema>;
