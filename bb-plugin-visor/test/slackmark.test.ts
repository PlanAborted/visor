// A Slack post as the Messages page draws it (read/slackmark.ts): Slack's marks draw, and what Slack shows as it is stays.
import { test } from "node:test";
import assert from "node:assert/strict";
import { slackMarkdown, slackPlain } from "../read/slackmark.js";

test("Slack's marks become Markdown's", () => {
  assert.equal(slackMarkdown("*bold*, _leaning_, ~struck~ and `pending_id`"), "**bold**, *leaning*, ~~struck~~ and `pending_id`");
  assert.equal(slackMarkdown("*bold _and leaning_*"), "**bold *and leaning***");
});

test("what Slack shows as it is stays as it is", () => {
  assert.equal(slackMarkdown("snake_case_name, 2 * 3 * 4, #general, <b> and [x]"), "snake\\_case\\_name, 2 \\* 3 \\* 4, \\#general, \\<b\\> and \\[x\\]");
  assert.equal(slackMarkdown("see https://example.com/a_b_c?x=*1*"), "see https://example.com/a_b_c?x=*1*");
  assert.equal(slackMarkdown("Total\n---"), "Total  \n\\---");
});

test("lines, lists, quotes and code blocks keep their shape", () => {
  assert.equal(slackMarkdown("one\ntwo\n\nthree"), "one  \ntwo\n\nthree");
  assert.equal(slackMarkdown("Two things:\n• the *bay*\n• the slot\nThanks"), "Two things:\n\n- the **bay**\n- the slot\n\nThanks");
  assert.equal(slackMarkdown("1. first\n2. second"), "1. first\n2. second");
  assert.equal(slackMarkdown("> can it wait?\nYes"), "> can it wait?\n\nYes");
  assert.equal(slackMarkdown("Run this:\n```\nnpm run *check*\n```\nthen push"), "Run this:\n\n```\nnpm run *check*\n```\n\nthen push");
});

test("a row of one line holds the words with no mark", () => {
  assert.equal(slackPlain("*Hello*, is `pending` ok?\n• _yes_"), "Hello, is pending ok? • yes");
  assert.equal(slackPlain("snake_case_name"), "snake_case_name");
});
