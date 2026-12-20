// The icon names bb can draw, read from the installed bb, and the icon names the plugin's source passes to bb.
// It guards against an honest mistake: bb draws a name it does not know as a fallback, silently (an `<Icon>` as the
// Zap bolt, a registration as the plugin's or the surface's generic icon). It fails closed:
// a bundle it cannot read, or an icon value whose type is not a set of string literals, is a finding, never a pass.
// It reads an icon where the source writes it: an `<Icon>` tag's name and fallback, and the `icon` field of an object
// literal that bb's SDK types. An object built untyped and handed to bb later is out of its reach: type it where it is
// built (as `PluginMentionItem` in domains/slack/mention.ts), so the check reads it there.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import ts from "typescript";

/** The bb this laptop runs, as bin/practice-bb picks it: the pinned install, else the desktop app. */
const BB_APPS = [join(homedir(), ".local/share/bb-app/node_modules/bb-app"), "/Applications/bb.app/Contents/Resources/app.asar.unpacked/node_modules/bb-app"];
/** The export of bb's icon module that lists every built-in name. */
const EXPORT = "ICON_NAMES";
/** The props of `<Icon>` and the property of a registration that each carry an icon name. */
const ICON_TAG = "Icon";
const ICON_ATTRIBUTES = new Set(["name", "fallback"]);
const ICON_PROP = "icon";
/** The package whose types declare bb's icon fields. */
const SDK = /node_modules\/@get-bb\/plugin-sdk\//;
/** A namespaced name, `<pluginId>/<name>`, resolves through that plugin's manifest. */
const NAMESPACE = "/";

/** The bb-app package of the bb this laptop runs. */
function bbApp(): string {
  const found = BB_APPS.find((app) => existsSync(join(app, "dist", "bb-app.js")));
  if (!found) throw new Error(`no bb on this laptop: none of ${BB_APPS.join(", ")}`);
  return found;
}

/** The names bb's built-in icon module exports as ICON_NAMES, evaluated from the app bundle's syntax tree. */
export function bbIconNames(): Set<string> {
  const dist = join(bbApp(), "app", "dist");
  const entry = readFileSync(join(dist, "index.html"), "utf8").match(/assets\/index-[\w-]+\.js/)?.[0];
  if (!entry) throw new Error(`no app bundle named in ${join(dist, "index.html")}`);
  const source = ts.createSourceFile(entry, readFileSync(join(dist, entry), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const exported: ts.PropertyAssignment[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText(source) === EXPORT) exported.push(node);
    ts.forEachChild(node, visit);
  };
  visit(source);
  if (exported.length !== 1) throw new Error(`${EXPORT} is exported ${exported.length} times in ${entry}`);
  const getter = exported[0]!.initializer;
  if (!ts.isArrowFunction(getter) || !ts.isIdentifier(getter.body)) throw new Error(`${EXPORT} is not exported as () => <name> in ${entry}`);
  return new Set(listOf(getter.body, source));
}

/** The initializer of the variable `name` declared in the nearest scope around `from`. */
function declared(name: ts.Identifier, source: ts.SourceFile): ts.Expression {
  for (let scope: ts.Node | undefined = name.parent; scope; scope = scope.parent) {
    const found: ts.VariableDeclaration[] = [];
    const lists = ts.isVariableDeclarationList(scope)
      ? [scope]
      : "statements" in scope
        ? (scope.statements as ts.NodeArray<ts.Statement>).filter(ts.isVariableStatement).map((each) => each.declarationList)
        : [];
    for (const list of lists) for (const each of list.declarations) if (ts.isIdentifier(each.name) && each.name.text === name.text) found.push(each);
    if (found.length > 1) throw new Error(`${name.text} is declared ${found.length} times in one scope`);
    if (found[0]?.initializer) return found[0].initializer;
  }
  throw new Error(`no declaration of ${name.text} in ${source.fileName}`);
}

/** The strings an expression of the bundle evaluates to: array literals, spreads, `Object.keys({...})` and `"a.b".split(".")`. */
function listOf(node: ts.Expression, source: ts.SourceFile): string[] {
  if (ts.isIdentifier(node)) return listOf(declared(node, source), source);
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.flatMap((element) => {
      if (ts.isSpreadElement(element)) return listOf(element.expression, source);
      if (ts.isStringLiteralLike(element)) return [element.text];
      throw new Error(`cannot evaluate ${element.getText(source).slice(0, 80)}`);
    });
  }
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    const { expression: target, name } = node.expression;
    const [argument] = node.arguments;
    if (target.getText(source) === "Object" && name.text === "keys" && argument) {
      const object = ts.isIdentifier(argument) ? declared(argument, source) : argument;
      if (!ts.isObjectLiteralExpression(object)) throw new Error(`Object.keys of ${object.getText(source).slice(0, 80)}`);
      return object.properties.map((property) => {
        if (!property.name || !(ts.isIdentifier(property.name) || ts.isStringLiteralLike(property.name))) throw new Error(`cannot name ${property.getText(source).slice(0, 80)}`);
        return property.name.text;
      });
    }
    if (ts.isStringLiteralLike(target) && name.text === "split" && argument && ts.isStringLiteralLike(argument)) return target.text.split(argument.text);
  }
  throw new Error(`cannot evaluate ${node.getText(source).slice(0, 80)}`);
}

