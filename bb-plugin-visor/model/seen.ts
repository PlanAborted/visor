// The asks the user looked at, on any device: each by its name (read/page.ts, PageAsk.key), with when, in epoch ms.
import { z } from "zod";

export const seenSchema = z.record(z.string(), z.number().int());
export type Seen = z.infer<typeof seenSchema>;
