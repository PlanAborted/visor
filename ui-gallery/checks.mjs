// The gallery's checks on what the browser drew, read from the DOM of the visor plugin's own regions. Both paths use
// them: the full gallery on a practice bb (gallery.mjs) and the fast one on panes drawn from fixtures.
//
// The checks guard against honest layout mistakes:
// - overflow: an element spills 2 px or more out of its parent's box, or past the viewport;
// - moved: a first press of a two-press control moves it, or any other control, by more than 1 px;
// - faint: a text on a sheet (data-sheet) reads under 4.5:1 on its ground, its press not off and nothing on it moving; bb's own renderers are
//   left out, as below.
// - contrast order: empty text (an EmptyState, data-empty, or a line that starts "Nothing") is brighter than the
//   heading over it;
// - target: at 390 wide, a control is under 44 px tall (an inline link in prose is exempt).
// - cut: inside a draft (data-draft: a review's draft), a box clips its text; or on a task row, a name of two lines
//   runs into the sentence under it.
// - heading: inside a document bb renders, a heading is larger than the document's body text.
// - order: in a pane or a page, a heading of the plugin's own (h1 to h4, or role heading) is smaller, lighter or of
//   lower contrast than the first body text after it, so it reads quieter than what it heads. The sidebar is not a
//   pane: its group headings (On you's Decide, Answer, Do) are a third level the pane type scale does not set yet.
//   A heading is read from its longest text (not a number or a count beside it). Body text is plain prose: no
//   heading, control or link holds it, and it is not bold (a title under its label is not body).
// - drawing: a page a frame of the plugin draws (an answer's mockup) runs past the frame or scrolls in it, the frame leaves room empty, or a picture in it does not load.
// - doubled: one region shows the same working line (a spinner and its text) twice.
// - host: inside bb's own renderer (data-host-component), an element spills 2 px or more past the renderer's box with
//   no box between them that clips it (a wide table that runs out of its pane).
// - zoom: on a phone (390 wide, or 844 wide held sideways), a field (an input or a textarea) has text under 16 px,
//   which makes the iPhone zoom in when it gets the cursor.
// - folded: as first seen, a seed's Build sheet, once it draws the steps (data-step), shows fewer than the seed holds: a fold hides some.
// - picture: with its folds open, a seed's Evaluate sheet shows a number of pictures (data-picture) other than its report
//   holds: one is lost, or drawn twice; as first seen, a seed's Intent sheet that names its count
//   (intentPictures) shows another number, so a mock is hidden or drawn twice. And on any pane, a picture source's line in view (the
//   grounding's "Page: " line, or a "File: " line whose path is an image) holds no picture (data-picture) in view
//   under it, nor says it shows beside its answer (data-picture-elsewhere): the screenshot or the mock is hidden.
//   And a picture that does not load, but one its sample means to be gone (pictures.mjs, isGone).
// - unpressed: a question draws its fixed answers as a table (headed "If you answer") instead of one pick per answer.
// - off centre: a press that centres its content (justify-content center) draws its shown label, text, icons and
//   marks together, more than 1 px left or right of its centre: a label of a two-press act laid beside its hidden Confirm and Working….
// - diagram text: at 390 wide, a diagram drawn in the pane (bb's Mermaid, its SVG) shows text under 11 px: the plugin
//   draws it too small to read in place, where it must open it full screen instead.
// - fold: a press that opens something in place (aria-expanded) is not the design system's one fold (app/ui/Fold.tsx,
//   data-fold-row), or that fold is under 44 px tall or narrower than the place it stands in. A press that names what it
//   opens (aria-controls: a field, a column) or opens a menu (aria-haspopup), or that stands in bb's title bar, is no fold.
// - open fold: a text of an open fold's content is drawn as large and as bold as its title: its reader cannot tell a
//   title from a line inside it. measureFold holds how it opens: the row and all above it stay, nothing is drawn around it,
//   and its title stays in view on one line while its content is read.
// - room: at a phone's two real heights, an ask's sheet leaves its decision under 75 percent of the screen (64 for a one-way act, whose bar holds the row to tick), bb's bar
//   counted and a task's way back at the top (app/TaskWay.tsx) counted as the decision's, or more than 12 px empty under its lowest press. A bar that holds a field the user types in is left out.
// - nested: on a sheet, a fold stands in a fold: every part opens one level deep.
// - twice: a sheet says the same words, 15 letters or more, in two places, but for the state of two rows of one list, or of the task list.
// - edge: on a phone, words on a sheet start off the one words' edge, or a sign off its own edge before it. What a fold
//   holds has its edge FOLD_INSET further in, and nothing between the two is an edge. A box, a
//   drawing, a table and bb's own renderers have edges of their own.
// - bare: the heading of a sheet's part, or the title of an open fold, has nothing under it.
// - marks: a text outside code, a field and bb's own renderers shows raw Markdown (RAW_MARKS): stars, backticks, a link's
//   address, a list run into one line. Its writer's words were drawn as they came (read/spoken.ts makes them plain).
// - sign: a sign on a sheet (a check mark, a bullet, an arrow, a radio) stands off the middle of the first line of its words.
// - space: on a sheet, a title and what it heads are not 8 px apart, two items not 12, or two parts not 32 (24 in a fold);
//   or a question and its first answer not 8, two answers not 4, or two questions not 40.
// - style: a text on a sheet has a size that is none of its four styles.
// bb's own renderers inside a pane (data-host-component: Markdown, Mermaid, a diff) are bb's to lay out, and skipped
// by every check but heading, which reads the type scale the plugin sets on a Markdown document, host, which reads
// the box the plugin gives the renderer, and diagram text, which reads the size the plugin's box draws a diagram at.
import fs from 'node:fs';
import path from 'node:path';
import { isGone } from './pictures.mjs';

export const MIN_TARGET = 44;
/** Ends the name of a capture whose reads fail on purpose (fast.mjs, AWAY), so none of its pictures shows. */
export const AWAY_NAME = '-away';
/** The longest a tab may take to draw from what the window holds, while a read of its task has not landed. */
export const LAG_DRAW_MS = 2000;
/** How far what a fold holds stands in from its title on a phone, in px (INSET in the plugin's app/ui/columns.ts). */
const FOLD_INSET = 16;
/** The iPhone zooms in on a field that gets the cursor when its text is under this size, in px. */
export const FOCUS_ZOOM_BELOW = 16;
/** A phone held sideways (an iPhone's long side): the zoom check reads each phone full capture again this wide. */
export const SIDEWAYS_WIDTH = 844;
/** The least contrast of a sheet's text on its ground: WCAG 2.2 AA (1.4.3) for text under 24 px, and a sheet's largest is 22. */
export const MIN_SHEET_CONTRAST = 4.5;
/**
 * Markdown that a text outside code and bb's own renderers shows as written: words in backticks or in a pair of marks,
 * a link, a tag with its end, a line of bb's own, a table's row, and a list or a heading run into the text. A file's
 * pattern (src/**, *.md) and a sum (2 * 3) are no marks.
 */
