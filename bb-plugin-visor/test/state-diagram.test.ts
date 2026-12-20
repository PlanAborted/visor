// A state diagram draws the values of the ER field it changes: statesRefusal refuses a state the field does not hold,
// a field the ER diagram lacks, and a changed field of a closed set with no states; a report keeps each planned one.
import { test } from "node:test";
import assert from "node:assert/strict";

import { erSchema, statesSchema } from "../model/index.js";
import { statesMermaid } from "../read/mermaid.js";
import { asBuiltRefusal, statesRefusal } from "../read/plan.js";

const er = (change: string) =>
  erSchema.parse({
    entities: [
      { name: "bookings", change: "changed", fields: [{ name: "status", type: "text", change, values: ["booked", "cancelled", "refunded"] }, { name: "id", type: "uuid", key: "pk" }] },
    ],
  });
const MACHINE = {
  field: "bookings.status",
  states: [{ name: "booked" }, { name: "cancelled" }, { name: "refunded", change: "added" }],
  transitions: [
    { from: "booked", to: "cancelled", event: "the shop cancels" },
    { from: "cancelled", to: "refunded", event: "Stripe confirms", change: "added" },
  ],
};
const states = (machine: unknown) => statesSchema.parse([machine]);

test("a state the ER field does not hold is refused, and the field's own values pass", () => {
  assert.equal(statesRefusal({ er: er("changed"), states: states(MACHINE) }), null);
  const extra = { ...MACHINE, states: [...MACHINE.states, { name: "disputed" }] };
  assert.match(statesRefusal({ er: er("changed"), states: states(extra) }) ?? "", /states of bookings\.status names "disputed", which bookings\.status does not hold: its values are "booked", "cancelled", "refunded"/);
});

test("a state diagram of a field the ER diagram lacks is refused", () => {
  assert.match(statesRefusal({ er: er("changed"), states: states({ ...MACHINE, field: "bookings.state" }) }) ?? "", /states names bookings\.state, which is no field of the ER diagram/);
  assert.match(statesRefusal({ er: null, states: states(MACHINE) }) ?? "", /no field of the ER diagram/);
});

test("a changed field with values needs its states, and an untouched one does not", () => {
  assert.match(statesRefusal({ er: er("changed"), states: [] }) ?? "", /changes a field of a closed set: bookings\.status\. Give states/);
  assert.match(statesRefusal({ er: er("added"), states: [] }) ?? "", /bookings\.status/);
  assert.equal(statesRefusal({ er: er("untouched"), states: [] }), null);
});

test("a report draws each state diagram its plan drew", () => {
  const plan = { structure: [], outline: null, er: er("changed"), changesData: true, diagram: null, flow: null, rules: null, states: states(MACHINE) };
  const built = { structure: [], outline: null, er: er("changed"), diagram: null, flow: null, rules: null, states: [] };
  assert.match(asBuiltRefusal(plan, built) ?? "", /states of bookings\.status \(How it changes state\)/);
  assert.equal(asBuiltRefusal(plan, { ...built, states: states(MACHINE) }), null);
});

test("the states draw as a Mermaid state diagram, each event on its arrow and each change marked", () => {
  const source = statesMermaid(states(MACHINE)[0]!);
  assert.match(source, /^stateDiagram-v2\n/);
  assert.match(source, /state "refunded" as s_3\n/);
  assert.match(source, /s_1 --> s_2: the shop cancels\n/);
  assert.match(source, /s_2 --> s_3: Stripe confirms \(added\)\n/);
  assert.match(source, /class s_3 added/);
});

test("a plan that changes no stored data draws no states, and a field's values come once", () => {
  // The plan tool hands statesRefusal no ER diagram when changesData is false.
  assert.match(statesRefusal({ er: null, states: states(MACHINE) }) ?? "", /no field of the ER diagram/);
  assert.equal(erSchema.safeParse({ entities: [{ name: "b", change: "changed", fields: [{ name: "s", type: "text", values: ["a", "a"] }] }] }).success, false);
});

test("two states whose names are one word stay two boxes", () => {
  const source = statesMermaid(states({ field: "bookings.status", states: [{ name: "on hold" }, { name: "on-hold" }], transitions: [{ from: "on hold", to: "on-hold", event: "a; b" }] })[0]!);
  assert.match(source, /state "<span style='[^']*'>on hold<\/span>" as s_1\n {2}state "<span style='[^']*'>on-hold<\/span>" as s_2\n/);
  assert.match(source, /s_1 --> s_2: a#59; b/);
});
