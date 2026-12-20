// What the task page draws for a claim: a done-when line's or a step's plain line, its one strongest proof, and the
// raw detail a press away. One reading serves every record: a line stored before the plain check, which holds log
// prose, reads as raw detail, and its plain line as missing.
import type { Built, Evidence, Step } from "../model/index.js";
import { isPlain } from "./plain.js";

type Answer = Built["doneWhen"][number];
type Medium = Built["media"][number];

/** A claim's one strongest proof: a picture it cites, else what a run printed. A test alone is no proof. */
export type Strongest = { kind: "picture"; medium: Medium } | { kind: "printed"; command: string; output: string };

/** A done-when line as the page draws it. */
export interface Claim {
  line: number;
  met: boolean;
  /** What was shown, in a plain line; null when the record holds none. */
  shown: string | null;
  strongest: Strongest | null;
  /** Why it could not run on the laptop, each: what was not verified. */
  cannot: string[];
  /** The tests that stand beside it: they back the claim and never prove it alone. */
  tests: Extract<Evidence, { kind: "test" }>[];
  /** The line as an old record stored it, log prose and all; null when it reads as a plain line. */
  raw: string | null;
}

export function claimOf(answer: Answer, media: readonly Medium[]): Claim {
  const seen = answer.evidence.flatMap((each) => (each.kind === "seen" ? media.filter((item) => item.file === each.file) : []))[0];
  const run = answer.evidence.find((each) => each.kind === "run");
  const plain = isPlain(answer.proof);
  return {
    line: answer.line,
    met: answer.met,
    shown: plain ? answer.proof : null,
    strongest: seen ? { kind: "picture", medium: seen } : run ? { kind: "printed", command: run.command, output: run.output } : null,
    cannot: answer.evidence.flatMap((each) => (each.kind === "cannot" ? [each.why] : [])),
    tests: answer.evidence.filter((each) => each.kind === "test"),
    raw: plain ? null : answer.proof,
  };
}

/** A done step as the page draws it: what it did in a plain line, and the raw detail behind it. */
export interface StepProof {
  /** null when the record holds no plain line. */
  did: string | null;
  detail: string | null;
}

/** `cites` is true in an answer task, whose step proof is the source it read (a path, a link): it stays what the step did. */
export function stepProofOf(step: Pick<Step, "owner" | "proof" | "detail">, cites = false): StepProof {
  if (!step.proof) return { did: null, detail: step.detail };
  // A step of the user's is done on their own words, which the plugin keeps whole: they are what it did.
  if (cites || step.owner === "you" || isPlain(step.proof)) return { did: step.proof, detail: step.detail };
  return { did: null, detail: [step.proof, step.detail].filter(Boolean).join("\n") };
}
