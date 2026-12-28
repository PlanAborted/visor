import { z } from "zod";
import { httpUrl } from "./brief.js";
import { line } from "./line.js";

/** One way to do the whole work: what it builds and where, and what that costs. */
export const shapeSchema = z.object({ shape: line, cost: line });

/** A standard tool the work could use, as its own docs describe it. */
export const comparedToolSchema = z.object({
  tool: line,
  doc: httpUrl,
  /** Taken, or why ours wins. */
  verdict: line,
});

/** A choice needs another shape beside the chosen one. */
const MIN_SHAPES = 2;
/** The most shapes a design compares: past three, two of them are one shape at another size. */
const MAX_SHAPES = 3;

/** How a large or repeated work was shaped before it was planned. */
export const designSchema = z.object({
  /** The shapes that were compared, the chosen one first. */
  shapes: z.array(shapeSchema).min(MIN_SHAPES).max(MAX_SHAPES),
  why: line,
  tools: z.array(comparedToolSchema).default([]),
  /** What is tested once on shared code, what is tested end to end, and the time a run takes. */
  proof: line,
});
export type Design = z.infer<typeof designSchema>;
