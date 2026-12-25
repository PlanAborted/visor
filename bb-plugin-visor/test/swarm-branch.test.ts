// The end of a swarm's branch, through the real plugin: it goes from each repo whose main holds the swarm's work, and
// stays where that work reached no main. The host runs for real, on repos in a temporary folder.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { git } from "./support/repo.js";
import { BRANCH, LANDED, LEAD, part, REPORT, STORE, swarmOn } from "./support/swarm.js";
import { until } from "./support/until.js";

/** The lead's report, whose check passed: the plugin took it from a lead that held the whole branch. */
const REPORTED = { checking: { body: REPORT.body, at: 5, state: "passed" } };
const PULLS = { landing: "pull-request" };
const pull = (repo: string, state: "open" | "merged" | "closed") => ({ repo, url: `https://github.com/acme/${repo}/pull/1`, state });

/** What the log says of a branch that stays. */
const keptIn = (harness: Awaited<ReturnType<typeof swarmOn>>["harness"]) => harness.logEntries.map((entry) => entry.message).filter((message) => message.includes("not deleted"));

/** A swarm of two parts at work, one in each repo, whose branch both repos hold. */
async function twoRepos(t: TestContext, project: Record<string, unknown> = {}) {
  const swarm = await swarmOn(t, [{ ...STORE, repo: "api" }, part("search")], {}, project);
  await swarm.approve();
  await swarm.started(2);
  await swarm.settled();
  const holds = () => [swarm.checkout, swarm.api].map((repo) => git(repo, "branch", "--list", BRANCH) !== "");
  assert.deepEqual(holds(), [true, true]);
  const ends = (left: boolean[]) => until(async () => holds(), (now) => String(now) === String(left), `the branch to stand as ${left} in shop and api`);
  /** A part's work is in the branch, and bb archived its thread unless it stays open. */
  const partLanded = async (id: string, { open = false, at = LANDED.at } = {}) => {
    if (!open) swarm.archived.add(id);
    await swarm.change(id, { land: { ...LANDED, at } });
    await swarm.settled();
  };
  const lead = async (more: object) => {
    await swarm.change(LEAD, { ...REPORTED, ...more });
    await swarm.settled();
  };
  const landedOnMain = (...repos: string[]) => ({ land: { ...LANDED, commits: repos.map((repo) => ({ repo, commit: "c0ffee", base: null })) } });
  return { ...swarm, holds, ends, partLanded, lead, landedOnMain };
}

test("a swarm that landed on main leaves its branch in no repo it changed", async (t) => {
  const { holds, ends, partLanded, lead, landedOnMain } = await twoRepos(t);
  await partLanded("thr_new1");
  await partLanded("thr_new2");
  assert.deepEqual(holds(), [true, true], "the parts are in, and main holds nothing yet");
  await lead(landedOnMain("shop", "api"));
  await ends([false, false]);
});

test("a swarm that lands by pull requests keeps its branch until each one is merged", async (t) => {
  const { holds, ends, partLanded, lead } = await twoRepos(t, PULLS);
  await partLanded("thr_new1");
  await partLanded("thr_new2");
  await lead({ opened: [pull("shop", "merged"), pull("api", "open")] });
  assert.deepEqual(holds(), [true, true]);
  await lead({ opened: [pull("shop", "merged"), pull("api", "merged")] });
  await ends([false, false]);
});

test("a repo left out of the pull requests keeps the branch, as no main holds its work", async (t) => {
  const { ends, partLanded, lead, harness } = await twoRepos(t, PULLS);
  await partLanded("thr_new1");
  await partLanded("thr_new2");
  // The shop is the first project the plugin reads: a delete that took both repos would never leave it alone with the branch.
  const left = { built: { ...REPORT, status: "approved", ahead: ["shop", "api"] }, opened: [pull("api", "merged")] };
  await lead(left);
  await ends([true, false]);
  await lead(left);
  assert.deepEqual(keptIn(harness), [`${BRANCH} not deleted: no merged pull request holds its work in shop`], "the log says why once");
});

