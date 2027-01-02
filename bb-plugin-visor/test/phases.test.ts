// Each phase a task enters, with when, written by the task store as the task changes: the record the
// time-to-landing measure reads.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../domains/tasks/store.js";
import { taskSchema } from "../model/index.js";
import { phaseOf, phaseUnderWay, timeUpTo, withAside, withHeld, withPhase } from "../read/flow.js";
import { userPhaseSince } from "../read/overview.js";
import { doneAt } from "../read/sidebar.js";
import { withoutTypedWaits } from "../read/typedwait.js";
import { workHost } from "./support/host.js";

const TASK = "thr_task";
const land = (state: "landing" | "blocked" | "landed") => ({ state, tries: 1, detail: null, commits: [], ranBy: null, whose: null, stages: [], ahead: null, line: null, lines: [], at: 1 });

test("the store writes each phase the task enters once, with when it entered it", async (t) => {
  mock.timers.enable({ apis: ["Date"], now: 1_000 });
  t.after(() => mock.timers.reset());
  const { bb } = workHost(t);
  const store = createStore(bb, {
    projectOf: async () => ({ landing: "main" }) as never,
    runAs: async () => undefined,
    waitFactsChanged: async () => undefined,
    keysChanged: async () => undefined,
    notifier: () => ({ mute: async () => undefined, schedule: () => undefined }) as never,
    changed: () => undefined,
  });
  const at = (ms: number) => mock.timers.setTime(ms);

  await store.updateTask(TASK, (task) => ({ ...task, steps: [{ title: "Add the list", owner: "claude", state: "doing" }] as never }));
  at(2_000);
  // A write that leaves the phase as it was adds nothing.
  await store.updateTask(TASK, (task) => ({ ...task, intent: "Keep the list" }));
  // A question of the user's open on the task is time spent waiting on them.
  const question = { id: "d1", question: "Which list?", options: [{ label: "Both", effect: "Both lists" }, { label: "One", effect: "One list" }], status: "waiting", askedAt: 2_000 };
  await store.updateTask(TASK, (task) => ({ ...task, decisions: [question] as never }));
  at(3_000);
  await store.updateTask(TASK, (task) => ({
    ...task,
    decisions: task.decisions.map((each) => ({ ...each, status: "answered", choice: 0 })),
    steps: task.steps.map((step) => ({ ...step, state: "done", proof: "seen" })),
    land: land("landing"),
  }));
  at(4_000);
  await store.updateTask(TASK, (task) => ({ ...task, land: land("blocked") }));
  at(5_000);
  await store.updateTask(TASK, (task) => ({ ...task, land: land("landing") }));
  at(6_000);
  await store.updateTask(TASK, (task) => ({ ...task, land: land("landed") }));

  const phases = (await store.readTask(TASK))?.phases.map(({ phase, at: when }) => [phase, when]);
  assert.deepEqual(phases, [
    ["building", 1_000],
    ["user", 2_000],
    ["landing", 3_000],
    ["stop", 4_000],
    ["landing", 5_000],
    ["landed", 6_000],
  ]);
});

test("a question to the user is time waiting on the user, and a hold is no phase of its own", () => {
  const building = taskSchema.parse({ steps: [{ title: "Add the list", owner: "claude", state: "doing" }] });
  assert.equal(phaseOf(building), "building");
  assert.equal(phaseOf(taskSchema.parse({ ...building, decisions: [{ id: "q1", question: "Is the list up?", options: [{ label: "Yes", effect: "Claude goes on." }, { label: "No", effect: "Claude looks again." }], status: "waiting", askedAt: 1 }] })), "user");
  assert.equal(phaseOf({ ...building, hold: { how: "paused", by: "user", why: "Later", at: 1, resumes: "user", quote: null } }), "building");
  assert.equal(phaseOf({ ...building, hold: { how: "paused", by: "chief", why: "The cap", at: 1, resumes: "chief", quote: null } }), "building");
});

