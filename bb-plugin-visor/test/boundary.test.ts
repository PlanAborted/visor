// The module boundaries of docs/adr/0001-domain-modules.md, as a check. It guards against honest mistakes
// (a deep import, a new file at the root, a registration added to server.ts), not against deliberate evasion:
// it reads static imports and plain `bb.x.y(...)` calls only.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { test } from "node:test";
import ts from "typescript";

/** The files allowed at the plugin's root for good: the three entries bb loads. */
const ENTRIES = ["server.ts", "host.ts", "app.tsx"];

const REGISTRATION = /^bb\.(agents\.registerTool|agents\.configure|events\.on|background\.schedule|rpc\.register|cli\.register|providers\.experimental_contributeEnv)$/;

/** The layers, lowest first. A file imports only from its own layer or a lower one. */
const LAYERS = ["kernel", "model", "read", "domains"] as const;
type Layer = (typeof LAYERS)[number];

interface Source {
  path: string;
  text: string;
}

const layerOf = (path: string): Layer | null => (LAYERS as readonly string[]).includes(path.split("/")[0]!) ? (path.split("/")[0] as Layer) : null;
const domainOf = (path: string): string | null => (path.startsWith("domains/") ? path.split("/")[1]! : null);

function parse(source: Source): ts.SourceFile {
  return ts.createSourceFile(source.path, source.text, ts.ScriptTarget.ES2022, true, source.path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/** One import of a file: a plugin file as a path from the root, or a package by its name. */
interface Import {
  /** The plugin file it reaches, or null for a package. */
  path: string | null;
  specifier: string;
  /** Whether it takes only types, which leave no code behind at run time. */
  typeOnly: boolean;
  /** The names it takes as values. */
  values: string[];
}

/** The plugin file a specifier names, relative or by `@/`, resolved against the files that exist; null for a package. */
function fileOf(from: string, specifier: string, exists: (path: string) => boolean): string | null {
  if (!specifier.startsWith(".") && !specifier.startsWith("@/")) return null;
  const joined = specifier.startsWith("@/") ? specifier.slice(2) : join(dirname(from), specifier);
  const base = joined.split(sep).join("/").replace(/\.js$/, "");
  return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find(exists) ?? `${base}.ts`;
}

/** The imports and re-exports of a file. */
function importsOf(source: Source, exists: (path: string) => boolean): Import[] {
  const found: Import[] = [];
  const add = (specifier: string, typeOnly: boolean, values: string[] = []) =>
    found.push({ path: fileOf(source.path, specifier, exists), specifier, typeOnly, values });
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const named = clause?.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements : [];
      const values = clause?.isTypeOnly ? [] : named.filter((each) => !each.isTypeOnly).map((each) => (each.propertyName ?? each.name).text);
      const whole = !clause?.isTypeOnly && (clause === undefined || clause.name !== undefined || (clause.namedBindings !== undefined && ts.isNamespaceImport(clause.namedBindings)));
      add(node.moduleSpecifier.text, !whole && values.length === 0, values);
    }
    if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const named = node.exportClause && ts.isNamedExports(node.exportClause) ? node.exportClause.elements : null;
      const values = node.isTypeOnly || !named ? [] : named.filter((each) => !each.isTypeOnly).map((each) => (each.propertyName ?? each.name).text);
      add(node.moduleSpecifier.text, node.isTypeOnly || (named !== null && values.length === 0), values);
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      add(node.arguments[0].text, false);
    }
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      add(node.argument.literal.text, true);
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(source));
  return found;
}

const exported = (node: ts.Node) => ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((each) => each.kind === ts.SyntaxKind.ExportKeyword);
const isAsync = (node: ts.Node) => ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((each) => each.kind === ts.SyntaxKind.AsyncKeyword);
/** A parameter that is bb, by its name, its type, or a field of the object it takes. */
const takesBb = (parameter: ts.ParameterDeclaration) =>
  parameter.type?.getText() === "BbPluginApi" ||
  (ts.isIdentifier(parameter.name) ? parameter.name.text === "bb" : parameter.name.elements.some((each) => ts.isBindingElement(each) && each.name.getText() === "bb"));

