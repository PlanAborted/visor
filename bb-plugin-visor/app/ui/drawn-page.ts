// The part of DrawnPage that needs no React: the document its frame loads, and the size the frame takes. A page says
// how large it is, as visor cannot read inside a sandbox.

/** The page's size as it stands, at the width of the frame it was measured in. */
export interface PageSize {
  at: number;
  width: number;
  height: number;
  /** The room's width as visor last told the page, null while a share of its window is one of its frame. */
  vw: number | null;
  /** What the page holds changed after a press, or once it loaded: it may need less width than it was given. */
  anew: boolean;
}
export type FromPage = { size: PageSize } | { link: string };

/** What the page and visor say to each other goes under this name, so no message of the page's own is read as one. */
const NAME = "visor-page";

export interface Fit {
  /** The width the frame has in visor's page. */
  room: number;
  /** The width the page is laid out at: the room, or more where the page needs it, drawn smaller until it fits. */
  wide: number;
  /** How far the page last ran past its width, and how often a wider frame did not help. */
  over: number;
  strikes: number;
  /** The page's height at `wide`, null until it said one there. */
  height: number | null;
  /** The page is wider than any window: a share of its window is one of the room, which a wider frame leaves as it is. */
  held: boolean;
  /** The height and the scale the frame has in visor's page: the last ones known, so nothing jumps meanwhile. */
  shown: number;
  scale: number;
  /** The page changed before its frame took this width: once it says its size here, it is laid out at its room again. */
  stale: boolean;
}

/** After this many wider frames that did not help, the page's width is taken as a share of its window, and at the next as one that cannot be met. */
const MOST_STRIKES = 3;
/** A row centred in a frame too narrow for it runs past both sides, and only one is measured: a wider frame halves what it lacks, so it lacks twice what is measured. */
const SIDES = 2;
/** A wider frame that leaves more than this share of what the page lacked did not help. */
const HELPS = 0.75;
/** Widths are rounded on their way: a page one pixel wider is not. */
const ROUNDING = 1;

export const fitIn = (room: number, shown: number): Fit => ({ room, wide: room, over: 0, strikes: 0, height: null, held: false, shown, scale: 1, stale: false });
const again = (fit: Fit, held = fit.held): Fit => ({ ...fitIn(fit.room, fit.shown), held, scale: fit.scale });
/** The frame in a new room. A page laid out at that width already has nothing new to say. */
export const fitAgain = (fit: Fit, room: number): Fit =>
  room === fit.wide && fit.height !== null && !fit.held ? { ...fitIn(room, fit.height), height: fit.height } : again({ ...fit, room });

export const vwOf = (fit: Fit): number | null => (fit.held ? fit.room : null);

/** The frame once the page said its size. One measured before the frame, or its share of the window, changed says nothing. */
export function fitTo(fit: Fit, { at, width, height, vw, anew }: PageSize): Fit {
  if (Math.abs(at - fit.wide) > ROUNDING || vw !== vwOf(fit)) return anew && !fit.stale ? { ...fit, stale: true } : fit;
  if ((anew || fit.stale) && fit.wide > fit.room) return again(fit);
  const over = width - fit.wide;
  const strikes = fit.strikes + (fit.over > 0 && over > fit.over * HELPS ? 1 : 0);
  if (over > ROUNDING && strikes < MOST_STRIKES) {
    const centred = fit.over > 0 && Math.abs(over * SIDES - fit.over) <= ROUNDING * SIDES;
    return { ...fit, wide: Math.ceil(centred ? fit.wide + over * SIDES : width), over, strikes, height: null };
  }
  if (over > ROUNDING && !fit.held) return again(fit, true);
  const scale = fit.room / fit.wide;
  return { ...fit, height: Math.ceil(height), shown: Math.ceil(height * scale), scale, stale: false };
}

const isSize = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

/** What a message says, null when it is none of the page's: what stands in the frame can send anything. */
export function fromPage(data: unknown): FromPage | null {
  if (typeof data !== "object" || data === null || !(NAME in data)) return null;
  const said = data[NAME] as { at?: unknown; width?: unknown; height?: unknown; vw?: unknown; anew?: unknown; link?: unknown } | null;
  if (isSize(said?.at) && isSize(said.width) && isSize(said.height)) return { size: { at: said.at, width: said.width, height: said.height, vw: isSize(said.vw) ? said.vw : null, anew: said.anew === true } };
  return typeof said?.link === "string" && /^https?:\/\//i.test(said.link) ? { link: said.link } : null;
}
export const lookMessage = (theme: string, vw: number | null) => ({ [NAME]: { theme, vw } });

