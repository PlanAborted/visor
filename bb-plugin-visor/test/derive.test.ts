// What the plugin works out from a plan's or a report's own diagrams (read/derive.ts): each case is the shape of a
// logged refused call, which now passes its check with nothing more from the session.
import { test } from "node:test";
import assert from "node:assert/strict";

import { c4Schema, erSchema, outlineSchema, rulesSchema, statesSchema, type StateMachine } from "../model/index.js";
import { derived, derivedBuilt } from "../read/derive.js";
import { asBuiltRefusal, flowRefusal, statesRefusal } from "../read/plan.js";

const OUTLINE = outlineSchema.parse({
  units: [
    { id: "pane", name: "TaskPane", kind: "component", domain: "app", change: "changed" },
    { id: "tasks", name: "TasksService", kind: "service", domain: "tasks", change: "changed" },
  ],
  calls: [{ from: "pane", to: "tasks", label: "task_defer", change: "added" }],
});
const CONTAINER = c4Schema.parse({
  level: "container",
  scope: "shop",
  elements: [
    { id: "app", name: "Front desk app", kind: "container", does: "Shows the bookings.", change: "changed" },
    { id: "api", name: "Front desk API", kind: "container", does: "Serves the bookings.", change: "changed" },
  ],
  links: [{ from: "app", to: "api", label: "procedures", change: "added" }],
});
const ER = erSchema.parse({
  entities: [{ name: "booking_reviews", change: "added", fields: [{ name: "decision", type: "text", change: "added", values: ["kept", "dropped"] }, { name: "note", type: "text", change: "added" }] }],
});
const EMPTY = { flow: null, structure: [], outline: null, er: null, states: [] as StateMachine[], rules: null };

test("a changed call between two domains with no flow gets its message", () => {
  const body = { ...EMPTY, outline: OUTLINE };
  assert.match(flowRefusal(body) ?? "", /give flow/);
  const filled = derived(body);
  assert.deepEqual(filled.flow, { participants: ["pane", "tasks"], messages: [{ from: "pane", to: "tasks", label: "task_defer", change: "added" }] });
  assert.equal(flowRefusal(filled), null);
});

test("a flow that lacks a changed link's message gets it after its own", () => {
  const flow = { participants: ["app", "api"], messages: [{ from: "api", to: "app", label: "the bookings", change: "untouched" as const }] };
  const filled = derived({ ...EMPTY, structure: [CONTAINER], flow });
  assert.deepEqual(filled.flow?.messages.map((message) => message.label), ["the bookings", "procedures"]);
  assert.equal(flowRefusal(filled), null);
});

test("a participant given by a part's name is that part, and a name no part has stays refused", () => {
  const flow = { participants: ["Front desk app", "Front desk API"], messages: [{ from: "Front desk app", to: "Front desk API", label: "procedures", change: "added" as const }] };
  const filled = derived({ ...EMPTY, structure: [CONTAINER], flow });
  assert.deepEqual(filled.flow?.participants, ["app", "api"]);
  assert.equal(flowRefusal(filled), null);
  const stranger = derived({ ...EMPTY, structure: [CONTAINER], flow: { ...flow, participants: [...flow.participants, "printer"] } });
  assert.match(flowRefusal(stranger) ?? "", /"printer", which no C4 element or outline unit has/);
});

test("a changed field of a closed set with no state diagram gets its values as states", () => {
  assert.match(statesRefusal({ er: ER, states: [] }) ?? "", /closed set: booking_reviews\.decision/);
  const filled = derived({ ...EMPTY, er: ER });
  assert.deepEqual(filled.states, [{ field: "booking_reviews.decision", states: [{ name: "kept", change: "added" }, { name: "dropped", change: "added" }], transitions: [] }]);
  assert.equal(statesRefusal(filled), null);
});

test("a plan that changes no stored data draws no states from its ER diagram", () => {
  const filled = derived({ ...EMPTY, er: ER, changesData: false });
  assert.deepEqual(filled.states, []);
  assert.equal(statesRefusal({ er: null, states: filled.states }), null);
});

test("a state diagram of a field that lists no values gives the field its states as values", () => {
  const bare = erSchema.parse({ entities: [{ name: "startup_documents", change: "added", fields: [{ name: "kind", type: "text", change: "added" }] }] });
  const states = statesSchema.parse([{ field: "startup_documents.kind", states: [{ name: "policies" }, { name: "audits" }] }]);
  assert.match(statesRefusal({ er: bare, states }) ?? "", /values are none/);
  const filled = derived({ ...EMPTY, er: bare, states });
  assert.deepEqual(filled.er?.entities[0]?.fields[0]?.values, ["policies", "audits"]);
  assert.equal(statesRefusal(filled), null);
});

test("a rule case that names what it was is marked changed", () => {
  const rules = rulesSchema.parse({ conditions: ["Who opens it"], cases: [{ when: ["a customer"], outcome: "Sees the list", line: 1 }, { when: ["a stranger"], outcome: "Sees nothing", was: "Sees the list", line: 1 }] });
  assert.deepEqual(derived({ ...EMPTY, rules }).rules?.cases.map((each) => each.change), ["untouched", "changed"]);
  // A case marked added that names what it was is changed too; a removed one stays removed.
  const marked = rulesSchema.parse({ ...rules, cases: [{ ...rules.cases[0], was: "Saw nothing", change: "added" }, { ...rules.cases[1], change: "removed" }] });
  assert.deepEqual(derived({ ...EMPTY, rules: marked }).rules?.cases.map((each) => each.change), ["changed", "removed"]);
});

test("a field of one value needs no state diagram, and fields past three take only the room left", () => {
  const one = erSchema.parse({ entities: [{ name: "class_decisions", change: "added", fields: [{ name: "kind", type: "text", change: "added", values: ["target"] }] }] });
  assert.equal(statesRefusal({ er: one, states: [] }), null);
  const field = (name: string) => ({ name, type: "text", change: "added", values: ["a", "b"] });
  const many = erSchema.parse({ entities: [{ name: "bookings", change: "added", fields: ["one", "two", "three", "four"].map(field) }] });
  assert.match(statesRefusal({ er: many, states: [] }) ?? "", /bookings\.one, bookings\.two, bookings\.three, bookings\.four/);
  const filled = derived({ ...EMPTY, er: many });
  assert.deepEqual(filled.states.map((machine) => machine.field), ["bookings.one", "bookings.two", "bookings.three"]);
  assert.equal(statesRefusal(filled), null);
});

test("a report that leaves out a diagram its plan drew takes it from the plan, as built", () => {
  const plan = { ...EMPTY, structure: [CONTAINER], outline: OUTLINE, changesData: true, er: ER, states: derived({ ...EMPTY, er: ER }).states, diagram: null };
  const report = { ...EMPTY, diagram: null };
  assert.match(asBuiltRefusal(plan, report) ?? "", /structure at the container level.*outline.*er.*states of booking_reviews\.decision/);
  const filled = derivedBuilt(plan, report);
  assert.equal(asBuiltRefusal(plan, filled), null);
  assert.equal(flowRefusal(filled), null);
});
