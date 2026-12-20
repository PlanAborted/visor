// Hold and Resume in a thread's menu (app/holds.ts): which threads show which.
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema } from "../model/index.js";
import { holdPressOf } from "../read/move.js";

const held = (how: "paused" | "stopped" | "deferred") => taskSchema.parse({ hold: { how, by: "user", why: "Held", at: 1, resumes: "user" } });

test("an open task shows Hold, a paused or stopped one Resume, and a deferred task, the chief, a closed thread or a thread with no task neither", () => {
  const open = taskSchema.parse({});
  assert.deepEqual(
    [
      holdPressOf(open, false, false),
      holdPressOf(held("paused"), false, false),
      holdPressOf(held("stopped"), false, false),
      holdPressOf(held("deferred"), false, false),
      holdPressOf(open, false, true),
      holdPressOf(open, true, false),
      holdPressOf(null, false, false),
      holdPressOf(undefined, false, false),
    ],
    ["hold", "resume", "resume", null, null, null, null, null],
  );
});
