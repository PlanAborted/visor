import { z } from "zod";

// ── Artifacts: one frame, a body per kind ────────────────────────────────

/** withdrawn: a step back to an earlier phase took it back (read/withdraw.ts), its why in note. */
export const artifactStatusSchema = z.enum(["waiting", "approved", "sent-back", "withdrawn"]);
export const frame = {
  version: z.number().int().min(1),
  status: artifactStatusSchema,
  /** What the user asked to change, or added to the approval; on a withdrawn one, why it was withdrawn. */
  note: z.string().nullable().default(null),
};
