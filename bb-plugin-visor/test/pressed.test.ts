// The mark of a press (app/ui/pressed.ts), on a clock moved by hand: what takes it, how long it stays, and what takes it back.
import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { markPresses } from "../app/ui/pressed.js";

/** A part of the page as the mark asks of it: what kind of thing it is, and what it stands in. */
class Thing {
  marked = false;
  readonly is: string;
  readonly within: Thing | null;
  readonly control: Thing | null;
  readonly off: boolean;
  readonly shadowRoot = null;
  constructor(is: string, { within = region, control = null, off = false }: { within?: Thing | null; control?: Thing | null; off?: boolean } = {}) {
    [this.is, this.within, this.control, this.off] = [is, within, control, off];
  }
  setAttribute() {
    this.marked = true;
  }
  removeAttribute() {
    this.marked = false;
  }
  matches(selector: string): boolean {
    if (selector.startsWith(":disabled")) return this.off;
    return selector.split(/, (?![^(]*\))/).some((each) => each.replace(/:not\(.*\)/, "") === this.is);
  }
  closest(selector: string): Thing | null {
    return this.matches(selector) ? this : (this.within?.closest(selector) ?? null);
  }
  path(): Thing[] {
    return [this, ...(this.within?.path() ?? [])];
  }
}
const region: Thing = new Thing('[data-bb-plugin="visor"]', { within: null });

const heard = new Map<string, (event: object) => void>();
const page = { addEventListener: (name: string, does: (event: object) => void) => void heard.set(name, does) };
Object.assign(globalThis, { Element: Thing, window: page, document: page });
let clock = 0;
performance.now = () => clock;
mock.timers.enable({ apis: ["setTimeout"] });
const pass = (ms: number) => {
  clock += ms;
  mock.timers.tick(ms);
};
function send(name: string, on: Thing | typeof page, more: object = {}) {
  heard.get(name)!({ target: on, composedPath: () => (on instanceof Thing ? on.path() : [on]), isPrimary: true, button: 0, buttons: 1, pointerType: "touch", clientX: 100, clientY: 100, key: "", repeat: false, ...more });
}
markPresses();
beforeEach(() => {
  send("blur", page);
  pass(1000);
});

test("a press takes its mark as the finger lands, and a quick tap keeps it 120 ms", () => {
  const button = new Thing("button");
  send("pointerdown", new Thing("span", { within: button }));
  assert.equal(button.marked, true);
  pass(20);
  send("pointerup", button);
  // Its act turned it off, and it lost the focus.
  send("blur", button);
  pass(99);
  assert.equal(button.marked, true);
  pass(1);
  assert.equal(button.marked, false);
});

test("a held press keeps its mark until the finger lifts", () => {
  const button = new Thing("button");
  send("pointerdown", button);
  pass(900);
  assert.equal(button.marked, true);
  send("pointerup", button);
  pass(0);
  assert.equal(button.marked, false);
});

test("a scroll takes the mark back at once, by the browser's word or by how far the finger went", () => {
  const row = new Thing("button");
  send("pointerdown", row);
  send("pointercancel", row);
  assert.equal(row.marked, false);
  send("pointerdown", row);
  send("pointermove", row, { clientY: 108 });
  assert.equal(row.marked, true);
  send("pointermove", row, { clientY: 111 });
  assert.equal(row.marked, false);
});

test("a mouse that leaves the press takes its mark along, however little it moved inside", () => {
  const [button, ground] = [new Thing("button"), new Thing("div")];
  send("pointerdown", button, { pointerType: "mouse" });
  send("pointermove", button, { pointerType: "mouse", clientX: 180 });
  assert.equal(button.marked, true);
  send("pointermove", ground, { pointerType: "mouse", clientX: 181 });
  assert.equal(button.marked, false);
});

test("a second press takes the mark from the first, whose end no longer counts", () => {
  const [first, second] = [new Thing("button"), new Thing("button")];
  send("pointerdown", first);
  send("pointerup", first);
  pass(60);
  send("pointerdown", second);
  assert.deepEqual([first.marked, second.marked], [false, true]);
  pass(500);
  assert.equal(second.marked, true);
});

test("a label is marked whole for its box, and a field, a press that is off, the ground and bb's own part never", () => {
  const label = new Thing("label", { control: new Thing("input") });
  // The fixture's input is a text field, so the box of a label is a button here.
  const boxed = new Thing("label", { control: new Thing("button") });
  const never = [label, new Thing("textarea"), new Thing("button", { off: true }), new Thing("div"), new Thing("button", { within: null })];
  for (const each of never) {
    send("pointerdown", each);
    assert.equal(each.marked, false, each.is);
  }
  send("pointerdown", new Thing("span", { within: boxed }));
  assert.equal(boxed.marked, true);
});

test("the dimmed ground around a dialog is marked where it is pressed itself, and not by a press on the dialog", () => {
  const ground = new Thing("[data-scrim]");
  send("pointerdown", new Thing("div", { within: ground }));
  assert.equal(ground.marked, false);
  send("pointerdown", ground);
  assert.equal(ground.marked, true);
});

test("the other button of a mouse marks nothing, nor Control with the first one, nor does a second finger", () => {
  const button = new Thing("button");
  send("pointerdown", button, { pointerType: "mouse", button: 2 });
  send("pointerdown", button, { pointerType: "mouse", ctrlKey: true });
  send("pointerdown", button, { isPrimary: false });
  assert.equal(button.marked, false);
});

test("Enter and Space mark the press they take, once, and no field", () => {
  const [button, field] = [new Thing("button"), new Thing("textarea")];
  for (const key of ["Enter", " "]) {
    send("keydown", button, { key });
    assert.equal(button.marked, true);
    pass(200);
    send("keyup", button, { key });
    pass(0);
    assert.equal(button.marked, false);
  }
  send("keydown", button, { key: "a" });
  send("keydown", field, { key: "Enter" });
  assert.deepEqual([button.marked, field.marked], [false, false]);
});
