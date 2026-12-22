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
    "* three with **bold**, *leaning* and ~~struck~~ (~/a)",
    "",
    "Read [the notes](https://example.com/a_b?x=1&amp=2) or https://example.com/~sam/__init__ and <https://example.com/x>.",
    "",
    "> quoted, 2 > 1, a & b, snake_case_name",
  ].join("\n");
  // Only the line ends of the list change, which a list reads as before.
  assert.equal(asWritten(text).replaceAll("  \n", "\n"), text);
});

test("a tag, a comment, an entity and a placeholder show as text", () => {
  assert.equal(asWritten("Pass <value> to <script>go()</script>"), "Pass \\<value> to \\<script>go()\\</script>");
  assert.equal(asWritten("<!-- gone --> and &lt;b&gt; and &#39;"), "\\<!-- gone --> and \\&lt;b\\&gt; and \\&#39;");
});

test("a file's pattern and a dunder name keep their characters", () => {
  assert.equal(asWritten("src/**/*.ts and lib/**/*.ts"), "src/\\*\\*/\\*.ts and lib/\\*\\*/\\*.ts");
  assert.equal(asWritten("visor_*, chief_* and {a,b}*.ts"), "visor_\\*, chief_\\* and {a,b}\\*.ts");
  assert.equal(asWritten("*.ts,(*.md), feature-*.ts, test*.ts, a*b and c*d"), "\\*.ts,(\\*.md), feature-\\*.ts, test\\*.ts, a\\*b and c\\*d");
  assert.equal(asWritten("pkg/__init__.py"), "pkg/\\_\\_init\\_\\_.py");
});

test("a tag right after a web address shows as text, and the address stays whole", () => {
  assert.equal(asWritten("GET https://api.shop.test/users/<id>/orders"), "GET <https://api.shop.test/users/>\\<id>/orders");
  assert.equal(asWritten("www.shop.test/users/<id>"), "www\\.shop.test/users/\\<id>");
  assert.equal(asWritten("www.shop.test/__x__"), "www.shop.test/__x__");
});

test("a line ends where its writer ended it, and a paragraph where a blank line does", () => {
  assert.equal(asWritten("one\ntwo\n\nthree"), "one  \ntwo\n\nthree");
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
