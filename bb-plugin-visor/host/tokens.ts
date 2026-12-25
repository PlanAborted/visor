// What each reply of Claude used, read from the transcripts Claude Code writes on this machine: one file per session
// under projects/<folder>/, and one per subagent under projects/<folder>/<session>/. A look reads only what each file
// gained, and only the token counts leave here, never a word of a session.
import type { Dirent } from "node:fs";
import { open, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, relative, sep } from "node:path";
import { z } from "zod";
import type { HostHandlers, TokenReply } from "../model/index.js";

const MEGABYTE = 1_048_576;
const CALL_MEGABYTES = 32;
/** About the most one call reads, and at most twice it: transcripts read at 380 to 680 MB a second (2026-12-25), so a call holds the host well under a second. */
const CALL_BYTES = CALL_MEGABYTES * MEGABYTE;
const NEWLINE = 10;
const TRANSCRIPT = ".jsonl";
/** The model Claude Code names on a line it wrote itself, which used nothing. */
const NO_MODEL = "<synthetic>";

const transcripts = () => join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "projects");

const count = z.number().nullish().transform((tokens) => tokens ?? 0);
const lineSchema = z.object({
  type: z.literal("assistant"),
  timestamp: z.string(),
  message: z.object({
    id: z.string(),
    model: z.string(),
    usage: z.object({
      input_tokens: count,
      cache_creation_input_tokens: count,
      cache_creation: z.object({ ephemeral_5m_input_tokens: count, ephemeral_1h_input_tokens: count }).nullish(),
      cache_read_input_tokens: count,
      output_tokens: count,
    }),
  }),
});

/** A line's JSON; one that is none stops the look, so no count is short in silence, and the log names its file. */
function parsed(line: string, path: string): unknown {
  try {
    return JSON.parse(line);
  } catch (cause) {
    throw new Error(`a line of ${path} is not JSON`, { cause });
  }
}

/** The reply a transcript's line gives, or null for a line that gives none. */
function replyOf(line: string, session: string, path: string): TokenReply | null {
  if (!line.includes('"assistant"')) return null;
  const read = lineSchema.safeParse(parsed(line, path));
  if (!read.success || read.data.message.model === NO_MODEL) return null;
  const { timestamp, message } = read.data;
  const { usage } = message;
  return {
    id: message.id,
    session,
    at: Date.parse(timestamp),
    model: message.model,
    input: usage.input_tokens,
    // A transcript with no split wrote for 5 minutes, the API's own default.
    write5m: usage.cache_creation ? usage.cache_creation.ephemeral_5m_input_tokens : usage.cache_creation_input_tokens,
    write1h: usage.cache_creation?.ephemeral_1h_input_tokens ?? 0,
    cachedRead: usage.cache_read_input_tokens,
    output: usage.output_tokens,
  };
}

/** The whole lines a file holds from a place, up to about `most` bytes, the place after the last of them, and whether the file holds more past what was read. */
async function linesFrom(path: string, from: number, size: number, most: number): Promise<{ lines: string[]; to: number; cut: boolean }> {
  const file = await open(path, "r");
  try {
    for (let length = Math.min(size - from, most); ; length = Math.min(size - from, length + most)) {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, from);
      const end = buffer.subarray(0, bytesRead).lastIndexOf(NEWLINE) + 1;
      // A line still being written has no end yet, and one longer than the part read needs a longer part.
      if (end === 0 && from + length < size) continue;
      return { lines: buffer.toString("utf8", 0, end).split("\n").filter((line) => line !== ""), to: from + end, cut: from + length < size };
    }
  } finally {
    await file.close();
  }
}

/** Every transcript with its size, the oldest file first: a copied session's replies then count for the one they came from. */
async function transcriptsHeld(root: string): Promise<{ path: string; size: number }[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch((cause: NodeJS.ErrnoException): Dirent[] => {
    // Claude Code has not run on this machine yet.
    if (cause.code === "ENOENT") return [];
    throw cause;
  });
  const paths = entries.filter((entry) => entry.isFile() && entry.name.endsWith(TRANSCRIPT)).map((entry) => join(entry.parentPath, entry.name));
  const held = await Promise.all(paths.map(async (path) => ({ path, stats: await stat(path).catch(() => null) })));
  // A file gone since the folder was listed gives no more.
  return held.flatMap(({ path, stats }) => (stats ? [{ path, size: stats.size, born: stats.birthtimeMs }] : [])).sort((a, b) => a.born - b.born);
}

export const tokenHandlers: Pick<HostHandlers, "repliesSince"> = {
  repliesSince: async ({ files }) => {
    const root = transcripts();
    const replies = new Map<string, TokenReply>();
    const read: Record<string, number> = {};
    let left = CALL_BYTES;
    for (const { path, size } of await transcriptsHeld(root)) {
      const known = files[path] ?? 0;
      const from = known > size ? 0 : known;
      if (from === size) continue;
      const session = relative(root, path).split(sep)[1]!.replace(TRANSCRIPT, "");
      const { lines, to, cut } = await linesFrom(path, from, size, CALL_BYTES);
      left -= to - from;
      if (to !== known) read[path] = to;
      for (const line of lines) {
        const reply = replyOf(line, session, path);
        // One reply stands on several lines, and the last ones can count more output.
        if (reply && reply.output >= (replies.get(reply.id)?.output ?? 0)) replies.set(reply.id, { ...reply, session: replies.get(reply.id)?.session ?? session });
      }
      if (cut || left <= 0) return { replies: [...replies.values()], files: read, more: true };
    }
    return { replies: [...replies.values()], files: read, more: false };
  },
};
