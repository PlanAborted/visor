// The host methods no other test reaches: each runs against a stand-in gh or acli that logs every call (its
// arguments, the token it ran with, and the files it was handed) and answers from a table of replies.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import entry from "../host.js";
import { gitOn } from "../host/run.js";
import { git, tempDir } from "./support/repo.js";

const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;

interface Call {
  args: string[];
  token: string | null;
  files: Record<string, string>;
}

/** Marks a reply the stand-in tool writes to stderr before it exits 1, as gh does when GitHub refuses. */
const FAILS = "!exit1:";

/** A stand-in tool: the first reply whose key starts its arguments is printed (or failed, see FAILS), a list giving one reply per call and then its last; `auth token --user X` prints X's token. */
function fakeTool(t: TestContext, replies: Record<string, string | string[]> = {}): { command: string; calls: () => Call[] } {
  const dir = tempDir(t, "host-fake-");
  const log = join(dir, "calls.jsonl");
  writeFileSync(join(dir, "replies.json"), JSON.stringify(replies));
  const command = join(dir, "tool");
  writeFileSync(
    command,
    `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
if (args[0] === "auth" && args[1] === "token") { console.log("token-of-" + args[3]); process.exit(0); }
const files = {};
args.forEach((arg, i) => { if (args[i - 1] === "--body-file" || args[i - 1] === "--input") files[arg] = fs.readFileSync(arg, "utf8"); });
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args, token: process.env.GH_TOKEN ?? null, files }) + "\\n");
const replies = JSON.parse(fs.readFileSync(${JSON.stringify(join(dir, "replies.json"))}, "utf8"));
const key = Object.keys(replies).find((each) => args.join(" ").startsWith(each));
const nth = fs.readFileSync(${JSON.stringify(log)}, "utf8").trim().split("\\n").filter((line) => JSON.parse(line).args.join(" ").startsWith(key)).length;
const reply = key === undefined ? "" : [replies[key]].flat().slice(0, nth).at(-1);
if (reply.startsWith(${JSON.stringify(FAILS)})) { process.stderr.write(reply.slice(${FAILS.length})); process.exit(1); }
process.stdout.write(reply);
`,
  );
  chmodSync(command, 0o755);
  const calls = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line) as Call) : []);
  return { command, calls };
}

/** A home folder of the test's own, for the review worktrees the host keeps under it; the folder they go in. */
function reviewsHome(t: TestContext): string {
  const before = process.env.HOME;
  process.env.HOME = tempDir(t, "host-home-");
  t.after(() => (process.env.HOME = before));
  return join(process.env.HOME, ".local", "state", "bb-work", "reviews");
}

/** A clone with one commit, and the bare repo it pushes to. */
function repoWithOrigin(t: TestContext): { work: string; origin: string } {
  const dir = tempDir(t, "host-repo-");
  const origin = join(dir, "origin.git");
  const work = join(dir, "work");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin]);
  execFileSync("git", ["clone", "-q", origin, work]);
  git(work, "checkout", "-q", "-b", "task");
  writeFileSync(join(work, "README.md"), "work\n");
  git(work, "add", ".");
  git(work, "commit", "-q", "-m", "work");
  return { work, origin };
}

const threadsReply = (nodes: unknown[]) => JSON.stringify({ data: { viewer: { login: "me" }, repository: { pullRequest: { reviewThreads: { nodes } } } } });
const AVATAR = "https://avatars.githubusercontent.com/u/7?s=64&v=4";
type Author = { login: string; avatarUrl: string; name?: string | null } | null;
const thread = (id: string, path: string | null, line: number | null, lastAuthor: string, isResolved = false, author: Author = { login: "reviewer", avatarUrl: AVATAR, name: "Ana Reviewer" }) => ({
  id, isResolved, path, line,
  first: { nodes: [{ id: `${id}_first`, author, body: `asks on ${id}`, url: `https://github.com/me/shop/pull/7#${id}` }] },
  recent: { nodes: [{ id: `${id}_first`, author, body: `asks on ${id}` }, { id: `${id}_last`, author: { login: lastAuthor }, body: "last" }] },
});

test("the review threads are the ones not resolved, with where each one is and whose word it waits on", async (t) => {
  const gh = fakeTool(t, {
    "pr view": JSON.stringify({ number: 7, url: "https://github.com/me/shop/pull/7", body: "Renames it.\r\nRetries once.\r\n" }),
    "api graphql": threadsReply([
      thread("T1", "src/a.ts", 12, "reviewer"),
      thread("T2", null, null, "reviewer"),
      thread("T3", "src/b.ts", 3, "me"),
      thread("T4", "src/c.ts", 4, "reviewer", true),
    ]),
  });
  const answer = await handlers.reviewThreads!({ path: tmpdir(), gh: gh.command });
  const reviewer = { login: "reviewer", name: "Ana Reviewer", avatar: AVATAR };
  assert.deepEqual(answer, {
    description: "Renames it.\nRetries once.\n",
    threads: [
      { thread: "T1", where: "src/a.ts:12", author: "reviewer", reviewer, body: "asks on T1", url: "https://github.com/me/shop/pull/7#T1", waitsOn: "user", last: "T1_last", replies: [{ author: "reviewer", body: "last" }] },
      { thread: "T2", where: "the pull request", author: "reviewer", reviewer, body: "asks on T2", url: "https://github.com/me/shop/pull/7#T2", waitsOn: "user", last: "T2_last", replies: [{ author: "reviewer", body: "last" }] },
      { thread: "T3", where: "src/b.ts:3", author: "reviewer", reviewer, body: "asks on T3", url: "https://github.com/me/shop/pull/7#T3", waitsOn: "reviewer", last: "T3_last", replies: [] },
    ],
  });
  assert.match(gh.calls()[1]!.args.join(" "), /author\{login avatarUrl\(size:64\) \.\.\. on User\{name\}\}/);
  assert.ok(gh.calls()[1]!.args.includes("owner=me") && gh.calls()[1]!.args.includes("number=7"));
});

