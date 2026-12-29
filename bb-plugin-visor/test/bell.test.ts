// The bell's state in the window (app/bell.ts): what a press, its answer and a look back leave shown, in any order.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createBell } from "../app/bell.js";

/** An answer of bb that comes when the test says. */
function answer() {
  let give: (on: boolean) => void = () => {};
  const comes = new Promise<boolean>((resolve) => void (give = resolve));
  return { comes: () => comes, give };
}

test("a press shows at once, and then what bb answers", async () => {
  const bell = createBell();
  const bb = answer();
  const { ends } = bell.turn(true, bb.comes);
  assert.equal(bell.get(), true);
  bb.give(false);
  await ends;
  assert.equal(bell.get(), false);
});

test("of two opposite presses the later one stands, whichever answer comes first and also when the first is refused", async () => {
  for (const order of [["first", "later"], ["later", "first"]] as const) {
    const bell = createBell();
    const bb = { first: answer(), later: answer() };
    const ends = { first: bell.turn(false, bb.first.comes).ends, later: bell.turn(true, bb.later.comes).ends };
    for (const each of order) {
      bb[each].give(each === "later");
      await ends[each];
      assert.equal(bell.get(), true, `${order.join(", then ")}: after the answer of the ${each}`);
    }
  }
  const bell = createBell();
  const first = bell.turn(false, answer().comes);
  bell.turn(true, answer().comes);
  first.takeBack();
  assert.equal(bell.get(), true);
});

test("a refused press comes back to what stood before it", () => {
  const bell = createBell();
  bell.turn(false, answer().comes).takeBack();
  assert.equal(bell.get(), true);
});

test("two opposite presses that are both refused leave what bb said, and a refused one after an answer leaves that answer", async () => {
  const bell = createBell();
  await bell.look(async () => true);
  const [first, later] = [bell.turn(false, answer().comes), bell.turn(true, answer().comes)];
  first.takeBack();
  later.takeBack();
  assert.equal(bell.get(), true);
  const bb = answer();
  const off = bell.turn(false, bb.comes);
  const on = bell.turn(true, answer().comes);
  bb.give(false);
  await off.ends;
  on.takeBack();
  assert.equal(bell.get(), false);
});

test("a look that a press overtook says nothing, and one after it does", async () => {
  const bell = createBell();
  const bb = answer();
  const looks = bell.look(bb.comes);
  bell.turn(true, answer().comes);
  bb.give(false);
  await looks;
  assert.equal(bell.get(), true);
  await bell.look(async () => false);
  assert.equal(bell.get(), false);
});
