// The decision record: every answer the user gave in a pane, across tasks,
// in one log. Sessions and the chief search it before they ask again, the
// user reads it on the Decisions page, and the chief's right to decide in
// the user's place rests on it.
import { randomUUID } from "node:crypto";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { RECORDS_CHANGED, recordSchema, type DecisionRecord, type RecordKind } from "../../model/index.js";

/** The kv value the record lived in before the plugin database; kept as it was, as a backup. */
const KV_RECORDS_KEY = "records";

export type NewRecord = Pick<DecisionRecord, "kind" | "question" | "choice"> & Partial<DecisionRecord>;

const STOP = new Set(
  "a an and are as at be by do does for from how i if in is it its of on or our should that the their then this to we what when which who will with you your".split(" "),
);
const tokens = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9à-ÿ]+/)
    .filter((word) => word.length > 1 && !STOP.has(word));

/** How well a record answers a query: the share of the query's words it holds. */
export function scoreOf(record: DecisionRecord, query: string): number {
  const asked = new Set(tokens(query));
  if (asked.size === 0) return 0;
  const held = new Set(
    tokens([record.question, record.options.join(" "), record.choice, record.note ?? "", record.task].join(" ")),
  );
  let hits = 0;
  for (const word of asked) if (held.has(word)) hits += 1;
  return hits / asked.size;
}

// The record lives in the plugin database, one row per decision, as a kv value is capped at 256KB.
// The kv value "records" is where it lived before: each load copies what it holds into the table,
// and a record the table already has is left as the table holds it.
const MIGRATIONS = [
  `CREATE TABLE decision_records (
    id TEXT PRIMARY KEY,
    at INTEGER NOT NULL,
    thread_id TEXT,
    kind TEXT NOT NULL,
    record TEXT NOT NULL
  )`,
  "CREATE INDEX decision_records_at ON decision_records (at)",
];

export function createRecords(bb: BbPluginApi) {
  const db = () => bb.storage.database();
  // A record written in an older shape is dropped; the rest are kept.
  const parsed = (rows: readonly unknown[]): DecisionRecord[] =>
    rows.flatMap((each) => {
      const result = recordSchema.safeParse(each);
      return result.success ? [result.data] : [];
    });

  const insert = (records: readonly DecisionRecord[], ignore: boolean) => {
    const statement = db().prepare(
      `INSERT ${ignore ? "OR IGNORE " : ""}INTO decision_records (id, at, thread_id, kind, record) VALUES (?, ?, ?, ?, ?)`,
    );
    db().transaction(() => {
      for (const each of records) statement.run(each.id, each.at, each.threadId, each.kind, JSON.stringify(each));
    })();
  };

  async function load(): Promise<void> {
    bb.storage.migrate(db(), MIGRATIONS);
    const stored = (await bb.storage.kv.get<unknown>(KV_RECORDS_KEY)) ?? [];
    insert(parsed(z.array(z.unknown()).catch([]).parse(stored)), true);
  }
  const ready = load();
  ready.catch((error: unknown) => bb.log.error(`the decision record could not load: ${String(error)}`));

  async function all(): Promise<DecisionRecord[]> {
    await ready;
    const rows = db().prepare("SELECT record FROM decision_records ORDER BY at").all() as { record: string }[];
    return parsed(rows.map((row) => JSON.parse(row.record) as unknown));
  }

  async function add(entries: readonly NewRecord[]): Promise<DecisionRecord[]> {
    if (entries.length === 0) return [];
    await ready;
    const now = Date.now();
    const made = entries.map((entry, index) => recordSchema.parse({ id: randomUUID().slice(0, 8), at: now + index, ...entry }));
    insert(made, false);
    bb.realtime.publish(RECORDS_CHANGED, {});
    return made;
  }

  async function change(id: string, patch: Partial<DecisionRecord>): Promise<DecisionRecord> {
    await ready;
    const row = db().prepare("SELECT record FROM decision_records WHERE id = ?").get(id) as { record: string } | undefined;
    const [found] = parsed(row ? [JSON.parse(row.record) as unknown] : []);
    if (!found) throw new Error(`No decision ${id} in the record`);
    const changed = recordSchema.parse({ ...found, ...patch, id });
    db()
      .prepare("UPDATE decision_records SET at = ?, thread_id = ?, kind = ?, record = ? WHERE id = ?")
      .run(changed.at, changed.threadId, changed.kind, JSON.stringify(changed), id);
    bb.realtime.publish(RECORDS_CHANGED, {});
    return changed;
  }

  async function search(query: string, kind: RecordKind | null, limit: number): Promise<DecisionRecord[]> {
    return (await all())
      .filter((record) => !record.overruled && (kind === null || record.kind === kind))
      .map((record) => ({ record, score: scoreOf(record, query) }))
      .filter((each) => each.score >= 0.34)
      .sort((a, b) => b.score - a.score || b.record.at - a.record.at)
      .slice(0, limit)
      .map((each) => each.record);
  }

  return { all, add, change, search };
}
export type Records = ReturnType<typeof createRecords>;
