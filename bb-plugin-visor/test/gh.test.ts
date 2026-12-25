// A write in the user's name runs as the account that owns the repo, by that
// account's own token: gh's active account never matters, so nothing asks the
// user to switch it. gh is a stand-in script that logs the token each call had.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import entry from "../host.js";
import { git, tempDir } from "./support/repo.js";

test("a merge runs with the token gh holds for the repo's login, whatever account gh has active", async (t) => {
  const dir = tempDir(t, "gh-as-");
  const log = join(dir, "calls.log");
  const fake = join(dir, "gh");
  writeFileSync(
    fake,
    `#!/bin/sh\nif [ "$1 $2" = "auth token" ]; then echo "token-of-$4"; exit 0; fi\necho "$* token=\${GH_TOKEN:-none}" >> "${log}"\n`,
  );
  chmodSync(fake, 0o755);
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  await handlers.mergePull!({ path: dir, url: "https://github.com/me/shop/pull/1", head: "aaa111", login: "work-login", gh: fake });
  assert.equal(readFileSync(log, "utf8").trim(), "pr merge https://github.com/me/shop/pull/1 --squash --match-head-commit aaa111 token=token-of-work-login");
});

test("the pull read names a conflict, its base, and a change request no commit came after", async (t) => {
  const dir = tempDir(t, "gh-status-");
  const fake = join(dir, "gh");
  const read = (reviewedAt: string) => {
    const pull = {
      number: 7, url: "https://github.com/me/shop/pull/7", state: "OPEN", isDraft: false,
      reviewDecision: "CHANGES_REQUESTED", statusCheckRollup: [], mergeStateStatus: "DIRTY", baseRefName: "main",
      latestReviews: [{ state: "APPROVED", submittedAt: "2026-11-19T09:00:00Z" }, { state: "CHANGES_REQUESTED", submittedAt: reviewedAt }],
      commits: [{ committedDate: "2026-11-19T08:00:00Z" }, { committedDate: "2026-11-19T10:00:00Z" }],
    };
    writeFileSync(fake, `#!/bin/sh\nif [ "$1 $2" = "pr view" ]; then cat <<'JSON'\n${JSON.stringify(pull)}\nJSON\nexit 0; fi\nexit 1\n`);
    chmodSync(fake, 0o755);
    const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<{ conflict: boolean; base: string; changesAsked: boolean } | null>>;
    return handlers.pullStatus!({ path: dir, gh: fake });
  };
  const after = await read("2026-11-19T11:00:00Z");
  assert.deepEqual([after?.conflict, after?.base, after?.changesAsked], [true, "main", true]);
  const before = await read("2026-11-19T09:30:00Z");
  assert.equal(before?.changesAsked, false);
});

test("the pull read names who approves it, and not who asked for changes", async (t) => {
  const dir = tempDir(t, "gh-approved-");
  const fake = join(dir, "gh");
  const by = (login: string, state: string) => ({ author: { login }, state });
  const reviews = [
    by("marie-dev", "APPROVED"),
    by("omar-dev", "APPROVED"),
    by("julia-torres", "DISMISSED"),
    by("omar-dev", "CHANGES_REQUESTED"),
    // A comment after an approval leaves it in force.
    by("marie-dev", "COMMENTED"),
    // GitHub names no author once the account is gone.
    { author: null, state: "APPROVED" },
  ];
  const pull = { number: 7, url: "https://github.com/me/shop/pull/7", state: "OPEN", isDraft: false, statusCheckRollup: [], mergeStateStatus: "CLEAN", baseRefName: "main", latestReviews: [], reviews, commits: [] };
  writeFileSync(fake, `#!/bin/sh\nif [ "$1 $2" = "pr view" ]; then cat <<'JSON'\n${JSON.stringify(pull)}\nJSON\nexit 0; fi\nexit 1\n`);
  chmodSync(fake, 0o755);
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<{ approvedBy: string[] } | null>>;
  const read = await handlers.pullStatus!({ path: dir, gh: fake });
  assert.deepEqual(read?.approvedBy, ["marie-dev"]);
});

test("a merged pull request's merge commit is read by its url", async (t) => {
  const dir = tempDir(t, "gh-merge-commit-");
  const fake = join(dir, "gh");
  writeFileSync(fake, `#!/bin/sh\nif [ "$1 $2 $3 $4 $5" = "pr view https://github.com/me/shop/pull/343 --json mergeCommit" ]; then echo '{"mergeCommit":{"oid":"d6f70c85"}}'; exit 0; fi\nexit 1\n`);
  chmodSync(fake, 0o755);
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<{ commit: string | null }>>;
  assert.deepEqual(await handlers.pullMergeCommit!({ path: dir, gh: fake, url: "https://github.com/me/shop/pull/343" }), { commit: "d6f70c85" });
});

