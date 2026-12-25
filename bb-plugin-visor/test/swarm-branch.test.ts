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
const pull = (repo: string, state: "open" | "merged") => ({ repo, url: `https://github.com/acme/${repo}/pull/1`, state });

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
  const { ends, partLanded, lead } = await twoRepos(t, PULLS);
  await partLanded("thr_new1");
  await partLanded("thr_new2");
  // The shop is the first project the plugin reads: a delete that took both repos would never leave it alone with the branch.
  await lead({ opened: [pull("api", "merged")] });
  await ends([true, false]);
});

test("a swarm closed before its landing keeps its branch", async (t) => {
  const { holds, archived, partLanded, lead } = await twoRepos(t);
  await partLanded("thr_new1");
  await partLanded("thr_new2");
  archived.add(LEAD);
  await lead({ built: { ...REPORT, status: "approved" } });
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
  const { holds, ends, partLanded, lead, landedOnMain } = await twoRepos(t);
  await partLanded("thr_new1");
  await partLanded("thr_new2", { at: REPORTED.checking.at + 1 });
  await lead(landedOnMain("shop", "api"));
  assert.deepEqual(holds(), [true, true]);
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
