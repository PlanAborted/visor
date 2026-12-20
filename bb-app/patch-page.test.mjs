// node --test bb-app/patch-page.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { brotliDecompressSync, gunzipSync } from "node:zlib";

const SCRIPT = fileURLToPath(new URL("./patch-page.mjs", import.meta.url));

// The parts of bb's page the patch reads, the same from 0.49.0 to 0.51.0.
const PAGE = `<!doctype html>
<html>
  <head>
    <meta
      name="apple-mobile-web-app-status-bar-style"
      content="black-translucent"
    />
    <title>bb</title>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
`;

function dist(html = PAGE) {
  const dir = mkdtempSync(join(tmpdir(), "patch-page-"));
  if (html !== null) writeFileSync(join(dir, "index.html"), html);
  return dir;
}

function run(dir, ...flags) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, dir, ...flags], { encoding: "utf8" });
  return { status, said: (stdout + stderr).trim() };
}

const read = (dir, name = "index.html") => readFileSync(join(dir, name), "utf8");

test("patches bb's page, its compressed copies, and keeps bb's own page", () => {
  const dir = dist();
  assert.deepEqual(run(dir), { status: 0, said: "bb's page now has the iPhone patch" });
  const html = read(dir);
  assert.match(html, /content="default"/);
  assert.match(html, /<div id="bb-top-edge-strip" aria-hidden="true"><\/div>/);
  assert.equal(brotliDecompressSync(readFileSync(join(dir, "index.html.br"))).toString(), html);
  assert.equal(gunzipSync(readFileSync(join(dir, "index.html.gz"))).toString(), html);
  assert.equal(read(dir, "index.html.unpatched"), PAGE);
  rmSync(dir, { recursive: true });
});

test("a second run changes nothing", () => {
  const dir = dist();
  run(dir);
  const first = read(dir);
  assert.deepEqual(run(dir), { status: 0, said: "bb's page has the iPhone patch" });
  assert.equal(read(dir), first);
  rmSync(dir, { recursive: true });
});

test("--check says what it finds and writes nothing", () => {
  const dir = dist();
  assert.deepEqual(run(dir, "--check"), { status: 3, said: "bb's page lacks the iPhone patch" });
  assert.equal(read(dir), PAGE);
  run(dir);
  assert.deepEqual(run(dir, "--check"), { status: 0, said: "bb's page has the iPhone patch" });
  rmSync(dir, { recursive: true });
});

test("an older patch is replaced from bb's own page", () => {
  const dir = dist();
  writeFileSync(join(dir, "index.html"), PAGE.replace("<title>", '<div id="bb-top-edge-strip"></div><title>'));
  writeFileSync(join(dir, "index.html.unpatched"), PAGE);
  assert.deepEqual(run(dir, "--check"), { status: 3, said: "bb's page has an older iPhone patch" });
  assert.equal(run(dir).status, 0);
  assert.equal(read(dir).split('id="bb-top-edge-strip"').length - 1, 1);
  rmSync(dir, { recursive: true });
});

test("--restore puts bb's own page back, and later runs leave it", () => {
  const dir = dist();
  run(dir);
  assert.deepEqual(run(dir, "--restore"), {
    status: 0,
    said: "bb's own page is back, and patching is off until index.html.restored is removed",
  });
  assert.equal(read(dir), PAGE);
  assert.equal(gunzipSync(readFileSync(join(dir, "index.html.gz"))).toString(), PAGE);
  assert.equal(existsSync(join(dir, "index.html.unpatched")), false);
  const off = { status: 0, said: "bb's page is its own: the iPhone patch is off while index.html.restored is there" };
  assert.deepEqual(run(dir), off);
  assert.deepEqual(run(dir, "--check"), off);
  assert.equal(read(dir), PAGE);
  rmSync(join(dir, "index.html.restored"));
  assert.equal(run(dir).status, 0);
  assert.match(read(dir), /id="bb-top-edge-strip"/);
  rmSync(dir, { recursive: true });
});

test("--restore on a page never patched turns patching off and says so", () => {
  const dir = dist();
  assert.deepEqual(run(dir, "--restore"), {
    status: 0,
    said: "bb's page is its own, and patching is off until index.html.restored is removed",
  });
  assert.equal(existsSync(join(dir, "index.html.restored")), true);
  assert.equal(run(dir).status, 0);
  assert.equal(read(dir), PAGE);
  rmSync(dir, { recursive: true });
});

