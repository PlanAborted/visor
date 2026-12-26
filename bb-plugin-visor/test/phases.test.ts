// Each phase a task enters, with when, written by the task store as the task changes: the record the
// time-to-landing measure reads.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../domains/tasks/store.js";
import { taskSchema } from "../model/index.js";
import { phaseOf } from "../read/flow.js";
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

test("a question to the user, or a hold only they resume, is time waiting on the user", () => {
  const building = taskSchema.parse({ steps: [{ title: "Add the list", owner: "claude", state: "doing" }] });
  assert.equal(phaseOf(building), "building");
  assert.equal(phaseOf(taskSchema.parse({ ...building, decisions: [{ id: "q1", question: "Is the list up?", options: [{ label: "Yes", effect: "Claude goes on." }, { label: "No", effect: "Claude looks again." }], status: "waiting", askedAt: 1 }] })), "user");
  assert.equal(phaseOf({ ...building, hold: { how: "paused", by: "user", why: "Later", at: 1, resumes: "user", quote: null } }), "user");
  // The chief's own hold under Automatic, such as the session cap's, waits on nobody but the chief.
  assert.equal(phaseOf({ ...building, hold: { how: "paused", by: "chief", why: "The cap", at: 1, resumes: "chief", quote: null } }), "building");
});

test("a task that waits on someone else gets a building entry marked on others, which goes when it builds again", async () => {
  const { withPhase, waitsOnOthers, partOf } = await import("../read/flow.js");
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
  const { withPhase } = await import("../read/flow.js");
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
