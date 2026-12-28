// presses.mjs - every press in the code of the visor plugin, and the marks by which a walk knows which one it pressed.
//
//   presses.mjs mark <plugin dir>    rewrite the plugin of a practice bb's own copy (bin/practice-fence): each press then
//                                    tells the browser its id as it runs. Never run it on a worktree.
//
// A press is an attribute on<Name> of a JSX element that something of the user's sets off, an address (href), or the run of
// an item the plugin gives bb to draw (a thread's menu, its header, the composer), unless the item is disabled. Its id
// is its file, component, attribute and words: "app/asks/go.tsx#GoSheet onClick "Run it"". It is no line number, so a
// change elsewhere in the file leaves it as it was. A handler only passed on (onClick={onClick}) is the caller's press.
// Typing, keys and a pointer's moves are no presses. Two addresses that are equal on one page count as pressed together.
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

/** What an element also calls: as the user types or moves, or once something ended that a press began. */
const NO_PRESS = /^on(Key|Pointer|Mouse|Touch|Blur|Focus|Scroll|Change$|Type$|Name$|Answered$|Sent$|Moved$|Done$|End$|Turn$|Leave$)/;
const PASSED_ON = /^(props\.)?on[A-Z]\w*$/;
const WORDS = 40;

const spaced = (text) => text.replace(/\s+/g, ' ').trim();

/** The presses of one file, each with where its value stands in the text. */
function pressesIn(ts, file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = [];
  /** The words an element shows: its aria-label, else its text, else the first text inside its expressions. */
  const wordsOf = (opening) => {
    const label = opening.attributes.properties.find((each) => ts.isJsxAttribute(each) && ['aria-label', 'label'].includes(each.name.getText()));
    const texts = [];
    const read = (node) => {
      if (ts.isJsxText(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node)) texts.push(node.text);
      if (!ts.isJsxAttributes(node)) ts.forEachChild(node, read);
    };
    if (label?.initializer) read(label.initializer);
    else if (ts.isJsxElement(opening.parent)) opening.parent.children.forEach(read);
    return spaced(texts.join(' ')).slice(0, WORDS);
  };
  const componentOf = (node) => {
    for (let at = node; at; at = at.parent) {
      const name = (ts.isFunctionDeclaration(at) || ts.isVariableDeclaration(at)) && at.name?.getText();
      if (name && /^[A-Z]/.test(name)) return name;
    }
    for (let at = node; at; at = at.parent) if ((ts.isFunctionDeclaration(at) || ts.isVariableDeclaration(at)) && at.name) return at.name.getText();
    return 'module';
  };
  /** What an item for bb's own menus says of itself: { label or title, run }, and nothing for any other object. */
  const itemWords = (item) => {
    const given = new Map(item.properties.filter((each) => each.name).map((each) => [each.name.getText(), each]));
    const label = given.get('label') ?? given.get('title');
    if (!label || given.get('disabled')?.initializer?.kind === ts.SyntaxKind.TrueKeyword) return null;
    const value = label.initializer ?? label.name;
    return spaced(ts.isStringLiteralLike(value) ? value.text : value.getText()).slice(0, WORDS);
  };
  const visit = (node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText() === 'run' && ts.isObjectLiteralExpression(node.parent)) {
      const words = itemWords(node.parent);
      if (words) found.push({ file, component: componentOf(node), name: 'run', words, start: node.initializer.getStart(), end: node.initializer.getEnd(), braces: true });
    }
    if (ts.isJsxAttribute(node) && node.initializer) {
      const name = node.name.getText();
      const value = ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer;
      const passed = value && (PASSED_ON.test(value.getText()) || (name === 'href' && value.getText() === 'href'));
      if (value && !passed && (name === 'href' || (/^on[A-Z]/.test(name) && !NO_PRESS.test(name)))) {
        const words = wordsOf(node.parent.parent) || spaced(value.getText()).slice(0, WORDS);
        found.push({ file, component: componentOf(node), name, words, start: value.getStart(), end: value.getEnd(), braces: ts.isJsxExpression(node.initializer) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  const seen = new Map();
  for (const press of found) {
    const id = `${file}#${press.component} ${press.name} "${press.words}"`;
    seen.set(id, (seen.get(id) ?? 0) + 1);
    press.id = seen.get(id) === 1 ? id : `${id} (${seen.get(id)})`;
  }
  return found;
}

const filesOf = (plugin) => globSync('{app,components}/**/*.{ts,tsx}', { cwd: plugin }).concat(existsSync(join(plugin, 'app.tsx')) ? ['app.tsx'] : []).sort();

export function pressesOf(plugin) {
  const ts = createRequire(join(plugin, 'package.json'))('typescript');
  return filesOf(plugin).flatMap((file) => pressesIn(ts, file, readFileSync(join(plugin, file), 'utf8')));
}

/** What the marks call. A handler keeps one wrapped form per id, as an effect that names it would run again at each draw. */
const MARKS = `(globalThis as any).__press ??= (() => {
  const wrapped = new WeakMap();
  const said = (id: string) => (globalThis as any).visorPressed?.(id);
  const links = new Map();
  (globalThis as any).document?.addEventListener("click", (event: any) => { for (const id of links.get(event.target?.closest?.("a")?.href) ?? []) said(id); }, true);
  return (id: string, value: any) => {
    if (typeof value === "string") { const to = new URL(value, location.href).href; links.set(to, (links.get(to) ?? new Set()).add(id)); return value; }
    if (typeof value !== "function") return value;
    const byId = wrapped.get(value) ?? new Map();
    wrapped.set(value, byId);
    if (!byId.has(id)) byId.set(id, function (this: any, ...given: any[]) { said(id); return value.apply(this, given); });
    return byId.get(id);
  };
})();
`;

function mark(plugin) {
  const byFile = Map.groupBy(pressesOf(plugin), (press) => press.file);
  for (const [file, presses] of byFile) {
    // A press can hold another: each adds its words before and after its value, from the last place to the first.
    const added = presses.flatMap(({ id, start, end, braces }) => [
      { at: start, words: `${braces ? '' : '{'}(globalThis as any).__press(${JSON.stringify(id)}, (` },
      { at: end, words: `))${braces ? '' : '}'}` },
    ]);
    let text = readFileSync(join(plugin, file), 'utf8');
    for (const { at, words } of added.sort((a, b) => b.at - a.at)) text = text.slice(0, at) + words + text.slice(at);
    writeFileSync(join(plugin, file), MARKS + text);
  }
}

if (process.argv[1] === import.meta.filename) {
  const [act, plugin] = process.argv.slice(2);
  if (act !== 'mark' || !plugin) { console.error('usage: presses.mjs mark <plugin dir>'); process.exit(2); }
  mark(plugin);
}
