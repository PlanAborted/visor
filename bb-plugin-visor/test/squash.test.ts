// A task lands as one commit under its title, and a landing that stops gives the branch its own commits back.
// Real repos in a temporary folder, through the host's own landing.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import entry from "../host.js";
import { squashBranch } from "../host/squash.js";
import { commit, fixture, git, whileGate } from "./support/repo.js";
import { HANG_MS, until } from "./support/until.js";

const shop = fixture("squash-", (dir) => {
  git(dir, "init", "-q", "-b", "main", "shop");
  commit(join(dir, "shop"), "README.md", "one\ntwo\nthree\n");
});
/** A main checkout with one commit, and a task's worktree with two small commits. */
function task(t: TestContext) {
  const checkout = join(shop(t), "shop");
  return { checkout, worktree: branchOf(checkout, "task") };
}
/** A worktree cut from main with two small commits, named after it. */
function branchOf(checkout: string, name: string): string {
  const worktree = join(dirname(checkout), name);
  git(checkout, "worktree", "add", "-q", "-b", name, worktree, "main");
  commit(worktree, `${name}-1.md`, "one\n");
  commit(worktree, `${name}-2.md`, "two\n");
  return worktree;
}

const TITLE = "shop - show the price list";
const TIMEOUT_MS = 20_000;
type Ended = { state: string; why?: string; output?: string; commits?: { repo: string; commit: string; base: string | null }[] };
type Tree = { worktree: string; checkout: string } & Record<string, unknown>;
const handler = (method: "land" | "landWait" | "landStop") => entry.handlers[method] as unknown as (input: unknown) => Promise<Ended>;
let tries = 0;
async function start(trees: Tree[]) {
  const repos = trees.map((tree, index) => ({ name: `repo${index + 1}`, check: null, checked: null, base: null, land: null, crunch: false, timeoutMs: TIMEOUT_MS, squash: TITLE, ...tree }));
  const job = `thr_squash@${(tries += 1)}`;
  await handler("land")({ job, repos });
  return () => handler("landWait")({ job, repos: repos.map(({ name, worktree, checkout, base }) => ({ name, worktree, checkout, base })), waitMs: HANG_MS });
}
const land = async (...trees: Tree[]) => (await start(trees))();
/** The titles of the commits main holds past its first one, newest first. */
const landedOn = (checkout: string) => git(checkout, "log", "--format=%s", "main").split("\n").filter((title) => title !== "edit README.md");
const small = (name = "task") => `edit ${name}-2.md\nedit ${name}-1.md`;
const ownCommits = (worktree: string) => git(worktree, "log", "--format=%s", "-2");
/** No landing keeps its refs past its end. */
const keptRefs = (worktree: string) => git(worktree, "for-each-ref", "refs/worktree");
/** The small commits a ref of the worktree keeps for good. */
const keptSmall = (worktree: string) => git(worktree, "log", "--format=%s", "-2", git(worktree, "for-each-ref", "--format=%(refname)", "refs/worktree/bb-land/kept"));
/** A land command that rebases each worktree of its batch on main and fast-forwards main to it, and stops at one that holds RED. */
const landCommand = (checkout: string) =>
  `for w in "$PWD" ${"${(f)BB_LAND_WORKTREES}"}; do [ -n "$w" ] || continue; git -C "$w" rebase -q main || exit 1; [ -e "$w/RED" ] && exit 1; ` +
  `git -C ${checkout} merge -q --ff-only "$(git -C "$w" rev-parse HEAD)" || exit 1; done`;

test("the plugin lands a task's commits as one, and its check runs on that commit after the rebase", async (t) => {
  const { checkout, worktree } = task(t);
  commit(checkout, "OTHER.md", "moved on\n");
  const seen = join(dirname(checkout), "seen");
  const passedOnSmall = git(worktree, "rev-parse", "HEAD");
  const ended = await land({ worktree, checkout, checked: passedOnSmall, check: `git log --format='%H %s' main..HEAD > ${seen}` });
  assert.equal(ended.state, "landed", JSON.stringify(ended));
  assert.deepEqual(landedOn(checkout), [TITLE, "edit OTHER.md"]);
  const head = git(checkout, "rev-parse", "main");
  assert.equal(git(checkout, "log", "-1", "--format=%B", "main"), TITLE, "the title alone, with no body");
  assert.equal(readFileSync(seen, "utf8"), `${head} ${TITLE}\n`, "the check ran on the commit main took");
  assert.deepEqual(ended.commits, [{ repo: "repo1", commit: head, base: git(checkout, "rev-parse", "main^") }]);
  assert.equal(git(worktree, "rev-parse", "HEAD"), head);
  assert.ok(existsSync(join(checkout, "task-1.md")) && existsSync(join(checkout, "task-2.md")));
  assert.equal(keptRefs(worktree), "");
});