/** bb's colours, shapes and fonts by the names its own frame gives them (its inline-vis plugin, 0.52.1), which pages are written with. */
const THEME = [
  "background", "foreground", "muted", "muted-foreground", "subtle-foreground", "card", "popover", "popover-foreground",
  "primary", "primary-foreground", "secondary", "secondary-foreground", "accent", "accent-foreground", "border", "input", "ring",
  "destructive", "destructive-foreground", "destructive-text", "warning", "warning-text", "success", "attention", "diff-added", "diff-removed",
  "shadow-xs", "shadow-sm", "shadow-md", "shadow-lg", "radius", "font-sans", "font-mono",
];
const RENAMED = { "card-foreground": "foreground", "surface-raised": "surface-raised-solid", "surface-recessed": "surface-recessed-solid", brand: "timeline-accent", "chart-1": "timeline-accent" };
/** The other colours of a chart, from --chart-2 on, which bb's theme does not hold. */
const CHART = {
  light: ["#0d9488", "#d97706", "#9333ea", "#e11d48", "#65a30d"],
  dark: ["#2dd4bf", "#fbbf24", "#c084fc", "#fb7185", "#a3e635"],
};
const CHART_FROM = 2;

/** What 1vw is in the page, where visor set it. */
const VW = "--visor-page-vw";

export function themeCss(dark: boolean, valueOf: (name: string) => string): string {
  const look = dark ? "dark" : "light";
  const values = [
    ...[...THEME.map((name) => [name, name] as const), ...Object.entries(RENAMED)].map(([name, from]) => [name, valueOf(`--${from}`).trim()] as const),
    ...CHART[look].map((colour, index) => [`chart-${index + CHART_FROM}`, colour] as const),
  ];
  return `:root{color-scheme:${look};${values.filter(([, value]) => value).map(([name, value]) => `--${name}:${value.replace(/[;{}<>]/g, "")};`).join("")}}`;
}

// The look bb's own frame starts a page with. A page as tall as its window has no height of its own to say, so its root
// takes its content's.
const BASE = [
  "html{background:var(--background);color:var(--foreground);font:14px/1.5 var(--font-sans);-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%;scrollbar-width:none}",
  "html::-webkit-scrollbar{display:none}",
  "html,body{height:auto!important;min-height:0!important}",
  "body{margin:0}code,kbd,pre,samp{font-family:var(--font-mono)}",
].join("");

