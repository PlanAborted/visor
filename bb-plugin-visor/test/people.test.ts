// Which colleague on the people list wrote a review comment: the one whose GitHub login it is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { slackColleagueSchema } from "../model/index.js";
import { colleagueOf, reviewerLabel } from "../read/people.js";

const MARIE = { id: "U0MARIE", name: "Marie", role: "PO", github: "MarieDev" };
const SAM = { id: "U0SAM", name: "Sam", role: "back-end dev" };

test("a reviewer is the colleague whose GitHub login they have, in any case", () => {
  assert.equal(colleagueOf([SAM, MARIE], "mariedev"), MARIE);
  assert.equal(colleagueOf([SAM, MARIE], "MARIEDEV"), MARIE);
});

test("a reviewer whose login no colleague has is no one on the list, a colleague with no login included", () => {
  assert.equal(colleagueOf([SAM, MARIE], "sam"), null);
  assert.equal(colleagueOf([SAM], "Sam"), null);
  assert.equal(colleagueOf([], "mariedev"), null);
});

test("a colleague's GitHub login is optional, and one GitHub could not give is refused", () => {
  assert.equal(slackColleagueSchema.safeParse(SAM).success, true);
  assert.equal(slackColleagueSchema.parse({ ...SAM, github: " sam-dev " }).github, "sam-dev");
  for (const github of ["", "-sam", "sam dev", "@sam", "a".repeat(40)]) {
    assert.equal(slackColleagueSchema.safeParse({ ...SAM, github }).success, false, github);
  }
});

test("a reply card names a listed reviewer from the list, an unlisted one by GitHub name and login, and a nameless one by login", () => {
  const avatar = "https://avatars.githubusercontent.com/u/1?s=64&v=4";
  const people = [SAM, MARIE];
  assert.deepEqual(reviewerLabel(people, { login: "mariedev", name: "Marie Tremblay", avatar }), { name: "Marie", role: "PO", login: null });
  assert.deepEqual(reviewerLabel(people, { login: "julia-torres", name: "Julia Torres", avatar }), { name: "Julia Torres", role: null, login: "julia-torres" });
  assert.deepEqual(reviewerLabel(people, { login: "copilot", name: null, avatar }), { name: "copilot", role: null, login: null });
});
