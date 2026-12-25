// A task's change in chapters: which files stand together on its page, what stands apart, and the report that must name them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chaptersRefusal, groupsOf, partChapters, type Changed } from "../read/chapters.js";
import { splitPartSchema } from "../model/index.js";

const file = (path: string, lines = 20, repo = "web"): Changed => ({ repo, path, patch: `--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n${"+line\n".repeat(lines)}` });
const chapter = (title: string, ...files: string[]) => ({ title, why: "It does one thing.", files });
const drawn = (groups: ReturnType<typeof groupsOf>) => groups.map((group) => [group.title, group.aside, group.files.map((each) => each.path)]);

test("a chapter holds its files, the largest first, and tests, small edits and unnamed files stand after it", () => {
  const files = [file("src/a.ts", 10), file("src/b.ts", 90), file("src/tiny.ts", 6), file("src/edge.ts", 7), file("test/b.test.ts", 200), file("docs/c.md", 30)];
  assert.deepEqual(drawn(groupsOf(files, [chapter("The core", "src"), chapter("Gone", "lib")], [])), [
    ["The core", false, ["src/b.ts", "src/a.ts", "src/edge.ts"]],
    ["The rest", false, ["docs/c.md"]],
    ["Tests", true, ["test/b.test.ts"]],
    ["Small edits", true, ["src/tiny.ts"]],
  ]);
});

test("a short file the change adds is no small edit", () => {
  const added = file("src/new.ts", 2);
  assert.deepEqual(drawn(groupsOf([{ ...added, patch: added.patch.replace("a/src/new.ts", "/dev/null") }], [], [])), [["src", false, ["src/new.ts"]]]);
});

test("a chapter of tests and small edits alone keeps its files", () => {
  const files = [file("src/a.ts"), file("test/a.test.ts"), file("src/tiny.ts", 1)];
  assert.deepEqual(drawn(groupsOf(files, [chapter("The proof", "test", "src/tiny.ts"), chapter("The core", "src")], [])), [
    ["The proof", false, ["test/a.test.ts", "src/tiny.ts"]],
    ["The core", false, ["src/a.ts"]],
  ]);
});

test("a file named beside its folder is in the chapter that names the file", () => {
  const groups = groupsOf([file("src/a.ts"), file("src/b.ts")], [chapter("Folder", "src/"), chapter("File", "src/b.ts")], []);
  assert.deepEqual(drawn(groups), [["Folder", false, ["src/a.ts"]], ["File", false, ["src/b.ts"]]]);
});

test("a swarm's parts are chapters, each in the repo its split names", () => {
  const split = [{ name: "The page", builds: "Draws it.", owns: ["src"] }, { name: "The API", builds: "Serves it.", repo: "api", owns: ["src"] }].map((part) => splitPartSchema.parse(part));
  const chapters = partChapters(split);
  assert.deepEqual(drawn(groupsOf([file("src/a.ts")], chapters, ["api"])), [["The page", false, ["src/a.ts"]]]);
  assert.deepEqual(drawn(groupsOf([file("src/a.ts", 20, "api")], chapters, ["api"])), [["The API", false, ["src/a.ts"]]]);
});

test("a change with no chapter stands by its folders, a large one split and the most changed first", () => {
  const many = (folder: string, files: number, lines: number) => Array.from({ length: files }, (_, at) => file(`app/${folder}/f${at}.ts`, lines));
  const groups = groupsOf([...many("ui", 10, 8), ...many("read", 9, 50), file("app/one/lone.ts"), file("app/main.ts")], [], []);
  assert.deepEqual(groups.map((group) => [group.title, group.files.length]), [["app/read", 9], ["app/ui", 10], ["app", 2]]);
});

test("a large change is refused without chapters, whatever its tests and small edits, and a small one is not", () => {
  const main = Array.from({ length: 5 }, (_, at) => file(`src/${at}.ts`));
  const beside = [file("test/a.test.ts"), file("src/tiny.ts", 2)];
  assert.equal(chaptersRefusal([], [...main, ...beside], []), null);
  assert.match(chaptersRefusal([], [...main, file("src/six.ts")], [])!, /6 files beside its tests/);
});

test("chapters are refused for a name the change does not touch and for one named twice", () => {
  const files = [file("src/a.ts"), file("src/b.ts", 20, "api")];
  assert.equal(chaptersRefusal([chapter("One", "src/a.ts"), chapter("Two", "api/src")], files, ["api"]), null);
  assert.match(chaptersRefusal([chapter("One", "src/b.ts")], files, ["api"])!, /does not touch: src\/b\.ts/);
  assert.match(chaptersRefusal([chapter("One", "src/a.ts"), chapter("Two", "src/a.ts")], files, ["api"])!, /twice: src\/a\.ts/);
});