export const RAW_MARKS = new RegExp([
  /`[^`]+`|~~[^~\s][^~]*~~|<([a-z]\w*)[^<>]*>[^<>]*<\/\1>/,
  /(?<![\p{L}\p{N}_*/}-])\*\*(?![\s,)*])[^*]*[^*\s/]\*\*(?![\p{L}\p{N}_*]|[./]\S)|(?<=[\p{L}_/-])\*\*(?=[\p{L}\p{N}])[^*]+\*\*/,
  /(?<![\p{L}\p{N}_*/}-])\*(?![\s*./,)])[^*]*[^*\s]\*(?![\p{L}\p{N}*])|(?<![\p{L}\p{N}_/.-])_(?![\s_])[^_]*[^_\s]_(?![\p{L}\p{N}_])/,
  /\[[^[\]]+\]\([^\s()]+\)|(?<![\w:])::[a-z][\w-]*[[{]|\|\s*:?-{3,}|[:.] [-*] (?=\S)|^#{1,6} \S/,
].map((each) => each.source).join('|'), 'u');
/** The smallest text a phone shows, in px: Apple's Human Interface Guidelines set Caption 2, their smallest, at 11 pt. */
export const MIN_DIAGRAM_TEXT = 11;
/** The heights a phone shows an ask at, in px: the whole screen, and Safari's with its bar drawn. */
export const ASK_HEIGHTS = [844, 714];
/** The least share of the screen the decision scrolls in, so the bar and the title never leave it a strip. */
export const MIN_ASK_ROOM = 0.75;
/** The same for a one-way act: the row to tick, which names what it reaches, stays in sight over its press. */
export const MIN_ACT_ROOM = 0.64;
/** The most empty px under the lowest press of an ask, on a screen with no home line. */
export const MAX_ASK_FOOT = 12;
/** The task list's groups open upward from its foot (Dock.tsx), with no fold of a page. */
const OWN_FOLDS = new Set(['sidebar']);
/** How far under MIN_DIAGRAM_TEXT a size may read and still pass: a drawing scaled to a fraction rounds its text. */
const DIAGRAM_TEXT_ROUNDING = 0.05;

/**
 * The words a pane shows open, as first seen: the visible text of the plugin's regions, less what bb draws as
 * code or a drawing (a pre, an svg: Mermaid's source and its picture).
 */
export function openWords(page) {
  return page.evaluate(() => {
    const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    let words = 0;
    for (const root of document.querySelectorAll('[data-bb-plugin="visor"]')) {
      if (root.parentElement.closest('[data-bb-plugin="visor"]')) continue;
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const el = walk.currentNode.parentElement;
        if (!el.closest('pre, svg') && shown(el)) words += walk.currentNode.textContent.split(/\s+/).filter(Boolean).length;
      }
    }
    return words;
  });
}

/**
 * Opens a group at the foot of the task list by its key, once its motion ended; false when the list draws no such group.
 * On a phone the Overview under the sidebar draws the same groups in its page, which are not at the foot.
 */
export async function showGroup(page, key) {
  const press = page.locator(`[data-dock] [data-dock-group="${key}"] h2 button`);
  if ((await press.count()) === 0) return false;
  if ((await press.getAttribute('aria-expanded')) === 'false') await press.click();
  await page.evaluate(() => Promise.all(document.querySelector('[data-dock]').getAnimations({ subtree: true }).map((each) => each.finished.catch(() => {}))));
  return true;
}

/**
 * What goes wrong as the groups at the foot of the task list open, close and turn back half way: a row of the room
 * above that moves, a list that scrolls, a name that does not come back to its place, a jump in place of a slide, or
 * an open group that takes more than half of the list. Every group is shut at the start and at the end.
 */
export function measureDock(page) {
  return page.evaluate(async () => {
    const wrong = [];
    const still = document.querySelector('style[data-still]');
    still.disabled = true;
    const frame = () => new Promise(requestAnimationFrame);
    const live = document.querySelector('[data-list-live]'), dock = document.querySelector('[data-dock]');
    const presses = [...dock.querySelectorAll('h2 button')];
    const top = (el) => el.getBoundingClientRect().top;
    const slides = () => dock.getAnimations({ subtree: true }).filter((each) => each instanceof CSSTransition);
    const stop = () => { for (const each of slides()) each.pause(); };
    // A slide is stopped in the task of its press: on a busy Mac two frames can take longer than the whole slide.
    const press = async (button) => { button.click(); await null; stop(); await frame(); stop(); await frame(); };
    const half = () => { for (const each of slides()) each.currentTime = each.effect.getComputedTiming().duration / 2; };
    const end = async () => { for (const each of slides()) each.finish(); await frame(); await frame(); };
    for (const open of presses.filter((each) => each.getAttribute('aria-expanded') === 'true')) { await press(open); await end(); }
    const rows = [...live.querySelectorAll('[data-task-row], h2, textarea')], were = rows.map(top), names = presses.map(top), from = live.scrollTop;
    const holds = (when) => {
      const at = rows.findIndex((row, index) => Math.abs(top(row) - were[index]) > 0.5);
      if (at !== -1) wrong.push(`"${rows[at].textContent.trim().slice(0, 30)}" moves ${Math.round(top(rows[at]) - were[at])} px ${when}`);
      if (Math.abs(live.scrollTop - from) > 0.5) wrong.push(`the list scrolls ${when}`);
    };
    const back = (when) => presses.forEach((each, index) => { if (Math.abs(top(each) - names[index]) > 0.5) wrong.push(`"${each.textContent}" stands ${Math.round(top(each) - names[index])} px off its place ${when}`); });
    for (const [index, button] of presses.entries()) {
      const name = button.firstElementChild.textContent;
      await press(button);
      if (!slides().some((each) => each.transitionProperty === 'grid-template-rows')) wrong.push(`${name} jumps open: nothing slides`);
      half(); holds(`as ${name} opens`);
      // Turned back on the way, it goes back from where it stands.
      const there = top(button);
      await press(button);
      for (const each of slides()) each.currentTime = 0;
      if (Math.abs(top(button) - there) > 1) wrong.push(`${name} jumps ${Math.round(top(button) - there)} px when it is turned back on the way`);
      await end(); back(`once ${name} turned back`);
      await press(button); await end(); holds(`with ${name} open`);
      if (top(button) >= names[index] - 1) wrong.push(`${name} does not rise as it opens`);
      const share = button.closest('[data-dock-group]').querySelector('[data-dock-rows]').getBoundingClientRect().height / (live.parentElement.getBoundingClientRect().height);
      if (share > 0.5) wrong.push(`${name} takes ${Math.round(share * 100)} percent of the list`);
      await press(button); half(); holds(`as ${name} shuts`); await end(); back(`once ${name} shut`);
    }
    still.disabled = false;
    return wrong;
  });
}

/**
 * How much of a phone's screen the first ask's sheet leaves its decision, at each of ASK_HEIGHTS, and the empty px
 * under its lowest press. Empty when no ask is in view or its bar holds a field. The share is
 * of the whole screen, over which the fast gallery keeps the 48 px of bb's own bar empty, and the row of a task's way back counts
 * as the decision's: it stays in view by the user's ask, and its 44 px are no licence for the rest to grow. The frame is back to its size after.
 */
export function askRooms(page) {
  return page.evaluate((heights) => {
    const sheet = [...document.querySelectorAll('[data-bb-plugin="visor"] [data-sheet="asks"]')].find((each) => each.getBoundingClientRect().height > 0);
    const bar = sheet?.querySelector('[data-sheet-bar]');
    const frame = document.getElementById('frame');
    if (!frame || !bar || bar.querySelector('textarea, input')) return [];
    const bottom = frame.style.bottom;
    // The frame is shortened, not the window: a window that changes its size leaves a phone's next picture drawn twice over.
    const way = document.querySelector('[data-bb-plugin="visor"] nav[aria-label="Back"]')?.getBoundingClientRect().height ?? 0;
    const rooms = heights.map((height) => {
      frame.style.bottom = `${innerHeight - height}px`;
      const presses = [...bar.querySelectorAll('button, a')].map((each) => each.getBoundingClientRect()).filter((box) => box.height > 0);
      const room = (sheet.querySelector('[data-sheet-body]').getBoundingClientRect().height + way) / height;
      return { height, act: bar.querySelector('[data-target]') !== null, room: +room.toFixed(3), foot: presses.length === 0 ? 0 : Math.round(height - Math.max(...presses.map((box) => box.bottom))) };
    });
    frame.style.bottom = bottom;
    return rooms;
  }, ASK_HEIGHTS);
}

/** bb's title bar on a page: what opens in it is no fold. */
const TITLE_BAR = '[data-testid="app-page-header-content-row"]';

/** Opens every closed disclosure inside the plugin's regions, one level deep; gives back how many it opened. */
export function openDisclosures(page) {
  return page.evaluate((bar) => {
    let n = 0;
    for (const root of document.querySelectorAll('[data-bb-plugin="visor"]')) {
      for (const d of root.querySelectorAll('details:not([open])')) { d.open = true; n++; }
      for (const b of root.querySelectorAll('button[aria-expanded="false"]:not([aria-haspopup])')) { if (!b.closest('h2') && !b.closest(bar)) { b.click(); n++; } }
    }
    return n;
  }, TITLE_BAR);
}

/**
 * The diagram text a phone shows in the plugin's regions under MIN_DIAGRAM_TEXT, as drawn: an SVG's text at its font
 * size times the scale the SVG is drawn at. A drawing held hidden (aria-hidden: one a row opens full screen) is skipped.
 */
export function diagramText(page) {
  return page.evaluate(({ least, rounding }) => {
    const small = [];
    for (const svg of document.querySelectorAll('[data-bb-plugin="visor"] [data-host-component] svg')) {
      if (svg.closest('[aria-hidden="true"]') || svg.parentElement.closest('svg')) continue;
      const texts = [...svg.querySelectorAll('text, foreignObject *')].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
      for (const el of texts) {
        const box = el.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        const m = (el.closest('foreignObject') ?? el).getScreenCTM();
        const px = parseFloat(getComputedStyle(el).fontSize) * Math.hypot(m.a, m.b);
        if (px < least - rounding) { small.push({ label: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), px: +px.toFixed(1) }); break; }
      }
    }
    return small;
  }, { least: MIN_DIAGRAM_TEXT, rounding: DIAGRAM_TEXT_ROUNDING });
}

/**
 * The craft rules of a sheet, read from what the browser drew (docs/research/ui-redesign/craft.md): its two edges, its
 * signs against the first line of their words, its spaces and its styles of text. `phone`: the edges are read there
 * alone, as a wide sheet has a third column. What stands in a box, in bb's own renderer, in a table or in a drawing has
 * an edge of its own, and a press has the padding that makes it tall.
 */
export function craftOf(page, phone) {
  return page.evaluate(({ phone, type, inset }) => {
    // bb draws a window narrower than 768 px in the phone's type.
    const sizes = innerWidth < 768 ? type.phone : type.desk;
    const out = [];
    const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const said = (el) => el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40);
    const near = (one, other, by = 1) => Math.abs(one - other) <= by;
    for (const body of document.querySelectorAll('[data-bb-plugin="visor"] [data-sheet-body]')) {
      if (!shown(body)) continue;
      const sheet = body.closest('[data-sheet]');
      const own = (el) => el.closest('[data-sheet-body]') === body;
      const add = (rule, says, label) => out.push({ rule, says, label });
      const nestedIn = [...body.querySelectorAll('[data-fold-body] [data-fold-row]')].filter(shown);
      for (const row of nestedIn) add('nested', `a fold stands in a fold`, said(row));
      const boxed = (el) => { for (let e = el; e && e !== body; e = e.parentElement) { const cs = getComputedStyle(e); if (parseFloat(cs.borderLeftWidth) > 0 || (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && !e.matches('[data-selected]'))) return true; } return false; };
      // The task list under a phone's one ask keeps the list's own edges, as in the sidebar.
      const apart = (el) => el.closest('[data-host-component], [data-list-flat], svg, pre, table, figure, textarea') !== null || boxed(el);
      const texts = [];
      const walk = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const node = walk.currentNode, el = node.parentElement;
        if (!node.textContent.trim() || !shown(el) || el.closest('.sr-only, [aria-hidden=true]')) continue;
        const range = document.createRange(); range.selectNodeContents(node);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
        if (rects.length === 0) continue;
        if (!el.closest('[data-host-component], svg, pre')) {
          const cs = getComputedStyle(el), size = parseFloat(cs.fontSize);
          if (!sizes.includes(size)) add('style', `${size} px text, not one of ${sizes.join(', ')}`, said(el));
        }
        if (own(el)) texts.push({ el, rects, first: rects[0], last: rects.at(-1) });
      }
      // The same words in two places of one sheet. A press can name what it opens.
      const blocks = new Map();
      for (const { el } of texts) {
        // Two repos of one change can stand on a branch of the same name: each names its own. Two rows of a table can
        // hold one value, and two outcomes of a rule can replace the same one.
        if (el.closest('[data-host-component], [data-branch], [data-against], td, svg, pre, figure, button, a, h3, h4')) continue;
        let block = el; while (getComputedStyle(block).display.startsWith('inline') && block.parentElement !== body) block = block.parentElement;
        blocks.set(block, block.textContent.trim().replace(/\s+/g, ' ').replace(/[.?!]$/, ''));
      }
      const seen = new Map();
      for (const [block, words] of blocks) {
        if (words.length < 15) continue;
        const before = seen.get(words), list = block.closest('[data-proof], [data-letters], [data-row-state]') && block.closest('ul');
        const [task, other] = [block, before].map((each) => each?.closest('[data-row-say], [data-row-fact]')?.closest('[data-task-row]'));
        // Two rows of one list, or of the task list, can stand the same way: that is their state, and no line of its own.
        if (before && !(task && other && task !== other) && !(list && before.closest('[data-proof], [data-letters], [data-row-state]') && before.closest('ul') === list)) add('twice', 'says the same twice', words.slice(0, 60));
        seen.set(words, block);
      }
      const overlaps = (a, b) => a.top < b.bottom - 2 && a.bottom > b.top + 2;
      const cs = getComputedStyle(body);
      const words = body.getBoundingClientRect().left + parseFloat(cs.paddingLeft);
      // Each step in, a fold's content or the cases of one outcome, moves the edge once more.
      const edgeOf = (el) => { let at = words; for (let e = el.closest('[data-fold-inside]'); e && body.contains(e); e = e.parentElement.closest('[data-fold-inside]')) at += inset; return at; };
      const starts = texts.filter(({ el, first }) => !el.closest('[data-sign]') && !texts.some((other) => other.first !== first && !other.el.closest('[data-sign]') && other.rects.some((rect) => overlaps(rect, first) && rect.right <= first.left + 1)));
      if (phone) for (const { el, first } of starts) if (!apart(el) && !near(first.left, edgeOf(el), 1.5)) add('edge', `words start ${Math.round(first.left - edgeOf(el))} px off the words' edge`, said(el));
      // A sign is a small drawing with words after it on its line, and none before it.
      const signs = [...body.querySelectorAll('svg, span:empty')].filter((el) => shown(el) && !el.parentElement.closest('svg, [data-host-component], pre') && !apart(el) && el.getBoundingClientRect().width <= 24);
      for (const sign of signs) {
        const box = sign.getBoundingClientRect();
        const middle = (box.top + box.bottom) / 2;
        const after = texts.filter(({ el, first }) => first.left >= box.right - 1 && first.left - box.right < 40 && first.top < box.bottom && first.bottom > box.top && !el.closest('[data-sign]')).sort((a, b) => a.first.left - b.first.left)[0];
        if (!after || texts.some(({ el, first }) => overlaps(first, box) && first.right <= box.left + 1 && !el.closest('[data-sign]'))) continue;
        const off = middle - (after.first.top + after.first.bottom) / 2;
        if (Math.abs(off) > 1.25) add('sign', `a sign stands ${Math.abs(off).toFixed(1)} px ${off < 0 ? 'over' : 'under'} the middle of its first line`, said(after.el));
        // Its middle, as a drawing that turns has another box: 19 px before the words.
        const before = edgeOf(sign) - (box.left + box.right) / 2;
        if (phone && !near(before, 19, 2)) add('edge', `a sign's middle is ${Math.round(before)} px before the words, not 19`, said(after.el));
      }
      // Spaces: a title and what it heads, two items, two parts.
      const inner = (el) => { const r = el.getBoundingClientRect(), c = getComputedStyle(el); return { top: r.top + parseFloat(c.paddingTop) + parseFloat(c.borderTopWidth), bottom: r.bottom - parseFloat(c.paddingBottom) - parseFloat(c.borderBottomWidth) }; };
      const press = (el) => el.closest('button, a, [role=radio]') !== null;
      const lines = texts.filter(({ el }) => !apart(el));
      const lineHeight = (el) => parseFloat(getComputedStyle(el).lineHeight);
      const top = ({ el, first }) => (first.top + first.bottom) / 2 - lineHeight(el) / 2;
      const bottom = ({ el, last }) => (last.top + last.bottom) / 2 + lineHeight(el) / 2;
      for (const head of body.querySelectorAll('h4')) {
        if (!shown(head) || apart(head)) continue;
        const part = head.closest('section'); if (!part) continue;
        const mine = lines.filter(({ el }) => head.contains(el)); if (mine.length === 0) continue;
        const next = lines.filter((each) => part.contains(each.el) && !head.contains(each.el) && top(each) >= bottom(mine[0]) - 1).sort((a, b) => top(a) - top(b))[0];
        const boxedFirst = texts.some((each) => part.contains(each.el) && !head.contains(each.el) && apart(each.el) && next && each.first.top < next.first.top);
        // A picture, a box or a drawing between them has an edge of its own.
        const first = head.nextElementSibling ?? head.parentElement.nextElementSibling;
        if (next && !boxedFirst && !press(next.el) && first && !apart(first.querySelector('*') ?? first)) { const gap = top(next) - Math.max(...mine.map(bottom)); if (!near(gap, 8, 1.5) && !near(gap, 4, 1.5)) add('space', `${Math.round(gap)} px between a title and what it heads, not 8`, said(head)); }
        const above = lines.filter((each) => !part.contains(each.el) && bottom(each) <= top(mine[0]) + 1).sort((a, b) => bottom(b) - bottom(a))[0];
        // An open fold ends on more space than parts stand apart by.
        if (above && !press(above.el) && above.el.closest('[data-fold-inside]') === part.closest('[data-fold-inside]') && part.previousElementSibling && !apart(part.previousElementSibling)) { const gap = top(mine[0]) - bottom(above); if (!near(gap, 32, 1.5) && !near(gap, 24, 1.5) && gap < 60) add('space', `${Math.round(gap)} px between two parts, not 32 or 24`, said(head)); }
      }
      // A question and its answers: 8 px from the question to the first answer's box, picked or not, 4 between two boxes,
      // and 40 between two questions, with the one hairline there.
      for (const question of body.querySelectorAll('[data-question]')) {
        if (!shown(question)) continue;
        const head = question.querySelector('h4'), boxes = [...question.querySelectorAll('[role=radio], [role=checkbox]')].map((el) => el.getBoundingClientRect());
        if (head && boxes[0]) { const gap = boxes[0].top - head.getBoundingClientRect().bottom; if (!near(gap, 8, 1)) add('space', `${Math.round(gap)} px between a question and its first answer, not 8`, said(head)); }
        for (const [index, box] of boxes.entries()) if (index > 0 && !near(box.top - boxes[index - 1].bottom, 4, 1)) add('space', `${Math.round(box.top - boxes[index - 1].bottom)} px between two answers, not 4`, said(head ?? question));
        const above = question.previousElementSibling;
        if (above?.matches('[data-question]') && head) { const gap = head.getBoundingClientRect().top - above.getBoundingClientRect().bottom; if (!near(gap, 40, 1)) add('space', `${Math.round(gap)} px between two questions, not 40`, said(head)); }
      }
      for (const item of body.querySelectorAll('ul > li + li')) {
        const before = item.previousElementSibling;
        if (!shown(item) || !shown(before) || apart(item) || item.closest('[data-letters]')) continue;
        const gap = inner(item).top - inner(before).bottom;
        if (!near(gap, 12, 1)) add('space', `${Math.round(gap)} px between two items, not 12`, said(item));
      }
    }
    return out;
  }, { phone, inset: FOLD_INSET, type: { phone: [22, 16, 14], desk: [20, 16, 14, 13] } });
}