test("a swarm closed before its landing keeps its branch", async (t) => {
  const { holds, archived, partLanded, lead } = await twoRepos(t, PULLS);
  await partLanded("thr_new1");
  await partLanded("thr_new2");
  archived.add(LEAD);
  // One pull request merged before the close, and the other never did: the swarm did not land.
  await lead({ built: { ...REPORT, status: "approved" }, opened: [pull("shop", "merged"), pull("api", "closed")] });
  assert.deepEqual(holds(), [true, true]);
});

test("a landed swarm opened again for a change keeps its branch until it lands anew", async (t) => {
  const { holds, ends, partLanded, lead, landedOnMain } = await twoRepos(t);
  await partLanded("thr_new1");
  await partLanded("thr_new2");
  await lead({ ...landedOnMain("shop", "api"), reopened: { quote: null, reason: "The price is wrong.", at: 6 } });
  assert.deepEqual(holds(), [true, true]);
  await lead({ reopened: null });
  await ends([false, false]);
});

test("a part whose record is gone keeps the branch, as its work is not known to be in", async (t) => {
  const { holds, partLanded, lead, landedOnMain, bb } = await twoRepos(t);
  await partLanded("thr_new1");
  await partLanded("thr_new2");
  await bb.storage.kv.delete("task:thr_new2");
  await lead(landedOnMain("shop", "api"));
  assert.deepEqual(holds(), [true, true]);
});

test("a part still open keeps the branch of a landed swarm until it closes", async (t) => {
  const { holds, ends, archived, change, settled, partLanded, lead, landedOnMain } = await twoRepos(t);
  await partLanded("thr_new1");
  await partLanded("thr_new2", { open: true });
  await lead(landedOnMain("shop", "api"));
  assert.deepEqual(holds(), [true, true]);
  archived.add("thr_new2");
  await change("thr_new2", {});
  await settled();
  await ends([false, false]);
});

test("the close of a landed lead ends the wait for its parts", async (t) => {
  const { holds, ends, archived, partLanded, lead, landedOnMain } = await twoRepos(t);
  await partLanded("thr_new1", { open: true });
  await lead(landedOnMain("shop", "api"));
  assert.deepEqual(holds(), [true, true]);
  archived.add(LEAD);
  await lead({});
  await ends([false, false]);
});

test("a part that landed after the lead's report keeps the branch, as what the lead landed lacks its work", async (t) => {
  const { holds, ends, partLanded, lead, landedOnMain, harness } = await twoRepos(t);
  await partLanded("thr_new1");
  await partLanded("thr_new2", { at: REPORTED.checking.at + 1 });
  await lead(landedOnMain("shop", "api"));
  assert.deepEqual(holds(), [true, true]);
  assert.deepEqual(keptIn(harness), [`${BRANCH} not deleted: the lead's last passed report does not hold the work of every part`]);
  // The lead reports again, with that part's work in its worktree.
  await lead({ ...landedOnMain("shop", "api"), checking: { ...REPORTED.checking, at: REPORTED.checking.at + 1 } });
  await ends([false, false]);
});

test("a lead whose last report was refused keeps the branch", async (t) => {
  const { holds, partLanded, lead, landedOnMain } = await twoRepos(t);
  await partLanded("thr_new1");
  await partLanded("thr_new2");
  await lead({ ...landedOnMain("shop", "api"), checking: { ...REPORTED.checking, state: "refused" } });
  assert.deepEqual(holds(), [true, true]);
});

test("a branch that a closed swarm left behind goes at the plugin's next load", async (t) => {
  const split = [{ ...STORE, repo: "api" }, part("search")];
  const threads = { store: "thr_new1", search: "thr_new2" };
  const land = { ...LANDED, commits: ["shop", "api"].map((repo) => ({ repo, commit: "c0ffee", base: null })) };
  const { checkout, api } = await swarmOn(t, split, {}, {}, {
    stored: { [LEAD]: { ...REPORTED, land, swarm: { branch: BRANCH, split, threads } }, thr_new1: { land: LANDED }, thr_new2: { land: LANDED } },
    closed: [LEAD, "thr_new1", "thr_new2"],
    cut: true,
  });
  await until(async () => [checkout, api].map((repo) => git(repo, "branch", "--list", BRANCH)), (now) => now.every((held) => held === ""), "the branch to go from both repos");
});
