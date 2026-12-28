// The diff a task shows, on real repos in a temporary folder: a bare origin stands for GitHub,
// a second clone for another laptop or GitHub's own buttons, and the task's worktree is cut
// from the checkout as bb cuts it.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import entry from "../host.js";
import { commit, git, tempDir } from "./support/repo.js";

/** An origin with one commit on main, a clone that pushes to it from elsewhere, and the laptop's checkout. */
function project(t: TestContext) {
  const dir = tempDir(t, "changes-");
  const origin = join(dir, "origin.git");
  const elsewhere = join(dir, "elsewhere");
  const checkout = join(dir, "repo");
  git(dir, "init", "-q", "--bare", "-b", "main", origin);
  git(dir, "init", "-q", "-b", "main", elsewhere);
  commit(elsewhere, ".gitignore", "*.log\n");
  commit(elsewhere, "README.md", "one\n");
  git(elsewhere, "remote", "add", "origin", origin);
  git(elsewhere, "push", "-q", "-u", "origin", "main");
  git(dir, "clone", "-q", origin, checkout);
  return { dir, elsewhere, checkout };
}

/** A commit pushed to the remote main from elsewhere: the base moves. */
function moveBase(elsewhere: string, file: string) {
  commit(elsewhere, file, "moved on\n");
  git(elsewhere, "push", "-q", "origin", "main");
}

/** The task's worktree on its own branch, cut from the remote main as the checkout last fetched it. */
function cut(dir: string, checkout: string) {
  const worktree = join(dir, "task");
  git(checkout, "fetch", "-q", "origin");
  git(checkout, "worktree", "add", "-q", "-b", "task", worktree, "origin/main");
  return worktree;
}

async function changes(path: string, base: string) {
  const read = entry.handlers.repoChanges as unknown as (input: { path: string; base: string }) => Promise<{ files: { path: string; patch: string }[] }>;
  return (await read({ path, base })).files;
}
const paths = async (path: string, base: string) => (await changes(path, base)).map((file) => file.path).sort();

test("a base branch on this machine that trails the remote one the branch was cut from adds nothing", async (t) => {
  const { dir, elsewhere, checkout } = project(t);
  moveBase(elsewhere, "OTHER.md");
  const worktree = cut(dir, checkout);
  commit(worktree, "NOTES.md", "a note\n");
  assert.notEqual(git(checkout, "rev-parse", "main"), git(checkout, "rev-parse", "origin/main"));
  assert.deepEqual(await paths(worktree, "main"), ["NOTES.md"]);
});

test("uncommitted work shows beside the commits: unstaged, staged and new files, never ignored ones", async (t) => {
  const { dir, checkout } = project(t);
  const worktree = cut(dir, checkout);
  commit(worktree, "NOTES.md", "a note\n");
  writeFileSync(join(worktree, "README.md"), "one\ntwo\n");
  writeFileSync(join(worktree, "STAGED.md"), "staged\n");
  git(worktree, "add", "STAGED.md");
  writeFileSync(join(worktree, "NEW.md"), "new\nfile\n");
  writeFileSync(join(worktree, "debug.log"), "ignored\n");
  const files = await changes(worktree, "main");
  assert.deepEqual(files.map((file) => file.path).sort(), ["NEW.md", "NOTES.md", "README.md", "STAGED.md"]);
  const added = files.find((file) => file.path === "NEW.md")?.patch ?? "";
  assert.match(added, /^new file mode/m);
  assert.match(added, /^\+new\n\+file\n/m);
});

test("a renamed file, one of accented letters and a binary one stand by their names now, a removed one by its name before", async (t) => {
  const { dir, checkout } = project(t);
  commit(checkout, "old name.md", "a\nb\nc\nd\ne\n");
  commit(checkout, "gone.md", "gone\n");
  git(checkout, "push", "-q", "origin", "main");
  const worktree = cut(dir, checkout);
  git(worktree, "mv", "old name.md", "new name.md");
  git(worktree, "rm", "-q", "gone.md");
  commit(worktree, "new name.md", "a\nb\nc\nd\nE\n");
  commit(worktree, "été.md", "summer\n");
  commit(worktree, "où.md", "where\n");
  writeFileSync(join(worktree, "logo.png"), Buffer.from([0, 1, 2, 0]));
  assert.deepEqual(await paths(worktree, "main"), ["gone.md", "logo.png", "new name.md", "où.md", "été.md"].sort());
});

test("a base that moved after the cut shows none of its commits, read from the local or the remote branch", async (t) => {
  const { dir, elsewhere, checkout } = project(t);
  const worktree = cut(dir, checkout);
  commit(worktree, "NOTES.md", "a note\n");
  moveBase(elsewhere, "OTHER.md");
  git(checkout, "pull", "-q", "--ff-only");
  assert.deepEqual(await paths(worktree, "main"), ["NOTES.md"]);
  assert.deepEqual(await paths(worktree, "origin/main"), ["NOTES.md"]);
});

