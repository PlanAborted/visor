// Where the tokens are kept: one total per thread, with the time it was counted.
import type { PluginDatabase } from "../../kernel/index.js";

export function createTokenStore(db: PluginDatabase) {
  const read = db.prepare("SELECT tokens, counted_at AS countedAt FROM thread_tokens WHERE thread_id = ?");
  const write = db.prepare("INSERT OR REPLACE INTO thread_tokens (thread_id, tokens, counted_at) VALUES (?, ?, ?)");
  return {
    get: (threadId: string) => (read.get(threadId) as { tokens: number; countedAt: number } | undefined) ?? null,
    set: (threadId: string, tokens: number, countedAt: number) => void write.run(threadId, tokens, countedAt),
  };
}