test("a repo with no squash title lands its own commits", async (t) => {
  const { checkout, worktree } = task(t);
  assert.equal((await land({ worktree, checkout, squash: null })).state, "landed");
  assert.deepEqual(landedOn(checkout), small().split("\n"));
});

test("a branch that is one commit under its title keeps it, so a check that passed on it is not run again", async (t) => {
  const { checkout, worktree } = task(t);
  git(worktree, "reset", "-q", "--soft", "main");
  git(worktree, "commit", "-qm", TITLE);
  const head = git(worktree, "rev-parse", "HEAD");
  assert.equal((await land({ worktree, checkout, check: "false", checked: head })).state, "landed");
  assert.equal(git(checkout, "rev-parse", "main"), head);
});

test("a failed check gives the branch its small commits back, and the next try lands them with the fix as one", async (t) => {
  const { checkout, worktree } = task(t);
  commit(checkout, "OTHER.md", "moved on\n");
  const check = "test -e FIX.md";
  assert.equal((await land({ worktree, checkout, check })).state, "stopped");
  assert.equal(ownCommits(worktree), small());
  assert.equal(git(worktree, "status", "--porcelain"), "");
  assert.equal(keptRefs(worktree), "");
  commit(worktree, "FIX.md", "fixed\n");
  assert.equal((await land({ worktree, checkout, check })).state, "landed");
  assert.deepEqual(landedOn(checkout), [TITLE, "edit OTHER.md"]);
});

test("two repos of a task land as one commit each, and the second's failure gives both their commits back", async (t) => {
  const one = task(t);
  const two = task(t);
  const other = "dots - show the price list";
  assert.equal((await land(one, { ...two, check: "false", squash: other })).state, "stopped");
  assert.deepEqual([ownCommits(one.worktree), ownCommits(two.worktree)], [small(), small()]);
  assert.equal((await land(one, { ...two, squash: other })).state, "landed");
  assert.deepEqual([landedOn(one.checkout), landedOn(two.checkout)], [[TITLE], [other]]);
});

test("a land command takes one commit, and one that fails after its rebase gives the small commits back", async (t) => {
  const { checkout, worktree } = task(t);
  commit(checkout, "OTHER.md", "moved on\n");
  const tip = git(worktree, "rev-parse", "HEAD");
  assert.equal((await land({ worktree, checkout, land: "git rebase -q main; exit 1" })).state, "stopped");
  assert.equal(git(worktree, "rev-parse", "HEAD"), tip);
  assert.equal(git(worktree, "status", "--porcelain"), "", "the files are the small commits' own again");
  assert.equal((await land({ worktree, checkout, land: landCommand(checkout) })).state, "landed");
  assert.deepEqual(landedOn(checkout), [TITLE, "edit OTHER.md"]);
});

test("each task of a batch lands as one commit under its own title, and one not landed has its small commits back", async (t) => {
  const { checkout, worktree } = task(t);
  const gate = join(dirname(checkout), "gate");
  writeFileSync(gate, "");
  const first = await start([{ worktree, checkout, land: `${whileGate(gate)}; ${landCommand(checkout)}` }]);
  const waits = [];
  for (const name of ["a", "b", "c"]) {
    const tree = branchOf(checkout, name);
    if (name === "b") commit(tree, "RED", "red\n");
    waits.push(await start([{ worktree: tree, checkout, land: landCommand(checkout), squash: `shop - ${name}` }]));
  }
  rmSync(gate);
  assert.equal((await first()).state, "landed");
  const states = [];
  for (const wait of waits) states.push((await wait()).state);
  assert.deepEqual(states, ["landed", "stopped", "landed"]);
  assert.deepEqual(landedOn(checkout), ["shop - c", "shop - a", TITLE]);
  assert.equal(git(join(dirname(checkout), "b"), "log", "--format=%s", "-3"), `edit RED\n${small("b")}`);
});