test("--restore fails when bb's own page is not kept beside a patched page", () => {
  const dir = dist();
  run(dir);
  rmSync(join(dir, "index.html.unpatched"));
  const patched = read(dir);
  assert.deepEqual(run(dir, "--restore"), {
    status: 1,
    said: "bb's page no longer takes the iPhone patch: it holds a patch, and bb's own page is not kept beside it, so it cannot be restored",
  });
  assert.equal(read(dir), patched);
  assert.equal(existsSync(join(dir, "index.html.restored")), false);
  rmSync(dir, { recursive: true });
});

test("fails with its sentence when bb's page changed, moved or lost its kept copy", () => {
  const changed = dist(PAGE.replace("<title>bb</title>", "<title>bb next</title>"));
  assert.deepEqual(run(changed), { status: 1, said: "bb's page no longer takes the iPhone patch: the page title changed" });
  const moved = dist(null);
  const { status, said } = run(moved);
  assert.equal(status, 1);
  assert.match(said, /^bb's page no longer takes the iPhone patch: .*index\.html is missing$/);
  const lost = dist();
  run(lost);
  rmSync(join(lost, "index.html.unpatched"));
  const patched = read(lost);
  assert.deepEqual(run(lost), {
    status: 1,
    said: "bb's page no longer takes the iPhone patch: it holds a patch, and bb's own page is not kept beside it",
  });
  assert.equal(read(lost), patched);
  assert.equal(existsSync(join(lost, "index.html.unpatched")), false);
  for (const dir of [changed, moved, lost]) rmSync(dir, { recursive: true });
});

test("the strip takes only an opaque colour", () => {
  const dir = dist();
  run(dir);
  const source = read(dir).match(/function opaque\(bg\) \{[\s\S]*?\n {8}\}/)[0];
  const opaque = new Function(`${source}; return opaque;`)();
  for (const bg of ["rgb(27, 27, 27)", "rgba(0, 0, 0, 1)", "oklch(0.195 0 0)", "oklch(0.2 0 0 / 100%)"]) {
    assert.equal(opaque(bg), true, bg);
  }
  for (const bg of ["transparent", "", "rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0.4)", "oklch(0 0 0 / 0.8)", "color(srgb 0 0 0 / 40%)"]) {
    assert.equal(opaque(bg), false, bg);
  }
  rmSync(dir, { recursive: true });
});

test("in the home-screen app the page takes the height iOS gives it, not the whole screen", () => {
  const dir = dist();
  run(dir);
  const script = read(dir).match(/<div id="bb-top-edge-strip"[^]*?<script>([^]*?)<\/script>/)[1];
  // iOS starts the page below the status bar: 874 high on the screen, 812 left for the page.
  const root = { clientHeight: 812 };
  const added = [];
  let resize;
  const page = {
    matchMedia: () => ({ matches: true }),
    document: {
      documentElement: root,
      head: { appendChild: (el) => added.push(el) },
      createElement: () => ({ textContent: "" }),
      getElementById: () => ({ style: {} }),
    },
    addEventListener: (name, fn) => name === "resize" && (resize = fn),
    setInterval: () => {},
  };
  new Function(...Object.keys(page), script)(...Object.values(page));
  assert.equal(added.length, 1);
  assert.equal(added[0].textContent, "html.bb-app-shell-root { --bb-shell-height: 812px; }");
  root.clientHeight = 500;
  resize();
  assert.equal(added[0].textContent, "html.bb-app-shell-root { --bb-shell-height: 500px; }");
  rmSync(dir, { recursive: true });
});

test("under a finger every field takes 16 px text, so the iPhone does not zoom in on a tap", () => {
  const dir = dist();
  run(dir);
  const rule = read(dir).match(/@media \(pointer: coarse\) \{\s*:is\(([^{}]+)\):not\(\[data-bb-plugin="visor"\] \*\) \{([^}]+)\}/);
  assert.ok(rule, "the patched page holds no coarse-pointer rule that leaves the visor plugin's fields to it");
  const fields = rule[1].split(", ").map((s) => s.trim());
  for (const field of ["input", "textarea", "select", `[contenteditable]:not([contenteditable="false"])`]) assert.ok(fields.includes(field), field);
  assert.match(rule[2], /font-size: 16px !important/);
  rmSync(dir, { recursive: true });
});