/** The names a bb plugin declares in its manifest's `bb.branding.experimental_icons`: a built-in plugin, or this one. */
export function declaredIcons(pluginId: string, own: { name: string; root: string }): Set<string> {
  const manifest = pluginId === own.name
    ? join(own.root, "package.json")
    : join(bbApp(), "server", "dist", "builtin-plugins", pluginId, "package.json");
  const { bb } = JSON.parse(readFileSync(manifest, "utf8")) as { bb?: { branding?: { experimental_icons?: Record<string, string> } } };
  return new Set(Object.keys(bb?.branding?.experimental_icons ?? {}));
}

/** One place the source passes an icon to bb: the names its type allows, or null when the type is not a set of string literals. */
export interface IconUse {
  where: string;
  names: string[] | null;
}

/** The string literals a type is made of, or null when any part of it is wider than a literal. */
function literals(type: ts.Type): string[] | null {
  const parts = type.isUnion() ? type.types : [type];
  return parts.every((part) => part.isStringLiteral()) ? parts.map((part) => (part as ts.StringLiteralType).value) : null;
}

/** Every `<Icon name={...} fallback={...}>` and every `icon:` property of an object literal typed by bb's SDK, in the program's files under `root`. */
export function iconUses(program: ts.Program, root: string, skip: (file: string) => boolean): IconUse[] {
  const checker = program.getTypeChecker();
  const uses: IconUse[] = [];
  for (const source of program.getSourceFiles()) {
    const file = relative(root, source.fileName);
    if (file.startsWith("..") || file.includes("node_modules") || skip(file)) continue;
    const add = (node: ts.Node) => {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      uses.push({ where: `${file}:${line + 1}`, names: ts.isStringLiteralLike(node) ? [node.text] : literals(checker.getTypeAtLocation(node)) });
    };
    /** Whether an object literal's `icon` is a field bb's SDK declares, and not a field of another type that shares the name. */
    const forBb = (object: ts.ObjectLiteralExpression) => {
      const contextual = checker.getContextualType(object);
      const parts = contextual?.isUnion() ? contextual.types : contextual ? [contextual] : [];
      return parts.some((part) => part.getProperty(ICON_PROP)?.declarations?.some((each) => SDK.test(each.getSourceFile().fileName)));
    };
    const visit = (node: ts.Node) => {
      if (ts.isJsxAttribute(node) && ICON_ATTRIBUTES.has(node.name.getText(source)) && node.parent.parent.tagName.getText(source) === ICON_TAG) {
        const value = node.initializer && ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer;
        if (value) add(value);
      }
      if (ts.isPropertyAssignment(node) && node.name.getText(source) === ICON_PROP && ts.isObjectLiteralExpression(node.parent) && forBb(node.parent)) add(node.initializer);
      if (ts.isShorthandPropertyAssignment(node) && node.name.text === ICON_PROP && forBb(node.parent)) add(node.name);
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return uses;
}

/** One line per name bb cannot draw, and per use whose names cannot be read: empty when every icon resolves. */
export function unknownIcons(uses: IconUse[], builtin: Set<string>, declaredBy: (pluginId: string) => Set<string>): string[] {
  const known = (name: string) => {
    const at = name.indexOf(NAMESPACE);
    return at < 0 ? builtin.has(name) : declaredBy(name.slice(0, at)).has(name.slice(at + 1));
  };
  return uses.flatMap(({ where, names }) =>
    names === null ? [`${where}: an icon whose type is not a set of string literals`] : names.filter((name) => !known(name)).map((name) => `${where}: ${name}`),
  );
}