test("the pull read keeps the commit a merge put on the base, and none before the merge", async (t) => {
  const dir = tempDir(t, "gh-merged-");
  const fake = join(dir, "gh");
  const read = (state: string, mergeCommit: unknown) => {
    const pull = { number: 343, url: "https://github.com/me/shop/pull/343", state, isDraft: false, statusCheckRollup: [], mergeStateStatus: "UNKNOWN", baseRefName: "main", latestReviews: [], commits: [], mergeCommit };
    writeFileSync(fake, `#!/bin/sh\nif [ "$1 $2" = "pr view" ]; then cat <<'JSON'\n${JSON.stringify(pull)}\nJSON\nexit 0; fi\nexit 1\n`);
    chmodSync(fake, 0o755);
    const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<{ state: string; mergeCommit: string | null } | null>>;
    return handlers.pullStatus!({ path: dir, gh: fake });
  };
  const merged = await read("MERGED", { oid: "8f3a2c1d" });
  assert.deepEqual([merged?.state, merged?.mergeCommit], ["merged", "8f3a2c1d"]);
  assert.equal((await read("OPEN", null))?.mergeCommit, null);
});

// #372's checks failed on a spent Actions budget: each failed job has its own link, and a re-run gets a new one.
test("the pull read keys a failed run by its head and each failed job's link, so a re-run or a new commit gives a new key", async (t) => {
  const dir = tempDir(t, "gh-failed-");
  const fake = join(dir, "gh");
  const rollup372 = JSON.parse(readFileSync(new URL("./fixtures/pr-372-checks.json", import.meta.url), "utf8")) as { conclusion: string; detailsUrl: string }[];
  const read = async (head: string, rollup: unknown[]) => {
    const pull = { number: 372, url: "https://github.com/me/shop/pull/372", state: "OPEN", isDraft: false, statusCheckRollup: rollup, mergeStateStatus: "BLOCKED", baseRefName: "main", latestReviews: [], commits: [], headRefOid: head };
    writeFileSync(fake, `#!/bin/sh\nif [ "$1 $2" = "pr view" ]; then cat <<'JSON'\n${JSON.stringify(pull)}\nJSON\nexit 0; fi\nexit 1\n`);
    chmodSync(fake, 0o755);
    const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<{ checks: string; failedRun: string | null } | null>>;
    return handlers.pullStatus!({ path: dir, gh: fake });
  };
  const first = await read("e2cd70c", rollup372);
  assert.equal(first?.checks, "failing");
  // A later run of their workflow superseded the first failures of Validate PR title and Move the tickets.
  const superseded = [
    "https://github.com/me/shop/actions/runs/1001/job/2001",
    "https://github.com/me/shop/actions/runs/1003/job/2003",
  ];
  const failedLinks = rollup372.filter((check) => check.conclusion === "FAILURE" && !superseded.includes(check.detailsUrl)).map((check) => check.detailsUrl).sort();
  assert.equal(failedLinks.length, 4);
  assert.equal(first?.failedRun, ["e2cd70c", ...failedLinks].join("\n"));
  // A re-run of one failed job: the same commit, a new link.
  const rerun = rollup372.map((check) => (check.detailsUrl === failedLinks[0] ? { ...check, detailsUrl: `${check.detailsUrl}0` } : check));
  assert.notEqual((await read("e2cd70c", rerun))?.failedRun, first?.failedRun);
  assert.notEqual((await read("f00ba47", rollup372))?.failedRun, first?.failedRun);
  const passing = rollup372.map((check) => ({ ...check, conclusion: "SUCCESS" }));
  assert.equal((await read("e2cd70c", passing))?.failedRun, null);
});

