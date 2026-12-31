// The parts of a swarm, through the real plugin: once the lead's split is approved, the plugin cuts the swarm's branch
// from the lead's own commit and starts each part under the lead, five open at most, one that needs a step after it.
// The host runs for real, on a repo and the lead's worktree in a temporary folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { CAP_WHY } from "../domains/chief/cap.js";
import type { ChiefState, SplitPart } from "../model/index.js";
import { moveOf } from "../read/move.js";
import { queueOf, shownMoveOf } from "../read/queue.js";
import { splitRefusal } from "../read/split.js";
import { DRAWN, SHAPED } from "./support/host.js";
import { commit, git } from "./support/repo.js";
import { asks, BRANCH, CHIEF, DONE, draft, LANDED, LEAD, PAGE, part, REPORT, STORE, swarmOn } from "./support/swarm.js";
import { GO } from "./support/tools.js";
import { until } from "./support/until.js";

test("the approved split starts its free parts as children of the lead, on a branch cut from the lead's own commit", async (t) => {
  const { checkout, worktree, spawned, approve, started, settled, taskOf, threads, change } = await swarmOn(t, [STORE, PAGE, part("search")]);
  await settled();
  assert.equal(spawned.length, 0, "no part starts before the split is approved");
  assert.equal(git(checkout, "branch", "--list", BRANCH), "");
  await approve();
  await started(2);
  await settled();
  assert.equal(git(checkout, "rev-parse", BRANCH), git(worktree, "rev-parse", "HEAD"), "the branch holds what the lead's worktree does, and main lacks");
  assert.deepEqual(spawned.map((each) => [each.title, each.parentThreadId]), [["store", LEAD], ["search", LEAD]], "the page waits on the store's step");
  assert.deepEqual(spawned[0]!.environment, { type: "host", hostId: "host_1", workspace: { type: "managed-worktree", baseBranch: { kind: "named", name: BRANCH } } });
  assert.match(spawned[0]!.prompt, /The store serves the shop\.[^]*The shop shows its price list\.[^]*Change only `src\/store`[^]*starts once your step "Serve the prices" is done/);
  assert.deepEqual(await threads(), { store: "thr_new1", search: "thr_new2" });
  const store = await taskOf("thr_new1");
  assert.deepEqual([store.part, store.swarm, store.tier?.level], [{ lead: LEAD, branch: BRANCH, name: "store", builds: "The store serves the shop.", repo: null, owns: ["src/store"], gives: ["Serve the prices"], needs: [], wholeRuns: false }, null, "light"]);

  // Another step of the store starts nothing: the page starts on the one it needs.
  await change("thr_new1", { steps: [{ title: "Read the prices", owner: "claude", state: "done" }, { title: "Serve the prices", owner: "claude", state: "doing" }] });
  await settled();
  assert.equal(spawned.length, 2);
  await change("thr_new1", { steps: [{ title: "Serve the prices", owner: "claude", state: "done" }] });
  await started(3);
  assert.match(spawned[2]!.prompt, /That step is done: take them before you build/);
  assert.deepEqual((await until(() => taskOf("thr_new3"), (task) => task.part !== null, "the page's record")).part?.needs, [{ part: "store", thread: "thr_new1" }]);
});

test("a sixth part waits for a place, which one that lands or closes frees", async (t) => {
  const { spawned, archived, approve, started, settled, change } = await swarmOn(t, ["a", "b", "c", "d", "e", "f", "g"].map((name) => part(name)));
  await approve();
  await started(5);
  await settled();
  assert.deepEqual(spawned.map((each) => each.title), ["a", "b", "c", "d", "e"]);
  await change("thr_new2", { land: LANDED });
  await started(6);
  await settled();
  assert.equal(spawned.length, 6, "one place frees one part");
  archived.add("thr_new1");
  await change("thr_new1", {});
  await started(7);
  assert.deepEqual(spawned.slice(5).map((each) => each.title), ["f", "g"]);
});

test("a part that cannot start is told to the lead once, and starts at the next change", async (t) => {
  const { spawned, told, failing, approve, started, settled, change } = await swarmOn(t, [STORE, part("search")]);
  failing.spawn = true;
  await approve();
  const failures = () => told.filter((each) => each.threadId === LEAD && /The part store did not start/.test(each.text));
  await until(async () => failures().length, (count) => count > 0, "the lead's notice");
  assert.match(failures()[0]!.text, /bb took no thread/);
  await change(LEAD, {});
  await settled();
  assert.equal(failures().length, 1);
  failing.spawn = false;
  await change(LEAD, {});
  await started(2);
  assert.equal(spawned.length, 2);
});

