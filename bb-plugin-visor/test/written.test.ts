// What a written text becomes for bb's Markdown (app/ui/written.ts): its markup stays, and what only looks like markup
// is escaped.
import { test } from "node:test";
import assert from "node:assert/strict";
import { asWritten } from "../app/ui/written.js";

test("a text's own markup reaches the renderer as written", () => {
  const text = [
    "## Scope",
    "",
    "- one",
    "  1. two",
    "* three with **bold**, *leaning* and ~~struck~~",
    "",
    "Read [the notes](https://example.com/a_b?x=1&amp=2) or https://example.com/~sam/__init__ and <https://example.com/x>.",
    "",
    "> quoted, 2 > 1, a & b, snake_case_name",
  ].join("\n");
  assert.equal(asWritten(text), text);
});

test("a tag, a comment, an entity and a placeholder show as text", () => {
  assert.equal(asWritten("Pass <value> to <script>go()</script>"), "Pass \\<value> to \\<script>go()\\</script>");
  assert.equal(asWritten("<!-- gone --> and &lt;b&gt; and &#39;"), "\\<!-- gone --> and \\&lt;b\\&gt; and \\&#39;");
});

test("a path keeps its characters", () => {
  assert.equal(asWritten("(~/a) and (~/b)"), "(\\~/a) and (\\~/b)");
  assert.equal(asWritten("src/**/*.ts and lib/**/*.ts"), "src/\\*\\*/\\*.ts and lib/\\*\\*/\\*.ts");
  assert.equal(asWritten("pkg/__init__.py"), "pkg/\\_\\_init\\_\\_.py");
});

test("code stays as it is, in a span, in a span over two lines and in a fence, a list's fence too", () => {
  for (const code of ["`<value> ~/a`", "``a ` <b>``", "`<a>\n<b>`", "```ts\nconst a = <T,>(x: T) => x;\n```", "- item\n  ```\n  <b>\n  ```", "~~~\n<b>\n```\n<i>\n~~~", "````\n```\n<b>\n````"]) {
    assert.equal(asWritten(code), code, code);
  }
});

test("a tag after code, after an open tick or after an escaped tick is escaped still", () => {
  assert.equal(asWritten("```\n<a>\n```\n<b>"), "```\n<a>\n```\n\\<b>");
  assert.equal(asWritten("a ` tick\n\n<b> ` more"), "a ` tick\n\n\\<b> ` more");
  assert.equal(asWritten("\\`<b>`"), "\\`\\<b>`");
  // What its writer escaped already is not escaped twice.
  assert.equal(asWritten("\\<b> and \\\\<i>"), "\\<b> and \\\\\\<i>");
});
