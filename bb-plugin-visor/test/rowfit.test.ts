// A task row's line of pull requests shows the ones that fit whole, then the count of the rest: never a cut name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { itemsThatFit } from "../read/sidebar.js";

// Three items whose right edges sit at 40, 100 and 160 px, 8 px apart, and a "+3" 20 px wide.
const RIGHTS = [40, 100, 160];

test("every item shows when the last one fits, with no room kept for a count", () => {
  assert.equal(itemsThatFit(RIGHTS, 160, 8, 20), 3);
});

test("when the last one does not fit, the line keeps room for the count after the items it shows", () => {
  // 100 + 8 + 20 = 128 fits in 150, so two show; the third, ending at 160, would be cut.
  assert.equal(itemsThatFit(RIGHTS, 150, 8, 20), 2);
  // 100 + 8 + 20 = 128 does not fit in 120: the second gives way to the count.
  assert.equal(itemsThatFit(RIGHTS, 120, 8, 20), 1);
  // An item and the count that end exactly at the line's edge fit: 100 + 8 + 20 = 128.
  assert.equal(itemsThatFit(RIGHTS, 128, 8, 20), 2);
});

test("a line too narrow for even one item shows only the count", () => {
  assert.equal(itemsThatFit(RIGHTS, 30, 8, 20), 0);
});

test("no items fit nothing", () => {
  assert.equal(itemsThatFit([], 100, 8, 20), 0);
});