// The pull read keeps the same threads it lists.
test("the pull read keeps every unresolved thread visor_review_comments lists, each with whose word it waits on", async (t) => {
  const gh = fakeTool(t, {
    "pr view": JSON.stringify({ number: 7, url: "https://github.com/me/shop/pull/7", body: "", state: "OPEN", statusCheckRollup: [], latestReviews: [], commits: [] }),
    "api graphql": threadsReply([
      thread("T1", "src/a.ts", 12, "reviewer"),
      thread("T2", null, null, "reviewer"),
      thread("T3", "src/b.ts", 3, "me"),
      thread("T4", "src/c.ts", 4, "reviewer", true),
    ]),
  });
  const status = (await handlers.pullStatus!({ path: tmpdir(), gh: gh.command })) as { comments: unknown[] };
  assert.deepEqual(status.comments, [
    { thread: "T1", where: "src/a.ts:12", url: "https://github.com/me/shop/pull/7#T1", author: "reviewer", waitsOn: "user", last: "T1_last" },
    { thread: "T2", where: "the pull request", url: "https://github.com/me/shop/pull/7#T2", author: "reviewer", waitsOn: "user", last: "T2_last" },
    { thread: "T3", where: "src/b.ts:3", url: "https://github.com/me/shop/pull/7#T3", author: "reviewer", waitsOn: "reviewer", last: "T3_last" },
  ]);
  const { threads } = (await handlers.reviewThreads!({ path: tmpdir(), gh: gh.command })) as { threads: { thread: string; waitsOn: string }[] };
  assert.deepEqual(
    threads.map((each) => [each.thread, each.waitsOn]),
    status.comments.map((each) => [(each as { thread: string }).thread, (each as { waitsOn: string }).waitsOn]),
  );
});

test("the pull read says how the pull request differs from the draft it is given, and nothing with no draft", async (t) => {
  const pull = { number: 7, url: "https://github.com/me/shop/pull/7", title: "A title", body: "A body\r\n", state: "OPEN", statusCheckRollup: [], reviewRequests: [{ login: "ana" }], latestReviews: [], commits: [] };
  const gh = fakeTool(t, { "pr view": JSON.stringify(pull), "api graphql": threadsReply([]) });
  const read = async (draft: object | null) => ((await handlers.pullStatus!({ path: tmpdir(), gh: gh.command, login: "", draft })) as { differs: unknown }).differs;
  const draft = { title: "A title", body: "A body", reviewers: ["ana"], refused: "gh: Validation Failed (HTTP 422)" };
  assert.equal(await read(draft), null, "every reviewer is asked: the refusal says nothing");
  assert.deepEqual(await read({ ...draft, title: "Another", reviewers: ["ana", "bo"] }), { title: "A title", body: null, reviewers: ["bo"], refused: draft.refused });
  assert.equal(await read(null), null);
});

// A folder can post as a ghLogins account other than gh's active one: the user's reply there is the user's word, never a reviewer's.
test("a last word by the folder's posting login reads as the user's, even when gh's active account is another", async (t) => {
  const gh = fakeTool(t, {
    "pr view": JSON.stringify({ number: 7, url: "https://github.com/me/shop/pull/7", body: "", state: "OPEN", statusCheckRollup: [], latestReviews: [], commits: [] }),
    "api graphql": threadsReply([thread("T1", "src/a.ts", 12, "own-login"), thread("T2", "src/b.ts", 3, "me")]),
  });
  const status = (await handlers.pullStatus!({ path: tmpdir(), gh: gh.command, login: "own-login" })) as { comments: { thread: string; waitsOn: string }[] };
  assert.deepEqual(status.comments.map((each) => [each.thread, each.waitsOn]), [["T1", "reviewer"], ["T2", "user"]]);
  const { threads } = (await handlers.reviewThreads!({ path: tmpdir(), gh: gh.command, login: "own-login" })) as { threads: { thread: string; waitsOn: string }[] };
  assert.deepEqual(threads.map((each) => [each.thread, each.waitsOn]), [["T1", "reviewer"], ["T2", "user"]]);
});

test("a review thread's replies are the words after its first comment since the user last spoke, so a reviewer's new reply reads", async (t) => {
  const ana = { login: "ana", avatarUrl: AVATAR };
  const said = (id: string, login: string, body: string) => ({ id, author: { login }, body });
  const followed = { ...thread("T1", "src/a.ts", 12, "ana", false, ana), recent: { nodes: [said("T1_first", "ana", "asks on T1"), said("c2", "me", "Renamed it."), said("c3", "ana", "Rename the test too."), said("c4", "ana", "And its file.")] } };
  const fresh = { ...thread("T2", "src/b.ts", 3, "ana", false, ana), recent: { nodes: [said("T2_first", "ana", "asks on T2"), said("d2", "ana", "Any news?")] } };
  const gh = fakeTool(t, {
    "pr view": JSON.stringify({ number: 7, url: "https://github.com/me/shop/pull/7", body: "" }),
    "api graphql": threadsReply([followed, fresh]),
  });
  const { threads } = (await handlers.reviewThreads!({ path: tmpdir(), gh: gh.command, login: "" })) as { threads: { thread: string; replies: unknown[]; last: string }[] };
  assert.deepEqual(threads.map((each) => [each.thread, each.replies, each.last]), [
    ["T1", [{ author: "ana", body: "Rename the test too." }, { author: "ana", body: "And its file." }], "c4"],
    ["T2", [{ author: "ana", body: "Any news?" }], "d2"],
  ]);
  assert.match(gh.calls()[1]!.args.join(" "), /recent:comments\(last:100\)/);
});

test("an open thread whose last word is the user's question back stays listed, waiting on the reviewer", async (t) => {
  const asked = thread("PRRT_1", "src/shelf.ts", 8, "me");
  asked.recent.nodes[1]!.body = "Do you mean the top shelf or the one below?";
  const gh = fakeTool(t, {
    "pr view": JSON.stringify({ number: 58, url: "https://github.com/me/shop/pull/58", body: "" }),
    "api graphql": threadsReply([asked]),
  });
  const { threads } = (await handlers.reviewThreads!({ path: tmpdir(), gh: gh.command })) as { threads: { thread: string; waitsOn: string }[] };
  assert.deepEqual(threads.map((each) => [each.thread, each.waitsOn]), [["PRRT_1", "reviewer"]]);
});

test("a review thread's reviewer has no name when GitHub gives none, and is null when GitHub names no author", async (t) => {
  const gh = fakeTool(t, {
    "pr view": JSON.stringify({ number: 7, url: "https://github.com/me/shop/pull/7", body: "" }),
    "api graphql": threadsReply([
      thread("T1", "src/a.ts", 1, "copilot", false, { login: "copilot", avatarUrl: AVATAR }),
      thread("T2", "src/a.ts", 2, "ana", false, { login: "ana", avatarUrl: AVATAR, name: "" }),
      thread("T3", "src/a.ts", 3, "ghost", false, null),
    ]),
  });
  const { threads } = (await handlers.reviewThreads!({ path: tmpdir(), gh: gh.command })) as { threads: { author: string; reviewer: unknown }[] };
  assert.deepEqual(
    threads.map((each) => [each.author, each.reviewer]),
    [
      ["copilot", { login: "copilot", name: null, avatar: AVATAR }],
      ["ana", { login: "ana", name: null, avatar: AVATAR }],
      ["a reviewer", null],
    ],
  );
});

