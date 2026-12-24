// What the one fold over a sheet's parts says it holds (app/ui/behind.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { behindSaid } from "../app/ui/behind.js";

test("the fold names two parts and counts the rest, and names all of three", () => {
  assert.equal(behindSaid(["The diff", "Try it yourself"]), "2 parts: the diff and try it yourself");
  assert.equal(behindSaid(["The diff", "Try it yourself", "Small choices"]), "3 parts: the diff, try it yourself and small choices");
  assert.equal(behindSaid(["The diff", "Try it yourself", "Small choices", "Every check that ran"]), "4 parts: the diff, try it yourself and 2 more");
});
