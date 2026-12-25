// A session's Markdown as plain words (read/spoken.ts): each shape of it, and honest text that only looks like it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_WORDS_SAID, plainWords, spokenOf } from "../read/spoken.js";

test("each mark goes and its words stay", () => {
  for (const [written, plain] of [
    ["**Bold**, *leaning*, _leaning_, ***both***, __two words__ and ~~struck~~", "Bold, leaning, leaning, both, two words and struck"],
    ["**bold with *leaning* inside** and *leaning with **bold***", "bold with leaning inside and leaning with bold"],
    ["**bold *at its end***, _with snake_case in it_", "bold at its end, with snake_case in it"],
    ["Run `npm test`, ``a ` tick`` and **`bold code`**", "Run npm test, a ` tick and bold code"],
    ["Read [the **notes**](https://a.test/x_(y) \"Notes\") and ![a chart](chart.png)", "Read the notes and a chart"],
    ["[![CI](https://a.test/b.svg)](https://a.test/ci) passed", "CI passed"],
    ["See <https://a.test/a_b_c> and https://a.test/__x__", "See https://a.test/a_b_c and https://a.test/__x__"],
    ["It waits on @thread:thr_abc123#msg=42 now", "It waits on another task now"],
    ["Started ::task[Its {name}]{id=\"1\" title=\"a {b}\"} it. <b>Now <i>or</i></b><br>next <!-- hid -->", "Started it. Now or next"],
    ["**.env** is read, **/healthz** answers and **./bin/check** passes", ".env is read, /healthz answers and ./bin/check passes"],
    ["read-**only**, step 2/**3**, **yes**/**no**, **A**-**B** and _**both**_", "read-only, step 2/3, yes/no, A-B and both"],
    ["The **src/**/*.ts** files pass", "The src/**/*.ts files pass"],
    ["See [the notes][1] and [more][], as it says[^1].", "See the notes and more, as it says."],
    ["Not \\*leaning\\* here", "Not *leaning* here"],
  ] as const) assert.equal(plainWords(written), plain);
});

test("honest text keeps its characters", () => {
  for (const text of [
    "src/** and lib/**, then src/**/*.ts",
    "**/.claude/.cc-writes/ and **/dist, **/*.ts,**/*.js",
    "*.ts,(*.md), feature-*.ts, test*.ts, a*b and c*d",
    "visor_*, chief_* and {a,b}*.ts",
    "pkg/__init__.py, __dirname and snake_case_name",
    "2 * 3 * 4, 2 > 1, a & b, ~/a and ~5",
    "Pass <value> to Map<string>, items[0] (the first) and rows[0][1]",
    "Wrap the button in a <span> and drop its <div>. Expected <p> but got <div>",
    "The regex [^a-z] and [^0-9], set [a-z][0-9], matrix [i][j]",
    "x**2 + y**2, n**k, then m**k, f(**kwargs) and g(**opts)",
    "**/healthz/** and **/dist/**, or lib/**.ts",
    "at 16:02, std::vector and _private and _other",
  ]) assert.equal(plainWords(text), text);
  assert.equal(plainWords("`**kept** _as_ [is](x)`"), "**kept** _as_ [is](x)");
});

const LISTED = "The receipts were compared, and four faults stay:\n- **A missing bay** on a ticket printed before noon.\n- **The tip line**, with its total under the tax.\n\nA fifth fault shows on old paper alone.";

test("a lead-in to a list is a sentence of its own, and the rest is a press away", () => {
  assert.deepEqual(spokenOf(LISTED), { text: "The receipts were compared, and four faults stay.", whole: false });
  assert.equal(spokenOf("Trois tickets restent :\n1. Une note").text, "Trois tickets restent.");
});

test("the line is the first block that holds words", () => {
  for (const [message, line] of [
    ["## Result\n\nIt **works**.", "It works."],
    ["Result\n======\nIt works.", "It works."],
    ["# Only a heading #", "Only a heading"],
    ["- [x] **Done** first\n- then", "Done first"],
    ["2) Second\n3) Third", "Second"],
    ["**Summary**\n\nThree things changed.", "Three things changed."],
    ["**Four faults stay:**\n- **A note**\n- Two", "Four faults stay."],
    ["**What I found**:\n\n1. One", "What I found."],
    ["[ ] todo", "todo"],
    ["**All tests pass.**\n\nThe rest follows.", "All tests pass."],
    ["> [!NOTE]\n> Read it.", "Read it."],
    ["- - a nested one", "a nested one"],
    ["::task[Label]{id=\"1\"}\nGo.", "Go."],
    ["<details><summary>More</summary>\n\nIt holds it.\n</details>", "It holds it."],
    ["> A quote\n> goes on", "A quote goes on"],
    ["```ts\nconst a = 1;\n\n# no\n```\nThat is the code.", "That is the code."],
    ["- ~~~\n  x\n  ~~~\nAfter it.", "After it."],
    ["| a | b |\n|---|:-:|\n| **1** | 2 |\n\nThe table says it.", "The table says it."],
    ["a | b\n--- | ---\n1 | 2\nAfter it.", "After it."],
    ["::task{id=\"thr_1\"}\n\n***\n\nIt started.", "It started."],
    ["<!-- a\nnote -->\nIt reads.", "It reads."],
    ["One line\ngoes on  \nhere.\n\nNext.", "One line goes on here."],
  ] as const) assert.equal(spokenOf(message).text, line, message);
  for (const none of ["```\ncode\n```", "```\nnever closed", "::task{id=\"1\"}", "---", "| a |\n|---|\n| 1 |"]) assert.deepEqual(spokenOf(none), { text: NO_WORDS_SAID, whole: false }, none);
});

test("a long message keeps its whole sentences that fit, and a long sentence ends after a word", () => {
  const sentence = `${"word ".repeat(14)}end.`.replace("w", "W");
  assert.equal(spokenOf(Array(9).fill(sentence).join(" ")).text, `${sentence} ${sentence}`);
  const long = spokenOf(`${"word, ".repeat(500)}end.`);
  assert.match(long.text, /^(word, )+word…$/);
  assert.ok(long.text.length <= 160 && long.text.length > 140, String(long.text.length));
  assert.equal(spokenOf("x".repeat(5000)).text, `${"x".repeat(159)}…`);
  assert.equal(spokenOf("It uses e.g. this file. Then v2.1 ships.").text, "It uses e.g. this file. Then v2.1 ships.");
});

test("a message its line holds whole has nothing more to open", () => {
  assert.equal(spokenOf("It **works**. I go on.").whole, true);
  for (const more of ["It works.\n\nI go on.", "It works.\n```\ncode\n```", "# Result\nIt works.", "The screen: ![shot](/a.png)", "It is [here](https://a.test/r).", `It works. ${"I go on ".repeat(30)}.`]) assert.equal(spokenOf(more).whole, false, more);
});

test("a message made to be slow is read at once", () => {
  const long = 20_000;
  const from = performance.now();
  for (const text of [`[a](${"<x>".repeat(long)} b`, `[a](${"(b)".repeat(long)} c d`, "[".repeat(long), "<b>".repeat(long) + "</b>".repeat(long), "**a ".repeat(long / 4), "_a".repeat(long)]) spokenOf(text);
  assert.ok(performance.now() - from < 2000, `${performance.now() - from} ms`);
});