/**
 * Whether the function a file exports by a name does I/O: it is async, or it takes bb. Undefined when the file
 * exports no function by that name, following its re-exports.
 */
function doesIo(sources: ReadonlyMap<string, Source>, path: string, name: string, seen = new Set<string>()): boolean | undefined {
  const source = sources.get(path);
  if (!source || seen.has(path)) return undefined;
  seen.add(path);
  const exists = (each: string) => sources.has(each);
  for (const statement of parse(source).statements) {
    if (ts.isFunctionDeclaration(statement) && exported(statement) && statement.name?.text === name) {
      return isAsync(statement) || statement.parameters.some(takesBb);
    }
    if (ts.isVariableStatement(statement) && exported(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        const value = declaration.initializer;
        if (declaration.name.getText() === name && value && (ts.isArrowFunction(value) || ts.isFunctionExpression(value))) {
          return isAsync(value) || value.parameters.some(takesBb);
        }
      }
    }
    if (ts.isExportDeclaration(statement) && statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
      const next = fileOf(path, statement.moduleSpecifier.text, exists);
      const named = statement.exportClause && ts.isNamedExports(statement.exportClause) ? statement.exportClause.elements : null;
      const element = named?.find((each) => each.name.text === name);
      if (next && element) return doesIo(sources, next, (element.propertyName ?? element.name).text, seen);
      if (next && !named) {
        const found = doesIo(sources, next, name, seen);
        if (found !== undefined) return found;
      }
    }
  }
  return undefined;
}

/** What a file keeps at module scope for the process's lifetime: a let or var, or a map or async storage it makes. */
const STATE = new Set(["Map", "WeakMap", "AsyncLocalStorage"]);
function moduleStateOf(source: Source): string[] {
  return parse(source).statements.flatMap((statement) => {
    if (!ts.isVariableStatement(statement)) return [];
    const list = statement.declarationList;
    const mutable = (list.flags & (ts.NodeFlags.Const | ts.NodeFlags.Using)) === 0;
    return list.declarations
      .filter((each) => mutable || (each.initializer && ts.isNewExpression(each.initializer) && STATE.has(each.initializer.expression.getText())))
      .map((each) => each.name.getText());
  });
}

/** The calls of a file that register something on bb. */
function registrationsOf(source: Source): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && REGISTRATION.test(node.expression.getText())) found.push(node.expression.getText());
    ts.forEachChild(node, visit);
  };
  visit(parse(source));
  return found;
}

/** The client side: the pane bb renders, which reaches the server only through the rpc contract. */
const isApp = (path: string) => path === "app.tsx" || ["app/", "components/", "lib/"].some((folder) => path.startsWith(folder));