test("the session cap counts none of a swarm's parts, and sends on one it paused before", async (t) => {
  const { harness, approve, started, settled, taskOf, kept, heard } = await swarmOn(t, ["a", "b", "c"].map((name) => part(name)), { sessionCap: 2 });
  await harness.callRpc("chief_automatic", { on: true });
  await approve();
  await started(3);
  await harness.emitThreadEvent("thread.active", { thread: makeThreadResponse({ id: "thr_new3" }) } as never);
  await settled();
  const holds = await Promise.all(["thr_new1", "thr_new2", "thr_new3"].map(async (id) => (await taskOf(id)).hold?.why ?? null));
  assert.deepEqual(holds, [null, null, null], "three parts work under a cap of two");
  await kept("thr_new2", { hold: { how: "paused", by: "chief", why: CAP_WHY, at: 5, resumes: "chief", quote: null } });
  const before = heard("thr_new2").length;
  await harness.emitThreadEvent("thread.active", { thread: makeThreadResponse({ id: "thr_new3" }) } as never);
  await until(async () => (await taskOf("thr_new2")).hold, (hold) => hold === null, "the part's return");
  await until(async () => heard("thr_new2").length, (count) => count > before, "the word that sends it on");
});

test("what the parts wait on reaches the lead alone, in one notice at its rest", async (t) => {
  const { status, rest, kept, heard, approve, started, settled, taskOf, harness } = await swarmOn(t, [STORE, part("search")]);
  await approve();
  await started(2);
  await settled();
  const lead = await taskOf(LEAD);
  assert.equal(moveOf(lead, { working: false, pending: false }).text, "0 of 2 parts are done");
  const before = heard(LEAD).length;
  status.set(LEAD, "active");
  await kept("thr_new1", asks("q1"));
  await kept("thr_new2", { built: REPORT, steps: DONE });
  await rest("thr_new1");
  await rest("thr_new2");
  assert.equal(heard(LEAD).length, before, "a lead at work is not cut into");
  const chiefState = async () => (await harness.callRpc("chief_get", null)) as ChiefState;
  const untold = await chiefState();
  await rest(LEAD);
  const told = await chiefState();
  const notices = heard(LEAD).slice(before);
  assert.equal(notices.length, 1, "one notice holds both");
  assert.match(notices[0]!, /- store \(`thr_new1`\): a question\.\n- search \(`thr_new2`\): its Built report\./);
  assert.deepEqual(heard(CHIEF), []);
  for (const id of ["thr_new1", "thr_new2"]) {
    const task = await taskOf(id);
    const row = { thread: { id, parentThreadId: LEAD, hasPendingInteraction: false, status: "idle" }, task, move: moveOf(task, { working: false, pending: false }) };
    assert.equal(row.move.group, "needs-you");
    assert.deepEqual(queueOf([row], null), [], "no part is in On you");
    assert.deepEqual([shownMoveOf(row, untold).text, shownMoveOf(row, untold).group], ["Waits for the lead", "waiting"], "the lead works: it was not told yet");
    assert.deepEqual([shownMoveOf(row, told).text, shownMoveOf(row, told).group], ["The lead decides it", "working"]);
    assert.equal(queueOf([{ ...row, thread: { ...row.thread, hasPendingInteraction: true } }], null).length, 1, "a card of bb's stays the user's");
  }
});

test("a part's question reaches its lead as it opens, while the part works on, and its report waits for the part's rest", async (t) => {
  const { status, background, rest, kept, tool, heard, approve, started, settled, harness } = await swarmOn(t, [STORE, part("search")]);
  /** Keep more on a part's record, then have its session write it, as every write of a task tells who takes its ask. */
  const asked = async (id: string, more: object) => {
    await kept(id, more);
    await tool("visor_carry_over", { notes: ["The prices are in the store."] }, id);
    await settled();
  };
  await approve();
  await started(2);
  await settled();
  const before = heard(LEAD).length;
  status.set("thr_new1", "active");
  await asked("thr_new1", asks("q1"));
  assert.equal(heard(LEAD).length, before + 1);
  assert.match(heard(LEAD).at(-1)!, /store \(`thr_new1`\): a question\./);
  const { handed } = (await harness.callRpc("chief_get", null)) as ChiefState;
  assert.deepEqual(handed.thr_new1, { item: "question:q1", state: "told" });
  // Its rest tells the lead nothing twice.
  await rest("thr_new1");
  assert.equal(heard(LEAD).length, before + 1);
  status.set("thr_new2", "active");
  await asked("thr_new2", { built: REPORT, steps: DONE });
  assert.equal(heard(LEAD).length, before + 1, "the part may still replace its report");
  await rest("thr_new2");
  assert.equal(heard(LEAD).length, before + 2);
  // A step that waits with nothing to wake it is no ask: it waits until the part's own command ended.
  status.set("thr_new2", "idle");
  background.set("thr_new2", 1);
  await kept("thr_new2", { built: null, steps: [{ title: "Serve it", owner: "claude", state: "waiting", note: "the vendor" }] });
  await rest("thr_new2");
  assert.equal(heard(LEAD).length, before + 2, "its command still runs");
  background.delete("thr_new2");
  await rest("thr_new2");
  assert.equal(heard(LEAD).length, before + 3);
  // A held part asks its lead nothing while it works: its hold is told once it rests.
  status.set("thr_new2", "active");
  await asked("thr_new2", { ...asks("q2"), hold: { how: "paused", by: "user", why: "x", at: 1, resumes: "user", quote: null } });
  assert.equal(heard(LEAD).length, before + 3, "a held part");
});

