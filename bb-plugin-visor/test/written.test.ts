// What a written text becomes for bb's Markdown (app/ui/written.ts): its markup stays, and what only looks like markup
// is escaped.
import { test } from "node:test";
import assert from "node:assert/strict";
import { asWritten } from "../app/ui/written.js";

test("a text's own markup reaches the renderer as written", () => {
  const text =
    "**bold**, *leaning* and ~~struck~~ (~/a), [the notes](https://example.com/a_b?x=1&amp=2), https://example.com/~sam/__init__, <https://example.com/x>, 2 > 1, a & b, snake_case_name";
  assert.equal(asWritten(text), text);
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

test("code stays as it is", () => {
  for (const code of ["`<value> ~/a`", "``a ` <b>``"]) assert.equal(asWritten(code), code, code);
});

test("a tag after code, after an open tick or after an escaped tick is escaped still", () => {
  assert.equal(asWritten("`<a>` <b>"), "`<a>` \\<b>");
  assert.equal(asWritten("a ` tick <b>"), "a ` tick \\<b>");
  assert.equal(asWritten("\\`<b>`"), "\\`\\<b>`");
  // What its writer escaped already is not escaped twice.
  assert.equal(asWritten("\\<b> and \\\\<i>"), "\\<b> and \\\\\\<i>");
});
