// A JSON-valued setting drops only the keys the plugin retired, and names them; any other unknown key fails the read,
// as a misspelt key that widens what a session may do must never read as its absence (read/setting.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { readSetting } from "../read/setting.js";

const shape = z.record(z.string(), z.object({ landing: z.string().optional(), work: z.boolean().optional() }).strict());

test("a retired key is dropped and named, at any depth, and the rest of the setting applies", () => {
  assert.deepEqual(readSetting('{"/a":{"landing":"main","old":1}}', shape, ["old"]), { value: { "/a": { landing: "main" } }, unknown: ["/a.old"] });
  assert.deepEqual(readSetting('{"/a":{"landing":"main"}}', shape, ["old"]), { value: { "/a": { landing: "main" } }, unknown: [] });
});

test("a key that is not retired, a misspelt one included, fails the read and never reads as absent", () => {
  assert.throws(() => readSetting('{"/a":{"wrok":true}}', shape, ["old"]), /wrok/);
  assert.throws(() => readSetting('{"/a":{"old":1,"wrok":true}}', shape, ["old"]), /wrok/);
  assert.throws(() => readSetting('{"/a":{"work":"yes"}}', shape, ["old"]));
});