// #372's re-runs on the same commit: two checks failed in one workflow run, and a later run of the same
// workflow passed or skipped them. GitHub's rollup keeps both runs; only the latest of each check counts.
test("the pull read counts only the latest run of each check, so a check a later run passed no longer fails", async (t) => {
  const dir = tempDir(t, "gh-rerun-");
  const fake = join(dir, "gh");
  const rollup = JSON.parse(readFileSync(new URL("./fixtures/pr-372-rerun-checks.json", import.meta.url), "utf8")) as unknown[];
  const read = async (checks: unknown[]) => {
    const pull = { number: 372, url: "https://github.com/me/shop/pull/372", state: "OPEN", isDraft: false, statusCheckRollup: checks, mergeStateStatus: "CLEAN", baseRefName: "main", latestReviews: [], commits: [], headRefOid: "e2cd70c" };
    writeFileSync(fake, `#!/bin/sh\nif [ "$1 $2" = "pr view" ]; then cat <<'JSON'\n${JSON.stringify(pull)}\nJSON\nexit 0; fi\nexit 1\n`);
    chmodSync(fake, 0o755);
    const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<{ checks: string; failedRun: string | null } | null>>;
    return handlers.pullStatus!({ path: dir, gh: fake });
  };
  const passed = await read(rollup);
  assert.deepEqual([passed?.checks, passed?.failedRun], ["passing", null]);
  // The same rollup in the other order reads the same: the latest run is found by when it started.
  assert.deepEqual(await read([...rollup].reverse()), passed);
  // A later run that fails again fails the pull.
  const failedAgain = rollup.map((check) => {
    const run = check as { name: string; startedAt: string; conclusion: string };
    return run.name === "Validate PR title" && run.startedAt > "2026-11-30T19" ? { ...run, conclusion: "FAILURE" } : run;
  });
  assert.equal((await read(failedAgain))?.checks, "failing");
});

// A push replaces GitHub's head only when the worktree once held it, and with a lease on it:
// a commit someone else pushed, which the worktree never saw, makes it fail. The remote is a bare repo.
test("the plugin's push force-pushes a rebase with a lease, and refuses over a commit the worktree never saw", async (t) => {
  const dir = tempDir(t, "gh-push-");
  const origin = join(dir, "origin.git");
  const work = join(dir, "work");
  const other = join(dir, "other");
  git(dir, "init", "-q", "--bare", "-b", "main", origin);
  git(dir, "clone", "-q", origin, work);
  writeFileSync(join(work, "a.txt"), "a\n");
  git(work, "add", "a.txt");
  git(work, "commit", "-qm", "base");
  git(work, "push", "-q", "origin", "HEAD:main");
  git(work, "checkout", "-qb", "feat");
  writeFileSync(join(work, "b.txt"), "b\n");
  git(work, "add", "b.txt");
  git(work, "commit", "-qm", "feature");
  git(work, "push", "-q", "origin", "HEAD:feat");
  const pushed = git(work, "rev-parse", "HEAD");
  // main moves, and the session rebases on it.
  git(dir, "clone", "-q", origin, other);
  writeFileSync(join(other, "c.txt"), "c\n");
  git(other, "add", "c.txt");
  git(other, "commit", "-qm", "main moves");
  git(other, "push", "-q", "origin", "HEAD:main");
  git(work, "fetch", "-q", "origin");
  git(work, "rebase", "-q", "origin/main");
  const rebased = git(work, "rev-parse", "HEAD");

  const fake = join(dir, "gh");
  const github = (head: string) => {
    const pull = { headRefName: "feat", headRefOid: head, number: 1, url: "https://github.com/me/shop/pull/1", state: "OPEN", isDraft: false, statusCheckRollup: [], mergeStateStatus: "DIRTY", baseRefName: "main", latestReviews: [], commits: [] };
    writeFileSync(fake, `#!/bin/sh\nif [ "$1 $2" = "pr view" ]; then cat <<'JSON'\n${JSON.stringify(pull)}\nJSON\nexit 0; fi\nexit 1\n`);
    chmodSync(fake, 0o755);
  };
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<{ push?: unknown; pushed?: string } | null>>;

  github(pushed);
  assert.deepEqual((await handlers.pullStatus!({ path: work, gh: fake }))?.push, { from: pushed, to: rebased, forced: true });

  // Someone else pushes to the branch after the read: the lease on the head read before refuses the push.
  git(other, "fetch", "-q", "origin", "feat");
  git(other, "checkout", "-qb", "feat", "FETCH_HEAD");
  writeFileSync(join(other, "d.txt"), "d\n");
  git(other, "add", "d.txt");
  git(other, "commit", "-qm", "a colleague's fix");
  git(other, "push", "-q", "origin", "HEAD:feat");
  const theirs = git(other, "rev-parse", "HEAD");
  await assert.rejects(handlers.pushPull!({ path: work, gh: fake }), /stale info|rejected/);
  assert.equal(git(origin, "rev-parse", "feat"), theirs);

  // Read again, GitHub's head is a commit the worktree never held: nothing to push.
  github(theirs);
  assert.equal((await handlers.pullStatus!({ path: work, gh: fake }))?.push, null);
  await assert.rejects(handlers.pushPull!({ path: work, gh: fake }), /never held that commit/);
  assert.equal(git(origin, "rev-parse", "feat"), theirs);

  // With the colleague's commit taken back out, the head read is the one the worktree held: the rebase goes up.
  // GitHub still gives the old head on the first read after the push, as it did for #512: the press waits
  // for the new head, so the read after it offers no push again.
  git(other, "push", "-q", "--force", "origin", `${pushed}:refs/heads/feat`);
  const heads = join(dir, "heads");
  writeFileSync(heads, `${pushed}\n${pushed}\n${rebased}\n`);
  const pull = (head: string) => JSON.stringify({ headRefName: "feat", headRefOid: head, number: 1, url: "https://github.com/me/shop/pull/1", state: "OPEN", isDraft: false, statusCheckRollup: [], mergeStateStatus: "CLEAN", baseRefName: "main", latestReviews: [], commits: [] });
  // Each read gives the first head in the file, and drops it while another follows.
  writeFileSync(
    fake,
    `#!/bin/sh\nif [ "$1 $2" = "pr view" ]; then head=$(head -1 "${heads}"); if [ $(wc -l < "${heads}") -gt 1 ]; then tail -n +2 "${heads}" > "${heads}.next"; mv "${heads}.next" "${heads}"; fi\n` +
      `case "$head" in ${pushed}) echo '${pull(pushed)}';; *) echo '${pull(rebased)}';; esac; exit 0; fi\nexit 1\n`,
  );
  assert.deepEqual(await handlers.pushPull!({ path: work, gh: fake }), { pushed: rebased, seen: true });
  assert.equal(git(origin, "rev-parse", "feat"), rebased);
  assert.equal((await handlers.pullStatus!({ path: work, gh: fake }))?.push, null);

  // A worktree reset behind GitHub's head has nothing new: it pushes nothing, and drops no commit a reviewer saw.
  git(work, "reset", "-q", "--hard", "HEAD~1");
  github(rebased);
  assert.equal((await handlers.pullStatus!({ path: work, gh: fake }))?.push, null);
  await assert.rejects(handlers.pushPull!({ path: work, gh: fake }), /holds nothing to push/);
  assert.equal(git(origin, "rev-parse", "feat"), rebased);
});

