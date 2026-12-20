// How it flows names only the parts the C4 diagrams and the outline have, and carries each changed path between
// them: flowRefusal holds both, and flowMermaid draws each part by the name its diagram gives it.
import { test } from "node:test";
import assert from "node:assert/strict";

import { flowSchema, outlineSchema, structureSchema } from "../model/index.js";
import { flowMermaid } from "../read/mermaid.js";
import { flowRefusal, partsOf } from "../read/plan.js";

const element = (id: string, name: string, change = "untouched") => ({ id, name, kind: "container", does: "Serves.", change });
const structure = (links: { from: string; to: string; label: string; change: string }[]) =>
  structureSchema.parse([{ level: "container", scope: "shop", elements: [element("app", "Staff app", "changed"), element("api", "Shop API")], links }]);
const outline = (calls: { from: string; to: string; label: string; change: string }[], domains: [string | null, string | null] = ["booking", "credits"]) =>
  outlineSchema.parse({
    units: [
      { id: "bookings", name: "BookingService", kind: "service", domain: domains[0], change: "changed" },
      { id: "credits", name: "CreditService", kind: "service", domain: domains[1], change: "untouched" },
    ],
    calls,
  });
const flow = (participants: string[], messages: { from: string; to: string; label: string; change?: string }[]) => flowSchema.parse({ participants, messages });

test("a flow that names a part no C4 element or outline unit has is refused, and one of their ids passes", () => {
  const body = { structure: structure([]), outline: outline([]) };
  assert.match(flowRefusal({ ...body, flow: flow(["app", "mailer"], [{ from: "app", to: "mailer", label: "sends" }]) }) ?? "", /flow names "mailer", which no C4 element or outline unit has/);
  assert.equal(flowRefusal({ ...body, flow: flow(["app", "bookings"], [{ from: "app", to: "bookings", label: "moves" }]) }), null);
});

test("a changed C4 link needs a message from its source to its target, and an untouched one does not", () => {
  const changed = structure([{ from: "app", to: "api", label: "POST /move", change: "added" }]);
  assert.match(flowRefusal({ structure: changed, outline: null, flow: null }) ?? "", /The work changes the link "POST \/move" from app to api: give flow/);
  // A message the other way is not the changed path.
  assert.match(flowRefusal({ structure: changed, outline: null, flow: flow(["app", "api"], [{ from: "api", to: "app", label: "moved" }]) }) ?? "", /flow has no message for the link "POST \/move" from app to api/);
  assert.equal(flowRefusal({ structure: changed, outline: null, flow: flow(["app", "api"], [{ from: "app", to: "api", label: "move" }]) }), null);
  assert.equal(flowRefusal({ structure: structure([{ from: "app", to: "api", label: "GET /day", change: "untouched" }]), outline: null, flow: null }), null);
});

test("a changed call between two domains needs a message, and one inside a domain or with no domain does not", () => {
  const call = [{ from: "bookings", to: "credits", label: "carry(credits)", change: "changed" }];
  assert.match(flowRefusal({ structure: [], outline: outline(call), flow: null }) ?? "", /the call "carry\(credits\)" from bookings to credits/);
  assert.equal(flowRefusal({ structure: [], outline: outline(call), flow: flow(["bookings", "credits"], [{ from: "bookings", to: "credits", label: "carry" }]) }), null);
  assert.equal(flowRefusal({ structure: [], outline: outline(call, ["booking", "booking"]), flow: null }), null);
  assert.equal(flowRefusal({ structure: [], outline: outline(call, ["booking", null]), flow: null }), null);
  assert.equal(flowRefusal({ structure: [], outline: outline([{ ...call[0]!, change: "untouched" }]), flow: null }), null);
});

test("the flow draws each part by its diagram's name, and bands each message the work touches", () => {
  const body = { structure: structure([]), outline: outline([]) };
  const source = flowMermaid(flow(["app", "bookings"], [{ from: "app", to: "bookings", label: "move: now", change: "added" }, { from: "bookings", to: "app", label: "moved" }]), partsOf(body));
  assert.match(source, /^sequenceDiagram\n/);
  assert.match(source, /participant n_app as Staff app\n/);
  assert.match(source, /participant n_bookings as BookingService\n/);
  assert.match(source, /rect rgba\([^)]*\)\n {2}n_app->>n_bookings: move#58; now \(added\)\n {2}end\n/);
  assert.match(source, /\n {2}n_bookings->>n_app: moved$/);
});

test("a ; or a # in a name or a label is an entity, so Mermaid's sequence lexer reads the whole line", () => {
  const source = flowMermaid(flow(["app", "bookings"], [{ from: "app", to: "bookings", label: "save(a; b) via Bookings#create" }]), new Map([["app", "C# app; v2"]]));
  assert.match(source, /participant n_app as C#35; app#59; v2\n/);
  assert.match(source, /n_app->>n_bookings: save\(a#59; b\) via Bookings#35;create$/m);
});

test("a removed link or call needs no message: the flow shows the path the work keeps or adds", () => {
  const removed = structure([{ from: "app", to: "api", label: "GET /old", change: "removed" }]);
  assert.equal(flowRefusal({ structure: removed, outline: null, flow: null }), null);
  assert.equal(flowRefusal({ structure: [], outline: outline([{ from: "bookings", to: "credits", label: "old()", change: "removed" }]), flow: null }), null);
});

test("a flow can name every end the refusal can require, past ten parts", () => {
  const ids = Array.from({ length: 12 }, (_, index) => `p${index}`);
  const parsed = flowSchema.safeParse({ participants: ids, messages: [{ from: "p0", to: "p11", label: "calls" }] });
  assert.equal(parsed.success, true);
});
