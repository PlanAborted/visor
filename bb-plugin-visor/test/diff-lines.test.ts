// The names the notes on a change's lines rest on, read from the installed bb: its diff viewer promises none of them to a plugin.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { VIEWER } from "../app/ui/lines.js";
import { BB_APPS } from "./support/bb-app.js";

test("each bb on this laptop draws its diff lines under the names the notes find them by", () => {
  const apps = BB_APPS.filter((app) => existsSync(join(app, "app", "dist", "assets")));
  assert.ok(apps.length > 0, `no bb on this laptop: none of ${BB_APPS.join(", ")}`);
  for (const app of apps) {
    const assets = join(app, "app", "dist", "assets");
    const scripts = readdirSync(assets).filter((name) => name.endsWith(".js")).map((name) => readFileSync(join(assets, name), "utf8"));
    const viewer = scripts.filter((text) => text.includes(VIEWER.host) && /attachShadow\(\{\s*mode:\s*["'`]open["'`]/.test(text));
    assert.ok(viewer.length > 0, `${app}: no script draws ${VIEWER.host} in an open shadow root`);
    for (const name of [VIEWER.line, VIEWER.number, VIEWER.type, VIEWER.removed]) {
      assert.ok(viewer.some((text) => new RegExp(`["'\`]${name}["'\`]`).test(text)), `${app}: its diff viewer no longer names ${name}`);
    }
  }
});