/** What the checks read from the page, in the plugin's own regions; touch says the page is a phone's. */
export async function collect(page, minTarget, touch = minTarget > 0) {
  // Diagram text is read on a phone held upright, where minTarget is set: sideways, a phone is as wide as a desk.
  const small = minTarget > 0 ? await diagramText(page) : [];
  const read = await page.evaluate(({ minTarget, touch, zoomBelow, leastContrast, titleBar, rawMarks }) => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const rgba = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); const [r, gg, b, a] = g.getImageData(0, 0, 1, 1).data; return [r, gg, b, a / 255]; };
    const lum = ([r, gg, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(gg) + 0.0722 * f(b); };
    const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0.5) return c; } return [24, 24, 24, 1]; };
    const opacityOf = (el) => { let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };
    const effective = (el) => { const fg = rgba(getComputedStyle(el).color); const bg = bgOf(el); const a = fg[3] * opacityOf(el); return [0, 1, 2].map((i) => Math.round(fg[i] * a + bg[i] * (1 - a))); };
    const contrast = (el) => { const L1 = lum(effective(el)), L2 = lum(bgOf(el)); return +((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)).toFixed(2); };
    const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const where = (el) => { const parts = []; for (let e = el; e && parts.length < 4 && !e.matches('[data-bb-plugin="visor"]'); e = e.parentElement) parts.unshift(e.tagName.toLowerCase() + (e.getAttribute('role') ? `[${e.getAttribute('role')}]` : '')); return parts.join('>'); };
    const label = (el) => (el.getAttribute('aria-label') || el.textContent || el.value || el.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    // An ancestor that clips its overflow and ends inside the viewport hides what lies past it (a truncated title).
    const clippedInView = (el) => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).overflowX !== 'visible' && e.getBoundingClientRect().right <= innerWidth + 2) return true; return false; };
    const isControl = (el) => { const tag = el.tagName.toLowerCase(); const role = el.getAttribute('role'); return ['button', 'input', 'textarea', 'select', 'summary'].includes(tag) || ['button', 'radio', 'checkbox', 'switch', 'tab'].includes(role) || (tag === 'a' && el.hasAttribute('href')); };
    // The small rows under a stage are full-width lines one under the other, 36 px each in the mockup the user approved.
    const SMALL_ROW = 36;
    const HEADS = 'h1,h2,h3,h4,[role=heading]';
    // A control or a field: its text has its own size (a field's is 16 px under a finger), so it is not body text.
    const CONTROLS = 'a, button, label, input, textarea, select, [role=button], [role=radio], [role=checkbox], [role=tab], [role=switch]';
    // Tailwind's font-semibold: text this bold is a title or a heading, not the body under one.
    const BOLD = 600;
    // A text size within half a pixel, or a contrast within 0.05:1, is the same: subpixel sizes and colour rounding.
    const SAME_SIZE = 0.5;
    const SAME_CONTRAST = 0.05;
    // A source's line that shows a picture: a page (its screenshot) or a file whose path is an image. The line's text
    // (a Line's second box) holds the kind, then the path, then what Claude saw.
    const pictured = (li) => li.textContent.startsWith('Page: ') || (li.textContent.startsWith('File: ') && /\.(png|jpe?g|gif|webp)$/i.test(li.children[1]?.children[1]?.textContent.trim() ?? ''));
    // The head of the table a question draws its fixed answers in, when it offers no press per answer.
    const ANSWERS_HEAD = 'If you answer';
    // A press's shown label: its text, icons and marks outside a label laid out hidden (visibility hidden). An icon
    // hidden from a screen reader (aria-hidden) still draws.
    // A label within a pixel of its centre is centred: text boxes land on subpixels.
    const OFF_CENTRE = 1;
    const offCentre = (el) => {
      const cs = getComputedStyle(el);
      if (!/flex|grid/.test(cs.display) || cs.justifyContent !== 'center') return null;
      const hidden = (e) => getComputedStyle(e).visibility === 'hidden';
      const rects = [];
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        if (!walk.currentNode.textContent.trim() || hidden(walk.currentNode.parentElement)) continue;
        const range = document.createRange(); range.selectNodeContents(walk.currentNode);
        rects.push(...range.getClientRects());
      }
      // An icon, or an empty box drawn as a mark (a dot), is part of the label too.
      for (const mark of el.querySelectorAll('svg, img, :empty')) if (!hidden(mark) && !mark.parentElement.closest('svg')) rects.push(mark.getBoundingClientRect());
      const drawn = rects.filter((r) => r.width > 0);
      if (drawn.length === 0) return null;
      const r = el.getBoundingClientRect();
      const middle = (r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft) + r.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight)) / 2;
      const by = (Math.min(...drawn.map((d) => d.left)) + Math.max(...drawn.map((d) => d.right))) / 2 - middle;
      return Math.abs(by) > OFF_CENTRE ? Math.round(by) : null;
    };
    const roots = [...document.querySelectorAll('[data-bb-plugin="visor"]')].filter((r) => !r.parentElement.closest('[data-bb-plugin="visor"]'));
    const out = { overflow: [], faint: [], emptyContrast: [], small: [], zoom: [], cut: [], heading: [], order: [], doubled: [], hostSpill: [], offCentre: [], unpictured: [], failedPictures: [], unpressed: [], marks: [], bare: [], folds: [], opened: [], steps: 0, pictures: 0, regions: 0 };
    for (const root of roots) {
      // A region drawn off screen (the phone's closed sidebar) is read where it opens, not here.
      // A region can be display: contents, with no box of its own: its children's boxes say where it is.
      const boxes = [root, ...root.children].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
      const left = Math.min(...boxes.map((r) => r.left));
      const right = Math.max(...boxes.map((r) => r.right));
      if (boxes.length === 0 || right <= 1 || left >= innerWidth - 1) continue;
      out.regions++;
      // A working line is the nearest box around a spinner that holds text: a region says what Claude does once.
      const lines = [...root.querySelectorAll('.animate-spin')].filter(visible).map((spin) => { let e = spin.parentElement; while (e !== root && !e.textContent.trim()) e = e.parentElement; return label(e); });
      for (const text of new Set(lines.filter((text, i) => lines.indexOf(text) !== i))) out.doubled.push({ label: text });
      out.steps += [...root.querySelectorAll('[data-step]')].filter(visible).length;
      out.pictures += [...root.querySelectorAll('[data-picture]')].filter(visible).length;
      out.failedPictures.push(...[...root.querySelectorAll('[data-picture-failed]')].filter(visible).map((el) => el.dataset.pictureFailed));
      // One in a document has no line of the plugin in its place.
      out.failedPictures.push(...[...root.querySelectorAll('img')].filter((img) => img.complete && img.naturalWidth === 0 && img.currentSrc && visible(img)).map((img) => new URL(img.currentSrc).pathname));
      // A source on a sheet marks that it has a picture to show (app/Grounding.tsx, SourceProof).
      for (const el of root.querySelectorAll('[data-shows-picture]')) {
        if (visible(el) && ![...el.querySelectorAll('[data-picture]')].some(visible)) out.unpictured.push({ label: label(el) });
      }
      for (const row of root.querySelectorAll('button[data-fold-row][aria-expanded="true"]')) {
        const title = row.querySelector('[data-fold-title]');
        if (!visible(row) || !title) continue;
        const weight = (el) => { const cs = getComputedStyle(el); return parseFloat(cs.fontSize) * 1000 + Number(cs.fontWeight); };
        // Its own content alone: a press in it, a fold among them, is a title or an act of its own, and a sheet in it a card of its own.
        const like = [...row.nextElementSibling.querySelectorAll('*')].find((el) => !el.closest('button, a, [data-host-component], svg, pre') && el.closest('[data-sheet]') === row.closest('[data-sheet]') && visible(el)
          && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && weight(el) >= weight(title));
        out.opened.push({ title: label(title), like: like ? label(like) : null });
      }
      // A heading of a sheet's part, or an open fold's title, says that something stands under it.
      const HOLDS = 'img, svg, video, input, textarea, button, [data-picture], [data-host-component]';
      const isBare = (body) => !body.textContent.trim() && !body.querySelector(HOLDS);
      for (const part of root.querySelectorAll('[data-sheet] section')) {
        const headed = part.querySelector(':scope > h4:first-child, :scope > div:first-child > h4:first-child');
        if (headed && visible(part) && [...part.children].slice(1).every(isBare)) out.bare.push({ label: label(part) });
      }
      for (const row of root.querySelectorAll('button[data-fold-row][aria-expanded="true"]')) if (visible(row) && isBare(row.nextElementSibling)) out.bare.push({ label: label(row) });
      for (const li of root.querySelectorAll('li')) {
        if (visible(li) && pictured(li) && ![...li.querySelectorAll('[data-picture], [data-picture-elsewhere]')].some(visible)) out.unpictured.push({ label: label(li) });
      }
      for (const th of root.querySelectorAll('th')) if (visible(th) && th.textContent.trim() === ANSWERS_HEAD) out.unpressed.push({ label: label(th.closest('table')) });
      const texts = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.textContent.trim() && !n.parentElement.closest('[data-host-component], svg, pre, .sr-only') && visible(n.parentElement) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
      while (walk.nextNode()) {
        const { parentElement: el, textContent: words } = walk.currentNode;
        texts.push(el);
        const mark = el.closest('code, textarea') ? null : words.match(new RegExp(rawMarks, 'mu'));
        if (mark) out.marks.push({ what: where(el), label: words.trim().slice(0, 60), mark: mark[0].trim() });
      }
      // A dot between two words is a mark and says nothing.
      const WORDS = /[\p{L}\p{N}]/u;
      // A press that is off is exempt, as WCAG exempts it, and a text in an animation (the blink of a pressed row's item) is read at rest only.
      const animated = (el) => { for (let e = el; e; e = e.parentElement) if (e.getAnimations().some((a) => a.playState === 'running')) return true; return false; };
      for (const el of new Set([...texts, ...[...root.querySelectorAll('[data-sheet] pre')].filter(visible)])) if (el.closest('[data-sheet]') && !el.closest(':disabled') && WORDS.test(el.textContent) && contrast(el) < leastContrast && !animated(el)) out.faint.push({ what: where(el), label: label(el), contrast: contrast(el) });
      for (const h of root.querySelectorAll(HEADS)) {
        if (!visible(h) || h.closest('[data-host-component], [data-sidebar], [data-list-flat], [data-quiet-heading]')) continue;
        const inside = texts.filter((e) => h.contains(e));
        if (inside.length === 0) continue;
        const own = inside.reduce((a, b) => (b.textContent.trim().length > a.textContent.trim().length ? b : a));
        const body = texts.slice(texts.indexOf(inside[inside.length - 1]) + 1).find((e) => !e.closest(HEADS) && !e.closest(CONTROLS) && Number(getComputedStyle(e).fontWeight) < BOLD);
        // What stands after a sheet, or in an open fold beside the heading, has no heading in it.
        if (!body || ['[data-sheet]', '[data-fold-body]'].some((box) => body.closest(box) !== h.closest(box))) continue;
        const [hs, bs] = [getComputedStyle(own), getComputedStyle(body)];
        const read = { label: label(h), size: parseFloat(hs.fontSize), weight: Number(hs.fontWeight), contrast: contrast(own), body: label(body).slice(0, 40), bodySize: parseFloat(bs.fontSize), bodyWeight: Number(bs.fontWeight), bodyContrast: contrast(body) };
        if (read.size < read.bodySize - SAME_SIZE || read.weight < read.bodyWeight || read.contrast < read.bodyContrast - SAME_CONTRAST) out.order.push(read);
      }
      for (const el of root.querySelectorAll('*')) {
        if (!visible(el)) continue;
        // A draft is read in full: no box inside one clips its text. A document's heading never outranks its body.
        const host = el.closest('[data-host-component]');
        if (el.closest('[data-draft]') && !host) {
          const cs = getComputedStyle(el);
          const clips = (axis) => ['hidden', 'clip'].includes(cs[axis]);
          if (el.textContent.trim() && ((clips('overflowX') && el.scrollWidth > el.clientWidth + 1) || (clips('overflowY') && el.scrollHeight > el.clientHeight + 1))) out.cut.push({ what: where(el), label: label(el) });
        }
        // A name of two lines pushes its row's sentence down, never over it.
        const say = el.matches('[data-task-row=asks]') ? el.querySelector('[data-row-say]') : null;
        if (say && el.querySelector('[data-row-name]').getBoundingClientRect().bottom > say.getBoundingClientRect().top + 1) out.cut.push({ what: where(el), label: label(el), where: 'on a task row, where its name runs into its sentence' });
        const body = host && /^H[1-6]$/.test(el.tagName) ? host.querySelector('p, li') : null;
        if (body && parseFloat(getComputedStyle(el).fontSize) > parseFloat(getComputedStyle(body).fontSize) + 0.5) out.heading.push({ label: label(el), size: getComputedStyle(el).fontSize, body: getComputedStyle(body).fontSize });
        // bb's own renderers (Markdown, Mermaid, a diff) draw and size their controls: the plugin cannot. It owns the
        // box it gives them, so the outermost element that spills past that box with nothing clipping it is reported.
        if (host) {
          const spills = (e) => { const r = e.getBoundingClientRect(), hr = host.getBoundingClientRect(); return Math.round(Math.max(r.right - hr.right, hr.left - r.left)); };
          if (el !== host && getComputedStyle(host).overflowX === 'visible' && spills(el) >= 2) {
            let held = false;
            for (let e = el.parentElement; e !== host; e = e.parentElement) if (getComputedStyle(e).overflowX !== 'visible' || spills(e) >= 2) { held = true; break; }
            if (!held) out.hostSpill.push({ what: where(el), label: label(el), by: spills(el) });
          }
          continue;
        }
        const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
        const p = el.parentElement;
        if (p && cs.position !== 'absolute' && cs.position !== 'fixed' && parseFloat(cs.marginLeft) >= 0 && parseFloat(cs.marginRight) >= 0) {
          const pr = p.getBoundingClientRect();
          const by = Math.round(Math.max(r.right - pr.right, pr.left - r.left));
          if (pr.width > 0 && by >= 2 && getComputedStyle(p).overflowX === 'visible') out.overflow.push({ what: where(el), label: label(el), by });
        }
        const off = el.matches('button, [role=button]') ? offCentre(el) : null;
        if (off !== null) out.offCentre.push({ what: where(el), label: label(el), by: off });
        if (el.matches('button[aria-expanded]:not([aria-controls], [aria-haspopup], [data-dock-group] *)') && !el.closest(titleBar)) {
          const place = el.parentElement, pc = getComputedStyle(place);
          const wide = place.clientWidth - parseFloat(pc.paddingLeft) - parseFloat(pc.paddingRight);
          out.folds.push({ label: label(el), own: !el.hasAttribute('data-fold-row'), height: Math.round(r.height), short: Math.round(wide - r.width) });
        }
        if (r.right > innerWidth + 2 && cs.position !== 'fixed' && !clippedInView(el)) out.overflow.push({ what: where(el), label: label(el), by: Math.round(r.right - innerWidth), offViewport: true });
        if (minTarget && isControl(el) && cs.display !== 'inline' && r.height < (el.hasAttribute('data-small-row') ? SMALL_ROW : minTarget) - 0.5) out.small.push({ what: where(el), label: label(el), height: Math.round(r.height) });
        if (touch && el.matches('input:not([type=checkbox]):not([type=radio]), textarea') && parseFloat(cs.fontSize) < zoomBelow) out.zoom.push({ what: where(el), label: label(el), size: cs.fontSize });
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if ((el.hasAttribute('data-empty') && el.textContent.trim()) || (own && /^Nothing\b/.test(el.textContent.trim()))) {
          const heads = [...root.querySelectorAll(HEADS)].filter((h) => h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING && visible(h));
          const h = heads[heads.length - 1];
          if (h) out.emptyContrast.push({ empty: el.textContent.trim().slice(0, 50), emptyContrast: contrast(el), heading: h.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), headingContrast: contrast(h.querySelector('button') || h) });
        }
      }
    }
    return out;
  }, { minTarget, touch, zoomBelow: FOCUS_ZOOM_BELOW, leastContrast: MIN_SHEET_CONTRAST, titleBar: TITLE_BAR, rawMarks: RAW_MARKS.source });
  return { ...read, diagramText: small, craft: await craftOf(page, minTarget > 0), drawings: await drawingsOf(page) };
}

