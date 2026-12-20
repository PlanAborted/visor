// The tests' WebSocket server (support/socket.ts) closes whole after its test, even when a client's upgrade arrives
// after its close began: a socket it never closed would hold the server's close, and the test process, open.
import { test } from "node:test";
import assert from "node:assert/strict";
import { connect } from "node:net";
import { once } from "node:events";
import { socketServer } from "./support/socket.js";

/** How long the server's close may take: it closes local sockets, which takes milliseconds. */
const CLOSE_BOUND_MS = 5000;
/** How long after the test's end the upgrade arrives: its close has begun by then. */
const LATE_MS = 50;

test("a client whose upgrade arrives after the server began to close is closed with it", async (t) => {
  let late: ReturnType<typeof connect> | null = null;
  const run = t.test("the server's test", async (inner) => {
    const { url } = await socketServer(inner, () => undefined);
    const port = Number(new URL(url).port);
    late = connect(port, "127.0.0.1");
    await once(late, "connect");
    // The upgrade is sent once this test ended and its server's close began.
    const sent = late;
    setTimeout(() => sent.write(`GET /link HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n`), LATE_MS);
  });
  let bound: ReturnType<typeof setTimeout> | undefined;
  const ended = await Promise.race([run.then(() => true), new Promise<boolean>((resolve) => (bound = setTimeout(() => resolve(false), CLOSE_BOUND_MS)))]);
  clearTimeout(bound);
  (late as ReturnType<typeof connect> | null)?.destroy();
  assert.ok(ended, "the server's close ended");
});
