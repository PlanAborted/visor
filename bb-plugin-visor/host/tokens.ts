// What sessions of Claude Code used, from the transcripts it writes on this machine: one file per session under
// projects/<folder>/, and its subagents' under projects/<folder>/<session>/. Only a count leaves here, never a word of a session.
import { access, readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type { HostHandlers } from "../model/index.js";

const TRANSCRIPT = ".jsonl";
/** The model Claude Code names on a line it wrote itself, which used nothing. */
const NO_MODEL = "<synthetic>";

const transcripts = () => join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "projects");

const count = z.number().nullish().transform((tokens) => tokens ?? 0);
const kindSchema = z.object({ type: z.string().nullish(), message: z.object({ model: z.string().nullish() }).nullish() });
const replySchema = z.object({
  message: z.object({
    id: z.string(),
    usage: z.object({ input_tokens: count, cache_creation_input_tokens: count, cache_read_input_tokens: count, output_tokens: count }),
  }),
});

/** The reply a line gives, null for a line that gives none. A line that cannot be read stops the count, so no count is short in silence, and the log names its file. */
function replyOf(line: string, path: string) {
  if (!line.includes('"assistant"')) return null;
  try {
    const read: unknown = JSON.parse(line);
    const { type, message } = kindSchema.parse(read);
    return type !== "assistant" || message?.model === NO_MODEL ? null : replySchema.parse(read).message;
  } catch (cause) {
    throw new Error(`a line of ${path} cannot be read`, { cause });
  }
}

/** A folder's entries, none for a folder that is not there. */
async function entriesOf(folder: string, recursive = false) {
  return readdir(folder, { recursive, withFileTypes: true }).catch((cause: NodeJS.ErrnoException) => {
    if (cause.code === "ENOENT") return [];
    throw cause;
  });
}

const isThere = (path: string) => access(path).then(() => true, () => false);

/** Every transcript of a session, its subagents' included; none when Claude Code keeps none of it. */
async function transcriptsOf(session: string, folders: readonly string[]): Promise<string[]> {
  const found: string[] = [];
  for (const folder of folders) {
    const own = join(folder, `${session}${TRANSCRIPT}`);
    if (!(await isThere(own))) continue;
    const beside = await entriesOf(join(folder, session), true);
    found.push(own, ...beside.filter((entry) => entry.isFile() && entry.name.endsWith(TRANSCRIPT)).map((entry) => join(entry.parentPath, entry.name)));
  }
  return found;
}

export const tokenHandlers: Pick<HostHandlers, "tokensOf"> = {
  tokensOf: async ({ sessions }) => {
    const root = transcripts();
    const folders = (await entriesOf(root)).filter((entry) => entry.isDirectory()).map((entry) => join(root, entry.name));
    const replies = new Map<string, { output: number; tokens: number }>();
    for (const session of sessions) {
      const paths = await transcriptsOf(session, folders);
      if (paths.length === 0) return { tokens: null };
      for (const path of paths) {
        // What follows the last newline is a line still being written.
        for (const line of (await readFile(path, "utf8")).split("\n").slice(0, -1)) {
          const reply = replyOf(line, path);
          if (!reply) continue;
          const { id, usage } = reply;
          const output = usage.output_tokens;
          // One reply stands on several lines, in a copied session's file too, and the last ones can count more output.
          if (output < (replies.get(id)?.output ?? 0)) continue;
          replies.set(id, { output, tokens: usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens + output });
        }
      }
    }
    // Transcripts with no reply that can be read say nothing of the use, never that it was 0.
    return { tokens: replies.size === 0 ? null : [...replies.values()].reduce((sum, reply) => sum + reply.tokens, 0) };
  },
};
