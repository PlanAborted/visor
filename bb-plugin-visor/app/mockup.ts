// A mockup's page as its frame needs it: its text from the thread's storage folder, its pictures and the font of bb's text. The
// frame has an origin of its own, so Chrome and the desktop app send bb's sign-in with nothing it loads, and bb refuses it: it gets
// them inside the page. Safari sends it, so a phone alone does not show the fault.
import type { PageSource } from "./ui";

const FILES = "/thread-storage/files/";

export const answered = async (address: string, signal: AbortSignal): Promise<Response> => {
  const answer = await fetch(address, { signal });
  if (!answer.ok) {
    // bb's own refusal says what stopped it, and its code tells a machine that is away from a bb that gives no answer (outage.ts).
    const { code, message } = (await answer.json().catch(() => ({}))) as { code?: string; message?: string };
    throw Object.assign(new Error(message ?? `bb answered ${answer.status} for ${address}`), { status: answer.status, ...(code ? { code } : {}) });
  }
  return answer;
};

const asData = async (address: string, signal: AbortSignal, kind = ""): Promise<string> => {
  const file = await (await answered(address, signal)).blob();
  if (!file.type.startsWith(kind)) throw new Error(`${address} is ${file.type}, not ${kind}`);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
};

const unquoted = (family: string) => family.trim().replace(/^["']|["']$/g, "");

/** The face of bb's text font that holds the Latin letters, by its range: the others are for scripts no mockup is written in. */
const LATIN = /^(?:U\+0+-0*FF\b|$)/i;

async function textFont(signal: AbortSignal): Promise<string> {
  const family = unquoted(getComputedStyle(document.documentElement).getPropertyValue("--font-sans").split(",")[0] ?? "");
  const faces = [...document.styleSheets].flatMap((sheet) => {
    // The browser refuses to read a sheet of another site.
    try { return [...sheet.cssRules].filter((rule) => rule instanceof CSSFontFaceRule); } catch { return []; }
  });
  const used = faces.filter(({ style }) => unquoted(style.getPropertyValue("font-family")) === family && LATIN.test(style.getPropertyValue("unicode-range")));
  return (await Promise.all(used.map(async ({ style, parentStyleSheet }) => {
    const [, address] = /url\(\s*["']?([^"')]+)/.exec(style.getPropertyValue("src")) ?? [];
    if (!address) return "";
    const kept = ["font-style", "font-weight"].map((name) => `${name}:${style.getPropertyValue(name) || "normal"};`).join("");
    return `@font-face{font-family:"${family}";${kept}src:url("${await asData(new URL(address, parentStyleSheet?.href ?? document.baseURI).href, signal)}")}`;
  }))).join("");
}

/** A picture box of visor's own page kit (visual/template.html) scrolls, as bb's frame has a most: here it opens. */
const KIT = ".pv .shot{max-height:none}";

/** Where a page names a picture: a tag's source, a style's url(), or a string of a script or of a press. Its text, links and labels keep theirs. */
const SCRIPT = /<script\b[^>]*>[\s\S]*?<\/script>|\son\w+\s*=\s*(?:"[^"]*"|'[^']*')/gi;
const SOURCE = /(\s(?:data-)?src\s*=\s*|\sposter\s*=\s*|<image\b[^>]*?\shref\s*=\s*|\burl\(\s*)(?:(["'])(.*?)\2|([^\s"'<>)]+))/gi;
/** A script's quotes do not pair up for a reader of its text (an apostrophe in a note), so a string counts by its end. */
const STRING = /()(["'`])([^"'`\n\\]+\.(?:png|jpe?g|gif|webp|avif|svg)(?:[?#][^"'`\n\\]*)?)\2/gi;
const PICTURE = /\.(?:png|jpe?g|gif|webp|avif|svg)$/i;
/** A slash written as a code could lead out of the folder once bb reads it. */
const HIDDEN_SLASH = /%2f|%5c/i;

/**
 * The page with each picture of its thread's folder in it. The page's own scripts can read what it is given, so `load` gives
 * pictures alone, and one it cannot read keeps its address.
 */
export async function withPictures(html: string, base: string, load: (address: string) => Promise<string>): Promise<string> {
  const folder = base.slice(0, base.indexOf(FILES) + FILES.length);
  const read = new Map<string, string | null>();
  const addressOf = (name: string): string | null => {
    if (!URL.canParse(name, base)) return null;
    const { href, pathname } = new URL(name, base);
    return href.startsWith(folder) && PICTURE.test(pathname) && !HIDDEN_SLASH.test(pathname) ? href : null;
  };
  const named = (text: string, dataOf: (address: string) => string | null | undefined): string => {
    const put = (whole: string, before: string, quote = "", quoted?: string, bare?: string) => {
      const address = addressOf(quoted ?? bare ?? "");
      const data = address && dataOf(address);
      return data ? `${before}${quote}${data}${quote}` : whole;
    };
    let end = 0;
    let out = "";
    for (const { 0: script, index } of text.matchAll(SCRIPT)) {
      out += text.slice(end, index).replace(SOURCE, put) + script.replace(STRING, put).replace(SOURCE, put);
      end = index + script.length;
    }
    return out + text.slice(end).replace(SOURCE, put);
  };
  named(html, (address) => { read.set(address, null); return null; });
  await Promise.all([...read.keys()].map(async (address) => read.set(address, await load(address).catch(() => null))));
  return named(html, (address) => read.get(address));
}

export async function readMockup(threadId: string, file: string, signal: AbortSignal): Promise<PageSource> {
  const base = new URL(`/api/v1/threads/${threadId}${FILES}${file.split("/").map(encodeURIComponent).join("/")}`, window.location.href).href;
  // Without its font the page stands in the browser's own, whole.
  const [html, fonts] = await Promise.all([answered(base, signal).then((answer) => answer.text()), textFont(signal).catch(() => "")]);
  return { html: await withPictures(html, base, (address) => asData(address, signal, "image/")), base, css: fonts + KIT };
}