/**
 * A frame with an origin of its own runs in its own process, where the scale of a capture halves the width its page reads
 * (Playwright's, Chrome 159, 2026-12-30): the page would be drawn at a size no user sees.
 */
export const IN_ONE_PROCESS = '--disable-features=IsolateSandboxedIframes';

/** Each page a frame of the plugin draws: how far it runs past the frame or scrolls in it, and how far the frame is from the room it has. */
async function drawingsOf(page) {
  const read = [];
  for (const holder of await page.locator('[data-bb-plugin="visor"] [data-drawing]:visible').elementHandles()) {
    const label = await holder.getAttribute('data-drawing');
    const frame = await holder.$('iframe');
    // The page has an origin of its own, so it is read from inside.
    const inside = await (await frame?.contentFrame())?.evaluate(() => { const root = document.documentElement; return { wide: root.scrollWidth - root.clientWidth, tall: root.scrollHeight - root.clientHeight, lost: [...document.images].filter((each) => each.complete && each.naturalWidth === 0).map((each) => ({ file: each.getAttribute('src') ?? '', says: each.alt })) }; });
    const off = await frame?.evaluate((el) => { const box = el.getBoundingClientRect(), room = el.parentElement.getBoundingClientRect(); return Math.round(Math.max(Math.abs(box.left - room.left), Math.abs(box.right - room.right), Math.abs(box.bottom - room.bottom))); });
    read.push({ label, ...inside, off });
  }
  return read;
}