test("a landing stopped halfway gives the branch its small commits back", async (t) => {
  const { checkout, worktree } = task(t);
  const ran = join(dirname(checkout), "ran");
  const wait = await start([{ worktree, checkout, check: `git log -1 --format=%s > ${ran}; sleep 30` }]);
  await until(() => existsSync(ran), Boolean, "the check's start");
  assert.deepEqual(await handler("landStop")({ repos: [{ name: "repo1", worktree, checkout, base: null }] }), { stopped: 1 });
  assert.equal((await wait()).state, "stopped");
  assert.equal(ownCommits(worktree), small());
});

/** The read of a landing whose host worker is gone, as after a reload of the plugin. */
const lostRead = ({ worktree, checkout }: Tree) => handler("landWait")({ job: "thr_gone@1", repos: [{ name: "repo1", worktree, checkout, base: null }], waitMs: 0 });

test("a landing a reload cut gives the small commits back, or keeps the one commit main took", async (t) => {
  const cut = task(t);
  await squashBranch(cut.worktree, "main", TITLE);
  assert.equal(git(cut.worktree, "log", "-1", "--format=%s"), TITLE);
  assert.equal((await lostRead(cut)).state, "lost");
  assert.equal(ownCommits(cut.worktree), small());
  await squashBranch(cut.worktree, "main", TITLE);
  git(cut.checkout, "merge", "-q", "--ff-only", "task");
  assert.equal((await lostRead(cut)).state, "landed");
  assert.equal(git(cut.worktree, "log", "-1", "--format=%s"), TITLE);
  assert.equal(keptRefs(cut.worktree), "");
});

test("a second run settles what a cut one left before it makes its own commit", async (t) => {
  const { checkout, worktree } = task(t);
  await squashBranch(worktree, "main", "shop - an older title");
  assert.equal((await land({ worktree, checkout, check: "false" })).state, "stopped");
  assert.equal(ownCommits(worktree), small(), "the small commits come back, never the older squash commit");
  await squashBranch(worktree, "main", "shop - an older title");
  assert.equal((await land({ worktree, checkout })).state, "landed");
  assert.deepEqual(landedOn(checkout), [TITLE]);
});

test("work committed on top of a squash commit stays on the branch", async (t) => {
  const tree = task(t);
  await squashBranch(tree.worktree, "main", TITLE);
  commit(tree.worktree, "LATER.md", "later\n");
  assert.equal((await lostRead(tree)).state, "lost");
  assert.equal(ownCommits(tree.worktree), `edit LATER.md\n${TITLE}`);
  assert.equal(keptSmall(tree.worktree), small(), "its small commits stay under a ref");
});

test("a commit the remote's main took stays when main here did not move, and the next run lands it", async (t) => {
  const { checkout, worktree } = task(t);
  const remote = join(dirname(checkout), "remote.git");
  git(dirname(checkout), "clone", "-q", "--bare", checkout, remote);
  git(checkout, "remote", "add", "origin", remote);
  git(checkout, "fetch", "-q", "origin");
  assert.equal((await land({ worktree, checkout, land: "git push -q origin HEAD:main; exit 1" })).state, "stopped");
  const pushed = git(remote, "rev-parse", "main");
  assert.equal(git(worktree, "rev-parse", "HEAD"), pushed);
  assert.equal((await land({ worktree, checkout, land: landCommand(checkout) })).state, "landed");
  assert.equal(git(checkout, "rev-parse", "main"), pushed);
});

test("a branch rebased on the remote's main takes none of its commits into its own", async (t) => {
  const { checkout, worktree } = task(t);
  const remote = join(dirname(checkout), "remote.git");
  git(dirname(checkout), "clone", "-q", "--bare", checkout, remote);
  git(checkout, "remote", "add", "origin", remote);
  const other = branchOf(checkout, "other");
  git(other, "push", "-q", "origin", "HEAD:main");
  git(checkout, "fetch", "-q", "origin");
  git(worktree, "rebase", "-q", "origin/main");
  assert.equal((await land({ worktree, checkout })).state, "landed");
  assert.deepEqual(landedOn(checkout), [TITLE, ...small("other").split("\n")]);
});

