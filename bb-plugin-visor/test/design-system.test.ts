// The lint rule that holds the panes to the design system (lint/design-system.mjs), run through the pinned oxlint
// on fixture files laid out as the plugin's app/: what it refuses in a migrated file, and what it leaves alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { PRESSES } from "../app/ui/tap.js";

const ROOT = process.cwd();
const RAW = `export const A = () => <button className="text-sm text-red-500 bg-[#fff] border-muted-foreground" style={{ color: "red" }}>x</button>;
export const B = () => <input />;
export const C = "oklch(70% 0.1 200)";
`;
const MORE = `import { Input } from "@/components/ui/input";
export const D = () => <textarea />;
export const E = () => <select />;
export const F = (n: number) => <div className={\`text-xs p-\${n}\`} style={{ fontSize: 12, borderRadius: 4 }} />;
export const G = () => <div className="rounded md:rounded-t-[3px]" />;
`;
const CLEAN = `import { cn } from "@/lib/utils";
export const A = () => <div className={cn("flex text-left border-b bg-transparent", "max-md:flex-col")}>x</div>;
`;

/** oxlint's exit status and the rule's findings, one "file:line:col: message" line each, for fixtures written under a temporary app/. */
function run(files: Record<string, string>): { status: number | null; found: string[] } {
  const dir = mkdtempSync(join(tmpdir(), "design-system-"));
  try {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    const oxlint = spawnSync(resolve(ROOT, "node_modules/.bin/oxlint"), ["-c", resolve(ROOT, ".oxlintrc.json"), "--format", "unix", dir], { encoding: "utf8" });
    const found = oxlint.stdout
      .split("\n")
      .filter((line) => line.includes("design-system("))
      .map((line) => line.slice(line.indexOf(dir) + dir.length + 1));
    return { status: oxlint.status, found };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const lint = (files: Record<string, string>) => run(files).found;

/** Whether every expected finding is reported in a file. */
function assertFound(found: string[], file: string, expected: readonly string[]) {
  for (const each of expected) assert.ok(found.some((line) => line.startsWith(`${file}:`) && line.includes(each)), `missing: ${each}\n${found.join("\n")}`);
}

test("a migrated pane may draw no raw control, colour, text size, style colour or vendored control", () => {
  const found = lint({ "app/TaskBar.tsx": RAW });
  for (const expected of [
    "A raw <button>",
    "A raw <input>",
    'A raw text size "text-sm"',
    'A raw colour class "text-red-500"',
    'A raw colour class "bg-[#fff]"',
    'A raw colour class "border-muted-foreground"',
    'A raw style "color"',
    'A raw colour value "oklch(70% 0.1 200)"',
  ]) {
    assert.ok(found.some((line) => line.startsWith("app/TaskBar.tsx:") && line.includes(expected)), `missing: ${expected}\n${found.join("\n")}`);
  }
});

test("a pane may draw no raw textarea, select or vendored input, and no text size, radius or font size of its own, in a template literal too", () => {
  assertFound(lint({ "app/TaskBar.tsx": MORE }), "app/TaskBar.tsx", [
    "An import of @/components/ui/input",
    "A raw <textarea>",
    "A raw <select>",
    'A raw text size "text-xs"',
    'A raw style "fontSize"',
    'A raw style "borderRadius"',
    'A raw radius "rounded"',
    'A raw radius "md:rounded-t-[3px]"',
  ]);
});

test("a style key written as a string is held too, and a style given as a string is left to the class checks", () => {
  assertFound(lint({ "app/TaskBar.tsx": `export const H = () => <div style={{ "fontSize": 12 }} />;\n` }), "app/TaskBar.tsx", ['A raw style "fontSize"']);
  assert.deepEqual(run({ "app/TaskBar.tsx": `export const S = () => <div style="display: flex" />;\n` }), { status: 0, found: [] });
});

test("a finding fails the lint, and a clean pane passes it", () => {
  // One raw button and nothing else: oxlint's own rules find nothing in it, so the status is this rule's.
  assert.equal(run({ "app/TaskBar.tsx": `export const A = () => <button>x</button>;\n` }).status, 1);
  assert.equal(run({ "app/TaskBar.tsx": CLEAN }).status, 0);
});

test("a pane writes no gap, padding or margin of its own: every size, side, negative, variant and arbitrary value is held", () => {
  const words = ["gap-2", "gap-0.5", "gap-x-5", "gap-y-1", "space-y-2", "p-4", "px-2.5", "py-px", "pl-6", "ms-2", "m-6", "-mx-4", "mt-[5px]", "max-md:-m-[14px]", "max-md:px-3"];
  assertFound(
    lint({ "app/TaskBar.tsx": `export const P = () => <div className="${words.join(" ")}" />;\n` }),
    "app/TaskBar.tsx",
    words.map((word) => `A raw spacing "${word}"`),
  );
});

test("auto and 0 are layout, not a spacing value, and pass beside a sized one that is held", () => {
  const found = lint({ "app/TaskBar.tsx": `export const P = () => <div className="ml-auto mx-auto ml-2 m-0 last:pb-0 [&_p]:m-0" />;\n` });
  assert.equal(found.length, 1, found.join("\n"));
  assert.ok(found[0].includes('A raw spacing "ml-2"'), found[0]);
});

test("a pane sets no gap, padding or margin in a style object", () => {
  assertFound(lint({ "app/TaskBar.tsx": `export const P = () => <div style={{ gap: 6, padding: 4, marginTop: 2 }} />;\n` }), "app/TaskBar.tsx", [
    'A raw style "gap"',
    'A raw style "padding"',
    'A raw style "marginTop"',
  ]);
});

test("app.tsx at the plugin's root is held to the rule", () => {
  assertFound(lint({ "app.tsx": RAW }), "app.tsx", ["A raw <button>"]);
});

test("a file in a folder under app/ is held to the rule too", () => {
  assert.ok(lint({ "app/later/Pane.tsx": RAW }).length > 0);
});

test("layout classes that name no colour or size pass", () => {
  assert.deepEqual(lint({ "app/TaskBar.tsx": CLEAN }), []);
});

test("the design system itself is left alone, and every other app file is held", () => {
  assert.deepEqual(lint({ "app/ui/Button.tsx": RAW }), []);
  assert.ok(lint({ "app/Intent.tsx": RAW }).length > 0);
});

const STRIPES = `export const A = () => <div className="border-l-2 pl-3">x</div>;
export const B = () => <div style={{ borderLeft: "2px solid" }} />;
export const item = "[&_[data-selected]]:shadow-[inset_2px_0_0_var(--pr-merged)] md:border-s-4";
`;
const THIN = `export const A = () => <div className="border-l border-r md:border-e border-l-border">x</div>;
`;
const DIVIDER = `export const A = () => <div className="divide-x divide-border border-b border-t-2">x</div>;
`;

test("no file of the app, its design system included, draws an accent bar down one edge", () => {
  const found = lint({ "app/Pane.tsx": STRIPES, "app/ui/Mark.tsx": STRIPES });
  for (const file of ["app/Pane.tsx", "app/ui/Mark.tsx"]) {
    assertFound(found, file, [
      'A side stripe "border-l-2"',
      'A side stripe style "borderLeft"',
      'A side stripe "[&_[data-selected]]:shadow-[inset_2px_0_0_var(--pr-merged)]"',
      'A side stripe "md:border-s-4"',
    ]);
  }
});

test("a 1 px side border is a side line too", () => {
  assertFound(lint({ "app/ui/Chat.tsx": THIN }), "app/ui/Chat.tsx", ['A side stripe "border-l"', 'A side stripe "border-r"', 'A side stripe "md:border-e"', 'A side stripe "border-l-border"']);
});

test("divide-x between two panes, and a top or bottom border, are no side line", () => {
  assert.deepEqual(lint({ "app/ui/Chat.tsx": DIVIDER }).filter((line) => line.includes("side stripe")), []);
});

test("what opens in place is the one fold: a press of another shape names the field or the menu it opens", () => {
  const fold = `import { Press } from "./ui";\nexport const A = ({ open }: { open: boolean }) => <Press aria-expanded={open}>More</Press>;\n`;
  const named = `import { Press } from "./ui";\nexport const A = ({ open }: { open: boolean }) => <><Press aria-expanded={open} aria-controls="field">Change</Press><Press aria-expanded={open} aria-haspopup="menu">More</Press></>;\n`;
  assertFound(lint({ "app/TaskBar.tsx": fold }), "app/TaskBar.tsx", ["A fold of its own"]);
  assert.deepEqual(lint({ "app/TaskBar.tsx": named, "app/ui/Fold.tsx": fold }), []);
});

/** A pane whose one press is `onClick`, in a component that holds `setup`. */
const pane = (onClick: string, setup = "") => ({ "app/Pane.tsx": `import { Button, Failed, useAct } from "./ui";
export function Pane({ rpc, done }: any) {
  const press = useAct();
  ${setup}
  return <><Button onClick={${onClick}}>Merge</Button><Failed reason={press.error} /></>;
}
` });

test("an act of the user's runs through useAct: one dropped, or handed to a press as it is, is refused", () => {
  for (const around of [
    pane('() => { rpc.call("pull_merge", {}).then(done); }'),
    pane('() => void rpc.call("pull_merge", {})'),
    pane('() => rpc.call("pull_merge", {})'),
    pane('async () => { await rpc.call("pull_merge", {}); done(); }'),
    pane("merge", 'const merge = async () => { await rpc.call("pull_merge", {}); };'),
    pane("() => merge()", 'const merge = async () => { await rpc.call("pull_merge", {}); };'),
    pane("() => { merge(); done(); }", 'const merge = () => rpc.call("pull_merge", {});'),
    pane("() => void merge()", 'const merge = () => rpc.call("pull_merge", {});'),
  ]) assertFound(lint(around), "app/Pane.tsx", ['An act around useAct ("pull_merge")']);
});

test("an act given to useAct passes, by its own name too, and so does a read", () => {
  for (const through of [
    pane('() => press.run(() => rpc.call("pull_merge", {}).then(done))'),
    pane("merge", 'const merge = () => press.run(async () => { await rpc.call("pull_merge", {}); done(); });'),
    pane("() => press.run(() => merge())", 'const merge = () => rpc.call("pull_merge", {});'),
    pane("() => press.run(merge)", 'const merge = () => rpc.call("pull_merge", {});'),
    pane('() => { rpc.call("slack_seen", {}).catch(done); }'),
    pane("done", 'const read = () => rpc.call("task_get", {}).then(done); useEffect(() => { read(); }, []);'),
  ]) assert.deepEqual(lint(through), []);
});

test("an act whose failure is drawn nowhere is refused, and one handed on whole is its reader's", () => {
  const silent = `import { Button, useAct } from "./ui";\nexport const A = ({ act }: any) => { const press = useAct(); return <Button pending={press.pending} onClick={() => press.run(act)}>Merge</Button>; };\n`;
  assertFound(lint({ "app/Pane.tsx": silent, "app/ui/Bar.tsx": silent }), "app/Pane.tsx", ["An act whose failure says nothing: draw press.error"]);
  assertFound(lint({ "app/Pane.tsx": 'import { useAct } from "./ui";\nexport const useMerge = () => { const { run } = useAct(); return run; };\n' }), "app/Pane.tsx", ["take its error as well"]);
  assert.deepEqual(lint({ "app/Pane.tsx": silent.replace("pending={press.pending}", "press={press}") }), []);
});

test("a click on what the mark under the finger cannot find is refused, in the design system too, and every kind of press passes", () => {
  const held = `export const L = ({ go }) => <label onClick={go}>x</label>;
export const A = ({ go }) => <div onClick={go}>x</div>;
export const B = ({ go }) => <a onClick={go}>x</a>;
export const C = ({ go }) => <span role="note" onClick={go}>x</span>;
`;
  const found = lint({ "app/ui/Row.tsx": held });
  assertFound(found, "app/ui/Row.tsx", ["A press on <label>", "A press on <div>", "A press on <a>", "A press on <span>"]);
  assert.equal(found.length, 4, found.join("\n"));
  const kinds = PRESSES.split(", ").map((kind) => /^\[role=(\w+)\]$/.exec(kind)?.[1] ?? kind.replace("[href]", ""));
  assert.ok(kinds.includes("tab") && kinds.includes("a"), kinds.join());
  const drawn = kinds.map((kind, index) => {
    const role = PRESSES.includes(`[role=${kind}]`) && kind !== "button";
    return `export const P${index} = ({ go }) => <${role ? `div role="${kind}"` : kind}${kind === "a" ? ' href="/x"' : ""} onClick={go} />;`;
  });
  assert.deepEqual(lint({ "app/ui/Row.tsx": `${drawn.join("\n")}\nexport const R = ({ go }) => <div role="button" onClick={go} />;\n` }), []);
});

test("the ground behind a popup, the diff and what only stops a click are no presses", () => {
  const grounds = `export const A = ({ go }) => <div data-scrim onClick={go}><div onClick={(event) => event.stopPropagation()} /></div>;
export const B = ({ go }) => <div data-lined-diff onClick={go} />;
`;
  assert.deepEqual(lint({ "app/ui/Row.tsx": grounds }), []);
});

test("a movement outside the shared home is refused, and a turning mark is none", () => {
  const words = ["transition-transform", "duration-[180ms]", "motion-reduce:transition-none", "starting:opacity-0", "md:animate-pulse", "data-[state=open]:duration-300", "ease-out"];
  const found = lint({ "app/ui/Row.tsx": `export const A = () => <div className="flex animate-spin ${words.join(" ")}" />;\n` });
  assertFound(found, "app/ui/Row.tsx", words.map((word) => `A movement of its own "${word}"`));
  assert.equal(found.length, words.length, found.join("\n"));
});
