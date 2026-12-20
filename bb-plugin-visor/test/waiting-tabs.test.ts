// The rule that turns the list's tab icon yellow in bb's strip (app/strip.ts) while something waits on the user, by
// the label bb gives the list's tab button.
import { test } from "node:test";
import assert from "node:assert/strict";
import { waitingTabCss } from "../app/strip.js";

test("the waiting tab rule names the list's tab icon by bb's label, and is empty when nothing waits", () => {
  assert.equal(waitingTabCss(false), "");
  const css = waitingTabCss(true);
  const selector = css.slice(0, css.indexOf("{")).trim();
  assert.equal(/button\[aria-label="([^"]+)"\] > span:first-child$/.exec(selector)?.[1], "Show task panel");
  assert.match(css, /\{\s*color: var\(--attention\) !important;\s*\}$/);
});
