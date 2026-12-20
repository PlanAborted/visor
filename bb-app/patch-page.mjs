#!/usr/bin/env node
// patch-page - keep bb's header sharp in the iPhone's home-screen app, and its fields from zooming on a tap.
//
// iOS 26 and 27 blur the top band of a home-screen web app. They skip the blur only when the
// status bar style is "default" and an opaque fixed box spans the page's top edge; iOS then
// paints the status bar in that box's colour. bb's page asks for a see-through status bar and
// has no such box, so this patch changes the style and adds a strip that takes the colour of
// what lies under it. Tested on the user's iPhone on 2026-11-17, with bb 0.49.0. With that style
// iOS starts the page below the status bar, so the patch also sizes bb's page to the height iOS
// gives it: bb's own 100lvh is the whole screen, and the page ran past the bottom edge.
//
// The patch also gives every field 16 px text under a finger. The iPhone zooms in on a field with
// smaller text when it gets the cursor, and bb gives its fields 16 px only under 768 px wide, so
// the page zoomed on each tap with the iPhone held sideways. Pinch zoom stays: the viewport is bb's.
// The visor plugin's fields are left out: its design system sizes them (type.field), and its UI
// gallery checks that size, which this rule would otherwise hide.
//
// It patches the page bb serves (index.html, with its .br and .gz copies), and keeps bb's own
// page beside it as index.html.unpatched: each run patches from that copy, so a page that holds
// an older version of the patch takes the new one, and --restore puts bb's page back and leaves
// index.html.restored beside it, which stops every later run (the sync job's too) from patching
// again until that file is removed or a new install of bb clears the folder. iOS reads
// the status bar style when the app is added to the home screen, so an app added before the
// patch keeps its old style until it is added again.
//
//   node patch-page.mjs <bb's app/dist folder>             patch it, when not done already
//   node patch-page.mjs <bb's app/dist folder> --check     say whether it is patched, change nothing
//   node patch-page.mjs <bb's app/dist folder> --restore   put bb's own page back
//
// Exit 0: done, or nothing to do. Exit 1: bb's page no longer takes the patch (a bb update
// changed or moved it): read the new page and change this patch. Exit 2: wrong arguments.
// Exit 3, with --check only: the page takes the patch and lacks it.
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const MARK = "bb-top-edge-strip";

const STYLE_FROM = `content="black-translucent"`;
const STYLE_TO = `content="default"`;

const HEAD_ANCHOR = `    <title>bb</title>`;
const HEAD = `    <!-- Added by bb-setup's patch-page: iOS blurs the top band of a home-screen app unless
         an opaque fixed box spans the page's top edge, and paints the status bar its colour. -->
    <!-- And the iPhone zooms in on a field with text under 16 px when it gets the cursor; the
         visor plugin sizes its own fields. -->
    <style id="${MARK}-style">
      @media (pointer: coarse) {
        :is(input, textarea, select, [contenteditable]:not([contenteditable="false"])):not([data-bb-plugin="visor"] *) {
          font-size: 16px !important;
        }
      }
      #${MARK} { display: none; }
      @media (display-mode: standalone) {
        #${MARK} {
          display: block;
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          height: 14px;
          z-index: 2147483647;
          background: var(--canvas, #151515);
        }
      }
    </style>
`;

