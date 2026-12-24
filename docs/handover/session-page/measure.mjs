// Step 7's check. Reads each text and box of a task's page in the mockup and in visor, and lists what differs. node measure.mjs <tree> <data> <width> [kind ...]
import fs from 'node:fs'; import { createRequire } from 'node:module';
const [tree, data, w, ...only] = process.argv.slice(2); const width = Number(w), phone = width < 500; const { chromium } = createRequire(`${tree}/ui-gallery/fast.mjs`)('playwright-core');
const ROOT = new URL('.', import.meta.url).pathname; const { threads } = JSON.parse(fs.readFileSync(`${data}/seeded.json`, 'utf8'));
const KINDS = { plan: ['refund', 'heavy-plan'], built: ['report', 'built'], question: ['credits', 'interview'], go: ['backfill', 'go'], merge: ['bay', 'x-merge-ready'], open: ['prices', 'pulls'], post: ['hours', 'replies'], send: ['gift', 'message'], answer: ['reminders', 'understanding'], agree: ['stripe', 'answer'], waiting: ['tv', 'waiting-review'] };
const read = (rootSel, asideSel) => {
  const cx = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); const rgb = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].map((n, i) => i === 3 ? n : Math.round(n / 4) * 4).join(' '); };
  const out = { texts: [], boxes: [] };
  for (const [where, sel] of [['sheet', rootSel], ['side', asideSel]]) {
    const root = [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().height > 0); if (!root) { out.texts.push({ where, text: `(no ${sel})` }); continue; }
    const base = root.getBoundingClientRect();
    for (const el of [root, ...root.querySelectorAll('*')]) {
      const s = getComputedStyle(el), r = el.getBoundingClientRect(); if (!r.width || !r.height || s.visibility === 'hidden') continue;
      const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
      if (own.length) { const g = document.createRange(); g.selectNode(own[0]); const t = g.getBoundingClientRect(); if (!t.height || own.map((n) => n.textContent.trim()).join('') === '·') continue;
        let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
        out.texts.push({ where, text: own.map((n) => n.textContent.trim()).join(' ').replace(/\s+/g, ' ').replace(/^\d+ (min|h|days)$/, 'AGE').replace(/\d\d:\d\d/g, 'CLOCK'), size: s.fontSize, line: s.lineHeight, weight: s.fontWeight, color: rgb(s.color), opacity: o.toFixed(2), space: s.letterSpacing, x: Math.round(t.left - base.left), y: Math.round(t.top - base.top) }); }
      if (el === root || ['BUTTON', 'TEXTAREA', 'INPUT'].includes(el.tagName) || el.getAttribute('role') === 'checkbox') out.boxes.push({ where, name: el === root ? 'ROOT' : (el.getAttribute('aria-label') || el.textContent || el.placeholder || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 50), h: Math.round(r.height), wide: Math.round(r.width), x: Math.round(r.left - base.left), radius: s.borderRadius, bg: rgb(s.backgroundColor), border: s.borderTopWidth === '0px' ? 'none' : `${s.borderTopWidth} ${rgb(s.borderTopColor)}`, pad: s.padding });
    } }
  return out; };
