// Builds the clickable mockup from its sources beside this file, as one page: styles, icons, font and words inside.
// The mockup's colours are put on its window only, so the controls around it keep the reader's own theme. usage: node build.mjs <file to write>
import fs from 'node:fs';
const S = import.meta.dirname, out = process.argv[2], read = (f) => fs.readFileSync(`${S}/${f}`, 'utf8'), must = (text, from, to) => { if (!text.includes(from)) throw new Error(`not found: ${from.slice(0, 80)}`); return text.replace(from, to); };
const scoped = (css) => css.replace(/:root,\s*\.(light|dark)/g, '.$1').replaceAll(':root.dark', '.dark').replaceAll(':root.light', '.light').replaceAll(':root', ':where(#win)');
let kit = scoped(read('kit/kit.css')), design = scoped(read('one-frame/design.css'));
kit = must(kit, 'html, body { margin: 0; height: 100%; background: var(--background); color: var(--ink1); }', 'body { margin: 0; }');
kit = must(kit, 'body { font: 400 12px/18px var(--sans);', '#win { font: 400 12px/18px var(--sans);');
kit = must(kit, 'url("bb-assets/inter.woff2")', `url("data:font/woff2;base64,${fs.readFileSync(`${S}/kit/inter.woff2`).toString('base64')}")`);
design = must(design, 'body { background: var(--ground); color: var(--tx); font: 400 14px/20px var(--sans); }', '#win { background: var(--ground); color: var(--tx); font: 400 14px/20px var(--sans); }');
design = must(design, '#win { height: 100vh; overflow: hidden;', '#win { overflow: hidden;');
if (/\b100vh\b/.test(design)) throw new Error('a viewport height is left in the design');
kit = kit.replaceAll('100vh', '100%');
const code = ['kit/kit.js', 'one-frame/asks.js', 'one-frame/app.js', 'one-frame/today.js', 'one-frame/player.js'].map(read);
code[0] = must(code[0], "document.documentElement.classList.add(q.get('theme') === 'light' ? 'light' : 'dark');", '');
const used = new Set([...code.join('\n').matchAll(/['"]([A-Z][A-Za-z0-9]+)['"]/g)].map((m) => m[1]));
const box = {}; new Function('window', read('kit/icons.js'))(box);
const icons = Object.fromEntries(Object.entries(box.BB_ICONS).filter(([k]) => used.has(k)));
const css = [scoped(read('kit/bb-vars.css')), scoped(read('kit/tokyonight.css')), kit, design, read('one-frame/player.css')].join('\n');
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>A leaner visor: the clickable mockup</title><style>${css}</style></head><body>
<div id="player"></div><div id="room"><div id="stage"><div id="win" class="dark"></div></div></div>
<script>window.BB_ICONS=${JSON.stringify(icons)};</script>
${code.map((c) => `<script>${c.replaceAll('</script', '<\\/script')}</script>`).join('\n')}
</body></html>`;
if (!out) throw new Error('usage: node build.mjs <file to write>');
fs.writeFileSync(out, page);
console.log(`${Math.round(page.length / 1024)} KB, ${Object.keys(icons).length} icons`);