const BODY_ANCHOR = `    <div id="root"></div>`;
const BODY = `    <div id="${MARK}" aria-hidden="true"></div>
    <script>
      // The strip takes the colour of what lies under it, so the status bar does too. It never
      // hides to look under itself: hiding it lets iOS blur the top again.
      (function () {
        if (!matchMedia("(display-mode: standalone)").matches) return;
        // With the "default" style iOS starts the page below the status bar, but bb's 100lvh is
        // still the whole screen, so the page ran past the bottom edge by the status bar's height.
        // The page takes the height iOS gives it; bb's own keyboard handling still wins over this.
        var fit = document.createElement("style");
        document.head.appendChild(fit);
        function size() {
          var height = document.documentElement.clientHeight;
          fit.textContent = "html.bb-app-shell-root { --bb-shell-height: " + height + "px; }";
        }
        size();
        addEventListener("resize", size);
        var strip = document.getElementById("${MARK}");
        // A half-clear colour (a dialog's backdrop) is looked through: the strip must stay opaque.
        function opaque(bg) {
          if (!bg || bg === "transparent") return false;
          var alpha = bg.match(/,\\s*([\\d.]+)\\)$/) || bg.match(/\\/\\s*([\\d.]+%?)\\s*\\)$/);
          if (!alpha || /^rgb\\(/.test(bg)) return true;
          return alpha[1].slice(-1) === "%" ? parseFloat(alpha[1]) >= 100 : parseFloat(alpha[1]) >= 1;
        }
        function under() {
          var stack = document.elementsFromPoint(innerWidth / 2, 16);
          for (var i = 0; i < stack.length; i++) {
            if (stack[i] === strip) continue;
            var bg = getComputedStyle(stack[i]).backgroundColor;
            if (opaque(bg)) return bg;
          }
          return null;
        }
        setInterval(function () {
          var bg = under();
          if (bg && strip.style.backgroundColor !== bg) strip.style.backgroundColor = bg;
        }, 200);
      })();
    </script>
`;

const [dist, flag] = process.argv.slice(2);
if (!dist || (flag !== undefined && !["--check", "--restore"].includes(flag))) {
  console.error("Usage: node patch-page.mjs <bb's app/dist folder> [--check | --restore]");
  process.exit(2);
}

const page = join(dist, "index.html");
const kept = join(dist, "index.html.unpatched");
const fail = (why) => {
  console.error(`bb's page no longer takes the iPhone patch: ${why}`);
  process.exit(1);
};

// The compressed copies first and the plain page last, each by a rename: a run cut short
// leaves the plain page as it was, which the next run looks at again.
const serve = (html) => {
  const write = (name, data) => {
    writeFileSync(join(dist, `${name}.writing`), data);
    renameSync(join(dist, `${name}.writing`), join(dist, name));
  };
  write("index.html.br", brotliCompressSync(html, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }));
  write("index.html.gz", gzipSync(html, { level: 9 }));
  write("index.html", html);
};

if (!existsSync(page)) fail(`${page} is missing`);
const current = readFileSync(page, "utf8");

const restored = join(dist, "index.html.restored");
const marked = current.includes(`id="${MARK}"`);

if (flag === "--restore") {
  if (!existsSync(kept)) {
    if (marked) fail(`it holds a patch, and bb's own page is not kept beside it, so it cannot be restored`);
    writeFileSync(restored, "");
    console.log("bb's page is its own, and patching is off until index.html.restored is removed");
    process.exit(0);
  }
  // The mark first: a run cut short after it leaves patching off, never a page patched again.
  writeFileSync(restored, "");
  serve(readFileSync(kept, "utf8"));
  rmSync(kept);
  console.log("bb's own page is back, and patching is off until index.html.restored is removed");
  process.exit(0);
}

if (existsSync(restored) && !marked) {
  console.log("bb's page is its own: the iPhone patch is off while index.html.restored is there");
  process.exit(0);
}

// A page without the mark is bb's own, fresh from an install: it is the one to keep.
const patchedBefore = marked;
if (patchedBefore && !existsSync(kept)) fail(`it holds a patch, and bb's own page is not kept beside it`);
const original = patchedBefore ? readFileSync(kept, "utf8") : current;

const count = (needle) => original.split(needle).length - 1;
const changed = [
  [STYLE_FROM, "the see-through status bar style"],
  [HEAD_ANCHOR, "the page title"],
  [BODY_ANCHOR, "the root element"],
].filter(([needle]) => count(needle) !== 1);
if (changed.length > 0) fail(`${changed.map(([, what]) => what).join(", ")} changed`);

const patched = original
  .replace(STYLE_FROM, STYLE_TO)
  .replace(HEAD_ANCHOR, HEAD + HEAD_ANCHOR)
  .replace(BODY_ANCHOR, BODY + BODY_ANCHOR);

if (current === patched) {
  console.log("bb's page has the iPhone patch");
  process.exit(0);
}
if (flag === "--check") {
  console.log(patchedBefore ? "bb's page has an older iPhone patch" : "bb's page lacks the iPhone patch");
  process.exit(3);
}
if (!patchedBefore) writeFileSync(kept, original);
serve(patched);
console.log("bb's page now has the iPhone patch");