test("a task that waits on someone else gets a building entry marked on others, which goes when it builds again", async () => {
  const { waitsOnOthers, partOf } = await import("../read/flow.js");
  const doneStep = { title: "Add the list", owner: "claude", state: "done", proof: "seen" };
  const waiting = (step: Record<string, unknown>) => taskSchema.parse({ steps: [doneStep, { title: "Ship it", owner: "claude", state: "waiting", onUser: false, since: 1, ...step }] });
  const pull = (more: Record<string, unknown>) => ({ repo: "kit", url: "u", number: 1, state: "open", checks: "passing", review: "none", comments: [], ...more });
  const accepted = { built: { kind: "built", version: 1, status: "approved", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [{ command: "x", passed: true, saw: "y" }] } } };
  const cases = {
    review: taskSchema.parse({ steps: [doneStep], ...accepted, opened: [pull({ review: "waiting" })] }),
    checks: taskSchema.parse({ steps: [doneStep], ...accepted, opened: [pull({ checks: "running" })] }),
    task: waiting({ note: "its fix on main", waitsOn: "thr_other", waitsOnName: "SHOP-1" }),
    ticket: waiting({ note: "QA", waitsOnTicket: { key: "SHOP-1", statuses: ["Ready for QA"] } }),
    colleague: waiting({ note: "Marie" }),
  };
  for (const [name, task] of Object.entries(cases)) {
    assert.equal(waitsOnOthers(task), true, name);
    assert.deepEqual(withPhase(task, 5).phases, [{ phase: "building", at: 5, on: "others" }], name);
  }
  // Once its step goes on, the mark goes: a building entry with none.
  const marked = withPhase(cases.colleague, 5);
  const again = withPhase({ ...marked, steps: [doneStep, { ...marked.steps[1]!, state: "doing" }] } as never, 9);
  assert.deepEqual(again.phases, [{ phase: "building", at: 5, on: "others" }, { phase: "building", at: 9 }]);
  // The same wait written again adds nothing.
  assert.equal(withPhase(marked, 7), marked);
  // A held task waits on a word, never on others.
  assert.equal(waitsOnOthers({ ...cases.colleague, hold: { how: "paused", by: "chief", why: "The cap", at: 1, resumes: "chief", quote: null } }), false);
  assert.deepEqual([partOf({ phase: "building", at: 1, on: "others" }), partOf({ phase: "building", at: 1 })], ["others", "building"]);
});

test("a swarm's lead that waits on its parts is at work, and waits on others only once every part is in", async () => {
  const part = (name: string) => ({ name, builds: `It builds the ${name}.`, repo: null, owns: [`src/${name}`], needs: [] });
  const split = [part("prices"), part("page")];
  const plan = { kind: "plan", version: 1, status: "approved", body: { purpose: "read one price", intent: "One price.", context: [], approach: [], diagram: null, steps: [{ title: "Bring the parts together", owner: "claude", check: "It runs.", serves: [1] }], risk: { reversible: true, undo: "A revert.", reach: "One page.", unverified: [] }, notDoing: [], stakes: { approachOpen: false, wideReach: false }, split } };
  const lead = (landed: string[]) =>
    taskSchema.parse({ plan, steps: [{ title: "Bring the parts together", owner: "claude", state: "waiting", onUser: false, since: 1, note: "the page", waitsOn: "thr_page", waitsOnName: "Page" }], swarm: { branch: "swarm/x", split, threads: { prices: "thr_prices", page: "thr_page" }, landed } });
  assert.deepEqual(withPhase(lead(["prices"]), 5).phases, [{ phase: "building", at: 5 }]);
  assert.deepEqual(withPhase(lead(["prices", "page"]), 5).phases, [{ phase: "building", at: 5, on: "others" }]);
});

test("a phase entry marked on others reads as building to a reader that knows only the five phases", async () => {
  const { z } = await import("zod");
  const { PHASES } = await import("../model/index.js");
  // The schema before the mark: a plain object, which drops a key it does not know.
  const before = z.array(z.object({ phase: z.enum(PHASES), at: z.number() })).catch([]);
  assert.deepEqual(before.parse([{ phase: "building", at: 1 }, { phase: "building", at: 2, on: "others" }, { phase: "landed", at: 3 }]), [
    { phase: "building", at: 1 },
    { phase: "building", at: 2 },
    { phase: "landed", at: 3 },
  ]);
});

test("a rest on the user's word is time spent waiting on them, and one on the chief's is not", () => {
  const rests = (on: string) => taskSchema.parse({ steps: [{ title: "Add the list", owner: "claude", state: "doing" }], rest: { on, needs: "Your reaction to the list", why: "It is on the page.", by: "session", at: 1, move: "Go on with step 1" } });
  assert.deepEqual(["user", "chief", "other"].map((on) => phaseOf(rests(on))), ["user", "building", "building"]);
});

const HOLDS = {
  "the user's pause": { how: "paused", by: "user", resumes: "user" },
  "the user's deferral": { how: "deferred", by: "user", resumes: "user" },
  "the chief's pause at the session cap": { how: "paused", by: "chief", resumes: "chief" },
  "a lead's hold of its part": { how: "paused", by: "lead", resumes: "lead" },
} as const;
const builds = (phases: object[], hold: object | null = null) =>
  taskSchema.parse({ steps: [{ title: "Add the list", owner: "claude", state: "doing" }], phases, hold: hold && { why: "Later", quote: null, at: 100, ...hold } });

