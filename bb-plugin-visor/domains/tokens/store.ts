// Where the tokens are kept: each reply once by its id, the thread each session runs for, how far each transcript was
// read, and the limits as they were read.
import type { LimitReading, LimitWindow, TokenReply } from "../../model/index.js";
import type { PluginDatabase } from "../../kernel/index.js";
import type { Counted } from "../../read/tokens.js";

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

  /** The sessions with no thread that replied since a thread was searched for them, with the first and last of those replies. */
  const homeless = () =>
    db
      .prepare(
        `SELECT session, MIN(at) AS first, MAX(at) AS last FROM token_replies LEFT JOIN token_sessions USING (session)
         WHERE thread_id IS NULL AND at > COALESCE(searched_to, 0) GROUP BY session`,
      )
      .all() as { session: string; first: number; last: number }[];

  /** The thread a session runs for, or null when the search for its replies up to a time found none. */
  const setThread = (session: string, threadId: string | null, searchedTo: number) => void db.prepare("INSERT OR REPLACE INTO token_sessions (session, thread_id, searched_to) VALUES (?, ?, ?)").run(session, threadId, searchedTo);

  const COUNTS = "SUM(input) AS input, SUM(write_5m) AS write5m, SUM(write_1h) AS write1h, SUM(cached_read) AS cachedRead, SUM(output) AS output";
  /** What each of these threads used since a time, their subagents' use included, one row per thread and model. */
  const usedBy = (threadIds: readonly string[], since: number) =>
    db
      .prepare(
        `SELECT thread_id AS threadId, model, ${COUNTS} FROM token_replies JOIN token_sessions USING (session)
         WHERE thread_id IN (SELECT value FROM json_each(?)) AND at >= ? GROUP BY thread_id, model`,
      )
      .all(JSON.stringify(threadIds), since) as (Counted & { threadId: string })[];

  /** What each thread used since a time, one row per thread and model; a session that runs outside bb has no thread. */
  const usedByAll = (since: number) =>
    db.prepare(`SELECT thread_id AS threadId, model, ${COUNTS} FROM token_replies LEFT JOIN token_sessions USING (session) WHERE at >= ? GROUP BY thread_id, model`).all(since) as (Counted & { threadId: string | null })[];

  /** What everything on this machine used after a time and up to another, one row per model. */
  const usedBetween = (from: number, to: number) => db.prepare(`SELECT model, ${COUNTS} FROM token_replies WHERE at > ? AND at <= ? GROUP BY model`).all(from, to) as Counted[];

  /** Every reading of the limits since a time, the oldest first. */
  function readings(since: number): LimitReading[] {
    const rows = db.prepare("SELECT at, length_ms AS lengthMs, resets_at AS resetsAt, accounts, used_percent AS usedPercent FROM limit_readings WHERE at >= ? ORDER BY at, resets_at").all(since) as (LimitWindow & { at: number })[];
    const found: LimitReading[] = [];
    for (const { at, ...window } of rows) {
      if (found.at(-1)?.at !== at) found.push({ at, windows: [] });
      found.at(-1)!.windows.push(window);
    }
    return found;
  }

  const addReading = db.transaction(({ at, windows }: LimitReading) => {
    const put = db.prepare("INSERT OR REPLACE INTO limit_readings (at, length_ms, resets_at, accounts, used_percent) VALUES (?, ?, ?, ?, ?)");
    for (const window of windows) put.run(at, window.lengthMs, window.resetsAt, window.accounts, window.usedPercent);
  });

  return { add, files, homeless, setThread, usedBy, usedByAll, usedBetween, readings, addReading };
}
export type TokenStore = ReturnType<typeof createTokenStore>;