/** Each import that crosses a boundary, as one line naming the file, the import and the rule. */
function violations(list: readonly Source[]): string[] {
  const sources = new Map(list.map((source) => [source.path, source]));
  const found: string[] = [];
  const domainEdges = new Map<string, Set<string>>();
  for (const source of list) {
    const from = source.path;
    const fromLayer = layerOf(from);
    const fromDomain = domainOf(from);
    if (!from.includes("/") && !ENTRIES.includes(from)) {
      found.push(`${from}: a new file at the root; it belongs in kernel/, model/, read/ or a domain`);
    }
    // One process runs many plugin instances in the tests: what lives as long as the plugin is made by a factory.
    if (fromLayer !== null) {
      for (const name of moduleStateOf(source)) found.push(`${from}: ${name} is module state; a factory makes it`);
    }
    for (const { path: to, specifier, typeOnly, values } of importsOf(source, (path) => sources.has(path))) {
      if (to === null) {
        if (fromLayer === "read" && !typeOnly) found.push(`${from} imports ${specifier}: read/ is pure, it takes a package only as types`);
        continue;
      }
      const toLayer = layerOf(to);
      const toDomain = domainOf(to);
      if (to === "server.ts" && from !== "server.ts" && !isApp(from)) {
        found.push(`${from} imports ${to}: only bb loads server.ts`);
      }
      if (isApp(from) && to === "server.ts" && !typeOnly) found.push(`${from} imports ${to}: app/ takes only the types of server.ts`);
      if (isApp(from) && (to === "host.ts" || ["domains/", "kernel/", "host/"].some((folder) => to.startsWith(folder)))) {
        found.push(`${from} imports ${to}: app/ reads the server only through model/, read/ and the rpc contract`);
      }
      if (fromLayer !== null && !to.includes("/")) {
        found.push(`${from} imports ${to}: ${fromLayer}/ imports no root file`);
      }
      // The host side runs in another process, on the machine: it shares only the host contract's shapes with the plugin.
      if (from.startsWith("host/") && !to.startsWith("host/") && !to.startsWith("model/")) found.push(`${from} imports ${to}: host/ imports only model/ and host/`);
      if (to.startsWith("host/") && !from.startsWith("host/") && from !== "host.ts") found.push(`${from} imports ${to}: only host.ts composes host/`);
      if (fromLayer !== null && to.startsWith("app/")) found.push(`${from} imports ${to}: the server side imports nothing of app/`);
      if (fromLayer !== null && toLayer !== null && LAYERS.indexOf(toLayer) > LAYERS.indexOf(fromLayer)) {
        found.push(`${from} imports ${to}: ${fromLayer}/ is below ${toLayer}/`);
      }
      if (toDomain !== null && fromDomain !== toDomain && to !== `domains/${toDomain}/index.ts`) {
        found.push(`${from} imports ${to}: another domain is reached only through domains/${toDomain}/index.ts`);
      }
      if (fromDomain !== null && toDomain !== null && fromDomain !== toDomain) {
        domainEdges.set(fromDomain, (domainEdges.get(fromDomain) ?? new Set()).add(toDomain));
        // Another domain's running code arrives through deps: across domains, an import is a type or a pure function.
        for (const name of values.filter((each) => doesIo(sources, to, each))) {
          found.push(`${from} imports ${name} from ${to}: it does I/O, so it arrives through deps that server.ts passes`);
        }
      }
    }
  }
  // A cycle between domains, type-only imports included: what two domains share belongs in model/.
  const state = new Map<string, "open" | "done">();
  const walk = (domain: string, path: string[]) => {
    if (state.get(domain) === "done") return;
    if (state.get(domain) === "open") {
      found.push(`a cycle between domains: ${[...path.slice(path.indexOf(domain)), domain].join(" -> ")}`);
      return;
    }
    state.set(domain, "open");
    for (const next of domainEdges.get(domain) ?? []) walk(next, [...path, domain]);
    state.set(domain, "done");
  };
  for (const domain of domainEdges.keys()) walk(domain, []);
  return found;
}

const ROOT = process.cwd();
const SKIP = new Set(["node_modules", "dist", "test", "skills", "docs", ".git"]);

function pluginSources(dir = ROOT): Source[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return SKIP.has(name) ? [] : pluginSources(full);
    if (!/\.tsx?$/.test(name) || name.endsWith(".d.ts")) return [];
    return [{ path: relative(ROOT, full).split(sep).join("/"), text: readFileSync(full, "utf8") }];
  });
}

test("the plugin's imports keep the module boundaries", () => {
  assert.ok(existsSync(resolve(ROOT, "server.ts")), "npm test runs at the plugin's root");
  assert.deepEqual(violations(pluginSources()), []);
});

test("server.ts registers nothing on bb: it only composes what the domains return", () => {
  const server = { path: "server.ts", text: readFileSync(resolve(ROOT, "server.ts"), "utf8") };
  assert.deepEqual(registrationsOf(server), []);
});