/**
 * The zoom check on a phone held sideways, on a page its caller set to SIDEWAYS_WIDTH wide: the other checks hold the
 * portrait layout only. A drawn page fits at every width, so it is read here too.
 * Gives back a read with the zoom findings and the regions in view.
 */
export async function collectSideways(page) {
  const { zoom, regions, drawings } = await collect(page, 0, true);
  return { overflow: [], emptyContrast: [], small: [], zoom, cut: [], heading: [], order: [], doubled: [], hostSpill: [], offCentre: [], unpictured: [], unpressed: [], steps: 0, pictures: 0, regions, drawings };
}

/**
 * Opens a fold on a sheet, then shuts it with its row at the top of the sheet, where the page is most ready to move, and
 * gives back what a reader would see jump. Closed, half open and open, the row and all above it stand still and keep their
 * size and words, the page does not scroll, and no edge, ground or line is drawn that the closed form lacks. Its motion
 * is stopped at half, so a slow machine reads the same frame. Read past its row, the fold keeps its title at the top of the
 * sheet on one line, and a press there shuts it with the row in the title's place. `leave`: it stays open.
 */
export function measureFold(part, leave = false) {
  return part.evaluate(async (row, leave) => {
    const body = row.closest('[data-sheet-body]');
    const wrong = new Set();
    const still = document.querySelector('style[data-still]');
    still.disabled = true;
    const frame = () => new Promise(requestAnimationFrame);
    const seen = (el) => { const box = el.getBoundingClientRect(); return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const name = (el) => (el === row ? 'the row' : `"${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 30)}"`);
    const standing = [...body.querySelectorAll('*')].filter(seen);
    const above = standing.filter((el) => !el.contains(row) && el.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING);
    // Its chevron turns, so it alone may move.
    const own = [row, ...row.querySelectorAll('span')].filter((el) => el !== row.firstElementChild && seen(el));
    const drawn = (el) => [null, '::before', '::after'].map((of) => {
      const cs = getComputedStyle(el, of);
      if (of && (cs.content === 'none' || cs.display === 'none')) return '';
      return [...['Top', 'Right', 'Bottom', 'Left'].map((side) => cs[`border${side}Width`]), cs.backgroundColor, cs.backgroundImage, cs.boxShadow].join();
    }).join('|');
    const place = (el, still) => { const box = el.getBoundingClientRect(); return [still ? box.left : 0, box.top, box.width, box.height]; };
    const looks = new Map(standing.map((el) => [el, drawn(el)]));
    const nothing = (() => { const bare = document.createElement('div'); body.append(bare); const look = drawn(bare); bare.remove(); return look; })();
    const turn = async (how) => {
      const places = new Map([...above, ...own].map((el) => [el, place(el, true)]));
      const words = row.innerText, from = body.scrollTop, before = body.scrollHeight;
      const holds = (when) => {
        for (const [el, was] of places) if (place(el, true).some((value, at) => Math.abs(value - was[at]) > 0.5)) { wrong.add(`${name(el)} moves or changes its size as it ${how} (${when})`); break; }
        if (row.innerText !== words) wrong.add(`the row's words change as it ${how}`);
        if (Math.abs(body.scrollTop - from) > 0.5) wrong.add(`the page scrolls ${Math.round(body.scrollTop - from)} px as it ${how}`);
      };
      row.click();
      await frame();
      const part = row.parentElement;
      const moving = part.getAnimations({ subtree: true }).filter((each) => each instanceof CSSTransition);
      for (const each of moving) { each.pause(); each.currentTime = each.effect.getComputedTiming().duration / 2; }
      holds('half way');
      const slides = moving.some((each) => /height|rows/.test(each.transitionProperty) && row.parentElement.contains(each.effect.target));
      if (!slides) wrong.add(`what stands under it jumps as it ${how}: nothing slides`);
      for (const each of moving) each.finish();
      await frame(); await frame();
      holds('at its end');
    };
    await turn('opens');
    for (const [el, look] of looks) if (drawn(el) !== look && el !== row.firstElementChild) { wrong.add(`open, ${name(el)} is drawn with an edge, a ground or a line it did not have, or has lost one`); break; }
    // What wraps the content, down to where it holds more than one thing.
    for (let el = row.nextElementSibling; el; el = el.children.length === 1 && !el.firstElementChild.matches('[data-host-component], pre, table, ul, p') ? el.firstElementChild : null) if (drawn(el) !== nothing) { wrong.add('open, its content stands in a box'); break; }
    // A finger's 44 px and its hairline.
    const PIN = 45;
    const top = () => body.getBoundingClientRect().top;
    const settle = async () => { for (let i = 0; i < 4; i++) await frame(); };
    const pin = row.parentElement.querySelector(':scope > [data-fold-pin]');
    if (!pin) wrong.add('open, it has no title to keep in view');
    else {
      if (seen(pin)) wrong.add('its title is pinned while its row is in view');
      const from = body.scrollTop;
      // Past the row, with more of the content left than the pin is tall: a shorter fold has nothing to read past it.
      body.scrollTop += row.getBoundingClientRect().top - top() + 20;
      await settle();
      if (row.getBoundingClientRect().top < top() - 1 && row.parentElement.getBoundingClientRect().bottom - top() > 60) {
        const box = pin.getBoundingClientRect();
        if (!seen(pin)) wrong.add('its title leaves the view while its content is read');
        else if (Math.abs(box.top - top()) > 1 || Math.round(box.height) !== PIN) wrong.add(`its pinned title stands ${Math.round(box.top - top())} px from the top, ${Math.round(box.height)} px tall, not 0 and ${PIN}`);
        if (!leave) {
          pin.querySelector('button').click();
          await settle();
          const off = row.getBoundingClientRect().top - top();
          if (Math.abs(off) > 1) wrong.add(`shut from its pinned title, its row stands ${Math.round(off)} px from the title's place`);
          if (row.getAttribute('aria-expanded') !== 'false') wrong.add('a press on its pinned title does not shut it');
          for (const each of row.parentElement.getAnimations({ subtree: true })) each.finish();
          row.click();
          await frame();
          for (const each of row.parentElement.getAnimations({ subtree: true })) each.finish();
          await settle();
        }
      }
      body.scrollTop = from;
      await settle();
    }
    if (!leave) {
      body.scrollTop += row.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
      await frame(); await frame();
      await turn('shuts');
    }
    still.disabled = false;
    return [...wrong];
  }, leave);
}

/**
 * Presses a control once, captures the page to <out>/<file> (with out null, takes no picture), and returns whether
 * it, or any other control of the plugin, moved, and the presses drawn off centre once it is armed: { at, shifted, offCentre, file }.
 * settle waits until what the scroll or the press moved is drawn, given the ms a fixed wait takes.
 */
export async function measurePress(page, button, at, out, file, settle = (ms) => page.waitForTimeout(ms)) {
  await button.scrollIntoViewIfNeeded(); await settle(300);
  const boxes = () => page.evaluate(() => [...document.querySelectorAll('[data-bb-plugin="visor"] button, [data-bb-plugin="visor"] textarea, [data-bb-plugin="visor"] input')]
    .map((el) => { const r = el.getBoundingClientRect(); return { label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40), box: [r.x, r.y, r.width, r.height].map(Math.round) }; }));
  const before = await boxes();
  const pressed = await button.boundingBox();
  await button.click(); await settle(450);
  const after = await boxes();
  const pressedAfter = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.getBoundingClientRect().toJSON() ?? null, { x: pressed.x + pressed.width / 2, y: pressed.y + pressed.height / 2 });
  const shifted = [];
  if (!pressedAfter) shifted.push({ label: at, problem: 'no control is left under the finger' });
  else if (['x', 'y', 'width', 'height'].some((k) => Math.abs(pressedAfter[k] - pressed[k]) > 1)) shifted.push({ label: at, from: pressed, to: pressedAfter });
  // Controls keep their order in the DOM, so the i-th control before and after is the same one.
  if (before.length === after.length) before.forEach((b, i) => { if (b.box.some((v, k) => Math.abs(v - after[i].box[k]) > 1) && i !== before.findIndex((x) => x.box.join() === [pressed.x, pressed.y, pressed.width, pressed.height].map(Math.round).join())) shifted.push({ label: b.label, from: b.box, to: after[i].box }); });
  else shifted.push({ problem: `the press changed the number of controls from ${before.length} to ${after.length}` });
  const { offCentre } = await collect(page, 0, false);
  if (out) await page.screenshot({ path: path.join(out, file) });
  return { at, shifted, offCentre, file };
}

