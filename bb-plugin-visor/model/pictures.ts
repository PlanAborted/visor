import { z } from "zod";

/** A recording plays in place; anything else draws as a picture. */
export const RECORDING = /\.(mp4|mov|webm)$/i;

/** The size of a picture or a recording, in its own pixels. */
const pictureSizeSchema = z.object({ width: z.number().positive(), height: z.number().positive() });
export type PictureSize = z.infer<typeof pictureSizeSchema>;
export const pictureSizesSchema = z.record(z.string(), pictureSizeSchema);
