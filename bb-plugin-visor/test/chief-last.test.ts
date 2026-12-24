// What the chief's row says it did last (read/chief-last.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { chiefLastOf } from "../read/chief-last.js";

type Rows = Parameters<typeof chiefLastOf>[0];
type Records = Parameters<typeof chiefLastOf>[1];
const started = (displayTitle: string, at: number, parentThreadId: string | null = "chief") => ({ thread: { parentThreadId, displayTitle }, task: { keys: ["SHOP-1"], phases: [{ phase: "intent", at }] } });
const decided = (choice: string, at: number, by = "chief", overruled = false) => ({ task: "SHOP-2 Bay on receipts", keys: ["SHOP-2"], choice, at, by, overruled });

test("the chief's last act is the newest of the tasks it started and the decisions it took", () => {
  const rows = [started("SHOP-1 Dark theme", 10), started("Refund a bake", 30, null)] as unknown as Rows;
  assert.deepEqual(chiefLastOf(rows, [] as Records, "chief"), { say: "Started Dark theme", at: 10 });
  const records = [decided("Keep both", 20), decided("Mine", 40, "user"), decided("Taken back", 50, "chief", true)] as unknown as Records;
  assert.deepEqual(chiefLastOf(rows, records, "chief"), { say: "Decided on Bay on receipts", at: 20 });
});

test("a chief that did nothing yet has no last act", () => {
  assert.equal(chiefLastOf([started("Refund a bake", 30, null)] as unknown as Rows, [] as Records, "chief"), null);
  assert.equal(chiefLastOf([started("Refund a bake", 30, null)] as unknown as Rows, [] as Records, null), null);
});
