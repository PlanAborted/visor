// The plugin's one database. bb numbers a plugin's migrations by their place in a single list and refuses a changed or
// reused place, so every domain's tables stand in this list: add statements at its end, and never edit one that shipped.
import type { BbPluginApi } from "@get-bb/plugin-sdk";

const MIGRATIONS = [
  // The decision record (domains/decisions/records.ts): one row per decision.
  `CREATE TABLE decision_records (
    id TEXT PRIMARY KEY,
    at INTEGER NOT NULL,
    thread_id TEXT,
    kind TEXT NOT NULL,
    record TEXT NOT NULL
  )`,
  "CREATE INDEX decision_records_at ON decision_records (at)",
  // The tokens (domains/tokens/store.ts): one row per reply of Claude, by the id its API gave it.
  `CREATE TABLE token_replies (
    id TEXT PRIMARY KEY,
    session TEXT NOT NULL,
    at INTEGER NOT NULL,
    model TEXT NOT NULL,
    input INTEGER NOT NULL,
    write_5m INTEGER NOT NULL,
    write_1h INTEGER NOT NULL,
    cached_read INTEGER NOT NULL,
    output INTEGER NOT NULL
  )`,
  "CREATE INDEX token_replies_session ON token_replies (session, at)",
  "CREATE INDEX token_replies_at ON token_replies (at)",
  // thread_id is null for a session no thread of bb runs, as of its replies up to searched_to.
  "CREATE TABLE token_sessions (session TEXT PRIMARY KEY, thread_id TEXT, searched_to INTEGER NOT NULL)",
  "CREATE INDEX token_sessions_thread ON token_sessions (thread_id)",
  "CREATE TABLE token_files (path TEXT PRIMARY KEY, read_to INTEGER NOT NULL)",
  `CREATE TABLE limit_readings (
    at INTEGER NOT NULL,
    length_ms INTEGER NOT NULL,
    resets_at INTEGER NOT NULL,
    accounts INTEGER NOT NULL,
    used_percent REAL NOT NULL,
    PRIMARY KEY (at, length_ms, resets_at)
  )`,
  // One total per thread, as of counted_at, takes the place of the replies, their sessions and files, and the limits.
  "CREATE TABLE thread_tokens (thread_id TEXT PRIMARY KEY, tokens INTEGER NOT NULL, counted_at INTEGER NOT NULL)",
  `INSERT INTO thread_tokens (thread_id, tokens, counted_at)
    SELECT thread_id, SUM(input + write_5m + write_1h + cached_read + output), MAX(at)
    FROM token_replies JOIN token_sessions USING (session) WHERE thread_id IS NOT NULL GROUP BY thread_id`,
  "DROP TABLE token_replies",
  "DROP TABLE token_sessions",
  "DROP TABLE token_files",
  "DROP TABLE limit_readings",
  // Each look at the earlier decisions (domains/decisions/looks.ts): one row per act and what it is about, as last named.
  `CREATE TABLE decision_looks (
    thread_id TEXT NOT NULL,
    act TEXT NOT NULL,
    task TEXT NOT NULL,
    about TEXT NOT NULL,
    at INTEGER NOT NULL,
    named TEXT,
    against TEXT,
    PRIMARY KEY (thread_id, act, task, about)
  )`,
];

export type PluginDatabase = ReturnType<BbPluginApi["storage"]["database"]>;

/** Brings the plugin's database to its latest tables, and returns it. Safe to call again: a statement runs once. */
export function openDatabase(bb: BbPluginApi): PluginDatabase {
  const db = bb.storage.database();
  bb.storage.migrate(db, MIGRATIONS);
  return db;
}