for (const command of [false, true]) test(`a rebase left half done stops ${command ? "a land command" : "the landing"}, and the branch keeps its commits`, async (t) => {
  const { checkout, worktree } = task(t);
  commit(worktree, "README.md", "one\nTWO\nthree\n");
  commit(checkout, "README.md", "one\ndeux\nthree\n");
  assert.throws(() => git(worktree, "rebase", "-q", "main"));
  const ended = await land({ worktree, checkout, land: command ? landCommand(checkout) : null });
  assert.equal(ended.state, "stopped");
  assert.match(ended.why ?? "", /a rebase in the worktree is half done/);
  git(worktree, "rebase", "--abort");
  assert.equal(git(worktree, "log", "--format=%s", "-3"), `edit README.md\n${small()}`);
});

test("a squash commit whose rebase is half done is settled once that rebase ended", async (t) => {
  const tree = task(t);
  commit(tree.worktree, "README.md", "one\nTWO\nthree\n");
  commit(tree.checkout, "README.md", "one\ndeux\nthree\n");
  await squashBranch(tree.worktree, "main", TITLE);
  assert.throws(() => git(tree.worktree, "rebase", "-q", "main"));
  await lostRead(tree);
  git(tree.worktree, "rebase", "--abort");
  assert.equal(git(tree.worktree, "log", "-1", "--format=%s"), TITLE);
  assert.equal((await lostRead(tree)).state, "lost");
  assert.equal(git(tree.worktree, "log", "--format=%s", "-3"), `edit README.md\n${small()}`);
});

test("a conflict the session resolved in its squash commit's rebase is kept, and the next try lands it", async (t) => {
  const { checkout, worktree } = task(t);
  commit(worktree, "README.md", "one\nTWO\nthree\n");
  commit(checkout, "README.md", "one\ndeux\nthree\n");
  assert.equal((await land({ worktree, checkout, land: landCommand(checkout) })).state, "stopped");
  writeFileSync(join(worktree, "README.md"), "one\ndeux TWO\nthree\n");
  git(worktree, "add", "README.md");
  git(worktree, "-c", "core.editor=true", "rebase", "--continue");
  const ended = await land({ worktree, checkout, land: landCommand(checkout) });
  assert.equal(ended.state, "landed", JSON.stringify(ended));
  assert.equal(readFileSync(join(checkout, "README.md"), "utf8"), "one\ndeux TWO\nthree\n");
  assert.deepEqual(landedOn(checkout), [TITLE]);
});

for (const passes of [true, false]) test(`an amend a session makes while the check runs stays when the check ${passes ? "passes" : "fails"}`, async (t) => {
  const { checkout, worktree } = task(t);
  const amend = `echo late > LATE.md; git add LATE.md; git commit -q --amend --no-edit; exit ${passes ? 0 : 1}`;
  assert.equal((await land({ worktree, checkout, check: amend })).state, passes ? "landed" : "stopped");
  assert.equal(git(worktree, "show", "HEAD:LATE.md"), "late");
  assert.ok(existsSync(join(worktree, "LATE.md")));
  assert.equal(existsSync(join(checkout, "LATE.md")), false, "main took the commit the check started on alone");
  assert.equal(keptSmall(worktree), small());
});

test("a commit made while the landing makes its one commit stops the landing, and stays on the branch", async (t) => {
  const { checkout, worktree } = task(t);
  // git runs this hook as the landing keeps its refs, after it read the branch and before it moves it.
  const hook = join(checkout, ".git/hooks/reference-transaction");
  const once = join(dirname(checkout), "once");
  writeFileSync(hook, `#!/bin/sh\n[ "$1" = committed ] && grep -q bb-land/squash || exit 0\n[ -e ${once} ] && exit 0\ntouch ${once}\ncd ${worktree} && echo late > LATE.md && git add LATE.md && git commit -qm "edit LATE.md"\n`);
  chmodSync(hook, 0o755);
  const ended = await land({ worktree, checkout, check: "test -e LATE.md" });
  assert.equal(ended.state, "stopped", JSON.stringify(ended));
  assert.match(ended.why ?? "", /its commits could not be made one/);
  assert.equal(git(worktree, "log", "--format=%s", "-3"), `edit LATE.md\n${small()}`);
  assert.equal(git(worktree, "status", "--porcelain"), "");
  assert.deepEqual(landedOn(checkout), []);
});