test("after a rebase on the moved base, only the branch's own commits show", async (t) => {
  const { dir, elsewhere, checkout } = project(t);
  const worktree = cut(dir, checkout);
  commit(worktree, "NOTES.md", "a note\n");
  moveBase(elsewhere, "OTHER.md");
  git(worktree, "fetch", "-q", "origin");
  git(worktree, "rebase", "-q", "origin/main");
  assert.deepEqual(await paths(worktree, "main"), ["NOTES.md"]);
});

test("a base merged into the pushed branch elsewhere, and not fetched here, shows none of its commits", async (t) => {
  const { dir, elsewhere, checkout } = project(t);
  const worktree = cut(dir, checkout);
  commit(worktree, "NOTES.md", "a note\n");
  git(worktree, "push", "-q", "origin", "task");
  moveBase(elsewhere, "OTHER.md");
  // GitHub's Update branch: the pull request's branch takes the base in a merge commit.
  git(elsewhere, "fetch", "-q", "origin", "task");
  git(elsewhere, "checkout", "-q", "-b", "task", "origin/task");
  git(elsewhere, "merge", "-q", "--no-edit", "main");
  git(elsewhere, "push", "-q", "origin", "task");
  // Only the branch comes back here: this machine's remote main still trails.
  git(worktree, "fetch", "-q", "origin", "task");
  git(worktree, "merge", "-q", "--ff-only", "origin/task");
  assert.notEqual(git(worktree, "rev-parse", "origin/main"), git(elsewhere, "rev-parse", "main"));
  assert.deepEqual(await paths(worktree, "origin/main"), ["NOTES.md"]);
});

test("a base that holds the branch's start only on this machine still starts there", async (t) => {
  const { dir, checkout } = project(t);
  const worktree = cut(dir, checkout);
  // Another task landed on the local main, and nothing pushed it yet.
  commit(checkout, "LANDED.md", "landed\n");
  git(worktree, "rebase", "-q", "main");
  commit(worktree, "NOTES.md", "a note\n");
  assert.deepEqual(await paths(worktree, "main"), ["NOTES.md"]);
});

test("a base the remote does not have fails, and never shows an empty diff", async (t) => {
  const { dir, checkout } = project(t);
  const worktree = cut(dir, checkout);
  commit(worktree, "NOTES.md", "a note\n");
  await assert.rejects(changes(worktree, "develop"), /No branch develop to diff against/);
});

test("a repo with no remote reads its diff against the local main", async (t) => {
  const dir = tempDir(t, "changes-");
  const checkout = join(dir, "repo");
  git(dir, "init", "-q", "-b", "main", checkout);
  commit(checkout, "README.md", "one\n");
  const worktree = join(dir, "task");
  git(checkout, "worktree", "add", "-q", "-b", "task", worktree, "main");
  commit(worktree, "NOTES.md", "a note\n");
  commit(checkout, "LANDED.md", "landed\n");
  assert.deepEqual(await paths(worktree, "main"), ["NOTES.md"]);
});

type Landed = { branch: string; files: { path: string }[]; link: string | null };
const landedChanges = (input: { path: string; base: string; head: string }) =>
  (entry.handlers.landedChanges as unknown as (input: { path: string; base: string; head: string }) => Promise<Landed>)(input);

/** Two commits pushed from the checkout's main, and origin then named as a GitHub url: the commits, oldest first. */
function landedTwo(t: TestContext) {
  const { checkout } = project(t);
  const base = git(checkout, "rev-parse", "main");
  commit(checkout, "ONE.md", "one\n");
  const middle = git(checkout, "rev-parse", "main");
  commit(checkout, "TWO.md", "two\n");
  git(checkout, "push", "-q", "origin", "main");
  git(checkout, "remote", "set-url", "origin", "https://someone@github.com/acme/shop.git");
  return { checkout, base, middle, head: git(checkout, "rev-parse", "main") };
}

test("a landing's changes are its range in the main checkout, with GitHub's compare page once origin holds them", async (t) => {
  const { checkout, base, head } = landedTwo(t);
  const read = await landedChanges({ path: checkout, base, head });
  assert.deepEqual(read.files.map((file) => file.path).sort(), ["ONE.md", "TWO.md"]);
  assert.equal(read.branch, `${base.slice(0, 7)}..${head.slice(0, 7)}`);
  assert.equal(read.link, `https://github.com/acme/shop/compare/${base}...${head}`);
});

test("a landing of one commit links GitHub's page of that commit", async (t) => {
  const { checkout, middle, head } = landedTwo(t);
  const read = await landedChanges({ path: checkout, base: middle, head });
  assert.deepEqual(read.files.map((file) => file.path), ["TWO.md"]);
  assert.equal(read.link, `https://github.com/acme/shop/commit/${head}`);
});

