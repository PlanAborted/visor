// bb visor chief fault: the setup's own scripts bring the chief a fault, and a session only on the user's Go.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import plugin from "../server.js";
import { workHost } from "./support/host.js";

async function harnessOf(t: TestContext) {
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: { list: async () => [], get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1" }) },
      projects: { list: async () => [] },
    } as never,
  });
  await plugin(bb);
  return harness;
}

test("a session's shell cannot bring the chief a fault", async (t) => {
  const harness = await harnessOf(t);
  const result = await harness.runCli(["chief", "fault", "the build failed"], { threadId: "thr_session" } as never);
  assert.equal(result.exitCode, 1);
  assert.match(result.stderr ?? "", /writes by hand, which a session of this bb does only on the user's Go/);
});

test("a fault with no text is refused", async (t) => {
  const harness = await harnessOf(t);
  const result = await harness.runCli(["chief", "fault"]);
  assert.equal(result.exitCode, 1);
  assert.match(result.stderr ?? "", /Say what failed/);
});
