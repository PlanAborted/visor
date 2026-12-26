// The decision record: every answer the user gave in a pane, across tasks,
// in one log. Sessions and the chief search it before they ask again, the
// user reads it on the Decisions page, and the chief's right to decide in
// the user's place rests on it.
import { randomUUID } from "node:crypto";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { openDatabase } from "../../kernel/index.js";
import { RECORDS_CHANGED, recordSchema, type DecisionRecord, type RecordKind } from "../../model/index.js";
import { closestTo } from "./closest.js";

/** The kv value the record lived in before the plugin database; kept as it was, as a backup. */
const KV_RECORDS_KEY = "records";

export type NewRecord = Pick<DecisionRecord, "kind" | "question" | "choice"> & Partial<DecisionRecord>;

// The record lives in the plugin database (kernel/database.ts), one row per decision, as a kv value is capped at 256KB.
// The kv value "records" is where it lived before: each load copies what it holds into the table,
// and a record the table already has is left as the table holds it.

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
    openDatabase(bb);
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
    const standing = (await all()).filter((record) => !record.overruled && (kind === null || record.kind === kind));
    return closestTo(query, standing).slice(0, limit);
  }

  return { all, add, change, search };
}
export type Records = ReturnType<typeof createRecords>;