test("the replies push the branch first, post each reply as the repo's login, and resolve only the ones that ask nothing", async (t) => {
  const { work, origin } = repoWithOrigin(t);
  const gh = fakeTool(t);
  const answer = await handlers.postReplies!({
    path: work, login: "work-login", gh: gh.command,
    replies: [{ thread: "T1", body: "Fixed.", resolve: true }, { thread: "T2", body: "Why?", resolve: false }],
  });
  assert.deepEqual(answer, { posted: 2, resolved: 1 });
  assert.equal(git(origin, "rev-parse", "refs/heads/task"), git(work, "rev-parse", "HEAD"));
  const writes = gh.calls().map((call) => ({ token: call.token, mutation: /mutation\(\$thread:ID!(?:,\$body:String!)?\)\{(\w+)/.exec(call.args[3]!)?.[1], thread: call.args[5] }));
  assert.deepEqual(writes, [
    { token: "token-of-work-login", mutation: "addPullRequestReviewThreadReply", thread: "thread=T1" },
    { token: "token-of-work-login", mutation: "resolveReviewThread", thread: "thread=T1" },
    { token: "token-of-work-login", mutation: "addPullRequestReviewThreadReply", thread: "thread=T2" },
  ]);
});

test("a correction changes only its passage of the description GitHub holds now, as the repo's login", async (t) => {
  const url = "https://github.com/me/shop/pull/7";
  const body = "Renames the price.\r\nRetries 3 times, for $1.\r\nLogs it.\r\n<!-- a bot's summary, added since -->";
  const gh = fakeTool(t, { "pr view": JSON.stringify({ url, body }), "pr edit": "" });
  await handlers.correctDescription!({ path: tmpdir(), login: "work-login", gh: gh.command, corrections: [{ was: "Retries 3 times, for $1.", now: "Retries once, for $&." }, { was: "Logs it.\n", now: "" }] });
  const edits = gh.calls().filter((call) => call.args[1] === "edit");
  const file = edits[0]!.args.at(-1)!;
  assert.deepEqual(edits.map((call) => call.args), [["pr", "edit", url, "--body-file", file]]);
  assert.equal(edits[0]!.files[file], "Renames the price.\nRetries once, for $&.\n<!-- a bot's summary, added since -->");
  assert.equal(edits[0]!.token, "token-of-work-login");
});

test("a passage the description no longer holds, or holds twice, writes nothing, though another is found", async (t) => {
  for (const body of ["Renames the price.", "Renames the price. Retries. Retries."]) {
    const gh = fakeTool(t, { "pr view": JSON.stringify({ url: "https://github.com/me/shop/pull/7", body }) });
    const corrections = [{ was: "Renames the price.", now: "Renames the cost." }, { was: "Retries.", now: "Retries once." }];
    await assert.rejects(handlers.correctDescription!({ path: tmpdir(), login: "", gh: gh.command, corrections }), /no reply was posted\..*Not found exactly once: "Retries\."/);
    assert.equal(gh.calls().some((call) => call.args[1] === "edit"), false);
  }
});

test("the pull's facts are gh's own answer about who merged or closed it, and when", async (t) => {
  const facts = JSON.stringify({ number: 7, state: "MERGED", mergedBy: { login: "someone" } });
  const gh = fakeTool(t, { "pr view": facts });
  assert.deepEqual(await handlers.pullFacts!({ path: tmpdir(), gh: gh.command }), { facts });
  assert.deepEqual(gh.calls()[0]!.args, ["pr", "view", "--json", "number,state,mergedAt,mergedBy,mergeCommit,closedAt,updatedAt,autoMergeRequest"]);
});

test("a ticket moves by acli's transition to the status named", async (t) => {
  const acli = fakeTool(t);
  assert.deepEqual(await handlers.ticketMove!({ key: "SHOP-1", status: "Code Review", acli: acli.command }), { moved: true });
  assert.deepEqual(acli.calls()[0]!.args, ["jira", "workitem", "transition", "--key", "SHOP-1", "--status", "Code Review", "--yes"]);
});

test("a ticket comment goes to acli as a file holding the body, and the file is gone after", async (t) => {
  const acli = fakeTool(t);
  const body = "QA plan:\n- open the screen\n- check the total";
  assert.deepEqual(await handlers.ticketComment!({ key: "SHOP-1", body, tracker: { kind: "jira", command: acli.command } }), { posted: true });
  const call = acli.calls()[0]!;
  const file = call.args[call.args.indexOf("--body-file") + 1]!;
  assert.deepEqual(call.args.slice(0, 5), ["jira", "workitem", "comment", "create", "--key"]);
  assert.equal(call.files[file], body);
  assert.equal(existsSync(file), false);
});

test("a proof file counts only inside the storage folder and when it holds something", async (t) => {
  const root = tempDir(t, "host-proof-");
  mkdirSync(join(root, "proof"));
  writeFileSync(join(root, "proof", "shown.png"), "png");
  writeFileSync(join(root, "proof", "empty.png"), "");
  writeFileSync(join(root, "..", "outside.png"), "png");
  const answer = await handlers.missingFiles!({ root, files: ["proof/shown.png", "proof/empty.png", "../outside.png", "proof/absent.png", "proof"] });
  assert.deepEqual(answer, { missing: ["proof/empty.png", "../outside.png", "proof/absent.png", "proof"] });
});

test("the size of a picture and of a recording is read, and a file with none is named", async (t) => {
  const root = tempDir(t, "host-sizes-");
  // One white pixel, as a PNG.
  writeFileSync(join(root, "one.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==", "base64"));
  writeFileSync(join(root, "broken.png"), "png");
  const recording = join(import.meta.dirname, "fixtures", "recording-64x48.mp4");
  assert.deepEqual(await handlers.pictureSizes!({ root, files: ["one.png", "broken.png", "absent.mp4", recording] }), {
    sizes: { "one.png": { width: 1, height: 1 }, [recording]: { width: 64, height: 48 } },
    unread: ["broken.png", "absent.mp4"],
  });
});

test("a linked worktree goes when it is clean, and stays with git's reason when it holds work", async (t) => {
  const { work } = repoWithOrigin(t);
  const clean = join(work, "..", "clean");
  const busy = join(work, "..", "busy");
  git(work, "worktree", "add", "-q", "-b", "clean", clean);
  git(work, "worktree", "add", "-q", "-b", "busy", busy);
  writeFileSync(join(busy, "draft.txt"), "not committed\n");
  assert.deepEqual(await handlers.unlinkRepo!({ source: work, path: clean }), { removed: true, reason: null });
  assert.equal(existsSync(clean), false);
  const kept = (await handlers.unlinkRepo!({ source: work, path: busy })) as { removed: boolean; reason: string };
  assert.equal(kept.removed, false);
  assert.match(kept.reason, /^fatal: .*contains modified or untracked files/);
  assert.doesNotMatch(kept.reason, /Command failed/);
  assert.equal(existsSync(join(busy, "draft.txt")), true);
});

test("a review reads a worktree on the pull request's head branch with the checkout's env and instructions, and the checkout stays as it is", async (t) => {
  const { work } = repoWithOrigin(t);
  writeFileSync(join(work, ".gitignore"), ".env\n.env.example\nCLAUDE.md\n.claude/\nnode_modules/\n");
  git(work, "add", ".");
  git(work, "commit", "-q", "-m", "ignores");
  git(work, "push", "-q", "origin", "task:main");
  git(work, "checkout", "-q", "-b", "colleague");
  writeFileSync(join(work, "feature.ts"), "the change\n");
  git(work, "add", ".");
  git(work, "commit", "-q", "-m", "the change");
  const head = git(work, "rev-parse", "HEAD").trim();
  git(work, "push", "-q", "origin", "colleague:refs/pull/7/head");
  git(work, "checkout", "-q", "task");
  git(work, "branch", "-q", "-D", "colleague");
  writeFileSync(join(work, ".env"), "SECRET=1\n");
  writeFileSync(join(work, ".env.example"), "SECRET=\n");
  writeFileSync(join(work, "CLAUDE.md"), "the repo's rules\n");
  mkdirSync(join(work, ".claude", "rules"), { recursive: true });
  writeFileSync(join(work, ".claude", "rules", "api.md"), "a rule\n");
  mkdirSync(join(work, "node_modules", "dep"), { recursive: true });
  writeFileSync(join(work, "node_modules", "dep", "index.js"), "\n");
  writeFileSync(join(work, "node_modules", "dep", "CLAUDE.md"), "a package's own rules\n");
  writeFileSync(join(work, "README.md"), "not committed\n");
  const status = git(work, "status", "--porcelain", "--ignored");
  const gh = fakeTool(t, { "pr view": JSON.stringify({ headRefName: "feature/offers", headRefOid: head, number: 7 }) });
  const reviews = reviewsHome(t);
  const url = "https://github.com/me/shop/pull/7";

  const made = (await handlers.peerCheckout!({ gh: gh.command, cwd: "", url, source: work, id: "one" })) as {
    path: string; branch: string | null; copied: string[];
  };
  const path = join(reviews, "one", "work");
  assert.deepEqual({ ...made, copied: [...made.copied].sort() }, { path, branch: "feature/offers", copied: [".claude/rules/api.md", ".env", "CLAUDE.md"] });
  // bb finds the pull request by the worktree's branch name, which has no upstream.
  assert.equal(git(path, "rev-parse", "--abbrev-ref", "HEAD").trim(), "feature/offers");
  assert.equal(git(path, "rev-parse", "HEAD").trim(), head);
  assert.throws(() => git(path, "config", "--get", "branch.feature/offers.remote"), "no upstream");
  assert.equal(readFileSync(join(path, "feature.ts"), "utf8"), "the change\n");
  assert.equal(readFileSync(join(path, ".env"), "utf8"), "SECRET=1\n");
  assert.equal(existsSync(join(path, "node_modules")), false, "the checkout's node_modules belong to its own branch");
  assert.equal(readFileSync(join(path, "README.md"), "utf8"), "work\n", "it reads the pull request, not the checkout's uncommitted files");
  assert.equal(git(work, "rev-parse", "--abbrev-ref", "HEAD").trim(), "task", "the checkout stays on its branch");
  assert.equal(git(work, "status", "--porcelain", "--ignored"), status, "the checkout's files stay as they are");

  // A copy that fails leaves no worktree, branch or mark behind.
  chmodSync(join(work, ".env"), 0o000);
  const gh3 = fakeTool(t, { "pr view": JSON.stringify({ headRefName: "feature/failed", headRefOid: head, number: 7 }) });
  await assert.rejects(handlers.peerCheckout!({ gh: gh3.command, cwd: "", url, source: work, id: "failed" }));
  assert.equal(existsSync(join(reviews, "failed")), false);
  assert.equal(git(work, "branch", "--list", "feature/failed"), "");
  assert.throws(() => git(work, "config", "--get", "branch.feature/failed.workReviewAt"));
  assert.equal(git(work, "worktree", "list").split("\n").length, 2, "the checkout and the first review's worktree");
  chmodSync(join(work, ".env"), 0o644);

  // A branch of that name already in the checkout is never reused: the worktree is detached.
  git(work, "branch", "-q", "feature/other", "task");
  const gh2 = fakeTool(t, { "pr view": JSON.stringify({ headRefName: "feature/other", headRefOid: head, number: 7 }) });
  const detached = (await handlers.peerCheckout!({ gh: gh2.command, cwd: "", url, source: work, id: "two" })) as { path: string; branch: string | null };
  assert.equal(detached.branch, null);
  assert.equal(git(detached.path, "rev-parse", "--abbrev-ref", "HEAD").trim(), "HEAD");
  assert.equal(git(work, "rev-parse", "feature/other").trim(), git(work, "rev-parse", "task").trim(), "the user's branch stays where it was");
});

test("a review's worktree goes with the branch made for it, and a branch the plugin did not make or that moved stays", async (t) => {
  const { work } = repoWithOrigin(t);
  git(work, "push", "-q", "origin", "task:main");
  git(work, "push", "-q", "origin", "task:refs/pull/7/head");
  const tip = git(work, "rev-parse", "HEAD");
  const reviews = reviewsHome(t);
  const url = "https://github.com/me/shop/pull/7";
  const checkout = async (id: string, head: string) =>
    (await handlers.peerCheckout!({ gh: fakeTool(t, { "pr view": JSON.stringify({ headRefName: head, headRefOid: tip, number: 7 }) }).command, cwd: "", url, source: work, id })) as { path: string };
  const drop = (path: string) => handlers.dropPeerCheckout!({ path });
  const branchExists = (name: string) => git(work, "branch", "--list", name) !== "";

  const made = await checkout("one", "feature/offers");
  assert.deepEqual(await drop(made.path), { removed: true, reason: null });
  assert.equal(existsSync(join(reviews, "one")), false);
  assert.equal(branchExists("feature/offers"), false, "the branch made for the review goes");
  assert.throws(() => git(work, "config", "--get", "branch.feature/offers.workReviewAt"), "its mark goes");

  git(work, "branch", "-q", "feature/mine", "task");
  const detached = await checkout("two", "feature/mine");
  assert.deepEqual(await drop(detached.path), { removed: true, reason: null });
  assert.equal(branchExists("feature/mine"), true, "a branch the plugin did not make stays");

  const moved = await checkout("three", "feature/moved");
  writeFileSync(join(moved.path, "extra.md"), "x\n");
  git(moved.path, "add", ".");
  git(moved.path, "commit", "-q", "-m", "someone's commit");
  assert.deepEqual(await drop(moved.path), { removed: true, reason: null });
  assert.equal(branchExists("feature/moved"), true, "a branch that moved since holds commits, and stays");

  const busy = await checkout("four", "feature/busy");
  writeFileSync(join(busy.path, "draft.md"), "work\n");
  const kept = (await drop(busy.path)) as { removed: boolean; reason: string };
  assert.equal(kept.removed, false);
  assert.match(kept.reason, /untracked files/);
  assert.equal(branchExists("feature/busy"), true);

  assert.deepEqual(await drop(work), { removed: false, reason: `${work} is not a review's worktree` });
  assert.equal(git(work, "rev-parse", "--abbrev-ref", "HEAD"), "task");
});

const DRAFT = { title: "[SHOP-1] feat: a thing", body: "## Context\nWhy." };
const PR_URL = "https://github.com/me/shop/pull/58";
/** gh's view of a pull request on GitHub: its text, the reviewers asked, and the ones who reviewed. */
const pullView = (asked: string[], reviewed: string[] = [], text: { title: string; body: string } = DRAFT) =>
  JSON.stringify({ number: 58, author: { login: "work-login" }, ...text, reviewRequests: asked.map((login) => ({ login })), latestReviews: reviewed.map((login) => ({ author: { login } })) });
const branchPull = (state: string, login = "work-login") => JSON.stringify([{ number: 58, url: PR_URL, state, author: { login } }]);
const isCall = (call: Call, ...head: string[]) => head.every((arg, i) => call.args[i] === arg);
/** The gh call that adds reviewers through GitHub's review request endpoint, which never removes one. */
const ASK_REVIEWERS = (...reviewers: string[]) => ["api", "--method", "POST", "repos/me/shop/pulls/58/requested_reviewers", ...reviewers.flatMap((reviewer) => ["-f", `reviewers[]=${reviewer}`])];
const isAsk = (call: Call) => isCall(call, "api", "--method", "POST");

test("a pull request opens after the push, as the repo's login, with the body from a file, then asks the reviewers", async (t) => {
  const { work, origin } = repoWithOrigin(t);
  const gh = fakeTool(t, { "pr list": "[]", "pr create": `Creating pull request\n${PR_URL}\n`, "pr view": pullView(["ana", "bo"]) });
  const answer = await handlers.openPull!({ path: work, ...DRAFT, base: "main", login: "work-login", gh: gh.command, reviewers: ["ana", "bo"] });
  assert.deepEqual(answer, { url: PR_URL, number: 58, adopted: false, differs: null });
  assert.equal(git(origin, "rev-parse", "refs/heads/task"), git(work, "rev-parse", "HEAD"));
  assert.equal(git(work, "rev-parse", "--abbrev-ref", "@{upstream}"), "origin/task");
  const create = gh.calls().find((call) => isCall(call, "pr", "create"))!;
  const file = create.args[create.args.indexOf("--body-file") + 1]!;
  assert.equal(create.token, "token-of-work-login");
  assert.deepEqual(create.args, ["pr", "create", "--title", DRAFT.title, "--body-file", file, "--base", "main"]);
  assert.equal(create.files[file], DRAFT.body);
  assert.deepEqual(gh.calls().filter(isAsk).map((call) => call.args), [ASK_REVIEWERS("ana", "bo")]);
  assert.equal(gh.calls().some((call) => isCall(call, "pr", "edit")), false, "gh pr edit --add-reviewer replaces the set GitHub's code owners asked");
});

test("a pull request gh prints no link for is a failure", async (t) => {
  const { work } = repoWithOrigin(t);
  const gh = fakeTool(t, { "pr list": "[]", "pr create": "a pull request for branch task already exists\n" });
  await assert.rejects(
    handlers.openPull!({ path: work, title: "t", body: "b", base: "main", login: "", gh: gh.command, reviewers: ["ana"] }),
    /gh printed no pull request link: a pull request for branch task already exists/,
  );
  assert.equal(gh.calls().some((call) => isCall(call, "pr", "edit") || isAsk(call)), false);
});

test("a reviewer GitHub refuses leaves the pull request it opened kept, with the refusal named", async (t) => {
  const { work } = repoWithOrigin(t);
  const refusal = "GraphQL: Could not add requested reviewers to pull request. (requestReviewsByLogin)";
  const gh = fakeTool(t, { "pr list": "[]", "pr create": `${PR_URL}\n`, "api --method POST": `${FAILS}${refusal}\n`, "pr view": pullView(["ana"]) });
  const answer = await handlers.openPull!({ path: work, ...DRAFT, base: "main", login: "work-login", gh: gh.command, reviewers: ["ana", "omar-dev"] });
  assert.deepEqual(answer, { url: PR_URL, number: 58, adopted: false, differs: { title: null, body: null, reviewers: ["omar-dev"], refused: refusal } });
});

test("an ask GitHub refuses once is made again, for the reviewers still missing only", async (t) => {
  const { work } = repoWithOrigin(t);
  const gh = fakeTool(t, {
    "pr list": "[]",
    "pr create": `${PR_URL}\n`,
    "api --method POST": [`${FAILS}gh: Validation Failed (HTTP 422)\n`, ""],
    "pr view": [pullView(["ana"]), pullView(["ana", "bo"])],
  });
  const answer = await handlers.openPull!({ path: work, ...DRAFT, base: "main", login: "work-login", gh: gh.command, reviewers: ["ana", "bo"] });
  assert.deepEqual(gh.calls().filter(isAsk).map((call) => call.args), [ASK_REVIEWERS("ana", "bo"), ASK_REVIEWERS("bo")]);
  assert.deepEqual(answer, { url: PR_URL, number: 58, adopted: false, differs: null });
});

test("an ask of the reviewers GitHub refused while every one of them was asked already is no failure", async (t) => {
  const { work } = repoWithOrigin(t);
  const gh = fakeTool(t, { "pr list": "[]", "pr create": `${PR_URL}\n`, "pr edit": "", "api --method POST": `${FAILS}gh: Validation Failed (HTTP 422)\n`, "pr view": pullView(["ana", "bo"]) });
  const input = { path: work, ...DRAFT, login: "work-login", gh: gh.command, reviewers: ["ana", "bo"] };
  assert.equal(((await handlers.openPull!({ ...input, base: "main" })) as { differs: unknown }).differs, null);
  assert.equal(gh.calls().filter(isAsk).length, 1, "the reviewers were asked, and GitHub refused");
  const edited = fakeTool(t, { "pr list": "[]", "pr create": `${PR_URL}\n`, "api --method POST": `${FAILS}gh: Validation Failed (HTTP 422)\n`, "pr view": pullView(["ana", "bo"], [], { ...DRAFT, title: "Edited" }) });
  assert.deepEqual(((await handlers.openPull!({ ...input, gh: edited.command, base: "main" })) as { differs: unknown }).differs, { title: "Edited", body: null, reviewers: [], refused: null });
});

test("a press whose open gh answers with already exists keeps that pull request, and asks nothing on it", async (t) => {
  const { work } = repoWithOrigin(t);
  const gh = fakeTool(t, {
    "api user": "work-login\n",
    "pr list": "[]",
    "pr view": pullView([]),
    "pr create": `${FAILS}a pull request for branch "task" into branch "main" already exists:\n${PR_URL}\n`,
  });
  const answer = await handlers.openPull!({ path: work, ...DRAFT, base: "main", login: "work-login", gh: gh.command, reviewers: ["ana"] });
  assert.deepEqual(answer, { url: PR_URL, number: 58, adopted: true, differs: { title: null, body: null, reviewers: ["ana"], refused: null } });
  assert.equal(gh.calls().some((call) => isCall(call, "pr", "edit") || isAsk(call)), false, "a pull request found is never changed without the user's press");
});

test("a press whose open gh answers with someone else's pull request is named, and is not taken over", async (t) => {
  const { work } = repoWithOrigin(t);
  const gh = fakeTool(t, {
    "api user": "work-login\n",
    "pr list": "[]",
    "pr view": JSON.stringify({ ...JSON.parse(pullView([])), author: { login: "ana" } }),
    "pr create": `${FAILS}a pull request for branch "task" into branch "main" already exists:\n${PR_URL}\n`,
  });
  await assert.rejects(
    handlers.openPull!({ path: work, ...DRAFT, base: "main", login: "work-login", gh: gh.command, reviewers: [] }),
    /#58 by ana, not work-login .*I do not take it over/,
  );
});

test("a pull request opened with no reviewer asks none", async (t) => {
  const { work } = repoWithOrigin(t);
  const gh = fakeTool(t, { "pr list": "[]", "pr create": `${PR_URL}\n`, "pr view": pullView([]) });
  const answer = await handlers.openPull!({ path: work, ...DRAFT, base: "main", login: "", gh: gh.command, reviewers: [] });
  assert.deepEqual(answer, { url: PR_URL, number: 58, adopted: false, differs: null });
  assert.equal(gh.calls().some((call) => isCall(call, "pr", "edit") || isAsk(call)), false);
});

test("a branch with a closed pull request and an open one keeps the open one", async (t) => {
  const { work } = repoWithOrigin(t);
  const closed = { number: 400, url: "https://github.com/me/shop/pull/400", state: "CLOSED", author: { login: "work-login" } };
  const gh = fakeTool(t, { "api user": "work-login\n", "pr list": JSON.stringify([closed, ...JSON.parse(branchPull("OPEN"))]), "pr view": pullView([]) });
  const answer = await handlers.openPull!({ path: work, ...DRAFT, base: "main", login: "work-login", gh: gh.command, reviewers: [] });
  assert.deepEqual(answer, { url: PR_URL, number: 58, adopted: true, differs: null });
});

test("a press on a branch whose pull request GitHub already opened keeps that pull request, and opens none", async (t) => {
  const { work } = repoWithOrigin(t);
  const gh = fakeTool(t, {
    "api user": "work-login\n",
    "pr list": branchPull("OPEN"),
    "pr view": pullView(["ana"]),
    "pr create": `${FAILS}a pull request for branch "task" into branch "main" already exists:\n${PR_URL}\n`,
  });
  const answer = await handlers.openPull!({ path: work, ...DRAFT, base: "main", login: "work-login", gh: gh.command, reviewers: ["ana"] });
  assert.deepEqual(answer, { url: PR_URL, number: 58, adopted: true, differs: null });
  assert.equal(gh.calls().some((call) => isCall(call, "pr", "create") || isCall(call, "pr", "edit") || isAsk(call)), false, "a pull request already open is kept, never opened again nor changed");
});

test("a pull request already open that differs from the draft is kept, with GitHub's title, body and the reviewers it lacks", async (t) => {
  const { work } = repoWithOrigin(t);
  const onGitHub = { title: "An older title", body: "## Context\r\nWhy, before.\r\n" };
  const gh = fakeTool(t, { "api user": "work-login\n", "pr list": branchPull("OPEN"), "pr view": pullView([], ["bo"], onGitHub) });
  const answer = await handlers.openPull!({ path: work, ...DRAFT, base: "main", login: "work-login", gh: gh.command, reviewers: ["ana", "bo"] });
  assert.deepEqual(answer, { url: PR_URL, number: 58, adopted: true, differs: { ...onGitHub, reviewers: ["ana"], refused: null } });
});

test("a pull request already open whose text differs only by line endings matches the draft", async (t) => {
  const { work } = repoWithOrigin(t);
  const gh = fakeTool(t, { "api user": "work-login\n", "pr list": branchPull("OPEN"), "pr view": pullView([], [], { title: DRAFT.title, body: "## Context\r\nWhy.\r\n" }) });
  const answer = await handlers.openPull!({ path: work, ...DRAFT, base: "main", login: "work-login", gh: gh.command, reviewers: [] });
  assert.deepEqual(answer, { url: PR_URL, number: 58, adopted: true, differs: null });
});

test("an update writes the draft's title and body, asks only the reviewers it lacks, and answers what still differs", async (t) => {
  const { work } = repoWithOrigin(t);
  const gh = fakeTool(t, { "pr view": pullView(["ana"]), "pr edit": "" });
  const answer = await handlers.updatePull!({ path: work, url: PR_URL, ...DRAFT, reviewers: ["ana", "bo"], seen: { title: null, body: null }, login: "work-login", gh: gh.command });
  assert.deepEqual(gh.calls().filter(isAsk).map((call) => call.args), [ASK_REVIEWERS("bo")]);
  // The stand-in GitHub still lacks bo when read after the update: the answer names him.
  assert.deepEqual(answer, { differs: { title: null, body: null, reviewers: ["bo"], refused: null } });
  const edits = gh.calls().filter((call) => isCall(call, "pr", "edit"));
  const file = edits[0]!.args[edits[0]!.args.indexOf("--body-file") + 1]!;
  assert.deepEqual(edits.map((call) => call.args), [["pr", "edit", PR_URL, "--title", DRAFT.title, "--body-file", file]]);
  assert.equal(edits[0]!.files[file], DRAFT.body);
  assert.equal(edits[0]!.token, "token-of-work-login");
});

test("an update writes nothing over a title or a body the user did not see", async (t) => {
  const { work } = repoWithOrigin(t);
  const gh = fakeTool(t, { "pr view": pullView(["ana"], [], { title: "Edited", body: DRAFT.body }), "pr edit": "" });
  const update = (seen: object) => handlers.updatePull!({ path: work, url: PR_URL, ...DRAFT, reviewers: ["ana"], seen, login: "work-login", gh: gh.command });
  assert.deepEqual(await update({ title: "The title read before", body: null }), { differs: { title: "Edited", body: null, reviewers: [], refused: null }, unseen: true });
  assert.equal(gh.calls().some((call) => isCall(call, "pr", "edit")), false);
  await update({ title: "Edited", body: null });
  assert.equal(gh.calls().some((call) => isCall(call, "pr", "edit")), true);
});

for (const state of ["MERGED", "CLOSED"]) {
  test(`a branch whose pull request is ${state.toLowerCase()} is named, and nothing opens or pushes`, async (t) => {
    const { work, origin } = repoWithOrigin(t);
    const gh = fakeTool(t, { "pr list": branchPull(state) });
    await assert.rejects(
      handlers.openPull!({ path: work, ...DRAFT, base: "main", login: "work-login", gh: gh.command, reviewers: [] }),
      new RegExp(`#58, now ${state.toLowerCase()} \\(${PR_URL}\\): I do not open it again`),
    );
    assert.equal(gh.calls().some((call) => isCall(call, "pr", "create")), false);
    assert.throws(() => git(origin, "rev-parse", "--verify", "-q", "refs/heads/task"));
  });
}

test("a branch whose open pull request is someone else's is named, and is not taken over", async (t) => {
  const { work } = repoWithOrigin(t);
  const gh = fakeTool(t, { "api user": "work-login\n", "pr list": branchPull("OPEN", "ana") });
  await assert.rejects(
    handlers.openPull!({ path: work, ...DRAFT, base: "main", login: "work-login", gh: gh.command, reviewers: [] }),
    /#58 by ana, not work-login .*I do not take it over/,
  );
  assert.equal(gh.calls().some((call) => isCall(call, "pr", "create")), false);
});

test("a colleague's pull request reads with its files and diff, and a diff past the limit is cut and says so", async (t) => {
  const diff = "x".repeat(250_001);
  const gh = fakeTool(t, {
    "pr view": JSON.stringify({ title: "Add a thing", author: { login: "ana" }, baseRefName: "main", headRefName: "feat/x", files: [{ path: "a.ts", additions: 3 }] }),
    "pr diff": diff,
  });
  const answer = (await handlers.peerRead!({ gh: gh.command, cwd: tmpdir(), url: "https://github.com/me/shop/pull/9" })) as Record<string, unknown>;
  assert.deepEqual({ ...answer, diff: (answer.diff as string).length }, {
    title: "Add a thing", body: "", author: "ana", base: "main", head: "feat/x",
    files: [{ path: "a.ts", additions: 3, deletions: 0 }], diff: 250_000, cut: true,
  });
  assert.deepEqual(gh.calls().map((call) => call.args.slice(0, 3)), [["pr", "view", "https://github.com/me/shop/pull/9"], ["pr", "diff", "https://github.com/me/shop/pull/9"]]);
});

test("a review posts as the login, with its event, body and comments on the new side, and answers the review's link", async (t) => {
  const gh = fakeTool(t, { api: JSON.stringify({ html_url: "https://github.com/me/shop/pull/9#review-1" }) });
  const answer = await handlers.peerSubmit!({
    gh: gh.command, cwd: tmpdir(), login: "work-login", url: "https://github.com/me/shop/pull/9",
    event: "approve", body: "Looks right.", comments: [{ path: "a.ts", line: 4, body: "Name this." }],
  });
  assert.deepEqual(answer, { url: "https://github.com/me/shop/pull/9#review-1" });
  const call = gh.calls()[0]!;
  const file = call.args[call.args.indexOf("--input") + 1]!;
  assert.equal(call.token, "token-of-work-login");
  assert.deepEqual(call.args.slice(0, 4), ["api", "--method", "POST", "repos/me/shop/pulls/9/reviews"]);
  assert.deepEqual(JSON.parse(call.files[file]!), { event: "APPROVE", body: "Looks right.", comments: [{ path: "a.ts", line: 4, side: "RIGHT", body: "Name this." }] });
  assert.equal(existsSync(file), false);
});

test("a review of a link that is not a GitHub pull request posts nothing", async (t) => {
  const gh = fakeTool(t);
  await assert.rejects(
    handlers.peerSubmit!({ gh: gh.command, cwd: tmpdir(), login: "", url: "https://example.com/x", event: "comment", body: "b", comments: [] }),
    /Not a GitHub pull request link/,
  );
  assert.deepEqual(gh.calls(), []);
});

test("the slot's waits are read from the file bin/heavy-suite appends to, from a time on, in epoch ms", async (t) => {
  const cache = tempDir(t, "host-cache-");
  const before = process.env.XDG_CACHE_HOME;
  process.env.XDG_CACHE_HOME = cache;
  t.after(() => (before === undefined ? delete process.env.XDG_CACHE_HOME : (process.env.XDG_CACHE_HOME = before)));
  // No run has waited yet: no file, and no wait.
  assert.deepEqual(await handlers.slotWaits!({ since: 0 }), { waits: [] });
  writeFileSync(join(cache, "heavy-suite.waits"), "100\t160\t/w/thr_old-1/.config\n200\t290\t/w/thr_new-1/.config\n");
  assert.deepEqual(await handlers.slotWaits!({ since: 200_000 }), { waits: [{ start: 200_000, got: 290_000, folder: "/w/thr_new-1/.config" }] });
});

test("the host runs the developer tools' git, not macOS's stand-in that starts it on each call", { skip: process.platform !== "darwin" }, () => {
  const tools = gitOn("/usr/bin");
  assert.notEqual(tools, "/usr/bin/git");
  assert.match(execFileSync(tools, ["--version"], { encoding: "utf8" }), /^git version/);
  // A PATH whose git is no stand-in keeps it, as PATH finds it.
  assert.equal(gitOn("/nowhere"), "git");
});

/** Link a repo whose main checkout holds a .bb-env-setup.sh with `script`, from a thread's own worktree. */
async function linkWithSetup(t: TestContext, script: string) {
  const { work } = repoWithOrigin(t);
  writeFileSync(join(work, ".bb-env-setup.sh"), script);
  git(work, "add", ".bb-env-setup.sh");
  git(work, "commit", "-q", "-m", "setup");
  git(work, "push", "-q", "origin", "task:main");
  git(work, "remote", "set-head", "origin", "main");
  const primary = tempDir(t, "host-primary-");
  git(primary, "init", "-q");
  const dataDir = tempDir(t, "host-data-");
  const link = entry.handlers.linkRepo as unknown as (input: unknown, context: unknown) => Promise<{ path: string }>;
  return link({ source: work, primary, branch: "feature", threadId: "thr_link" }, { experimental_paths: { dataDir } });
}

test("a linked repo's .bb-env-setup.sh runs in its new worktree, and a failing one fails the link with its output", async (t) => {
  const { path } = await linkWithSetup(t, "#!/usr/bin/env bash\necho installed > node_modules.marker\n");
  assert.equal(readFileSync(join(path, "node_modules.marker"), "utf8"), "installed\n");
  await assert.rejects(linkWithSetup(t, "#!/usr/bin/env bash\necho 'ERR_PNPM_OUTDATED_LOCKFILE' >&2\nexit 1\n"), /work's \.bb-env-setup\.sh failed in .*\nERR_PNPM_OUTDATED_LOCKFILE/);
});

/** A repo whose branch t rebased onto main through a conflict; `finish` continues the rebase once the conflict is resolved. */
function conflictedRebase(t: TestContext, finish: boolean): string {
  const dir = tempDir(t, "host-rebase-");
  git(dir, "init", "-q", "-b", "main");
  git(dir, "commit", "-q", "--allow-empty", "-m", "base");
  writeFileSync(join(dir, "f"), "a\n");
  git(dir, "add", "f");
  git(dir, "commit", "-qm", "a");
  git(dir, "checkout", "-qb", "t", "HEAD~1");
  writeFileSync(join(dir, "f"), "b\n");
  git(dir, "add", "f");
  git(dir, "commit", "-qm", "b");
  assert.throws(() => execFileSync("git", ["-C", dir, "rebase", "main"], { stdio: "ignore" }));
  if (finish) {
    writeFileSync(join(dir, "f"), "c\n");
    git(dir, "add", "f");
    execFileSync("git", ["-C", dir, "rebase", "--continue"], { stdio: "ignore", env: { ...process.env, GIT_EDITOR: "true" } });
  }
  return dir;
}

test("a REBASE_HEAD left after a continued rebase is cleared, and a rebase in progress is kept", async (t) => {
  const finished = conflictedRebase(t, true);
  assert.ok(existsSync(join(finished, ".git", "REBASE_HEAD")));
  assert.deepEqual(await handlers.clearStrayRebase({ path: finished }), { cleared: true });
  assert.ok(!existsSync(join(finished, ".git", "REBASE_HEAD")));

  const stopped = conflictedRebase(t, false);
  assert.deepEqual(await handlers.clearStrayRebase({ path: stopped }), { cleared: false });
  assert.ok(existsSync(join(stopped, ".git", "REBASE_HEAD")));
});

test("work left counts only the commits whose change the base branch lacks, so a branch rebased onto main holds none", async (t) => {
  const dir = tempDir(t, "host-left-");
  git(dir, "init", "-q", "-b", "main");
  git(dir, "commit", "-q", "--allow-empty", "-m", "base");
  git(dir, "checkout", "-qb", "task");
  writeFileSync(join(dir, "landed"), "landed\n");
  git(dir, "add", "landed");
  git(dir, "commit", "-qm", "landed");
  git(dir, "checkout", "-q", "main");
  writeFileSync(join(dir, "other"), "other\n");
  git(dir, "add", "other");
  git(dir, "commit", "-qm", "other");
  git(dir, "cherry-pick", "task");
  git(dir, "checkout", "-q", "task");
  assert.deepEqual(await handlers.workLeft({ path: dir, base: "main" }), { branch: "task", base: "main", files: 0, commits: 0 });

  writeFileSync(join(dir, "new"), "new\n");
  git(dir, "add", "new");
  git(dir, "commit", "-qm", "new");
  assert.deepEqual(await handlers.workLeft({ path: dir, base: "main" }), { branch: "task", base: "main", files: 0, commits: 1 });
});

test("the policy file's work accounts are read with each folder absolute; none with no file, and a broken file or a link to nothing throws", async (t) => {
  reviewsHome(t);
  const home = process.env.HOME!;
  assert.deepEqual(await handlers.workAccounts({}), { accounts: [] });
  mkdirSync(join(home, ".claude"));
  const policy = join(home, ".claude", "bb-policy.json");
  writeFileSync(policy, JSON.stringify({ workAccounts: [{ org: "example-org", login: "work-login", folder: "~/code/work/" }, { org: "other-org", login: "other" }], teamFolders: [] }));
  assert.deepEqual(await handlers.workAccounts({}), {
    accounts: [
      { org: "example-org", login: "work-login", folder: join(home, "code/work") },
      { org: "other-org", login: "other", folder: null },
    ],
  });
  writeFileSync(policy, "{");
  await assert.rejects(handlers.workAccounts({}));
  writeFileSync(policy, JSON.stringify({ workAccounts: [{ org: "example-org" }] }));
  await assert.rejects(handlers.workAccounts({}));
  rmSync(policy);
  symlinkSync(join(home, "gone.json"), policy);
  await assert.rejects(handlers.workAccounts({}), /links to nothing/);
});
