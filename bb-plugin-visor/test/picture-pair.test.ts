// A report that shows on a screen pairs a picture with its before, or marks a view new when it did not exist before:
// pairRefusal holds it, and the report tool checks the before file is in storage, as it checks the after one.
import { test } from "node:test";
import assert from "node:assert/strict";

import { builtSchema } from "../model/index.js";
import { pairRefusal, realRefusal } from "../read/plan.js";
import plugin from "../server.js";
import { BRIEF, call, DRAWN, GROUNDING, refusal, workHost } from "./support/host.js";
import { until } from "./support/until.js";

const TASK = "thr_task";
const AFTER = { file: "proof/after.png", caption: "The list shows the share link." };
const media = (items: unknown[]) => builtSchema.shape.media.parse(items);

test("a visible report with no picture paired or new is refused; a before or a new view passes", () => {
  assert.match(pairRefusal({ visible: true, media: media([AFTER]) }) ?? "", /give one picture at least its before/);
  assert.equal(pairRefusal({ visible: true, media: media([{ ...AFTER, before: "proof/before.png" }]) }), null);
  // A view that did not exist before has no before picture, and needs none.
  assert.equal(pairRefusal({ visible: true, media: media([{ ...AFTER, new: true }]) }), null);
  assert.equal(pairRefusal({ visible: false, media: media([AFTER]) }), null);
});

test("a visible report whose pictures show only seeds is refused; one real capture passes", () => {
  assert.match(realRefusal({ visible: true, media: media([{ ...AFTER, new: true }]) }) ?? "", /with a real record.*bin\/ui-gallery --fast --seeds/);
  assert.equal(realRefusal({ visible: true, media: media([{ ...AFTER, new: true }, { ...AFTER, real: true }]) }), null);
  assert.equal(realRefusal({ visible: false, media: media([AFTER]) }), null);
});

test("a picture marked new with a before is refused", () => {
  assert.equal(builtSchema.shape.media.safeParse([{ ...AFTER, new: true, before: "proof/before.png" }]).success, false);
});

test("visor_report_built refuses an unpaired picture and a before not in storage, and takes a pair or a new view", async (t) => {
  const stored = new Set(["proof/after.png", "proof/new-screen.png"]);
  const task = async () => (await harness.callRpc("task_get", { threadId: TASK } as never)) as { built: { version: number } | null; pictures: object };
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ "/code/shop": { landing: "pull-request", check: "npm test" } }) },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_shop", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        storageLocation: async () => ({ storageRootPath: "/storage", hostId: "host_1" }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/worktrees/task", managed: true, isWorktree: true, defaultBranch: "main" }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: "/code/shop" }] }] },
    } as never,
    experimental_callHostRpc: ({ method, input }: { method: string; input: { files: string[] } }) => {
      if (method === "repoRoot") return { root: "/worktrees/task", checkout: "/code/shop", name: "shop", branch: "task" };
      if (method === "checkStart") return { files: 0, commit: "abc1234", job: { state: "ended", exit: 0, output: "12 pass" } };
      if (method === "checkWait") return { state: "ended", exit: 0, output: "12 pass" };
      if (method === "readFiles") return { files: [] };
      if (method === "missingFiles") return { missing: input.files.filter((file) => !stored.has(file)) };
      if (method === "pictureSizes") {
        // A size that cannot be read holds no report back: the one with the new screen is taken without any.
        if (input.files.includes("proof/new-screen.png")) throw new Error("the machine is away");
        return { sizes: Object.fromEntries(input.files.map((file) => [file, { width: 390, height: 844 }])), unread: [] };
      }
      throw new Error(`no host method ${method} in this test`);
    },
  } as never);
  await plugin(bb);
  const context = { threadId: TASK };
  await call(harness, "visor_begin", { title: "Share the price list" }, context);
  await call(harness, "visor_ground", GROUNDING, context);
  await call(harness, "visor_brief", BRIEF, context);
  await call(harness, "visor_intent", { ask: "Share the price list", asStated: true }, context);
  await call(
    harness,
    "visor_propose_plan",
    {
      intent: "The shop shares its price list.",
      steps: [{ title: "Share the price list", owner: "claude", check: "A link opens the list." }],
      changesData: false, renames: [], realSystems: [],
      ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." },
      stakes: { approachOpen: false, wideReach: false },
    },
    context,
  );
  await call(harness, "visor_step", { number: 1, state: "done", proof: "Opened the link and saw the list." }, context);
  const built = {
    ...DRAWN, drafts: [], outcome: "The shop shares its price list.",
    result: [{ what: "The page", now: "It shows each price", was: "No page" }],
    approach: ["The page reads the prices from the shop."],
    visible: true,
    doneWhen: [{ line: 1, met: true, proof: "The list shows the link.", evidence: [{ kind: "seen", file: "proof/after.png" }] }],
    reviewedBy: [{ agent: "verification-skeptic", verdict: "Holds." }, { agent: "correctness-critic", verdict: "Holds." }],
  };
  assert.match(await refusal(harness, "visor_report_built", { ...built, media: [AFTER] }, context), /give one picture at least its before/);
  assert.match(await refusal(harness, "visor_report_built", { ...built, media: [{ ...AFTER, before: "proof/before.png", real: true }] }, context), /Not found, or empty, in \/storage: proof\/before\.png/);
  // A new screen has no before picture: the report takes it without one.
  await call(harness, "visor_report_built", { ...built, media: [AFTER, { file: "proof/new-screen.png", caption: "The new share page.", new: true, real: true }] }, context);
  stored.add("proof/before.png");
  await call(harness, "visor_report_built", { ...built, media: [{ ...AFTER, before: "proof/before.png", real: true }] }, context);
  await until(task, (now) => now.built?.version === 2, "the second report");
  assert.deepEqual((await task()).pictures, { "proof/after.png": { width: 390, height: 844 }, "proof/before.png": { width: 390, height: 844 } });
  // The same file handed over again with no size to read: the size of the older one is gone.
  await call(harness, "visor_report_built", { ...built, media: [{ ...AFTER, real: true }, { file: "proof/new-screen.png", caption: "The new share page.", new: true }] }, context);
  await until(task, (now) => now.built?.version === 3, "the third report");
  assert.deepEqual((await task()).pictures, { "proof/before.png": { width: 390, height: 844 } });
});