test("each kind of hold marks its time as held, from its start to its end, and the time before and after counts", () => {
  for (const [name, hold] of Object.entries(HOLDS)) {
    const held = withPhase(builds([{ phase: "building", at: 0 }], hold), 105);
    assert.deepEqual(held.phases, [{ phase: "building", at: 0 }, { phase: "building", at: 100, held: true }], name);
    assert.equal(withPhase(held, 200), held, `${name}: a write while held adds nothing`);
    const back = withPhase({ ...held, hold: null }, 300);
    assert.deepEqual(back.phases, [...held.phases, { phase: "building", at: 300 }], name);
    assert.equal(timeUpTo(back.phases, 350), 150, name);
  }
});

test("a hold written as time on the user, before the mark was kept, reads as held", () => {
  const old = builds([{ phase: "building", at: 0 }, { phase: "user", at: 102 }], HOLDS["the user's deferral"]);
  const read = withHeld(old);
  assert.deepEqual(read.phases, [{ phase: "building", at: 0 }, { phase: "building", at: 100, held: true }, { phase: "user", at: 102, held: true }]);
  assert.deepEqual(withHeld(read).phases, read.phases);
});

test("a held task that lands is landed, and its held time is left out of its time to landing", () => {
  const held = withPhase(builds([{ phase: "building", at: 0 }], HOLDS["the user's pause"]), 105);
  const landed = withPhase({ ...held, land: land("landed") } as never, 400);
  assert.deepEqual(landed.phases.at(-1), { phase: "landed", at: 400 });
  assert.equal(timeUpTo(landed.phases, 400), 100);
});

test("a hold and its end change no phase: the phase under way began before them", () => {
  const phases = [{ phase: "building", at: 0 }, { phase: "user", at: 50 }, { phase: "user", at: 100, held: true }, { phase: "user", at: 300 }] as const;
  assert.equal(phaseUnderWay(phases)?.at, 50);
  assert.equal(phaseUnderWay([...phases, { phase: "building", at: 400 }])?.at, 400);
  // A hold written as time on the user, before the mark was kept.
  assert.equal(phaseUnderWay([{ phase: "building", at: 0 }, { phase: "user", at: 100, held: true }, { phase: "building", at: 300 }])?.at, 0);
});

test("a task set aside until a date holds its wait on the user, and Claude's work meanwhile counts", () => {
  const waits = [{ phase: "building", at: 0 }, { phase: "user", at: 50 }] as const;
  assert.deepEqual(withAside(waits, 100, 300), [...waits, { phase: "user", at: 100, held: true }, { phase: "user", at: 300 }]);
  assert.deepEqual(withAside(waits, 100, null), [...waits, { phase: "user", at: 100, held: true }]);
  // A new phase brought it back: nothing is added after it.
  assert.deepEqual(withAside([...waits, { phase: "landing", at: 200 }], 100, 201), [...waits, { phase: "user", at: 100, held: true }, { phase: "landing", at: 200 }]);
  assert.deepEqual(withAside([waits[0]], 100, 300), [waits[0]]);
  const stops = withAside([waits[0], { phase: "stop", at: 50 }], 100, 300);
  assert.equal(timeUpTo(stops, 310), 110);
  // Paused and resumed while it is aside: all of it is still held.
  const paused = [...waits, { phase: "user", at: 120, held: true }, { phase: "user", at: 130 }] as const;
  assert.deepEqual([timeUpTo(withAside(paused, 100, 300), 310), timeUpTo(withAside(paused, 100, null), 310)], [110, 100]);
});

test("since when a task waits on the user spans a hold, in every place that says it", () => {
  const phases = [{ phase: "user", at: 50 }, { phase: "user", at: 100, held: true }, { phase: "user", at: 300 }];
  assert.equal(userPhaseSince(taskSchema.parse({ phases })), 50);
  const typed = withoutTypedWaits(taskSchema.parse({ steps: [{ title: "Land it", owner: "claude", state: "waiting", onUser: true }], phases }));
  assert.equal(typed.decisions[0]?.askedAt, 50);
  // A task done before its hold became done then, not as the hold ended.
  const done = [{ phase: "user", at: 50 }, { phase: "building", at: 80 }, { phase: "building", at: 100, held: true }, { phase: "building", at: 300 }];
  assert.equal(doneAt(taskSchema.parse({ phases: done }), { id: "thr_a", parentThreadId: null }), 80);
});