test("the plugin never pushes a pull request whose head branch is main", async (t) => {
  const dir = tempDir(t, "gh-main-");
  const fake = join(dir, "gh");
  writeFileSync(fake, `#!/bin/sh\nif [ "$1 $2" = "pr view" ]; then echo '{"headRefName":"main","headRefOid":"abc"}'; exit 0; fi\nexit 1\n`);
  chmodSync(fake, 0o755);
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  await assert.rejects(handlers.pushPull!({ path: dir, gh: fake }), /never pushes a main branch/);
});

test("where no rule asks for a review, the pull read says who is asked, then what they answered", async (t) => {
  const dir = tempDir(t, "gh-no-rule-");
  const fake = join(dir, "gh");
  const read = async (more: object) => {
    const pull = { number: 7, url: "https://github.com/me/shop/pull/7", state: "OPEN", isDraft: false, reviewDecision: "", statusCheckRollup: [], mergeStateStatus: "CLEAN", baseRefName: "main", latestReviews: [], reviews: [], commits: [], reviewRequests: [], ...more };
    writeFileSync(fake, `#!/bin/sh\nif [ "$1 $2" = "pr view" ]; then cat <<'JSON'\n${JSON.stringify(pull)}\nJSON\nexit 0; fi\nexit 1\n`);
    chmodSync(fake, 0o755);
    const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<{ review: string } | null>>;
    return (await handlers.pullStatus!({ path: dir, gh: fake }))?.review;
  };
  assert.equal(await read({}), "none");
  assert.equal(await read({ reviewRequests: [{ login: "julia-torres" }] }), "waiting");
  assert.equal(await read({ reviews: [{ author: { login: "julia-torres" }, state: "APPROVED" }], latestReviews: [{ state: "APPROVED" }] }), "approved");
  assert.equal(await read({ latestReviews: [{ state: "CHANGES_REQUESTED", submittedAt: "2026-11-19T09:00:00Z" }] }), "changes");
});