test("a file written while the check runs, and not committed, stays when the small commits come back", async (t) => {
  const { checkout, worktree } = task(t);
  commit(checkout, "OTHER.md", "moved on\n");
  assert.equal((await land({ worktree, checkout, check: "echo mine > task-1.md; echo new > NEW.md; exit 1" })).state, "stopped");
  assert.equal(ownCommits(worktree), small());
  assert.deepEqual([readFileSync(join(worktree, "task-1.md"), "utf8"), readFileSync(join(worktree, "NEW.md"), "utf8")], ["mine\n", "new\n"]);
});

test("a restore that would write over a file not committed leaves the file and the branch, with the small commits kept", async (t) => {
  const { checkout, worktree } = task(t);
  commit(checkout, "OTHER.md", "moved on\n");
  // The command rebases, so the small commits lack OTHER.md, which the session then changed.
  assert.equal((await land({ worktree, checkout, land: "git rebase -q main; echo mine > OTHER.md; exit 1" })).state, "stopped");
  assert.equal(readFileSync(join(worktree, "OTHER.md"), "utf8"), "mine\n");
  assert.equal(git(worktree, "log", "-1", "--format=%s"), TITLE);
  git(worktree, "checkout", "-q", "OTHER.md");
  await lostRead({ worktree, checkout });
  assert.equal(ownCommits(worktree), small(), "once the file is settled, they come back");
});

for (const command of [false, true]) test(`commits that change no file together stop ${command ? "a land command" : "the landing"} and stay on the branch`, async (t) => {
  const { checkout, worktree } = task(t);
  git(worktree, "rm", "-q", "task-1.md", "task-2.md");
  git(worktree, "commit", "-qm", "take it back");
  const head = git(worktree, "rev-parse", "HEAD");
  const ended = await land({ worktree, checkout, land: command ? landCommand(checkout) : null });
  assert.equal(ended.state, "stopped");
  assert.match(ended.output ?? "", /3 commits change no file together/);
  assert.equal(git(worktree, "rev-parse", "HEAD"), head);
});

test("a rider in the middle of a rebase rides no batch: it stops on its own turn, and those around it land", async (t) => {
  const { checkout, worktree } = task(t);
  const gate = join(dirname(checkout), "gate");
  writeFileSync(gate, "");
  commit(checkout, "README.md", "one\ndeux\nthree\n");
  const first = await start([{ worktree, checkout, land: `${whileGate(gate)}; ${landCommand(checkout)}` }]);
  const waits = [];
  for (const name of ["a", "b", "c"]) {
    const tree = branchOf(checkout, name);
    if (name === "b") {
      git(tree, "reset", "-q", "--hard", "HEAD~2");
      git(tree, "reset", "-q", "--hard", "HEAD~1");
      commit(tree, "README.md", "one\nTWO\nthree\n");
      assert.throws(() => git(tree, "rebase", "-q", "main"));
    }
    waits.push(await start([{ worktree: tree, checkout, land: landCommand(checkout), squash: `shop - ${name}` }]));
  }
  rmSync(gate);
  assert.equal((await first()).state, "landed");
  const ends = [];
  for (const wait of waits) ends.push(await wait());
  assert.deepEqual(ends.map((end) => end.state), ["landed", "stopped", "landed"]);
  assert.match(ends[1]!.why ?? "", /a rebase in the worktree is half done/);
  assert.deepEqual(landedOn(checkout).slice(0, 3), ["shop - c", "shop - a", TITLE]);
});

test("a push sends no small commit a landing kept", async (t) => {
  const { checkout, worktree } = task(t);
  const remote = join(dirname(checkout), "remote.git");
  git(dirname(checkout), "init", "-q", "--bare", remote);
  await squashBranch(worktree, "main", TITLE);
  git(worktree, "push", "-q", remote, "HEAD:refs/heads/landed");
  git(worktree, "push", "-q", remote, "--all");
  assert.equal(git(remote, "for-each-ref", "--format=%(refname)"), "refs/heads/landed\nrefs/heads/main\nrefs/heads/task");
  assert.equal(git(remote, "log", "--all", "--format=%s"), `${TITLE}\nedit README.md`);
});
