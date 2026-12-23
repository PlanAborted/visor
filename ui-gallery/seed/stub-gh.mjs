#!/usr/bin/env node
// stub-gh.mjs - a stand-in for gh on the second visor (bin/gate-bb): it answers for one sample pull request and
// reaches no network. A merge is kept in the practice repo's .git folder, so the next read shows it merged.
//
// It answers the calls a merge press and its reads make (bb-plugin-visor/host/pulls.ts), and fails on any other, so a
// sample that would write something else says so instead of passing.
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const URL = "https://github.com/demo/shop/pull/150";
const HEAD = "7d3a9c1e42";
const REVIEW = { author: { login: "Marie" }, state: "APPROVED", submittedAt: "2026-12-01T09:00:00Z" };
const MERGED = join(process.cwd(), ".git", "stub-gh-merged");

const fail = (message) => {
  console.error(`stub gh: ${message}`);
  process.exit(1);
};

function pull() {
  const merged = existsSync(MERGED);
  return {
    number: 150, url: URL, state: merged ? "MERGED" : "OPEN", isDraft: false,
    title: "[SHOP-72] feat(receipt): name the bay", body: "The receipt names the bay the order is picked up at.",
    baseRefName: "main", headRefName: "feat/SHOP-72-bay-on-receipts", headRefOid: HEAD,
    mergeStateStatus: "CLEAN", reviewDecision: "APPROVED", latestReviews: [REVIEW], reviews: [REVIEW], reviewRequests: [], commits: [],
    statusCheckRollup: [{ name: "test", workflowName: "ci", status: "COMPLETED", conclusion: "SUCCESS" }],
    mergeCommit: merged ? { oid: HEAD } : null, mergedAt: null, mergedBy: null, closedAt: null, updatedAt: null, autoMergeRequest: null,
  };
}

const args = process.argv.slice(2);
const option = (name) => args[args.indexOf(name) + 1];
const call = args.slice(0, 2).join(" ");

if (call === "pr view" && args[2]?.startsWith("https:") && args[2] !== URL) {
  // The other samples keep the state they were set with.
  fail(`no sample pull request at ${args[2]}`);
} else if (call === "pr view" && args.includes("--json")) {
  const held = pull();
  const fields = option("--json").split(",");
  const unknown = fields.filter((field) => !(field in held));
  if (unknown.length > 0) fail(`no field ${unknown.join(", ")}`);
  console.log(JSON.stringify(Object.fromEntries(fields.map((field) => [field, held[field]]))));
} else if (call === "pr merge" && args[2] === URL && option("--match-head-commit") === HEAD) {
  writeFileSync(MERGED, "");
} else if (call === "api graphql" && args.some((arg) => arg.startsWith("query=query("))) {
  console.log(JSON.stringify({ data: { viewer: { login: "demo" }, repository: { pullRequest: { reviewThreads: { nodes: [] } } } } }));
} else {
  fail(`no answer for gh ${args.join(" ").slice(0, 200)}`);
}
