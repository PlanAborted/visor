// The pictures and mockups a sample names, served to both galleries: the fast page has no bb behind it, and the full gallery's bb has
// no host on purpose (bin/practice-bb, inert), so neither could load one and no check saw a picture. bb asks for a file of a
// thread's own folder, or for one of the thread's machine by its path.
import fs from 'node:fs';
import path from 'node:path';

/**
 * bb's own sign-in is a cookie like this one, which Chrome sends for nothing a page with an origin of its own loads: a mockup that
 * loads a picture by its address gets a refusal, as in the desktop app.
 */
export const SIGN_IN = 'gallery=in; Path=/; HttpOnly; SameSite=Lax';
export const isSignedIn = (cookies = '') => cookies.includes('gallery=in');

const ASKED = /^\/api\/v1\/threads\/([^/]+)\/(thread-storage\/files|host-files)\/(.+)$/;
const SEEDS = path.join(import.meta.dirname, 'seed');
/** A picture a sample means to be gone names this folder: it does not load, so its sheet shows how that reads. */
export const isGone = (file) => file.includes('/gone/');
/** A picture of the seed folder, in whichever checkout made the sample. */
const OF_SEEDS = /\/ui-gallery\/seed\/[^/]+$/;
/** An invented path of the thread's machine, as a design's: the size of a laptop's page. */
const OF_MACHINE = { png: [1440, 900, [120, 130, 140]] };

const drawn = ({ png: [width, height, rgb] }) => ({ type: 'image/svg+xml', body: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="rgb(${rgb.join(',')})"/></svg>`) });
const TYPES = { '.png': 'image/png', '.html': 'text/html' };
const copied = (name) => ({ type: TYPES[path.extname(name)], body: fs.readFileSync(path.resolve(SEEDS, name)) });

/**
 * What bb would answer for a picture's address, or null where it does not load: gone on purpose, or a file of the thread's
 * folder that its sample does not hold. filesOf gives the files of a thread's sample (seeds.py), or undefined.
 */
export function pictureAt(url, filesOf) {
  const [, thread, from, rest] = ASKED.exec(new URL(url, 'http://gallery').pathname) ?? [];
  if (!thread) return null;
  const file = decodeURIComponent(rest);
  if (isGone(`/${file}`)) return null;
  if (from === 'host-files') {
    if (!OF_SEEDS.test(`/${file}`)) return drawn(OF_MACHINE);
    const name = path.basename(file);
    return fs.existsSync(path.join(SEEDS, name)) ? copied(name) : null;
  }
  const held = filesOf(thread)?.[file];
  if (typeof held === 'string') return file.endsWith('.html') ? { type: TYPES['.html'], body: Buffer.from(held) } : null;
  return held?.png ? drawn(held) : held?.copy ? copied(held.copy) : null;
}
