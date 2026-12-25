// Where the tokens are kept: each reply once by its id, the thread each session runs for, how far each transcript was
// read, and the limits as they were read.
import type { TokenReply } from "../../model/index.js";
import type { PluginDatabase } from "../../kernel/index.js";

export function createTokenStore(db: PluginDatabase) {
  const putReply = db.prepare(
    `INSERT INTO token_replies (id, session, at, model, input, write_5m, write_1h, cached_read, output)
     VALUES (@id, @session, @at, @model, @input, @write5m, @write1h, @cachedRead, @output)
     ON CONFLICT (id) DO UPDATE SET output = excluded.output WHERE excluded.output > output`,
  );
  const putFile = db.prepare("INSERT OR REPLACE INTO token_files (path, read_to) VALUES (?, ?)");

  /** The replies and how far their files were read go in together, so a cut look is read again whole. */
  const add = db.transaction((replies: readonly TokenReply[], files: Record<string, number>) => {
    for (const reply of replies) putReply.run(reply);
    for (const [path, to] of Object.entries(files)) putFile.run(path, to);
  });

  const files = (): Record<string, number> =>
    Object.fromEntries((db.prepare("SELECT path, read_to FROM token_files").all() as { path: string; read_to: number }[]).map((row) => [row.path, row.read_to]));

  /** The sessions with no thread yet that replied since a time, and when the first of those replies came. */
  const homeless = (since: number) =>
    db
      .prepare("SELECT session, MIN(at) AS at FROM token_replies WHERE at >= ? AND session NOT IN (SELECT session FROM token_sessions) GROUP BY session")
      .all(since) as { session: string; at: number }[];

  const setThread = (session: string, threadId: string) => void db.prepare("INSERT OR REPLACE INTO token_sessions (session, thread_id) VALUES (?, ?)").run(session, threadId);

  /** A thread's replies, its subagents' included. */
  const repliesOf = (threadId: string) =>
    db
      .prepare(
        `SELECT id, session, at, model, input, write_5m AS write5m, write_1h AS write1h, cached_read AS cachedRead, output
         FROM token_replies WHERE session IN (SELECT session FROM token_sessions WHERE thread_id = ?) ORDER BY at`,
      )
      .all(threadId) as TokenReply[];

  return { add, files, homeless, setThread, repliesOf };
}
export type TokenStore = ReturnType<typeof createTokenStore>;
