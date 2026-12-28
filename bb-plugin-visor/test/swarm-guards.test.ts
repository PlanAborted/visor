// What a swarm refuses, and what still reaches its lead when nothing sends an event: half of a swarm never lands, no
// part waits on nobody, and what is the user's stays theirs. The host runs for real, on repos in a temporary folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { CAP_WHY } from "../domains/chief/cap.js";
import { storedTaskSchema, type SplitPart } from "../model/index.js";
import { planIsUsers } from "../read/asks.js";
import { leadRefusal, NeedState, partBrief, partChanges, partOf, splitRefusal } from "../read/split.js";
import { reviewAgents } from "../read/tier.js";
import { BRIEF, DRAWN, SHAPED, GROUNDING, REASONS, refusal } from "./support/host.js";
import { commit, git } from "./support/repo.js";
import { asks, BRANCH, CHIEF, draft, LANDED, LEAD, LEAD_2, part, STORE, swarmOn } from "./support/swarm.js";
import { TASK, taskOnMain } from "./support/task-on-main.js";
import { until } from "./support/until.js";

const SEARCH = part("search");
const APPROVED = { kind: "plan", version: 1, status: "approved", body: { intent: "The shop shows its price list.", split: [STORE, SEARCH], steps: [{ title: "Bring the parts together", owner: "claude" }], risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." } } };
/** A lead's swarm in force, with both its parts started. */
const AT_WORK = { branch: BRANCH, split: [STORE, SEARCH], threads: { store: "thr_new1", search: "thr_new2" }, startedAt: 1, landed: [] };
const ofPart = (name: string) => ({ intent: `The ${name}.`, part: partOf(AT_WORK as never, LEAD, name) });

/** A task on main whose record leads a swarm: its own steps are done, and it can report. */
async function leadOnMain(t: Parameters<typeof taskOnMain>[0], landed: string[], checks?: Parameters<typeof taskOnMain>[3], beside?: Parameters<typeof taskOnMain>[4]) {
  const on = await taskOnMain(t, undefined, undefined, checks, beside);
  const lead = async (more: object) => {
    const stored = (await on.bb.storage.kv.get(`task:${TASK}`)) as Record<string, unknown> & { swarm?: object };
    await on.bb.storage.kv.set(`task:${TASK}`, { ...stored, swarm: { branch: BRANCH, split: [STORE, SEARCH], threads: {}, landed, ...stored.swarm, ...more } });
  };
  await lead({});
  return { ...on, lead };
}

test("a swarm is reported, accepted and drafted whole: a part that is not in refuses each", async (t) => {
  const { worktree, harness, reported, report, lead, taskNow } = await leadOnMain(t, ["store"]);
  commit(worktree, "PRICES.md", "a price\n");
  assert.match(await refusal(harness, "visor_report_built", reported(), { threadId: TASK }), /search is not in `swarm\/thr_lead` yet: the swarm is handed over whole/);
  await lead({ landed: ["store", "search"] });
  const version = await report();
  // The split changed after the report.
  await lead({ landed: ["store"] });
  await assert.rejects(harness.callRpc("built_decide", { threadId: TASK, version, decision: "approve", drifts: [], note: null }), /search is not in/);
  assert.equal((await taskNow()).built?.status, "waiting");

  const pulls = await swarmOn(t, [STORE, SEARCH], {}, { landing: "pull-request" });
  await pulls.approve();
  assert.match(await pulls.refused("visor_propose_pulls", { pulls: [draft("shop")] }), /store and search are not in/);
});

test("a lead that never took the swarm's branch cannot report, and one that rebased it since can", async (t) => {
  const { checkout, worktree, harness, reported, report } = await leadOnMain(t, ["store", "search"]);
  git(checkout, "branch", BRANCH);
  const store = join(checkout, "..", "store");
  git(checkout, "worktree", "add", "-q", store, BRANCH);
  commit(store, "PRICES.md", "a price\n");
  assert.match(await refusal(harness, "visor_report_built", reported(), { threadId: TASK }), /never held 1 commit of its parts\. Every part is in/);
  git(worktree, "merge", "-q", "--ff-only", BRANCH);
  commit(checkout, "MOVED.md", "another task landed\n");
  git(worktree, "rebase", "-q", "main");
  assert.notEqual(git(worktree, "rev-parse", "HEAD~0"), git(checkout, "rev-parse", BRANCH), "the rebase gave the part's commit a new id");
  assert.equal(await report(), 1);
});

test("the record keeps what each failed whole test run found, for the report", async (t) => {
  const { worktree, report, taskNow } = await leadOnMain(t, ["store", "search"], { check: 'test -f FIXED.md || { echo "the page shows no price"; exit 1; }', quickCheck: "true" });
  commit(worktree, "PRICES.md", "a price\n");
  await assert.rejects(report(), /the page shows no price/);
  commit(worktree, "FIXED.md", "fixed\n");
  await report();
  assert.deepEqual((await taskNow()).swarm?.failedRuns.map((run) => run.line), ["the page shows no price"]);
});

test("the check of a lead's report is told it judges a whole swarm", async (t) => {
  const { worktree, report } = await leadOnMain(t, ["store", "search"], { check: '[ "$BB_CHECK_SWARM" = 1 ]', quickCheck: "false" });
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await report(), 1);
});

test("the check of a whole swarm that the host lost starts again as one", async (t) => {
  const starts: unknown[] = [];
  const on = await taskOnMain(t, undefined, async (method, input, real) => {
    if (method === "checkStart") starts.push((input as { swarm?: boolean }).swarm);
    if (method === "checkWait" && starts.length === 1) return { state: "lost", exit: null, output: "" };
    return real(input);
  });
  const stored = (await on.bb.storage.kv.get(`task:${TASK}`)) as object;
  await on.bb.storage.kv.set(`task:${TASK}`, { ...stored, swarm: { branch: BRANCH, split: [STORE], threads: {}, landed: ["store"] } });
  commit(on.worktree, "PRICES.md", "a price\n");
  await on.report();
  assert.deepEqual(starts, [true, true]);
});

test("a part whose restart was refused, then closed by hand, still reaches its lead", async (t) => {
  const { archived, change, partTree, heard, refused, approve, started, settled } = await swarmOn(t, [STORE, SEARCH]);
  await approve();
  await started(2);
  await settled();
  const store = partTree("store", "thr_new1");
  mkdirSync(join(store, "src/store"), { recursive: true });
  commit(store, "src/store/prices.ts", "export const prices = [];\n");
  assert.match(await refused("visor_swarm_part", { part: "store", act: "restart", reason: "It goes in circles." }), /Nothing was closed/);
  archived.add("thr_new1");
  await change("thr_new1", {});
  await settled();
  assert.match(heard(LEAD).at(-1)!, /store \(`thr_new1`\): it closed before its work was in/);
});

test("what came to wait while the plugin was not loaded reaches the lead at its load", async (t) => {
  const { heard } = await swarmOn(t, [STORE, SEARCH], {}, {}, {
    stored: { [LEAD]: { plan: APPROVED, swarm: AT_WORK }, thr_new1: ofPart("store"), thr_new2: { ...ofPart("search"), ...asks("q1") } },
    closed: ["thr_new1"],
  });
  await until(async () => heard(LEAD).length, (count) => count > 0, "the lead's notice");
  assert.match(heard(LEAD).join("\n"), /store \(`thr_new1`\): it closed before[^]*search \(`thr_new2`\): a question/);
});

test("the last part of a swarm comes in while its lead is not sent on, and another swarm still starts its next part", async (t) => {
  const page = part("page", [{ part: "cart", step: "Fill the cart" }]);
  const two = { branch: "swarm/thr_lead_2", split: [part("cart"), page], threads: { cart: "thr_cart" }, startedAt: 1, landed: [] };
  const { status, change, archived, spawned, settled, started, taskOf } = await swarmOn(t, [STORE, SEARCH], {}, {}, {
    stored: {
      [LEAD]: { plan: APPROVED, swarm: { ...AT_WORK, threads: { store: "thr_store", search: "thr_search" }, landed: ["store"] } },
      [LEAD_2]: { plan: { ...APPROVED, body: { ...APPROVED.body, split: two.split } }, swarm: two },
      thr_search: ofPart("search"),
      thr_cart: { intent: "The cart.", part: partOf(two as never, LEAD_2, "cart") },
    },
  });
  await settled();
  status.set(LEAD, "active");
  archived.add("thr_search");
  await change("thr_search", { land: LANDED });
  await until(async () => (await taskOf(LEAD)).swarm?.landed.length, (count) => count === 2, "the search's place on the lead's record");
  await settled();
  archived.add("thr_cart");
  await change("thr_cart", { land: LANDED });
  await started(1);
  assert.equal(spawned[0]!.title, "page");
  assert.deepEqual((await taskOf(LEAD_2)).swarm?.landed, ["cart"]);

  // The first swarm's own queue went on too: a part its lead adds starts.
  const { swarm } = await taskOf(LEAD);
  await change(LEAD, { swarm: { ...swarm, split: [STORE, SEARCH, part("export")] } });
  await started(2);
  assert.equal(spawned[1]!.title, "export");
});

test("the chief reads a part that landed as in, before its lead's record holds it", async (t) => {
  const { harness, kept, settled } = await swarmOn(t, [STORE, SEARCH], {}, {}, {
    stored: { [LEAD]: { plan: APPROVED, swarm: AT_WORK }, thr_new1: ofPart("store"), thr_new2: ofPart("search") },
    closed: ["thr_new1", "thr_new2"],
  });
  await settled();
  // Its landing wrote its own record, and nothing told the plugin of it yet.
  await kept("thr_new1", { land: LANDED });
  const { tasks } = JSON.parse((await harness.callAgentTool("visor_chief_tasks", {}, { threadId: CHIEF })) as string) as { tasks: { task: string; parts?: { stands: string }[] }[] };
  assert.deepEqual(tasks.find((each) => each.task === LEAD)?.parts?.map((each) => each.stands), ["in", "closed, not in"]);
});

test("a part that could not start is tried again at its lead's rest, with nothing else to wake the swarm", async (t) => {
  const { failing, heard, rest, approve, started } = await swarmOn(t, [STORE, SEARCH]);
  failing.spawn = true;
  await approve();
  await until(async () => heard(LEAD).filter((text) => /did not start/.test(text)).length, (count) => count > 0, "the lead's notice");
  failing.spawn = false;
  await rest(LEAD);
  await started(2);
});

test("the user's deferral of a lead the session cap paused holds its parts", async (t) => {
  const { harness, change, approve, started, settled, taskOf } = await swarmOn(t, [STORE, SEARCH]);
  await approve();
  await started(2);
  await change(LEAD, { hold: { how: "paused", by: "chief", why: CAP_WHY, at: 5, resumes: "chief", quote: null } });
  await settled();
  assert.equal((await taskOf("thr_new1")).hold, null);
  await harness.callRpc("task_defer", { threadId: LEAD });
  const hold = await until(async () => (await taskOf("thr_new1")).hold, (held) => held !== null, "the store's pause");
  assert.deepEqual([hold?.by, hold?.whole], ["lead", true]);
});

for (const how of ["ends in the part", "goes with the part's restart"]) test(`a question the user took back, that ${how}, asks them nothing more`, async (t) => {
  const { kept, tool, harness, rest, partTree, approve, started, settled, taskOf } = await swarmOn(t, [STORE, SEARCH]);
  await approve();
  await started(2);
  await settled();
  partTree("store", "thr_new1");
  await kept("thr_new1", asks("q1"));
  await tool("visor_swarm_decide", { part: "store", decision: "answer", choice: 0, reason: "The shop sells in Canada." });
  const [record] = (await harness.callRpc("records_all", null)) as { id: string }[];
  await harness.callRpc("chief_overrule", { recordId: record!.id });
  const statusNow = async () => (await taskOf(LEAD)).decisions.find((each) => each.id === "q1")?.status;
  assert.equal(await statusNow(), "waiting");
  if (how === "ends in the part") {
    await kept("thr_new1", asks("q1", { status: "withdrawn" }));
    await rest("thr_new1");
  } else await tool("visor_swarm_part", { part: "store", act: "restart", reason: "It goes in circles.", anyway: true });
  assert.equal(await until(statusNow, (status) => status !== "waiting", "the question's end"), "withdrawn");
});

const plan = (split: SplitPart[]) => ({ revision: "Two repos.", intent: "The shop shows its price list.", split, steps: [{ title: "Bring the parts together", owner: "claude", check: "It loads." }], context: [{ text: "No price." }], approach: [{ text: "Two parts." }], changesData: false, renames: [], realSystems: [], ...DRAWN, ...SHAPED, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." }, stakes: { approachOpen: false, wideReach: false } });

test("a split is refused where a part would run a whole check, or land another way than its lead", async (t) => {
  const noQuick = await swarmOn(t, [STORE, SEARCH], {}, { quickCheck: undefined });
  assert.match(await noQuick.refused("visor_propose_plan", plan([STORE, SEARCH])), /names no quickCheck/);
  const other = await swarmOn(t, [STORE, SEARCH], {}, {}, { projects: { api: { landing: "pull-request", check: "true", quickCheck: "true" } } });
  assert.match(await other.refused("visor_propose_plan", plan([STORE, { ...SEARCH, repo: "api" }])), /api lands by pull-request, and this task by main: one swarm ends in one way/);
});

test("a part whose split changed while bb made its thread is closed again", async (t) => {
  const { failing, kept, archived, bb, approve, started, threads } = await swarmOn(t, [STORE, SEARCH]);
  failing.meanwhile = async (title) => {
    if (title !== "search") return;
    const { swarm } = (await bb.storage.kv.get(`task:${LEAD}`)) as { swarm: object };
    await kept(LEAD, { swarm: { ...swarm, split: [STORE] } });
  };
  await approve();
  await started(2);
  await until(async () => archived.has("thr_new2"), Boolean, "the close of the search's thread");
  assert.deepEqual(await threads(), { store: "thr_new1" });
});

test("a part runs no act on a real system, the user's own words included", async (t) => {
  const { refused, say, approve, started, settled, heard } = await swarmOn(t, [STORE, SEARCH]);
  await approve();
  await started(2);
  await settled();
  say("thr_new1", "assign BAKE-1 to me");
  assert.match(await refused("visor_act", { command: "gh issue edit 1 --add-assignee me", folder: "/tmp", quote: "assign BAKE-1 to me", reads: [], readBack: "gh issue view 1" }, "thr_new1"), /the lead's to ask for/);
  assert.match(await refused("visor_propose_message", { channel: "C1", thread: null, person: null, text: "The prices are live." }, "thr_new1"), /a message in the user's name are the lead's to ask for/);
  assert.deepEqual(heard(CHIEF), []);
});

test("the user's answer on one plan of a part approves no later one", async (t) => {
  const { kept, rest, tool, refused, harness, approve, started, settled, taskOf } = await swarmOn(t, [STORE, SEARCH]);
  await approve();
  await started(2);
  await settled();
  const planOf = (version: number, title: string) => ({ plan: { ...APPROVED, version, status: "waiting", body: { ...APPROVED.body, split: [], steps: [{ title, owner: "claude", oneWay: true }], risk: { reversible: false, undo: "Nothing does.", reach: "Every customer." } } } });
  await tool("visor_ground", GROUNDING);
  await tool("visor_brief", BRIEF);
  await kept("thr_new1", planOf(1, "Drop the old column"));
  await rest("thr_new1");
  await tool("visor_ask", { plain: "Drop the old column?", question: "Does the store drop the old price column?", options: [{ label: "Yes", effect: "The old prices are gone." }, { label: "No", effect: "The old prices stay." }], ...REASONS, rests: ["today"], reversible: false, part: "store" });
  const { id } = (await taskOf(LEAD)).decisions.at(-1)!;
  await harness.callRpc("decision_answer", { threadId: LEAD, id, choice: 0, note: null });
  const decide = { part: "store", decision: "approve", reason: "The user said yes.", asked: id };
  await kept("thr_new1", planOf(2, "Email every customer"));
  assert.match(await refused("visor_swarm_decide", decide), /no question of yours for store that the user answered about what waits now/);
  assert.equal((await taskOf("thr_new1")).plan?.status, "waiting");
  await kept("thr_new1", planOf(1, "Drop the old column"));
  await tool("visor_swarm_decide", decide);
  assert.equal((await taskOf("thr_new1")).plan?.status, "approved");
});

test("a part that took the commits of a part its lead restarts is told to drop them", async (t) => {
  const { change, partTree, heard, tool, approve, started, settled, taskOf } = await swarmOn(t, [STORE, part("page", [{ part: "store", step: "Serve the prices" }])]);
  await approve();
  await started(1);
  await change("thr_new1", { steps: [{ title: "Serve the prices", owner: "claude", state: "done" }] });
  await started(2);
  await settled();
  partTree("store", "thr_new1");
  await tool("visor_swarm_part", { part: "store", act: "restart", reason: "It goes in circles.", anyway: true });
  await started(3);
  await until(async () => (await taskOf("thr_new2")).part?.needs[0]?.thread, (thread) => thread === "thr_new3", "the page's need");
  assert.match(heard("thr_new2").at(-1)!, /store was started again \(thr_new3\): drop each commit you took from its earlier session \(thr_new1\)/);
});

test("a repo that names no check is no failed test run beside one whose check failed", async (t) => {
  const { checkout, worktree, bb, report, taskNow } = await leadOnMain(t, ["store", "search"], { check: "none" }, { "api-main": { landing: "main", check: "echo boom; exit 1" } });
  commit(worktree, "PRICES.md", "a price\n");
  const [main, api] = [join(checkout, "..", "api-main"), join(checkout, "..", "api")];
  git(join(checkout, ".."), "init", "-q", "-b", "main", main);
  commit(main, "README.md", "api\n");
  git(main, "worktree", "add", "-q", "-b", "task", api);
  commit(api, "PRICES.md", "a price\n");
  const stored = (await bb.storage.kv.get(`task:${TASK}`)) as object;
  await bb.storage.kv.set(`task:${TASK}`, { ...stored, repos: [{ name: "api", path: api, base: "main" }] });
  await assert.rejects(report({ landTitles: [{ repo: "api", title: "api - show the price list" }] }), /boom/);
  assert.deepEqual((await taskNow()).swarm?.failedRuns.map((run) => [run.repo, run.line]), [["api", "boom"]]);
});

test("a need whose part is started again is told to the part that took its commits", () => {
  const page = (store: string | null) => partOf({ ...AT_WORK, split: [STORE, part("page", [{ part: "store", step: "Serve the prices" }])], threads: { page: "thr_page", ...(store ? { store } : {}) } } as never, LEAD, "page")!;
  assert.deepEqual(page(null).needs, [{ part: "store", thread: null }], "an unstarted need is kept, so the part cannot report");
  assert.deepEqual(partChanges(page(null), page("thr_a")), ["store, whose commits you need, started (thr_a)."]);
  assert.match(partChanges(page("thr_a"), page("thr_b")).join(), /store was started again \(thr_b\): drop each commit you took from its earlier session \(thr_a\)/);
  assert.deepEqual(partChanges(page("thr_a"), page("thr_a")), []);
});

test("a part is told to leave whole suites to the lead, unless the split gives it one run", () => {
  const swarmWith = (wholeRuns?: boolean) => ({ ...AT_WORK, split: [STORE, { ...part("page"), wholeRuns }], threads: { page: "thr_page" } }) as never;
  const briefOf = (wholeRuns?: boolean) => partBrief(swarmWith(wholeRuns), "page", null, () => NeedState.open);
  assert.match(briefOf(), /never a whole suite or the full gallery: the lead runs the whole once/);
  assert.match(briefOf(true), /in full until it passes once/);
  const page = (wholeRuns?: boolean) => partOf(swarmWith(wholeRuns), LEAD, "page")!;
  assert.deepEqual([page().wholeRuns, page(true).wholeRuns], [false, true]);
  assert.match(partChanges(page(), page(true)).join(), /in full until it passes once/);
});

test("a stored swarm that cannot be read hands nothing over and takes no split", () => {
  const read = (swarm: unknown) => storedTaskSchema.shape.swarm.parse(swarm);
  assert.deepEqual([read(undefined), read(null)], [null, null]);
  const swarm = read({ branch: 5 });
  assert.match(leadRefusal({ swarm, plan: null })!, /cannot be read/);
  assert.match(splitRefusal(swarm, [STORE, SEARCH])!, /cannot be read/);
});

test("a split that gives a part a settings file, or a folder that holds one, is the user's", () => {
  const owns = (...paths: string[]) => ({ steps: [], split: [{ ...STORE, owns: paths }] });
  for (const path of ["settings/default.json", "settings", "bb-layer", "visor/settings", ".config/bb-layer/policy.json"]) {
    assert.match(planIsUsers(owns(path))!, /only the user approves that/, path);
    assert.equal(planIsUsers(owns(path), owns(path)), null, `${path}, approved before`);
  }
  assert.equal(planIsUsers(owns("src/settings-page", "src/store")), null);
});

test("one reviewer reads a part, whatever it shows", () => {
  assert.deepEqual(reviewAgents("light", { visible: true, work: true, part: true }), ["verification-skeptic"]);
});