test("what the lead leaves undecided is told once more, then goes to the chief, and not while the lead waits on the user", async (t) => {
  const { rest, kept, heard, approve, started, settled, harness } = await swarmOn(t, [STORE, part("search")]);
  await approve();
  await started(2);
  await settled();
  const handed = async () => ((await harness.callRpc("chief_get", null)) as ChiefState).handed.thr_new1?.state;
  const before = heard(LEAD).length;
  const told = () => heard(LEAD).slice(before);
  await kept("thr_new1", asks("q1"));
  await rest("thr_new1");
  assert.equal(told().length, 1);
  await kept(LEAD, asks("mine", { reversible: false }));
  await rest(LEAD);
  assert.equal(told().length, 1, "the lead asked the user: what it left can wait on the answer");
  await kept(LEAD, { decisions: [] });
  await rest(LEAD);
  assert.equal(told().length, 2);
  assert.match(told()[1]!, /You were told of it, and your turn ended with it undecided/);
  assert.deepEqual(heard(CHIEF), []);
  await rest(LEAD);
  await rest(LEAD);
  assert.equal(told().length, 2);
  assert.equal(heard(CHIEF).length, 1);
  assert.match(heard(CHIEF)[0]!, /The lead of a swarm left its parts waiting[^]*store/);
  assert.equal(await handed(), "waits", "the lead left it twice: its row waits for the lead");
});