/**
 * The failure lines of what collect() read on each capture and of each first press; seeded holds each seed's step
 * count (steps), the pictures its Built report holds (pictures), and for a seed that names it, the pictures its
 * Intent sheet shows (intentPictures).
 */
export function findings(captures, moves, { steps: stepsOf, pictures: picturesOf, intentPictures = {} }) {
  const lines = [];
  for (const c of captures) {
    const at = `${c.file}`;
    for (const o of c.read.overflow) lines.push(`overflow: ${o.what} "${o.label}" spills ${o.by} px${o.offViewport ? ' past the viewport' : ''} (${at})`);
    for (const f of c.read.faint ?? []) lines.push(`faint: ${f.what} "${f.label}" reads at ${f.contrast}:1 on its sheet, under ${MIN_SHEET_CONTRAST}:1 (${at})`);
    for (const e of c.read.emptyContrast) if (e.emptyContrast > e.headingContrast) lines.push(`contrast order: "${e.empty}" (${e.emptyContrast}:1) is brighter than its heading "${e.heading}" (${e.headingContrast}:1) (${at})`);
    for (const s of c.read.small) lines.push(`target: ${s.what} "${s.label}" is ${s.height} px tall, under ${MIN_TARGET} (${at})`);
    for (const o of c.read.opened ?? []) {
      if (o.like) lines.push(`open fold: "${o.like}" inside "${o.title}" is drawn as large and as bold as its title (${at})`);
    }
    for (const f of OWN_FOLDS.has(c.surface) ? [] : (c.read.folds ?? [])) {
      if (f.own) lines.push(`fold: "${f.label}" opens in place and is not the one fold of the design system (${at})`);
      else if (f.height < MIN_TARGET) lines.push(`fold: "${f.label}" is ${f.height} px tall, under ${MIN_TARGET} (${at})`);
      else if (f.short > 1) lines.push(`fold: "${f.label}" is ${f.short} px narrower than its place (${at})`);
    }
    for (const r of c.rooms ?? []) {
      const least = r.act ? MIN_ACT_ROOM : MIN_ASK_ROOM;
      if (r.room < least) lines.push(`room: the decision has ${Math.round(r.room * 100)} percent of a screen ${r.height} px tall, under ${least * 100} (${at})`);
      if (r.foot > MAX_ASK_FOOT) lines.push(`room: ${r.foot} px stand empty under the lowest press of a screen ${r.height} px tall, over ${MAX_ASK_FOOT} (${at})`);
    }
    for (const z of c.read.zoom) lines.push(`zoom: ${z.what} "${z.label}" has ${z.size} text, under ${FOCUS_ZOOM_BELOW} px, so the iPhone zooms in on it (${at})`);
    for (const k of c.read.cut) lines.push(`cut: ${k.what} "${k.label}" clips its text ${k.where ?? 'inside a draft'} (${at})`);
    for (const d of c.read.doubled) lines.push(`doubled: the working line "${d.label}" shows twice (${at})`);
    for (const o of c.read.hostSpill) lines.push(`host: ${o.what} "${o.label}" spills ${o.by} px past bb's renderer (${at})`);
    if (c.surface === 'build' && c.variant === 'seen' && c.read.steps > 0 && c.read.steps < stepsOf[c.name]) lines.push(`folded: the Build sheet shows ${c.read.steps} of the seed's ${stepsOf[c.name]} steps (${at})`);
    if (c.surface === 'built' && c.variant === 'full' && !c.name.endsWith(AWAY_NAME) && c.read.pictures !== picturesOf[c.name]) lines.push(`picture: the Evaluate sheet shows ${c.read.pictures} of the report's ${picturesOf[c.name]} pictures with its folds open (${at})`);
    if (c.surface === 'intent' && c.variant === 'seen' && c.name in intentPictures && c.read.pictures !== intentPictures[c.name]) lines.push(`picture: the Intent sheet shows ${c.read.pictures} of the question's ${intentPictures[c.name]} pictures without a press (${at})`);
    for (const file of c.read.failedPictures ?? []) if (!isGone(`/${file}`)) lines.push(`picture: ${file} does not load, and its sample does not mean it to (pictures.mjs) (${at})`);
    for (const u of c.read.unpictured ?? []) lines.push(`picture: the source "${u.label}" shows no picture under its line (${at})`);
    for (const t of c.read.unpressed ?? []) lines.push(`unpressed: a question draws its answers as a table "${t.label}", with no press per answer (${at})`);
    for (const o of c.read.offCentre ?? []) lines.push(`off centre: ${o.what} "${o.label}" draws its label ${Math.abs(o.by)} px ${o.by < 0 ? 'left' : 'right'} of its centre (${at})`);
    for (const { rule, says, label } of c.read.craft ?? []) lines.push(`${rule}: ${says}: "${label}" (${at})`);
    for (const d of c.read.drawings ?? []) {
      if (d.wide === undefined) lines.push(`drawing: ${d.label} is not drawn (${at})`);
      else if (d.wide > 1 || d.tall > 1) lines.push(`drawing: ${d.label} runs ${d.wide} px past its frame's width and ${d.tall} px past its height, so it is cut or scrolls (${at})`);
      for (const { file, says } of d.lost ?? []) {
        if (!isGone(`/${file}`)) lines.push(`drawing: the picture ${file} of ${d.label} does not load (${at})`);
        else if (!says.startsWith('This picture did not load')) lines.push(`drawing: ${d.label} does not say that its picture ${file} did not load (${at})`);
      }
      if (d.off > 1) lines.push(`drawing: the frame of ${d.label} ends ${d.off} px from the room it has (${at})`);
    }
    for (const m of c.read.marks ?? []) lines.push(`marks: ${m.what} "${m.label}" shows raw Markdown, ${m.mark} (${at})`);
    for (const b of c.read.bare ?? []) lines.push(`bare: the heading "${b.label}" has nothing under it (${at})`);
    for (const h of c.read.order) lines.push(`order: the heading "${h.label}" at ${h.size} px, weight ${h.weight} (${h.contrast}:1) reads quieter than "${h.body}" under it at ${h.bodySize} px, weight ${h.bodyWeight} (${h.bodyContrast}:1) (${at})`);
    for (const d of c.read.diagramText ?? []) lines.push(`diagram text: "${d.label}" draws at ${d.px} px, under ${MIN_DIAGRAM_TEXT} px (${at})`);
    for (const h of c.read.heading) lines.push(`heading: "${h.label}" is ${h.size}, larger than its document's body at ${h.body} (${at})`);
  }
  for (const m of moves) {
    if (m.problem) lines.push(`moved: ${m.at}: ${m.problem}`);
    for (const o of m.offCentre ?? []) lines.push(`off centre: ${m.at}: once pressed, ${o.what} "${o.label}" draws its label ${Math.abs(o.by)} px ${o.by < 0 ? 'left' : 'right'} of its centre (${m.file})`);
    for (const s of m.shifted ?? []) lines.push(`moved: ${m.at}: "${s.label ?? ''}" ${s.problem ?? `moves from ${JSON.stringify(s.from)} to ${JSON.stringify(s.to)}`} (${m.file})`);
  }
  return lines;
}