/** Runs in the page, before its own scripts, from its source: it can name nothing outside itself. */
function inPage(name: string, vwName: string, screen: number) {
  /** A page that grows each time its frame did would grow for ever: how often it may in a row, and how soon after counts as that. */
  const MOST_FOLLOWS = 3;
  const FOLLOWS_WITHIN_MS = 100;
  /** One that moves to its size by itself, as an opening part does, stands still after this long. */
  const STILL_AFTER_MS = 500;
  const VW_IN_WIDTH = 100;
  /** How long after a press what changes counts as its doing: a part that opens or closes takes under half a second. */
  const PRESS_LASTS_MS = 1000;
  /** A press can change the page in steps: it is laid out again once it stood still this long. */
  const QUIET_MS = 100;
  /** A page that draws itself again at each new width would be laid out again for each: a press has a first change and a last one. */
  const MOST_ANEW = 2;
  const LOST = "This picture did not load";
  const root = document.documentElement;
  let vw: number | null = null;
  const tell = (said: object) => window.parent.postMessage({ [name]: said }, "*");
  let last = { at: 0, width: 0, height: 0, flow: 0 };
  let follows = 0;
  let resizedAt = -Infinity;
  let pressedAt = -Infinity;
  let quiet: number | undefined;
  let saidAnew = 0;
  const pressed = () => { pressedAt = performance.now(); saidAnew = 0; };
  const changed = () => {
    if (saidAnew >= MOST_ANEW || performance.now() - pressedAt > PRESS_LASTS_MS) return;
    clearTimeout(quiet);
    quiet = window.setTimeout(() => { saidAnew += 1; measure(); tell({ ...last, vw, anew: true }); }, QUIET_MS);
  };
  const measure = () => {
    const flow = root.getBoundingClientRect().height;
    const at = window.innerWidth;
    // What stands out of the flow shows only in what the frame scrolls, which a frame that holds it no longer says.
    const same = at === last.at && flow === last.flow;
    const height = root.scrollHeight > root.clientHeight ? root.scrollHeight : same ? last.height : flow || screen;
    const width = root.scrollWidth;
    if (same && width === last.width && height === last.height) return;
    if (at === last.at) changed();
    follows = at === last.at && height > last.height && performance.now() - resizedAt < FOLLOWS_WITHIN_MS ? follows + 1 : 0;
    last = { at, width, height, flow };
    if (follows <= MOST_FOLLOWS) tell({ ...last, vw });
    else if (follows === MOST_FOLLOWS + 1) setTimeout(() => tell({ ...last, vw }), STILL_AFTER_MS);
  };
  const sizes = new ResizeObserver(() => measure());
  sizes.observe(root);
  new MutationObserver(() => { changed(); measure(); }).observe(root, { attributes: true, childList: true, characterData: true, subtree: true });
  document.addEventListener("DOMContentLoaded", () => { sizes.observe(document.body); measure(); });
  // A picture's load does not bubble.
  window.addEventListener("load", ({ target }) => { if (target === document) pressed(); measure(); }, true);
  for (const event of ["transitionend", "animationend"]) window.addEventListener(event, () => { changed(); measure(); }, true);
  window.addEventListener("error", ({ target }) => {
    if (target instanceof HTMLImageElement && !target.alt.startsWith(LOST)) target.alt = target.alt ? `${LOST}: ${target.alt}` : LOST;
  }, true);
  window.addEventListener("resize", () => { resizedAt = performance.now(); measure(); });
  window.addEventListener("message", ({ source, data }) => {
    const look = data?.[name];
    if (source !== window.parent || typeof look?.theme !== "string") return;
    const held = document.getElementById(name)!;
    if (look.theme !== held.textContent) held.textContent = look.theme;
    if (look.vw === vw) return;
    vw = look.vw;
    root.style.setProperty(vwName, `${look.vw / VW_IN_WIDTH}px`);
    last = { at: 0, width: 0, height: 0, flow: 0 };
    measure();
  });
  // A page can press its own parts for ever, as pictures that turn do. A style alone can answer a press, and no observer hears it.
  for (const event of ["click", "change"]) window.addEventListener(event, ({ isTrusted }) => { if (isTrusted) { pressed(); changed(); } }, true);
  document.addEventListener("click", (event) => {
    const link = event.isTrusted ? event.composedPath().find((each): each is HTMLAnchorElement => each instanceof HTMLAnchorElement && each.hasAttribute("href")) : null;
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute("href")!;
    // The page's base is its file's address: a # link would leave the page.
    if (href.startsWith("#")) location.hash = href;
    else tell({ link: link.href });
  }, true);
}

const STYLES = /<style\b[^>]*>[\s\S]*?<\/style>|\sstyle\s*=\s*(?:"[^"]*"|'[^']*')/gi;
/** A size in shares of the window, as a value: the same letters in a class's name or in an address stay. */
const OF_WINDOW = /url\([^)]*\)|(?<=[\s:,(+*/])(-?\d*\.?\d+)[dsl]?v([hw])\b/g;
const WHOLE = 100;

/** The frame is as large as the page, so the page cannot be as large as the frame: a share of its height is one of `screen` px, and of its width one that visor can hold still. */
const sharesOfScreen = (page: string, screen: number) =>
  page.replace(STYLES, (css) => css.replace(OF_WINDOW, (whole, share: string | undefined, side: string) => (share === undefined ? whole : side === "h" ? `${(Number(share) * screen) / WHOLE}px` : `calc(${share} * var(${VW}, 1vw))`)));

/**
 * The document of the frame: what visor adds, then the page as it is. The browser reads it as one, as a doctype, an html and
 * a head that come late add only their attributes, and a srcdoc document needs no doctype.
 */
export function documentOf(page: string, { base, theme, css, screen }: { base: string; theme: string; css: string; screen: number }): string {
  const head = [
    `<base href="${base.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">`,
    `<style>${BASE}${css}</style>`,
    `<style id="${NAME}">${theme}</style>`,
    `<script>(${inPage})(${JSON.stringify(NAME)}, ${JSON.stringify(VW)}, ${screen})</script>`,
  ];
  return head.join("") + sharesOfScreen(page, screen);
}