test("a fault on a part reaches its lead at the lead's rest, and never the chief", async (t) => {
  const { harness, status, rest, heard, approve, started, settled } = await swarmOn(t, [STORE, part("search")]);
  await approve();
  await started(2);
  await settled();
  const before = heard(LEAD).length;
  const fails = async (id: string) => {
    const thread = { ...makeThreadResponse({ id }), runtime: { displayStatus: "error", failure: "provisioning" } };
    await harness.emitThreadEvent("thread.failed", { thread, error: `no disk for ${id}` } as never);
    await settled();
  };
  status.set(LEAD, "active");
  await fails("thr_new1");
  assert.equal(heard(LEAD).length, before, "a lead at work is not cut into");
  await rest(LEAD);
  assert.equal(heard(LEAD).length, before + 1);
  assert.match(heard(LEAD).at(-1)!, /- store \(`thr_new1`\): bb could not set up this task's workspace[^]*store: no disk for thr_new1/);
  await fails("thr_new2");
  assert.equal(heard(LEAD).length, before + 2, "a lead at rest hears it at once, and the first fault once");
  assert.match(heard(LEAD).at(-1)!, /search: no disk for thr_new2/);
  assert.doesNotMatch(heard(LEAD).at(-1)!, /thr_new1/);
  assert.deepEqual(heard(CHIEF), []);
});

test("the lead answers a part, and a one-way question only with the user's own answer", async (t) => {
  const { kept, heard, tool, refused, harness, approve, started, settled, taskOf } = await swarmOn(t, [STORE, part("search")]);
  await approve();
  await started(2);
  await settled();
  await kept("thr_new1", asks("q1"));
  assert.match(await refused("visor_swarm_decide", { part: "store", decision: "answer", choice: 0, reason: "The shop sells in Canada." }, "thr_new2"), /Only the lead/);
  await tool("visor_swarm_decide", { part: "store", decision: "answer", choice: 0, reason: "The shop sells in Canada." });
  const [answered] = (await taskOf("thr_new1")).decisions;
  assert.deepEqual([answered?.status, answered?.answeredBy, answered?.choice], ["answered", "lead", 0]);
  assert.match(heard("thr_new1").at(-1)!, /The swarm's lead answered: Which currency[^]*The answer: CAD\.[^]*The shop sells in Canada/);
  const [record] = (await harness.callRpc("records_all", null)) as { by: string; reason: string }[];
  assert.deepEqual([record?.by, record?.reason], ["lead", "The shop sells in Canada."]);

  const oneWay = { part: "search", decision: "answer", choice: 1, reason: "It follows the store." };
  await kept("thr_new2", asks("q2", { inPerson: true }));
  assert.match(await refused("visor_swarm_decide", oneWay), /Only the user can see or do what this asks\.[^]*visor_ask/);
  await kept("thr_new2", asks("q2", { reversible: false }));
  assert.match(await refused("visor_swarm_decide", oneWay), /A revert does not undo this choice\.[^]*visor_ask/);
  await kept(LEAD, asks("mine", { status: "answered", answeredBy: "chief", choice: 1, askedAt: 6 }));
  assert.match(await refused("visor_swarm_decide", { ...oneWay, asked: "mine" }), /no question of yours for search that the user answered/);
  // The user's answer on another part, or on the whole, says nothing of this one.
  for (const other of [null, "store"]) {
    await kept(LEAD, asks("mine", { status: "answered", answeredBy: "user", choice: 1, askedAt: 6, part: other }));
    assert.match(await refused("visor_swarm_decide", { ...oneWay, asked: "mine" }), /no question of yours for search/);
  }
  await kept(LEAD, asks("mine", { status: "answered", answeredBy: "user", choice: 1, askedAt: 6, part: "search" }));
  await tool("visor_swarm_decide", { ...oneWay, asked: "mine" });
  assert.equal((await taskOf("thr_new2")).decisions[0]?.choice, 1);
  assert.match(heard("thr_new2").at(-1)!, /The user answered "EUR"/);
  // An option that changes a decision of the user's takes their own answer, which the lead passes on.
  const chosen = { ...asks("q3", { precedent: "q-old" }) };
  await kept("thr_new2", asks("q-old", { status: "waiting" }));
  await harness.callRpc("decision_answer", { threadId: "thr_new2", id: "q-old", choice: 0, note: null });
  const old = ((await harness.callRpc("records_all", null)) as { id: string; item: string }[]).find((each) => each.item === "question:q-old")!;
  const changing = chosen.decisions.map((each) => ({ ...each, precedent: old.id, options: each.options.map((option, index) => ({ ...option, replaces: index === 1 })) }));
  await kept("thr_new2", { ...chosen, decisions: changing });
  assert.match(await refused("visor_swarm_decide", oneWay), /only the user changes it/);
  const mine = (choice: number, precedent: string | null, options = changing[0]!.options) => {
    const asked = asks("mine", { status: "answered", answeredBy: "user", choice, askedAt: 6, part: "search", precedent });
    return kept(LEAD, { ...asked, decisions: asked.decisions.map((each) => ({ ...each, options })) });
  };
  // Their answer that keeps the old one, or that is about another decision, changes nothing of it.
  for (const [choice, precedent] of [[0, old.id], [1, null]] as const) {
    await mine(choice, precedent);
    assert.match(await refused("visor_swarm_decide", { ...oneWay, asked: "mine" }), /only the user changes it/);
  }
  await mine(1, old.id, changing[0]!.options.map((option) => ({ ...option, label: `${option.label} for now` })));
  assert.match(await refused("visor_swarm_decide", { ...oneWay, asked: "mine" }), /only the user changes it/);
  await mine(1, old.id);
  await tool("visor_swarm_decide", { ...oneWay, asked: "mine" });
  assert.equal((await taskOf("thr_new2")).decisions[0]?.choice, 1);
  assert.match(await refused("visor_go", { command: "aws s3 rm s3://shop", folder: "/tmp", why: "It clears the shop.", ...GO }, "thr_new2"), /the lead asks the user once/);

  await tool("visor_swarm_tell", { part: ["store", "search"], steer: "Name the currency in the header." });
  assert.match(heard("thr_new2").at(-1)!, /The lead of your swarm steers: Name the currency/);
  assert.deepEqual((await taskOf("thr_new1")).messages.map((each) => each.by), ["lead"]);
});

test("the user takes back an answer of the lead: the question waits on them once, on the lead, and only their answer decides it", async (t) => {
  const { kept, heard, tool, refused, harness, rest, approve, started, settled, taskOf } = await swarmOn(t, [STORE, part("search")]);
  await approve();
  await started(2);
  await settled();
  const answer = { part: "store", decision: "answer", choice: 0, reason: "The shop sells in Canada." };
  await kept("thr_new1", asks("q1", { rests: ["price"], precedent: "currency1" }));
  await tool("visor_swarm_decide", answer);
  type Kept = { id: string; by: string; overruled: boolean };
  const records = async () => (await harness.callRpc("records_all", null)) as Kept[];
  const [record] = await records();
  await harness.callRpc("chief_overrule", { recordId: record!.id });
  assert.equal((await records())[0]?.overruled, true);
  assert.deepEqual((await taskOf("thr_new1")).decisions.map((each) => [each.status, each.answeredBy]), [["waiting", null]]);
  const lead = await taskOf(LEAD);
  assert.deepEqual(lead.decisions.map((each) => [each.id, each.part, each.status, each.rests, each.precedent, each.whyNow]), [["q1", "store", "waiting", [], "currency1", 'You took back the lead\'s answer, "CAD".']]);
  const { brought } = (await harness.callRpc("chief_get", null)) as { brought: { threadId: string; item: string }[] };
  assert.deepEqual(brought.map((each) => [each.threadId, each.item]), [[LEAD, "question:q1"]]);
  assert.match(heard("thr_new1").at(-1)!, /through the lead of your swarm/);
  assert.ok(heard(LEAD).some((text) => /I take back your answer to store[^]*"q1" as asked/.test(text)));

  await rest("thr_new1");
  assert.match(await refused("visor_swarm_decide", answer), /The user took back your answer[^]*asked "q1"/);
  await harness.callRpc("decision_answer", { threadId: LEAD, id: "q1", choice: 1, note: null });
  assert.match(await refused("visor_swarm_decide", answer), /took back your answer/);
  assert.match(await refused("visor_swarm_decide", { ...answer, asked: "q1" }), /The user chose "EUR" on q1: pass that on, with choice 1/);
  await tool("visor_swarm_decide", { ...answer, choice: 1, asked: "q1" });
  assert.equal((await taskOf("thr_new1")).decisions[0]?.choice, 1);
  assert.match(heard("thr_new1").at(-1)!, /The user answered "EUR"/);

  // Once the lead took the part's work in, an answer inside it stands.
  await kept("thr_new1", { built: { ...REPORT, status: "approved" } });
  const last = (await records()).find((each) => each.by === "lead" && !each.overruled)!;
  await assert.rejects(harness.callRpc("chief_overrule", { recordId: last.id }), /The lead's answer stands/);
  assert.equal((await taskOf("thr_new1")).decisions[0]?.status, "answered");
});

test("the lead merges each part into the branch, never one that changed a file it does not own, and goes on once all are in", async (t) => {
  const { checkout, rest, partTree, kept, heard, tool, refused, approve, started, settled, taskOf } = await swarmOn(t, [STORE, part("search")]);
  await approve();
  await started(2);
  await settled();
  const main = git(checkout, "rev-parse", "main");
  const [store, search] = [partTree("store", "thr_new1"), partTree("search", "thr_new2")];
  for (const folder of [join(store, "src/store"), join(search, "src/store"), join(search, "src/search")]) mkdirSync(folder, { recursive: true });
  commit(store, "src/store/prices.ts", "export const prices = [];\n");
  commit(search, "src/search/find.ts", "export const find = 1;\n");
  commit(search, "src/store/prices.ts", "export const prices = [1];\n");
  for (const id of ["thr_new1", "thr_new2"]) {
    await kept(id, { built: REPORT, steps: DONE });
    await rest(id);
  }
  const accept = (name: string) => ({ part: name, decision: "approve", reason: "It does what the split says." });
  await tool("visor_swarm_decide", accept("store"));
  await until(async () => (await taskOf(LEAD)).swarm!.landed, (landed) => landed.includes("store"), "the store's merge");
  assert.equal(git(checkout, "rev-parse", BRANCH), git(store, "rev-parse", "HEAD"));
  assert.equal((await taskOf("thr_new1")).built?.by, "lead");

  assert.match(await refused("visor_swarm_decide", accept("search")), /The part search changed `src\/store\/prices\.ts`, which the split does not give it/);
  assert.equal((await taskOf("thr_new2")).built?.status, "waiting");
  git(search, "reset", "-q", "--hard", "HEAD~1");
  await tool("visor_swarm_decide", accept("search"));
  await until(async () => (await taskOf(LEAD)).swarm!.landed.length, (count) => count === 2, "the search's merge");
  await settled();
  assert.equal(git(checkout, "show", `${BRANCH}:src/search/find.ts`), "export const find = 1;");
  assert.equal(git(checkout, "rev-parse", "main"), main, "no part reaches main");
  assert.match(heard(LEAD).at(-1)!, /git merge --ff-only swarm\/thr_lead[^]*Carry out step 1/);
  assert.deepEqual(heard(CHIEF), []);
});

test("words typed in a part are the part's to follow, and its lead is told them once", async (t) => {
  const { harness, say, rest, heard, approve, started, settled } = await swarmOn(t, [STORE, part("search")]);
  await approve();
  await started(2);
  await settled();
  const before = heard(LEAD).length;
  const told = () => heard(LEAD).slice(before);
  say("thr_new1", "Sort the prices by name");
  await harness.emitThreadEvent("thread.active", { thread: makeThreadResponse({ id: "thr_new1" }) } as never);
  await settled();
  assert.equal(told().length, 1);
  assert.match(told()[0]!, /store \(`thr_new1`\): The user typed in its thread, and it follows their words[^]*Sort the prices by name/);
  // Typed into the running turn: heard at its end, and the first words are not told again.
  say("thr_new1", "And round them");
  await rest("thr_new1");
  assert.equal(told().length, 2);
  assert.match(told()[1]!, /And round them/);
  assert.doesNotMatch(told()[1]!, /Sort the prices/);
  await rest("thr_new1");
  assert.equal(told().filter((text) => /The user typed/.test(text)).length, 2, told().join("\n---\n"));
  assert.match(told().slice(2).join(), /^$|it rests again on what the plugin sent it on with/);
  assert.deepEqual(heard(CHIEF), []);
});

test("a pause of the lead pauses its parts, and its end lifts only those pauses", async (t) => {
  const { change, kept, heard, tool, refused, approve, started, settled, taskOf } = await swarmOn(t, [STORE, part("search"), part("cart"), part("page", [{ part: "store", step: "Serve the prices" }])]);
  await approve();
  await started(3);
  await settled();
  const holdOf = async (id: string) => (await taskOf(id)).hold;
  await tool("visor_swarm_part", { part: "search", act: "pause", reason: "It waits on the shop's name." });
  assert.match(heard("thr_new2").at(-1)!, /The lead of your swarm holds this part: It waits on the shop's name/);
  assert.equal((await holdOf("thr_new2"))?.by, "lead");
  const USERS = { how: "paused", by: "user", why: "You held it.", at: 5, resumes: "user", quote: null };
  await kept("thr_new3", { hold: USERS });
  assert.match(await refused("visor_swarm_part", { part: "cart", act: "resume", reason: "Go on." }), /no pause of yours/);

  await change(LEAD, { hold: { ...USERS, how: "deferred", why: "Next month." } });
  await until(() => holdOf("thr_new1"), (hold) => hold !== null, "the store's pause");
  await settled();
  assert.deepEqual([(await holdOf("thr_new1"))?.whole, (await holdOf("thr_new2"))?.why, (await holdOf("thr_new3"))?.by], [true, "It waits on the shop's name.", "user"]);
  assert.match(heard("thr_new1").at(-1)!, /the whole swarm is deferred: Next month/);
  assert.match(await refused("visor_swarm_part", { part: "search", act: "resume", reason: "Go on." }), /Your swarm is held/);

  // The user's word brings one part back alone: the lead's hold does not take it again.
  await change("thr_new1", { hold: null });
  await settled();
  assert.equal(await holdOf("thr_new1"), null);

  await change(LEAD, { hold: null });
  await settled();
  assert.deepEqual([(await holdOf("thr_new2"))?.whole, (await holdOf("thr_new3"))?.by], [false, "user"]);
  await tool("visor_swarm_part", { part: "search", act: "resume", reason: "The name is known." });
  assert.equal(await holdOf("thr_new2"), null);
});

test("the lead's return sends each part it held on again, and the session cap's pause of a lead holds no part", async (t) => {
  const { change, status, heard, kept, approve, started, settled, taskOf } = await swarmOn(t, [STORE, part("search")]);
  await approve();
  await started(2);
  await settled();
  const hold = { how: "paused", by: "chief", why: CAP_WHY, at: 5, resumes: "chief", quote: null };
  await change(LEAD, { hold });
  await settled();
  assert.equal((await taskOf("thr_new1")).hold, null);
  await change(LEAD, { hold: null });
  await kept("thr_new1", { steps: [{ title: "Serve the prices", owner: "claude", state: "doing" }], intent: "Serve the prices." });
  await change(LEAD, { hold: { ...hold, why: "Usage is low." } });
  await until(async () => (await taskOf("thr_new1")).hold, (held) => held !== null, "the store's pause");
  await settled();
  status.set("thr_new1", "idle");
  const before = heard("thr_new1").length;
  await change(LEAD, { hold: null });
  await until(async () => heard("thr_new1").length, (count) => count > before, "the store to be sent on");
  assert.equal((await taskOf("thr_new1")).hold, null);
});

test("a changed split keeps the parts that started, and each open part is told what changed for it", async (t) => {
  const { harness, kept, bb, heard, tool, refused, approve, started, settled, taskOf, threads } = await swarmOn(t, [STORE, PAGE, part("search")]);
  await approve();
  await started(2);
  await settled();
  const lead = (await bb.storage.kv.get(`task:${LEAD}`)) as { swarm: object };
  assert.match(splitRefusal(lead.swarm as never, [PAGE, { ...STORE, name: "shelf" }, part("search")])!, /store has started: keep it/);
  assert.equal(splitRefusal({ ...lead.swarm, landed: ["store"] } as never, [part("search"), part("page")]), "store is in the swarm's branch: keep it in the split.");
  const next = [{ ...STORE, owns: ["src/store", "src/money"] }, { ...PAGE, needs: [{ part: "store", step: "Serve the money" }] }, part("search")];
  await kept(LEAD, { swarm: { ...lead.swarm, split: next } });
  await harness.emitThreadEvent("thread.archived", { thread: makeThreadResponse({ id: LEAD }) } as never);
  await until(async () => (await taskOf("thr_new1")).part!.owns.length, (count) => count === 2, "the store's record");
  await settled();
  assert.deepEqual((await taskOf("thr_new1")).part?.gives, ["Serve the money"]);
  const last = heard("thr_new1").at(-1)!;
  assert.match(last, /changed the split[^]*You now change only `src\/store`, `src\/money`[^]*now waits on your step "Serve the money"[^]*No part waits on your step "Serve the prices"/);
  assert.equal(heard("thr_new2").some((text) => /changed the split/.test(text)), false, "nothing changed for the search");

  assert.match(await refused("visor_swarm_part", { part: "store", act: "drop", reason: "The page does it." }), /page needs a step of store/);
  await tool("visor_swarm_part", { part: "page", act: "drop", reason: "The store does it." });
  assert.deepEqual((await taskOf(LEAD)).swarm?.split.map((each) => each.name), ["store", "search"]);
  assert.deepEqual(Object.keys(await threads()), ["store", "search"]);
});

test("the lead restarts a stuck part from the branch, never over work it did not give up, and hears of one closed by hand", async (t) => {
  const { spawned, archived, change, partTree, heard, tool, refused, approve, started, settled, threads } = await swarmOn(t, [STORE, part("search")]);
  await approve();
  await started(2);
  await settled();
  const store = partTree("store", "thr_new1");
  partTree("search", "thr_new2");
  mkdirSync(join(store, "src/store"), { recursive: true });
  commit(store, "src/store/prices.ts", "export const prices = [];\n");
  const restart = { part: "store", act: "restart", reason: "It goes in circles." };
  assert.match(await refused("visor_swarm_part", restart), /Nothing was closed: the worktree of store holds work[^]*1 commit that/);
  assert.equal(archived.has("thr_new1"), false);
  assert.match(String(await tool("visor_swarm_part", { ...restart, anyway: true })), /starts store again/);
  await started(3);
  assert.equal(spawned[2]!.title, "store");
  assert.ok(archived.has("thr_new1"));
  await until(threads, (now) => now.store === "thr_new3", "the store's new thread");

  const before = heard(LEAD).length;
  archived.add("thr_new2");
  await change("thr_new2", {});
  await settled();
  assert.equal(heard(LEAD).length, before + 1);
  assert.match(heard(LEAD).at(-1)!, /search \(`thr_new2`\): it closed before its work was in/);
});

test("the close of a swarm closes its parts, and what their worktrees hold keeps it open", async (t) => {
  const { harness, archived, partTree, approve, started, settled } = await swarmOn(t, [STORE, part("search")]);
  await approve();
  await started(2);
  await settled();
  const store = partTree("store", "thr_new1");
  partTree("search", "thr_new2");
  mkdirSync(join(store, "src/store"), { recursive: true });
  commit(store, "src/store/prices.ts", "export const prices = [];\n");
  const close = (anyway: boolean) => harness.callRpc("task_close", { threadId: LEAD, anyway }) as Promise<{ closed: boolean; left: { branch: string }[] }>;
  const kept = await close(false);
  assert.equal(kept.closed, false);
  assert.ok(kept.left.some((each) => each.branch === "store"));
  assert.equal(archived.has(LEAD), false);
  assert.equal((await close(true)).closed, true);
  for (const id of [LEAD, "thr_new1", "thr_new2"]) assert.ok(archived.has(id), id);
});

test("a lead whose context was cleared finds its split and each part's state in its record", async (t) => {
  const { kept, tool, approve, started, settled, change, taskOf } = await swarmOn(t, [STORE, part("search")]);
  await approve();
  await started(2);
  await change("thr_new1", { land: LANDED });
  await until(async () => (await taskOf(LEAD)).swarm!.landed, (landed) => landed.includes("store"), "the store's merge");
  await kept("thr_new2", asks("q1"));
  await settled();
  const record = String(await tool("visor_show", {}));
  assert.match(record, /"landed": \[\s*"store"/);
  assert.match(record, /"search": "thr_new2"/);
  const { parts } = JSON.parse(String(await tool("visor_swarm_parts", {}))) as { parts: { part: string; state: string }[] };
  assert.deepEqual(parts.map((each) => [each.part, each.state]), [["store", "in"], ["search", "works"]]);
});

test("a split names each repo once, by its folder, and refuses one that is no project", async (t) => {
  const { refused, settled } = await swarmOn(t, [STORE, PAGE]);
  await settled();
  const plan = (split: SplitPart[]) => ({ revision: "Two repos.", intent: "The shop shows its price list.", split, steps: [{ title: "Bring the parts together", owner: "claude", check: "It loads." }], context: [{ text: "No price." }], approach: [{ text: "Two parts." }], changesData: false, renames: [], realSystems: [], ...DRAWN, ...SHAPED, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." }, stakes: { approachOpen: false, wideReach: false } });
  assert.match(await refused("visor_propose_plan", plan([STORE, { ...part("page"), repo: "nowhere" }])), /page: No bb project named nowhere/);
  assert.match(await refused("visor_propose_plan", plan([{ ...STORE, repo: "shop" }, { ...part("page"), owns: ["src/store"] }])), /both claim src\/store/);
});

test("a part of another repo builds and merges there, and the lead takes the branch in each repo and drafts one pull request for each", async (t) => {
  const PROJECT = { landing: "pull-request" };
  const { api, checkout, worktree, rest, spawned, partTree, kept, heard, tool, refused, approve, started, settled, taskOf } = await swarmOn(
    t,
    [{ ...STORE, repo: "api" }, part("page", [{ part: "store", step: "Serve the prices" }])],
    {},
    PROJECT,
  );
  await approve();
  await started(1);
  await settled();
  const linked = (await taskOf(LEAD)).repos;
  assert.deepEqual(linked.map((repo) => repo.name), ["api"], "the plugin linked the repo to the lead");
  assert.equal(git(api, "rev-parse", BRANCH), git(linked[0]!.path, "rev-parse", "HEAD"));
  assert.deepEqual([spawned[0]!.projectId, spawned[0]!.parentThreadId], ["proj_api", LEAD]);
  assert.match(spawned[0]!.prompt, /page, not started yet: [^]*It owns in the lead's own repo `src\/page`/);

  const store = partTree("store", "thr_new1", api);
  mkdirSync(join(store, "src/store"), { recursive: true });
  commit(store, "src/store/prices.ts", "export const prices = [];\n");
  const land = async (name: string, id: string) => {
    await kept(id, { built: { ...REPORT, ahead: null }, steps: DONE });
    await rest(id);
    await tool("visor_swarm_decide", { part: name, decision: "approve", reason: "It does what the split says." });
    await until(async () => (await taskOf(LEAD)).swarm!.landed, (landed) => landed.includes(name), `the merge of ${name}`);
  };
  await land("store", "thr_new1");
  assert.equal(git(api, "rev-parse", BRANCH), git(store, "rev-parse", "HEAD"));
  await started(2);
  assert.match(spawned[1]!.prompt, /You need what store's step "Serve the prices" \(thr_new1\) built in api\. It landed on `swarm\/thr_lead` there/);
  assert.doesNotMatch(spawned[1]!.prompt, /rebase your branch on that worktree/);
  assert.equal(spawned[1]!.projectId, "proj_shop");
  const page = partTree("page", "thr_new2");
  mkdirSync(join(page, "src/page"), { recursive: true });
  commit(page, "src/page/list.ts", "export const list = [];\n");
  assert.match(await refused("visor_propose_pulls", { pulls: [draft("shop")] }, "thr_new2"), /the lead of the swarm drafts/);
  await land("page", "thr_new2");
  await settled();
  const last = heard(LEAD).at(-1)!;
  assert.match(last, /`git merge --ff-only swarm\/thr_lead` in your own worktree, `git -C [^`]*\/api merge --ff-only swarm\/thr_lead` for api/);
  for (const [path, file] of [[worktree, "src/page/list.ts"], [linked[0]!.path, "src/store/prices.ts"]] as const) {
    git(path, "merge", "-q", "--ff-only", BRANCH);
    assert.match(git(path, "show", `HEAD:${file}`), /export const/);
  }

  for (const repo of [checkout, api]) git(repo, "remote", "add", "origin", repo);
  await kept(LEAD, { built: { ...REPORT, status: "approved", ahead: ["shop", "api"] }, steps: [{ title: "Bring the parts together", owner: "claude", state: "done" }] });
  assert.match(await refused("visor_propose_pulls", { pulls: [draft("shop")] }), /api: its branch holds commits ahead of its base, so it needs a draft/);
  await tool("visor_propose_pulls", { pulls: [draft("shop"), draft("api")] });
  const { pulls } = await taskOf(LEAD);
  assert.deepEqual([pulls?.status, pulls?.body.pulls.map((each) => each.repo)], ["waiting", ["shop", "api"]]);
});