/**
 * Runs the steps of one capture, or of one unit of captures, named by label. A step that throws (a press that times
 * out) adds a 'crashed' failure naming the label, the error's first line and the element it waited for, and the run
 * goes on to its report.
 */
export async function guarded(failures, label, run) {
  try {
    return await run();
  } catch (error) {
    const lines = String(error?.message ?? error).split('\n');
    const waited = lines.find((line) => line.includes('waiting for'))?.trim().replace(/^- /, '');
    failures.push(`crashed: ${label}: ${lines[0]}${waited ? `, ${waited}` : ''}`);
  }
}

/**
 * What two failure lines share when they name one problem: the line without its capture and its sizes. bin/ui-gallery's
 * failures() reads a report by the same rule.
 */
export const failureKey = (line) => line.replace(/ \([^()]*\)$/, '').replace(/\d+ px/g, 'N px').replace(/\([\d.]+:1\)/g, '');

/**
 * Writes <out>/report.md and <out>/captures.json, prints the report's head, and returns the distinct failures: the
 * same problem on 30 captures is one line, with its first capture. The notes, lines of markdown, close the report.
 */
export function writeReport(out, captures, moves, failures, notes = []) {
  const distinct = [...new Map(failures.map((f) => [failureKey(f), f])).values()];
  const report = [`# UI gallery`, '', `${captures.length} captures, ${moves.length} first presses, ${distinct.length} distinct failures (${failures.length} in all).`, '', ...distinct.map((f) => `- ${f}`), '', ...notes, ...(notes.length ? [''] : [])].join('\n');
  fs.writeFileSync(path.join(out, 'report.md'), report);
  fs.writeFileSync(path.join(out, 'captures.json'), JSON.stringify({ captures, moves }, null, 1));
  console.log(report.split('\n').slice(0, 60).join('\n'));
  if (distinct.length > 60) console.log(`... ${distinct.length - 60} more in ${path.join(out, 'report.md')}`);
  return distinct;
}