test("a landing origin does not hold, or an origin not on GitHub, has no link", async (t) => {
  const { checkout, base, head } = landedTwo(t);
  commit(checkout, "THREE.md", "three\n");
  const unpushed = git(checkout, "rev-parse", "main");
  assert.equal((await landedChanges({ path: checkout, base: head, head: unpushed })).link, null);
  git(checkout, "remote", "set-url", "origin", "https://gitlab.com/acme/shop.git");
  assert.equal((await landedChanges({ path: checkout, base, head })).link, null);
});

test("a landing whose base origin does not hold has no link: GitHub's page of that range is empty", async (t) => {
  const { checkout, base, head } = landedTwo(t);
  git(checkout, "checkout", "-q", "-b", "local", base);
  commit(checkout, "LOCAL.md", "local\n");
  const local = git(checkout, "rev-parse", "local");
  git(checkout, "checkout", "-q", "main");
  assert.equal((await landedChanges({ path: checkout, base: local, head })).link, null);
});

test("a merge commit the checkout has not fetched is fetched, and its first parent named as a revision is its base", async (t) => {
  const { elsewhere, checkout } = project(t);
  const before = git(elsewhere, "rev-parse", "main");
  commit(elsewhere, "MERGED.md", "squashed\n");
  git(elsewhere, "push", "-q", "origin", "main");
  const merge = git(elsewhere, "rev-parse", "main");
  const read = await landedChanges({ path: checkout, base: `${merge}^`, head: merge });
  assert.deepEqual(read.files.map((file) => file.path), ["MERGED.md"]);
  assert.equal(read.branch, `${before.slice(0, 7)}..${merge.slice(0, 7)}`);
});

const sides = (input: { path: string; base: string; head: string | null; was: string; now: string }) =>
  (entry.handlers.fileSides as unknown as (input: object) => Promise<{ was: string; now: string }>)(input);

test("a changed file is read whole, before and after: a renamed one by both its names, uncommitted work included", async (t) => {
  const { dir, checkout } = project(t);
  const worktree = cut(dir, checkout);
  git(worktree, "mv", "README.md", "GUIDE.md");
  writeFileSync(join(worktree, "GUIDE.md"), "one\ntwo\n");
  assert.deepEqual(await sides({ path: worktree, base: "main", head: null, was: "README.md", now: "GUIDE.md" }), { was: "one\n", now: "one\ntwo\n" });
  await assert.rejects(sides({ path: worktree, base: "main", head: null, was: "README.md", now: "../repo/README.md" }), /is outside/);
});

test("a landed file is read at both ends of its range, whatever the checkout holds since", async (t) => {
  const { checkout } = project(t);
  const base = git(checkout, "rev-parse", "HEAD").trim();
  commit(checkout, "README.md", "one\ntwo\n");
  const head = git(checkout, "rev-parse", "HEAD").trim();
  commit(checkout, "README.md", "moved on\n");
  assert.deepEqual(await sides({ path: checkout, base, head, was: "README.md", now: "README.md" }), { was: "one\n", now: "one\ntwo\n" });
});

/** A part's worktree, cut from its swarm's branch, which holds a commit that main lacks and that only this machine has. */
function cutPart(dir: string, checkout: string) {
  const worktree = join(dir, "part");
  git(checkout, "checkout", "-q", "-b", "swarm/lead");
  commit(checkout, "SWARM.md", "another part\n");
  git(checkout, "worktree", "add", "-q", "-b", "part", worktree, "swarm/lead");
  commit(worktree, "README.md", "one\ntwo\n");
  return worktree;
}

test("a base branch that only this machine holds gives the change against it, in a repo with an origin", async (t) => {
  const { dir, checkout } = project(t);
  const worktree = cutPart(dir, checkout);
  assert.deepEqual(await paths(worktree, "swarm/lead"), ["README.md"]);
  assert.deepEqual(await sides({ path: worktree, base: "swarm/lead", head: null, was: "README.md", now: "README.md" }), { was: "one\n", now: "one\ntwo\n" });
});

test("a remote that cannot be reached fails the read, also for a base branch this machine holds", async (t) => {
  const { dir, checkout } = project(t);
  const worktree = cutPart(dir, checkout);
  git(checkout, "remote", "set-url", "origin", join(dir, "gone.git"));
  await assert.rejects(changes(worktree, "swarm/lead"), /gone\.git/);
});

test("a fetch that fails for a base branch the remote holds fails the read, and shows no change against the old base", async (t) => {
  const { dir, elsewhere, checkout } = project(t);
  const worktree = cut(dir, checkout);
  moveBase(elsewhere, "OTHER.md");
  writeFileSync(join(checkout, ".git/refs/remotes/origin/main.lock"), "");
  await assert.rejects(changes(worktree, "main"), /main\.lock/);
});