const b = await chromium.launch({ channel: 'chrome' }); const ctx = await b.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, colorScheme: 'dark' });
const list = Object.entries(KINDS).filter(([k]) => !only.length || only.includes(k));
const reports = {}; let rest = [...list];
await Promise.all(Array.from({ length: 4 }, async () => { while (rest.length) { const [kind, [mockId, seed]] = rest.shift();
  const p = await ctx.newPage(); await p.goto(`file://${ROOT}mockup.html?scene=all&theme=dark${phone ? '&bare=1' : ''}#/task/${mockId}`); await p.waitForTimeout(400);
  if (!phone) { await p.locator(`[data-go="task/${mockId}"]`).first().click(); await p.waitForTimeout(400); }
  if (phone) { const page = await p.evaluate(`(${read})('.sheet', '.none')`); await p.locator('.bbp-bar .ti').first().click(); await p.waitForTimeout(400); const col = await p.evaluate(`(${read})('.none', '.ctx')`); var both = { texts: [...page.texts, ...col.texts].filter((t) => !t.text.startsWith('(no')), boxes: [...page.boxes, ...col.boxes] }; }
  const mock = both ?? await p.evaluate(`(${read})('.sheet, .ph .page, .ph', '.ctx')`); const html = process.env.DUMP ? await p.evaluate(() => document.querySelector('.sheet')?.parentElement?.outerHTML.slice(0, 3000)) : null; await p.close(); if (html) console.log(html);
  const q = await ctx.newPage(); if (!phone) await q.setViewportSize({ width: 1360, height: 820 }); await q.goto(`http://127.0.0.1:38970/plugins/visor/task/${threads[seed]}`); await q.locator('[data-sheet]').first().waitFor({ state: 'attached', timeout: 20000 }); await q.waitForTimeout(1500);
  const hide = q.locator('button[aria-label^="Hide right panel"]'); if (!phone && await hide.first().waitFor({ timeout: 4000 }).then(() => true, () => false)) { await hide.first().click(); await q.waitForTimeout(600); }
  let mine = await q.evaluate(`(${read})('[data-sheet]', 'aside[aria-label="About the task"]')`); if (phone) { await q.goto(`http://127.0.0.1:38970/plugins/visor/task/${threads[seed]}/about`); await q.locator('aside[aria-label="About the task"] ol').first().waitFor(); await q.waitForTimeout(1200); const col = await q.evaluate(`(${read})('.none', 'aside[aria-label="About the task"]')`); mine = { texts: [...mine.texts, ...col.texts].filter((t) => !t.text.startsWith('(no')), boxes: [...mine.boxes, ...col.boxes] }; } await q.close();
  const lines = []; let last = null;
  for (const m of mock.texts) { const v = mine.texts.find((t) => t.where === m.where && t.text === m.text && !t.used); if (!v) { lines.push(`  only mockup [${m.where}] ${m.text.slice(0, 90)} (${m.size}/${m.line} ${m.weight})`); continue; } v.used = true;
    const d = ['size', 'line', 'weight', 'color', 'opacity', 'space'].filter((k) => m[k] !== v[k] && !(k === 'space' && Math.abs(parseFloat(m[k]) - parseFloat(v[k])) < 0.05)).map((k) => `${k} ${m[k]} -> ${v[k]}`); if (Math.abs(m.x - v.x) > 1) d.push(`x ${m.x} -> ${v.x}`);
    if (last && last.m.where === m.where) { const gm = m.y - last.m.y, gv = v.y - last.v.y; if (Math.abs(gm - gv) > 1) d.push(`gap after "${last.m.text.slice(0, 25)}" ${gm} -> ${gv}`); } last = { m, v };
    if (d.length) lines.push(`  [${m.where}] "${m.text.slice(0, 45)}": ${d.join('; ')}`); }
  for (const t of mine.texts) if (!t.used) lines.push(`  only visor [${t.where}] ${t.text.slice(0, 90)} (${t.size}/${t.line} ${t.weight})`);
  for (const m of mock.boxes) { const v = mine.boxes.find((t) => t.where === m.where && !t.used && t.name.slice(0, 12) === m.name.slice(0, 12)); if (!v) { lines.push(`  box only mockup [${m.where}] ${m.name}: ${JSON.stringify(m)}`); continue; } v.used = true; const d = ['h', 'wide', 'radius', 'bg', 'border', 'pad'].filter((k) => k === 'h' || k === 'wide' ? Math.abs(m[k] - v[k]) > 1 : m[k] !== v[k]).map((k) => `${k} ${m[k]} -> ${v[k]}`); if (d.length) lines.push(`  box [${m.where}] ${m.name}: ${d.join('; ')}`); }
  for (const t of mine.boxes) if (!t.used) lines.push(`  box only visor [${t.where}] ${t.name}`);
  reports[kind] = lines; } }));
for (const [kind] of list) { console.log(`== ${kind} ${width}`); console.log(reports[kind].join('\n')); }
await b.close();