test("the check refuses a deep import into another domain and takes its index", () => {
  const sources = [
    { path: "domains/plan/index.ts", text: `import { readTask } from "../tasks/store.js";` },
    { path: "domains/build/index.ts", text: `import type { Tasks } from "../tasks/index.js"; type T = import("../tasks/store.js").Store;` },
    { path: "domains/tasks/index.ts", text: `export * from "./store.js";` },
    { path: "domains/tasks/store.ts", text: `export const readTask = 1;` },
  ];
  assert.deepEqual(violations(sources), [
    "domains/plan/index.ts imports domains/tasks/store.ts: another domain is reached only through domains/tasks/index.ts",
    "domains/build/index.ts imports domains/tasks/store.ts: another domain is reached only through domains/tasks/index.ts",
  ]);
});

test("the check refuses a cycle between domains, type-only imports included", () => {
  const sources = [
    { path: "domains/plan/index.ts", text: `import type { Tasks } from "../tasks/index.js";` },
    { path: "domains/tasks/index.ts", text: `import type { Plan } from "../plan/index.js";` },
  ];
  assert.deepEqual(violations(sources), ["a cycle between domains: plan -> tasks -> plan"]);
});

test("the check refuses an import from a higher layer, a root file and app/", () => {
  const sources = [
    { path: "kernel/index.ts", text: `import { x } from "../model/task.js"; import { y } from "../host.js";` },
    { path: "model/task.ts", text: `import { z } from "../app/mermaid.js";` },
    { path: "host.ts", text: `` },
    { path: "app/mermaid.ts", text: `` },
  ];
  assert.deepEqual(violations(sources), [
    "kernel/index.ts imports model/task.ts: kernel/ is below model/",
    "kernel/index.ts imports host.ts: kernel/ imports no root file",
    "model/task.ts imports app/mermaid.ts: the server side imports nothing of app/",
  ]);
});

test("the check refuses an import of server.ts, and a domain's import of a root file", () => {
  const sources = [
    { path: "kernel/index.ts", text: `import plugin from "../server.js";` },
    { path: "domains/plan/index.ts", text: `import { y } from "../../host.js";` },
    { path: "server.ts", text: `` },
    { path: "host.ts", text: `` },
  ];
  assert.deepEqual(violations(sources), [
    "kernel/index.ts imports server.ts: only bb loads server.ts",
    "kernel/index.ts imports server.ts: kernel/ imports no root file",
    "domains/plan/index.ts imports host.ts: domains/ imports no root file",
  ]);
});

test("the check keeps host/ to model/ and its own files, and lets only host.ts compose it", () => {
  const sources = [
    { path: "host.ts", text: `import { pullHandlers } from "./host/pulls.js";` },
    { path: "host/pulls.ts", text: `import { git } from "./run.js"; import { hostContract } from "../model/index.js"; import { pullBody } from "../domains/pulls/body.js";` },
    { path: "host/run.ts", text: `` },
    { path: "model/index.ts", text: `` },
    { path: "domains/pulls/body.ts", text: `` },
    { path: "domains/pulls/index.ts", text: `import { git } from "../../host/run.js";` },
  ];
  assert.deepEqual(violations(sources), [
    "host/pulls.ts imports domains/pulls/body.ts: host/ imports only model/ and host/",
    "host/pulls.ts imports domains/pulls/body.ts: another domain is reached only through domains/pulls/index.ts",
    "domains/pulls/index.ts imports host/run.ts: only host.ts composes host/",
  ]);
});

test("the check refuses a new file at the root", () => {
  assert.deepEqual(violations([{ path: "billing.ts", text: `` }]), ["billing.ts: a new file at the root; it belongs in kernel/, model/, read/ or a domain"]);
});

test("the check counts server.ts's registrations", () => {
  const text = `bb.agents.registerTool({}); bb.events.on("thread.idle", () => {}); bb.background.schedule("x", "* * * * *", f); bb.storage.kv.get("k");`;
  assert.equal(registrationsOf({ path: "server.ts", text }).length, 3);
});

