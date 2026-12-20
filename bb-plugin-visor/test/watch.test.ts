// The host's watch of the standing context files: a change of one sends the contextChanged signal, a change of
// another file in its folder does not, and the folder's subfolders are not watched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExperimentalHostWatchListener } from "@get-bb/plugin-sdk";
import { experimental_createHostEntryHarness } from "@get-bb/plugin-sdk/testing/host";
import entry from "../host.js";
import { tempDir } from "./support/repo.js";

test("a change of a watched context file signals the server, and a change beside it does not", async (t) => {
  const dir = tempDir(t, "watch-");
  mkdirSync(join(dir, "node_modules"));
  writeFileSync(join(dir, "CLAUDE.md"), "rules\n");
  const watches: { rootPath: string; ignoredPaths?: readonly string[]; listener: ExperimentalHostWatchListener }[] = [];
  const harness = experimental_createHostEntryHarness(entry, {
    experimental_watch: async (options, listener) => {
      watches.push({ ...options, listener });
      return { dispose: async () => undefined };
    },
  });
  t.after(() => harness.experimental_dispose());
  const missing = join(dir, "gone", "NOTES.md");
  const answer = await harness.experimental_call("watchContext", { paths: [join(dir, "CLAUDE.md"), missing] });
  assert.deepEqual(answer, { unwatched: [join(dir, "gone")] });
  assert.deepEqual(
    watches.map((each) => [each.rootPath, each.ignoredPaths]),
    [[dir, ["node_modules"]]],
  );
  const watch = watches[0]!;
  await watch.listener({ kind: "changed", changes: [{ path: join(dir, "README.md"), type: "update" }] });
  assert.deepEqual(harness.experimental_getSignals(), []);
  // The watcher may name a change from its folder or whole: both read as the file.
  await watch.listener({ kind: "changed", changes: [{ path: "CLAUDE.md", type: "update" }] });
  await watch.listener({ kind: "rescan-required" });
  await watch.listener({ kind: "watch-error", message: "too many watches" });
  assert.deepEqual(harness.experimental_getSignals(), [
    { signal: "contextChanged", payload: {} },
    { signal: "contextChanged", payload: {} },
    { signal: "contextChanged", payload: { failed: `${dir}: too many watches` } },
  ]);
});
