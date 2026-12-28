// What the walks of the list found (ui-gallery/walk/home.mjs) and code alone can hold.
import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import ts from "typescript";

const APP = new URL("../app/", import.meta.url);
const THREAD_MENU = "ThreadActionsContextMenu";

test("bb's menu of a thread stands on an element: it hands its child the right-click, which a component drops", () => {
  const children: string[] = [];
  for (const file of globSync("**/*.tsx", { cwd: APP })) {
    const text = readFileSync(new URL(file, APP), "utf8");
    if (!text.includes(THREAD_MENU)) continue;
    const visit = (node: ts.Node): void => {
      if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === THREAD_MENU) {
        for (const child of node.children) if (!ts.isJsxText(child) || child.text.trim() !== "") children.push(ts.isJsxElement(child) ? child.openingElement.tagName.getText() : `${file}: ${child.getText().slice(0, 40)}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  }
  assert.ok(children.length > 0, "the list draws bb's menu");
  assert.deepEqual(children.filter((name) => !/^[a-z]/.test(name)), []);
});
