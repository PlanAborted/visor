// The squash title a project's landTitle rule asks of a Built report: a report that breaks the rule is refused at
// once, with its reason, before any check runs. bb is the SDK's fake host; its host calls run the plugin's own host.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname } from "node:path";
import { commit, git } from "./support/repo.js";
import { refusal } from "./support/host.js";
import { TASK, taskOnMain } from "./support/task-on-main.js";
import { landTitleBreaks } from "../read/title.js";

/** A project that lands each branch as one titled commit, with a Trello tracker whose keys read BAKE. */
const TITLED = {
  check: "true",
  land: "true",
  tracker: { kind: "trello", board: "b", prefix: "BAKE" },
  landTitle: { types: ["feat", "fix"], maxLength: 40 },
};

test("a report whose squash title breaks the project's rule is refused with its reason", async (t) => {
  const { worktree, harness, reported, report, taskNow } = await taskOnMain(t, undefined, undefined, TITLED);
  commit(worktree, "PRICES.md", "a price\n");
  const refused = (landTitle?: string) => refusal(harness, "visor_report_built", reported(landTitle ? { landTitle } : {}), { threadId: TASK });
  assert.match(await refused(), /give landTitle, the squash title/);
  assert.match(await refused("fix the prices"), /does not read "\[<key>\] <type>\(<scope>\): <description>"/);
  assert.match(await refused("[BAKE-7] fix(shop): show each price"), /key BAKE-7 is not this task's card: use BAKE-0/);
  assert.match(await refused("[BAKE-0] chore(shop): show each price"), /type chore is not one this project takes: feat, fix/);
  assert.match(await refused("[BAKE-0] fix(shop): Show each price"), /starts in uppercase/);
  assert.match(await refused("[BAKE-0] fix(shop): show each price in the list"), /characters, over this project's 40/);
  assert.equal((await taskNow()).checking, null, "no refused report started a check");
  await report({ landTitle: "[BAKE-0] fix(shop): show each price" });
  assert.equal((await taskNow()).built?.body.landTitle, "[BAKE-0] fix(shop): show each price");
});

test("a report gives no squash title where no project asks for one", async (t) => {
  const { worktree, harness, reported } = await taskOnMain(t);
  commit(worktree, "PRICES.md", "a price\n");
  assert.match(await refusal(harness, "visor_report_built", reported({ landTitle: "[BAKE-0] fix(shop): show each price" }), { threadId: TASK }), /leave landTitle out/);
});

test("a landTitle rule needs a land command and a Trello tracker with a prefix", async (t) => {
  const { land: _land, ...noLand } = TITLED;
  await assert.rejects(taskOnMain(t, undefined, undefined, noLand), /landTitle needs a land command and a Trello tracker with a prefix/);
});

/** A land command that lands only when git config holds the title, as Orbit's land script reads it. */
const landsWithTitle = (title: string) =>
  `test "$(git config branch.task.landTitle)" = "${title}" || { echo "no title"; exit 1; }; git rebase -q main && git -C "$(git rev-parse --git-common-dir)/.." merge -q --ff-only "$(git rev-parse HEAD)"`;

test("the landing sets the report's squash title in git config before its land command runs", async (t) => {
  const title = "[BAKE-0] fix(shop): show each price";
  const { checkout, worktree, report, accept } = await taskOnMain(t, undefined, undefined, { ...TITLED, land: landsWithTitle(title) });
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report({ landTitle: title })), "landed");
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
});

test("a report accepted with no squash title, in a project that asks for one, stops with its reason", async (t) => {
  const { worktree, report, accept, taskNow, harness } = await taskOnMain(t, undefined, undefined, { check: "true", land: landsWithTitle("[BAKE-0] fix(shop): show each price") });
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  // The rule is set after the report, as a profile change between a report and its Accept would.
  await harness.setSettings({ projects: JSON.stringify({ [dirname(worktree)]: { landing: "main", ...TITLED, land: landsWithTitle("x") } }) });
  assert.equal(await accept(version), "stopped");
  assert.match((await taskNow()).land?.detail ?? "", /gives no landTitle: its session must report again with one/);
});

test("a task with its own card titles with that card's key, never the no-card one", () => {
  const rule = TITLED.landTitle;
  assert.equal(landTitleBreaks("[BAKE-12] fix(shop): show each price", rule, ["BAKE-12"], "BAKE"), null);
  assert.match(landTitleBreaks("[BAKE-0] fix(shop): show each price", rule, ["BAKE-12"], "BAKE") ?? "", /key BAKE-0 is not this task's card: use BAKE-12/);
});
