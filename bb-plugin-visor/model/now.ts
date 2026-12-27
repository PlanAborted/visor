// What works on a thread right now, as the host folds it from the thread's events (read/now.ts) and the task page
// draws it in the view of a row at work: Claude's last line, what its turn runs, its background work, its lines before.
import { z } from "zod";

/** What one running thing is, in plain words. */
export const RunningWhat = { command: "command", helper: "helper", tool: "tool", thinking: "thinking", writing: "writing", other: "other" } as const;
export type RunningWhat = (typeof RunningWhat)[keyof typeof RunningWhat];

/** The turn runs, or Claude rests while its background work runs. */
export const TurnState = { running: "running", resting: "resting" } as const;
export type TurnState = (typeof TurnState)[keyof typeof TurnState];

/** One thing that runs: what it is, bb's words or its session's description for it, its command when it is one, and since when (epoch ms). */
export const runningSchema = z.object({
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

export const nowSchema = z.object({
  turn: z.enum([TurnState.running, TurnState.resting]),
  said: saidLineSchema.nullable(),
  doing: runningSchema.nullable(),
  /** What runs beside the turn's own line: the helper agents it waits on, then its background work. */
  jobs: z.array(runningSchema),
  /** Claude's lines before the last one, newest first. */
  earlier: z.array(saidLineSchema),
});
export type Now = z.infer<typeof nowSchema>;
