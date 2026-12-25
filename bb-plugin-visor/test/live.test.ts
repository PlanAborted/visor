// How a view stays current (app/live.ts): it reads again on a signal and when the connection returns, and the lint
// refuses a listener that skips the return.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { useBlindSince, useLive } from "../app/live.js";

type Handler = (payload: unknown) => void;

/** The two hooks of bb's app useLive stands on, driven by the test. */
function bbConnection(first: string) {
  let state = first;
  const listeners = new Set<() => void>();
  const handlers = new Map<string, Handler>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    window: Object.assign(globalThis, { HTMLIFrameElement: class {} }),
    __bbPluginRuntime: {
      pluginSdkApp: {
        useRealtime: (channel: string, handler: Handler) => void handlers.set(channel, handler),
        useRealtimeConnectionState: () => React.useSyncExternalStore(subscribe, () => state),
      },
    },
  });
  return {
    signal: (channel: string, payload: unknown) => handlers.get(channel)?.(payload),
    turn: (next: string) =>
      React.act(async () => {
        state = next;
        for (const listener of listeners) listener();
      }),
  };
}

/** Mounts a view that draws nothing, so React needs no more of a document than a node that takes listeners. */
async function mounted(view: () => void): Promise<void> {
  const node = { nodeType: 1, nodeName: "DIV", tagName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", addEventListener() {}, ownerDocument: { nodeType: 9, addEventListener() {} } };
  const View = () => {
    view();
    return null;
  };
  await React.act(async () => createRoot(node as unknown as Element).render(React.createElement(View)));
}

test("a view reads again on each of its signals, and once each time the connection returns", async () => {
  const bb = bbConnection("connected");
  let reads = 0;
  const read = () => void (reads += 1);
  await mounted(() => useLive(["ranks", "tasks"], read));
  assert.equal(reads, 0);
  bb.signal("ranks", null);
  bb.signal("tasks", null);
  assert.equal(reads, 2);
  await bb.turn("reconnecting");
  assert.equal(reads, 2);
  await bb.turn("connected");
  assert.equal(reads, 3);
  await bb.turn("reconnecting");
  await bb.turn("connected");
  assert.equal(reads, 4);
});

test("the first connection is no return", async () => {
  const bb = bbConnection("connecting");
  let reads = 0;
  await mounted(() => useLive(["tasks"], () => void (reads += 1)));
  await bb.turn("connected");
  assert.equal(reads, 0);
});

test("a view whose signal names what changed hears the signal, and reads all on the return", async () => {
  const bb = bbConnection("connected");
  const said: unknown[] = [];
  await mounted(() => useLive(["tasks"], () => void said.push("all"), (payload) => void said.push(payload)));
  bb.signal("tasks", "thr_a");
  await bb.turn("reconnecting");
  await bb.turn("connected");
  assert.deepEqual(said, ["thr_a", "all"]);
});

test("what is shown is not known once bb gave no answer for a while, from the moment it stopped, and is known again on the return", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const bb = bbConnection("connected");
  let since: number | null = null;
  await mounted(() => void (since = useBlindSince(false)));
  await bb.turn("reconnecting");
  await React.act(async () => t.mock.timers.tick(4000));
  assert.equal(since, null);
  await React.act(async () => t.mock.timers.tick(2000));
  assert.equal(since, 1_000_000);
  // A view that comes while the answer is missing names the same moment.
  let later: number | null = null;
  await mounted(() => void (later = useBlindSince(false)));
  assert.equal(later, 1_000_000);
  await bb.turn("connected");
  assert.deepEqual([since, later], [null, null]);
});

test("the lint refuses useRealtime in every file but app/live.ts", () => {
  const dir = mkdtempSync(join(tmpdir(), "live-"));
  try {
    const bare = `import { useRealtime } from "@get-bb/plugin-sdk/app";\nexport const useBare = (read: () => void) => useRealtime("tasks", read);\n`;
    mkdirSync(join(dir, "app"));
    for (const file of ["app/live.ts", "app/Pane.tsx", "app.tsx"]) writeFileSync(join(dir, file), bare);
    const oxlint = spawnSync(resolve("node_modules/.bin/oxlint"), ["-c", resolve(".oxlintrc.json"), "--quiet", "--format", "unix", dir], { encoding: "utf8" });
    const refused = oxlint.stdout.split("\n").filter((line) => line.includes("no-restricted-imports")).map((line) => line.slice(line.indexOf(dir) + dir.length + 1).split(":")[0]);
    assert.deepEqual(refused.sort(), ["app.tsx", "app/Pane.tsx"]);
    assert.equal(oxlint.status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
