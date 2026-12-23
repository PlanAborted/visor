// The Land view leads with what a landing on main does now, in every state it can be in: the wait for Claude to rest,
// its turn, each landing stage at work, Claude's fix after a block, a hold, a stop and a landing that landed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema } from "../model/index.js";
import { landNowOf, plainCause, stopDetail, stopOf, waysOut } from "../read/landing.js";

const built = { kind: "built", version: 1, status: "approved", body: { outcome: "The api lists prices.", visible: false } };
const onMain = (land: Record<string, unknown> | null, stages: string[]) =>
  taskSchema.parse({
    landing: "main",
    built,
    land: land && { tries: 1, detail: null, at: 1_000, ...land },
    landTrail: stages.map((stage, index) => ({ stage, at: 1_000 + index * 60_000 })),
  });
const kindAndTitle = (task: ReturnType<typeof onMain>) => {
  const now = landNowOf(task);
  return now && [now.kind, now.title];
};

test("while the landing waits for Claude to rest, Now says so from the wait's start", () => {
  const now = landNowOf(onMain(null, ["rest"]));
  assert.deepEqual(now, { kind: "wait", title: "Now: wait for Claude to rest", since: 1_000, command: null, lines: [], text: null });
});

test("a queued landing names the task ahead of it", () => {
  const task = onMain({ state: "landing", ahead: { threadId: "thr_other", title: "Export prices" } }, ["rest", "turn"]);
  assert.deepEqual(kindAndTitle(task), ["stage", "Now: wait for the repo's turn, behind Export prices"]);
  assert.equal(landNowOf(task)?.since, 61_000);
});

test("each landing stage at work leads with its name, its start and the last lines its command printed", () => {
  assert.deepEqual(kindAndTitle(onMain({ state: "landing" }, ["rest", "turn", "rebase"])), ["stage", "Now: rebase on main"]);
  const checking = landNowOf(onMain({ state: "landing", line: "suite two", lines: ["suite one", "suite two"] }, ["rest", "turn", "rebase", "check"]));
  assert.deepEqual(checking, { kind: "stage", title: "Now: run the whole check", since: 181_000, command: null, lines: ["suite one", "suite two"], text: null });
  assert.deepEqual(kindAndTitle(onMain({ state: "landing" }, ["rest", "turn", "rebase", "check", "fast-forward"])), ["stage", "Now: fast-forward main"]);
});

test("a blocked landing says Claude fixes it, with the try and why it stopped", () => {
  const now = landNowOf(onMain({ state: "blocked", tries: 2, detail: "the check failed" }, ["rest", "turn", "rebase", "check"]));
  assert.deepEqual(now, { kind: "fix", title: "Now: Claude fixes what stopped the landing (try 2 of 3)", since: null, command: null, lines: [], text: "the check failed" });
});

test("a held landing says it stopped on purpose, and why", () => {
  const now = landNowOf(onMain({ state: "blocked", detail: "held: the user paused it" }, ["rest", "turn"]));
  assert.deepEqual([now?.kind, now?.title, now?.text], ["held", "Now: stopped on purpose", "the user paused it. It lands again once the hold ends."]);
});

test("a stopped landing says after how many tries, and why", () => {
  const now = landNowOf(onMain({ state: "stopped", tries: 3, detail: "rebase conflict in PRICES.md" }, ["rest", "turn", "rebase"]));
  assert.deepEqual([now?.kind, now?.title, now?.text], ["stopped", "Now: it stopped after 3 tries", "rebase conflict in PRICES.md"]);
});

test("a landed landing names the commits main holds", () => {
  const now = landNowOf(onMain({ state: "landed", commits: [{ repo: "shop", commit: "4f2a9c1aaaa" }] }, ["rest", "turn", "rebase", "check", "fast-forward"]));
  assert.deepEqual([now?.kind, now?.title, now?.text], ["landed", "Now: landed on main", "Landed on main: shop 4f2a9c1"]);
});

test("a task reopened after its report, or after it landed, has no landing to show", () => {
  assert.equal(landNowOf({ ...onMain(null, ["rest"]), reopened: { at: 1, why: "more" } as never }), null);
  const landed = onMain({ state: "landed", commits: [{ repo: "shop", commit: "4f2a9c1aaaa" }] }, ["rest", "turn"]);
  assert.equal(landNowOf({ ...landed, reopened: { at: 1, why: "more" } as never }), null);
});

test("a stage a land command named keeps its own words, and one try reads as one", () => {
  assert.equal(landNowOf(onMain({ state: "landing", stages: ["turn", "land:CI"] }, ["rest", "turn", "land:CI"]))?.title, "Now: CI");
  assert.equal(landNowOf(onMain({ state: "stopped", tries: 1, detail: "main is dirty" }, ["rest", "turn", "rebase"]))?.title, "Now: it stopped after 1 try");
});

test("a stop the user sent to Claude names no try, as the count starts again", () => {
  assert.equal(landNowOf(onMain({ state: "blocked", tries: 0, detail: "the check failed" }, ["rest", "turn", "check"]))?.title, "Now: Claude fixes what stopped the landing");
});

test("a stop's detail reads back as its cause, what the command printed last and its log", () => {
  const stop = { cause: "shop: its check failed", printed: "one\ntwo", log: "/tmp/land.log" };
  assert.deepEqual(stopOf(stopDetail(stop)), stop);
  assert.deepEqual(stopOf("main is dirty"), { cause: "main is dirty", printed: "", log: null });
});

test("a stop in the work recommends Claude's fix, and one only the user can fix recommends another try, whatever its try", () => {
  const recommended = (land: Record<string, unknown>) => {
    const { ways, recommended: at } = waysOut(onMain({ state: "stopped", tries: 3, ...land }, []).land!);
    return [ways.map((way) => way.call), ways[at]!.label];
  };
  assert.deepEqual(recommended({ whose: "session" }), [["land_fix", "land_again"], "Let Claude fix it"]);
  assert.deepEqual(recommended({ whose: "user" }), [["land_fix", "land_again"], "Try again as it is"]);
});

test("a stop's cause drops its repo's name on a task of one repo, and keeps it on several", () => {
  assert.equal(plainCause("shop: its check failed.", ["shop"]), "its check failed");
  assert.equal(plainCause("shop: its check failed.", ["shop", "kit"]), "shop: its check failed");
  assert.equal(plainCause("the host did not answer", ["shop"]), "the host did not answer");
});
