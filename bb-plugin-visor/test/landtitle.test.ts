// The squash title a project's landTitle rule asks of a Built report: a report that breaks the rule is refused at
// once, with its reason, before any check runs. bb is the SDK's fake host; its host calls run the plugin's own host.
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { commit, EXIT_WITH_TEST, git } from "./support/repo.js";
import { call, refusal } from "./support/host.js";
import { LAND_TITLE, TASK, taskOnMain, until } from "./support/task-on-main.js";
import { landTitleBreaks, squashTitleOf, titlesBreak } from "../read/title.js";

/** Link a repo to the task, as visor_link_repo records one once it made its worktree. */
async function linkRepo(bb: Awaited<ReturnType<typeof taskOnMain>>["bb"], repo: { name: string; path: string; base: string }) {
  const stored = (await bb.storage.kv.get(`task:${TASK}`)) as Record<string, unknown>;
  await bb.storage.kv.set(`task:${TASK}`, { ...stored, repos: [repo] });
}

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
  const refused = (landTitle: string | null = null) => refusal(harness, "visor_report_built", reported({ landTitle }), { threadId: TASK });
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

/** What the plugin answers a report it refuses, with these titles. */
const refusedWith = ({ harness, reported }: Awaited<ReturnType<typeof taskOnMain>>, titles: Record<string, unknown>) =>
  refusal(harness, "visor_report_built", reported(titles), { threadId: TASK });

