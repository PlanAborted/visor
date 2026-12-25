// The files of a change the user read: kept on the server for every device, until the file's change is another.
import { test } from "node:test";
import assert from "node:assert/strict";
import plugin from "../server.js";
import { workHost } from "./support/host.js";

test("two devices that read a file each at the same moment both count, and a later look takes the place of the mark", async (t) => {
  const { bb, harness } = workHost(t, {});
  await plugin(bb);
  const read = (path: string, mark: string) => harness.callRpc("change_read", { threadId: "thr_1", repo: "web", path, mark });
  await Promise.all([read("a.ts", "1"), read("b.ts", "1")]);
  await read("a.ts", "2");
  assert.deepEqual(await harness.callRpc("change_state", { threadId: "thr_1" }), { read: { "web/a.ts": "2", "web/b.ts": "1" }, notes: [] });
  assert.deepEqual(await harness.callRpc("change_state", { threadId: "thr_2" }), { read: {}, notes: [] });
});
