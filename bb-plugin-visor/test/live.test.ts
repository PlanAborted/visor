// How a view stays current (app/live.ts): it reads again on a signal and when the connection returns, and the lint
// refuses a listener that skips the return.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { useLastRead, useLive } from "../app/live.js";

// The page notes that it runs for as long as it lives (app/outage.ts): a real interval would hold this process open.
mock.timers.enable({ apis: ["setInterval"] });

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
    document: { visibilityState: "visible", addEventListener() {}, removeEventListener() {} },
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

test("each answer of a reader's reads lands as it comes, and one older than what landed is dropped", async () => {
  bbConnection("connected");
  let read!: ReturnType<typeof useLastRead>;
  await mounted(() => void (read = useLastRead()));
  const answers: ((value: string) => void)[] = [];
  const landed: string[] = [];
  for (let each = 0; each < 3; each++) void read(() => new Promise<string>((resolve) => void answers.push(resolve))).then((value) => landed.push(value));
  for (const [index, value] of [[1, "second"], [0, "first"], [2, "third"]] as const) {
    answers[index]!(value);
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.deepEqual(landed, ["second", "third"]);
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
