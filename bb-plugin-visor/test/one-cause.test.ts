// One cause said once on a sheet (app/ui/cause.ts), and what a mockup's failed read says of its cause (app/mockup.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { answered } from "../app/mockup.js";
import { createOutage } from "../app/outage.js";
import { Cause, causeOf, inPageOrder, type Teller } from "../app/ui/cause.js";

const AWAY = "Host is not connected";
let made = 0;
const teller = (part: string, why = AWAY, read: unknown = {}): Teller => ({ id: `part-${++made}`, at: { current: null }, part, read, why });
const said = (...tellers: Teller[]) => tellers.map((each) => causeOf(tellers, each.id));
/** A part that stands at a place of the page, as far as its order asks. */
const placed = (part: string, place: number): Teller => {
  const PRECEDING = 2;
  const element = { place, DOCUMENT_POSITION_PRECEDING: PRECEDING, compareDocumentPosition: (other: { place: number }) => (other.place < place ? PRECEDING : 0) };
  return { ...teller(part), at: { current: element as unknown as HTMLElement } };
};

test("the first part on the page says the cause, and the others that it is the same", () => {
  assert.deepEqual(said(teller("the document"), teller("the change"), teller("the mockup")), [Cause.whole, Cause.same, Cause.same]);
});

test("a part that failed on another cause says its own", () => {
  assert.deepEqual(said(teller("the document"), teller("the change", "No folder holds it"), teller("the mockup")), [Cause.whole, Cause.whole, Cause.same]);
});

test("a read that is drawn in several places says once that it failed", () => {
  const read = {};
  const drawn = () => teller("the pictures", AWAY, read);
  assert.deepEqual(said(teller("the document"), drawn(), drawn()), [Cause.whole, Cause.same, Cause.said]);
  assert.deepEqual(said(drawn(), drawn()), [Cause.whole, Cause.said]);
});

test("two parts of one read each say that they did not load", () => {
  const read = {};
  assert.deepEqual(said(teller("the tasks of the week", AWAY, read), teller("the usage limits", AWAY, read)), [Cause.whole, Cause.same]);
});

test("a part the sheet does not know yet says its cause whole", () => {
  assert.equal(causeOf([teller("the document")], "another part"), Cause.whole);
});

test("a part that fails late in a fold over the others takes the place it has on the page", () => {
  const tellers = [placed("the pictures", 1), placed("the change", 3), placed("the document", 2)];
  assert.deepEqual(inPageOrder(tellers).map((each) => each.part), ["the pictures", "the document", "the change"]);
});

test("a mockup on a machine that is away fails with bb's words, and is no sign that bb gives no answer", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ code: "host_unavailable", message: AWAY }, { status: 502 }));
  await assert.rejects(createOutage().read((signal) => answered("/mockup", signal)), { message: AWAY });
});
