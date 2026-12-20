// Every icon name the plugin passes to bb is one bb can draw: a built-in name of the installed bb, or a name a plugin's
// manifest declares. bb draws any other name as a fallback, with no error.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { bbIconNames, declaredIcons, iconUses, unknownIcons } from "./support/icons.js";

const ROOT = process.cwd();
const MANIFEST = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { bb: { branding: { icon: string } } };
/** bb names a plugin by its folder under ~/.bb/plugins, not by its package name. */
const own = { name: "visor", root: ROOT };
const isTest = (file: string) => file.startsWith("test/");

const CONFIG = ts.parseJsonConfigFileContent(ts.readConfigFile(join(ROOT, "tsconfig.json"), ts.sys.readFile).config, ts.sys, ROOT);

/** The plugin's program as its tsconfig builds it. */
const pluginProgram = () => ts.createProgram(CONFIG.fileNames, CONFIG.options);

/** A program of one in-memory file under the plugin's options, for the cases the plugin's own source does not hold. */
function fixtureProgram(text: string): ts.Program {
  const file = join(ROOT, "fixture.tsx");
  const options = CONFIG.options;
  const host = ts.createCompilerHost(options);
  const read = host.getSourceFile;
  host.getSourceFile = (name, version) => (name === file ? ts.createSourceFile(file, text, version, true, ts.ScriptKind.TSX) : read(name, version));
  return ts.createProgram([file], options, host);
}

test("every icon the plugin passes to bb is one bb can draw", () => {
  const builtin = bbIconNames();
  const uses = iconUses(pluginProgram(), ROOT, isTest);
  uses.push({ where: "package.json bb.branding.icon", names: [MANIFEST.bb.branding.icon] });
  assert.deepEqual(unknownIcons(uses, builtin, (id) => declaredIcons(id, own)), []);
});

test("an icon held in a plain string, unknown to bb, or named for a plugin that declares no such icon, is a finding", () => {
  const uses = iconUses(
    fixtureProgram(`import { experimental_Icon as Icon, type PluginNavPanelRegistration } from "@get-bb/plugin-sdk/app";
const loose: string = "Zap";
export const a = <Icon name={loose} />;
export const b = <Icon name="Zap" fallback="push-notifications/nope" />;
export const c = <Icon name={"Zap" as "Zap" | "NotAnIcon"} />;
export const d: Partial<PluginNavPanelRegistration> = { icon: "NotAPanelIcon" };
export const e = { icon: "h-9 w-9" };
const icon = "NotShort" as const;
export const f: Partial<PluginNavPanelRegistration> = { icon };`),
    ROOT,
    () => false,
  );
  assert.deepEqual(unknownIcons(uses, new Set(["Zap"]), () => new Set(["ringing"])), [
    "fixture.tsx:3: an icon whose type is not a set of string literals",
    "fixture.tsx:4: push-notifications/nope",
    "fixture.tsx:5: NotAnIcon",
    "fixture.tsx:6: NotAPanelIcon",
    "fixture.tsx:9: NotShort",
  ]);
});
