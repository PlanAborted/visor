// The visual page a session shows in its reply: built from a spec into the thread storage, refused when the spec or
// the folder is wrong. Files on a temp folder, no bb.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// @ts-expect-error: a plain node script with no types, run by sessions with node alone.
import { buildPage } from "../visual/page.mjs";

function setup() {
  const root = mkdtempSync(join(tmpdir(), "visual-"));
  const storage = join(root, "storage");
  mkdirSync(storage);
  for (const name of ["a.png", "b.png", "c.png", "d.png"]) writeFileSync(join(root, name), name);
  return { root, storage, at: (name: string) => join(root, name) };
}

const spec = (at: (name: string) => string) => ({
  columns: ["Before", "After"],
  cases: [
    { chip: "Phone", note: "The list </script> $& on a phone.", shots: [at("a.png"), at("b.png")] },
    { chip: "Laptop", shots: [at("c.png"), at("d.png")] },
  ],
  start: 1,
});

test("a spec becomes a page in the thread storage, its pictures inside it, and the directive names it", () => {
  const { storage, at } = setup();
  const out = join(storage, "visual", "list");
  const directive = buildPage(spec(at), out, storage);
  assert.equal(directive, '::inline-vis{source="thread-storage" file="visual/list/index.html"}');
  const page = readFileSync(join(out, "index.html"), "utf8");
  const data = JSON.parse(/<script type="application\/json" id="data">(.*)<\/script>/.exec(page)?.[1] ?? "null");
  assert.deepEqual(data.columns, ["Before", "After"]);
  assert.deepEqual(data.cases[1], { chip: "Laptop", shots: ["c.png", "d.png"].map((name) => `data:image/png;base64,${Buffer.from(name).toString("base64")}`) });
  assert.equal(data.cases[0].note, "The list </script> $& on a phone.");
  assert.equal(page.split("</script>").length - 1, 2, "a </script> in the data would end its block early");
  assert.equal(data.start, 1);
  assert.doesNotMatch(page, /\/\*DATA\*\//);
});

test("pictures too large for a page bb draws stand beside it", () => {
  const { storage, at } = setup();
  const out = join(storage, "visual");
  writeFileSync(at("c.png"), Buffer.alloc(4_000_000));
  buildPage(spec(at), out, storage);
  assert.equal(readFileSync(join(out, "shots", "2-2.png"), "utf8"), "d.png");
  assert.match(readFileSync(join(out, "index.html"), "utf8"), /"shots":\["shots\/2-1\.png","shots\/2-2\.png"\]/);
});

test("a missing picture, a wrong count of pictures and no case are refused, and nothing is written", () => {
  const { storage, at } = setup();
  const out = join(storage, "visual");
  const good = spec(at);
  assert.throws(() => buildPage({ ...good, cases: [{ chip: "Phone", shots: [at("a.png"), at("gone.png")] }] }, out, storage), /no picture at .*gone\.png/);
  assert.throws(() => buildPage({ ...good, cases: [{ chip: "Phone", shots: [at("a.png")] }] }, out, storage), /1 picture\(s\) for 2 column\(s\)/);
  assert.throws(() => buildPage({ ...good, cases: [] }, out, storage), /at least one case/);
  assert.throws(() => buildPage({ ...good, columns: ["A", "B", "C", "D"] }, out, storage), /1 to 3 column labels/);
  assert.throws(() => buildPage({ ...good, columns: ["Before", " "] }, out, storage), /give each column a label/);
  assert.throws(() => buildPage({ ...good, cases: [{ chip: "", shots: [at("a.png"), at("b.png")] }] }, out, storage), /case 1 has no chip label/);
  assert.throws(() => buildPage({ ...good, cases: [{ chip: "Phone", shots: ["a.png", at("b.png")] }] }, out, storage), /no picture at a\.png/);
  assert.throws(() => buildPage({ ...good, cases: [{ chip: "Phone", shots: [storage, at("b.png")] }] }, out, storage), /no picture at /);
  assert.throws(() => buildPage({ ...good, start: 2 }, out, storage), /start must be a case index below 2/);
  assert.equal(existsSync(out), false);
});

test("a folder outside the thread storage, or no thread storage, is refused", () => {
  const { root, storage, at } = setup();
  assert.throws(() => buildPage(spec(at), join(root, "elsewhere"), storage), /not inside the thread storage/);
  assert.throws(() => buildPage(spec(at), join(storage, "..", "elsewhere"), storage), /not inside the thread storage/);
  assert.throws(() => buildPage(spec(at), storage, storage), /not inside the thread storage/);
  assert.throws(() => buildPage(spec(at), join(storage, "visual"), undefined), /BB_THREAD_STORAGE is not set/);
  assert.equal(existsSync(join(root, "elsewhere")), false);
});