test("the check keeps app/ to model/, read/ and the types of server.ts, by a relative path or @/", () => {
  const sources = [
    { path: "app/data.ts", text: `import type { rpcContract } from "../server"; import { moveOf } from "@/read/move"; import { Icon } from "@/components/ui/icon";` },
    { path: "app/Task.tsx", text: `import plugin from "../server"; import { tell } from "../kernel/index.js"; import { readTask } from "@/domains/tasks"; import { git } from "../host/run";` },
    { path: "app.tsx", text: `import entry from "./host";` },
    { path: "server.ts", text: `` },
    { path: "host.ts", text: `` },
    { path: "read/move.ts", text: `` },
    { path: "components/ui/icon.tsx", text: `` },
    { path: "kernel/index.ts", text: `` },
    { path: "domains/tasks/index.ts", text: `` },
    { path: "host/run.ts", text: `` },
  ];
  assert.deepEqual(violations(sources), [
    "app/Task.tsx imports server.ts: app/ takes only the types of server.ts",
    "app/Task.tsx imports kernel/index.ts: app/ reads the server only through model/, read/ and the rpc contract",
    "app/Task.tsx imports domains/tasks/index.ts: app/ reads the server only through model/, read/ and the rpc contract",
    "app/Task.tsx imports host/run.ts: app/ reads the server only through model/, read/ and the rpc contract",
    "app/Task.tsx imports host/run.ts: only host.ts composes host/",
    "app.tsx imports host.ts: app/ reads the server only through model/, read/ and the rpc contract",
  ]);
});

test("the check takes a package into read/ only as types", () => {
  const sources = [
    { path: "read/move.ts", text: `import type { BbPluginApi } from "@get-bb/plugin-sdk"; import { type Thing } from "zod"; import { readFile } from "node:fs/promises";` },
  ];
  assert.deepEqual(violations(sources), ["read/move.ts imports node:fs/promises: read/ is pure, it takes a package only as types"]);
});

test("the check refuses module state on the server side, and takes constants", () => {
  const sources = [
    { path: "kernel/said.ts", text: `let keeping = Promise.resolve(); var count = 0; const turns = new Map(); const said = new AsyncLocalStorage();` },
    { path: "domains/decisions/records.ts", text: `const STOP = new Set(["a"]); export const LIMIT = 3; function f() { let local = 1; return local; }` },
    { path: "app/data.ts", text: `let cache = null;` },
  ];
  assert.deepEqual(violations(sources), [
    "kernel/said.ts: keeping is module state; a factory makes it",
    "kernel/said.ts: count is module state; a factory makes it",
    "kernel/said.ts: turns is module state; a factory makes it",
    "kernel/said.ts: said is module state; a factory makes it",
  ]);
});

test("the check refuses a cross-domain value import of a function that is async or takes bb, re-exports followed", () => {
  const sources = [
    {
      path: "domains/chief/state.ts",
      text: `import { waits, sentOnKey, type Sessions } from "../sessions/index.js"; import { kindOf, readAll, seen } from "../sessions/index.js"; import type { Wake } from "../sessions/index.js";`,
    },
    {
      path: "domains/sessions/index.ts",
      text: `export async function waits(bb: BbPluginApi, id: string) { return true; }
export const sentOnKey = (id: string) => \`sent-on:\${id}\`;
export function seen({ bb, id }: { bb: unknown; id: string }) { return id; }
export * from "./rules.js";
export { readAll } from "./store.js";
export type Wake = number;`,
    },
    { path: "domains/sessions/rules.ts", text: `export function kindOf(task: unknown) { return "light"; }` },
    { path: "domains/sessions/store.ts", text: `export const readAll = async () => [];` },
  ];
  assert.deepEqual(violations(sources), [
    "domains/chief/state.ts imports waits from domains/sessions/index.ts: it does I/O, so it arrives through deps that server.ts passes",
    "domains/chief/state.ts imports readAll from domains/sessions/index.ts: it does I/O, so it arrives through deps that server.ts passes",
    "domains/chief/state.ts imports seen from domains/sessions/index.ts: it does I/O, so it arrives through deps that server.ts passes",
  ]);
});