test("a report with commits and no title is refused with its reason, and an accepted one lands them as one commit under it", async (t) => {
  const task = await taskOnMain(t);
  commit(task.worktree, "PRICES.md", "a price\n");
  commit(task.worktree, "MORE.md", "more\n");
  assert.match(await refusedWith(task, { landTitle: null }), /give landTitle for shop, its title in the style of that repo's own git log/);
  assert.match(await refusedWith(task, { landTitle: "shop - show prices\n\nand why" }), /goes on past its first line/);
  assert.equal((await task.taskNow()).checking, null, "no refused report started a check");
  assert.equal(await task.accept(await task.report({ landTitle: "shop - show each price" })), "landed");
  assert.equal(git(task.checkout, "log", "--format=%s", "main"), "shop - show each price\nedit README.md");
});

test("a report of a task with no commit needs no title", async (t) => {
  const { report, taskNow } = await taskOnMain(t);
  await report({ landTitle: null });
  assert.equal((await taskNow()).built?.body.landTitle, null);
});

test("each repo of a task lands under its own title, and a linked one with none is refused by its name", async (t) => {
  const task = await taskOnMain(t, undefined, undefined, undefined, { dots: { landing: "main", check: "true" } });
  const dots = join(dirname(task.checkout), "dots");
  const linked = join(dirname(task.checkout), "dots-task");
  git(dirname(task.checkout), "init", "-q", "-b", "main", "dots");
  commit(dots, "README.md", "dots\n");
  git(dots, "worktree", "add", "-q", "-b", "task", linked);
  await linkRepo(task.bb, { name: "dots-task", path: linked, base: "main" });
  for (const worktree of [task.worktree, linked]) for (const file of ["A.md", "B.md"]) commit(worktree, file, "text\n");
  assert.match(await refusedWith(task, {}), /give an entry in landTitles for dots-task/);
  assert.match(await refusedWith(task, { landTitles: [{ repo: "nowhere", title: "x" }] }), /landTitles names nowhere, which is no linked repo/);
  assert.equal(await task.accept(await task.report({ landTitles: [{ repo: "dots-task", title: "dots - show the price list" }] })), "landed", (await task.taskNow()).land?.detail ?? "");
  assert.equal(git(task.checkout, "log", "--format=%s", "main"), `${LAND_TITLE}\nedit README.md`);
  assert.equal(git(dots, "log", "--format=%s", "main"), "dots - show the price list\nedit README.md");
});

test("an accepted report with no title, on work that needs one, stops with its reason", async (t) => {
  const { checkout, worktree, report, accept, taskNow } = await taskOnMain(t);
  // The commit comes after the report, as a report accepted before titles were asked for would hold it.
  const version = await report({ landTitle: null });
  commit(worktree, "PRICES.md", "a price\n");
  const main = git(checkout, "rev-parse", "main");
  const ended = await accept(version);
  assert.equal(ended, "stopped");
  assert.match((await taskNow()).land?.detail ?? "", /give landTitle for shop.*must report again with it/);
  assert.equal(git(checkout, "rev-parse", "main"), main);
});

test("a session told of a failed check reads that the title comes from its report", async (t) => {
  const { worktree, report, accept, sent } = await taskOnMain(t, undefined, undefined, { check: `[ -z "$(git log -1 --format=%s | grep private)" ]` });
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report({ landTitle: "shop - hide the private price" })), "blocked");
  assert.match(sent.join("\n"), /titled "shop - hide the private price"\. If the fault is in that title, change no file: report again with another one/);
  assert.equal(git(worktree, "log", "-1", "--format=%s"), "edit PRICES.md", "the branch has its own commit again");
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
  const version = await report({ landTitle: null });
  commit(worktree, "PRICES.md", "a price\n");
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

test("a title nothing on main takes is refused: a swarm's part's, a pull request project's, and a second one for one repo", async (t) => {
  const part = await taskOnMain(t);
  const stored = (await part.bb.storage.kv.get(`task:${TASK}`)) as Record<string, unknown>;
  git(part.checkout, "branch", "swarm/prices");
  await part.bb.storage.kv.set(`task:${TASK}`, { ...stored, part: { name: "prices", repo: null, owns: ["PRICES.md"], needs: [], lead: "thr_lead", branch: "swarm/prices", gives: [] } });
  assert.match(await refusedWith(part, {}), /Nothing of shop lands on main as one commit: leave landTitle out/);
  const pulls = await taskOnMain(t);
  await pulls.harness.setSettings({ projects: JSON.stringify({ [dirname(pulls.worktree)]: { landing: "pull-request", check: "true" } }) });
  assert.match(await refusedWith(pulls, {}), /Nothing of shop lands on main as one commit: leave landTitle out/);
  const twice = { squashes: true, landTitle: null };
  assert.match(titlesBreak([{ name: "shop", ...twice }, { name: "dots", ...twice }], { landTitle: "x", landTitles: [{ repo: "dots", title: "a" }, { repo: "dots", title: "b" }] }) ?? "", /gives dots two titles/);
});

test("a linked repo with a landTitle rule takes its title from landTitles, never the task's own", () => {
  const repos = [{ name: "shop", squashes: true, landTitle: null }, { name: "orbit", squashes: false, landTitle: {} }];
  const built = { landTitle: "shop - show prices", landTitles: [{ repo: "orbit", title: "[BAKE-0] fix(shop): show prices" }] };
  assert.equal(titlesBreak(repos, built), null);
  assert.deepEqual(repos.map((repo) => squashTitleOf(repo.name, repos, built)), ["shop - show prices", "[BAKE-0] fix(shop): show prices"]);
});

test("a report with another title takes the place of the refused one: its session's rest meanwhile lands nothing under the old title", async (t) => {
  const release = join(dirname((await taskOnMain(t)).checkout), "release");
  // The check refuses the first title, and on the small commits, at the second report, it runs until the test releases it.
  const check = `[ -z "$(git log -1 --format=%s | grep private)" ] || exit 1; case "$(git log -1 --format=%s)" in edit*) [ ! -e ${release}.hold ] || while [ ! -e ${release} ] && [ -e ${release}.hold ]; do ${EXIT_WITH_TEST}; sleep 0.05; done;; esac`;
  const task = await taskOnMain(t, undefined, undefined, { check });
  commit(task.worktree, "PRICES.md", "a price\n");
  assert.equal(await task.accept(await task.report({ landTitle: "shop - private" })), "blocked");
  writeFileSync(`${release}.hold`, "");
  // A new commit: a check that passed on the last one is not run again.
  commit(task.worktree, "MORE.md", "more\n");
  await call(task.harness, "visor_report_built", task.reported({ landTitle: "shop - clean" }), { threadId: TASK });
  await task.harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK }) } as never);
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.deepEqual([(await task.taskNow()).land?.state, (await task.taskNow()).land?.tries], ["blocked", 1], "no landing ran under the replaced title");
  writeFileSync(release, "");
  const built = await until(async () => (await task.taskNow()), (each) => each.checking?.state !== "running", "the second report");
  assert.equal(await task.accept(built.built!.version), "landed", (await task.taskNow()).land?.detail ?? "");
  assert.equal(git(task.checkout, "log", "-1", "--format=%s", "main"), "shop - clean");
});
