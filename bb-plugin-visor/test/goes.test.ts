// What a running Go's terminal prints, read for a prompt that waits on the user (read/goes.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { openLine, promptOf } from "../read/goes.js";

test("a line the cursor stands on that asks for input is a prompt", () => {
  for (const asks of ["Password:", "[sudo] password for me: ", "Enter passphrase for key '/Users/me/.ssh/id': ", "Proceed? [y/N] ", "Continue (yes/no)? ", "Do you want to deploy these changes (y/n)?", "Press Enter to continue", "Enter the code:"]) {
    assert.equal(promptOf(`Installing\n${asks}`), asks.trim(), asks);
  }
});

test("a line that ended, a line of progress and a plain line are none", () => {
  for (const printed of ["Password:\n", "Is it done? yes\nCopying files", "Downloading 40%", "Step 2: copies the files", "", "\n"]) assert.equal(promptOf(printed), null, JSON.stringify(printed));
});

test("colours, the cursor's codes and a line drawn over itself leave the words alone", () => {
  assert.equal(openLine("one\r\n\u001b[1m\u001b[32m? \u001b[0mDeploy now?\u001b[0m \u001b[?25h"), "? Deploy now?");
  assert.equal(openLine("10%\r50%\rPassword: "), "Password:");
});
