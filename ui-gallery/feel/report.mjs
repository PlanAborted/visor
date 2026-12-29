// What bin/feel says of its run: a line for each press at each width and speed, with what is late, flashes or jumps, and the
// journeys nobody could measure. results.json keeps the same rows, which --beside puts next to those of another run. A
// filmed run leaves an mp4 of each journey.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import walk from '../walk.config.mjs';

/** The page at each width. */
export const SIZES = Object.fromEntries(walk.projects.map(({ name, use }) => [name, use.viewport]));
/** The annotation a measure comes in. */
export const MEASURE = 'measure';
/** A press answered past this is late: docs/research/ui-redesign/craft.md, F24. */
export const LATE_MS = 100;
/** A sign of a wait shows for 300 ms at least (craft.md, F25). Under this it is a flash: 300 less what a frame can take off each end. */
export const FLASH_MS = 250;
/** A film begins this long before the press, and a phone plays it. */
const BEFORE_S = 0.7;

const keyOf = ({ journey, name, by, width, speed, engine }) => [journey, name, by, width, speed, engine].join('/');
const pressed = ({ by }) => !['load', 'link', 'scroll'].includes(by);
export const isLate = (row) => pressed(row) && (row.answered === null || row.answered > LATE_MS);
export const isFlash = ({ ms, over }) => over && ms < FLASH_MS;
/** A scroll that began on a row: it presses nothing, and what the finger tinted is plain again. */
const saidOfScroll = ({ scrolled, clicks, tinted, plain }) => (!scrolled ? 'DID NOT scroll' : clicks > 0 ? 'PRESSED what it scrolled past' : tinted === null ? 'pressed nothing, tinted nothing' : plain === null ? 'LEFT its tint behind' : `pressed nothing, tint from ${tinted} to ${plain} ms`);
/** A press that bb draws and marks is said, and fails nothing: visor cannot make it answer. */
export const isWrong = (row) => (isLate(row) && !row.theirs) || (row.by === 'scroll' && (!row.scrolled || row.clicks > 0 || (row.tinted !== null && row.plain === null)));

/** A row as a line. was: the same row of another run. */
export function lineOf(row, was = null) {
  const before = (name) => (was && was[name] !== undefined && was[name] !== null ? ` (was ${was[name]})` : '');
  const [jump] = row.jumps ?? [];
  return [
    `${row.name}, ${row.width} ${row.speed}${row.engine === 'webkit' ? ' in WebKit, by mouse' : ''}`,
    row.by === 'scroll' ? saidOfScroll(row) : null,
    pressed(row) ? `answers ${row.answered === null ? 'never' : `${row.answered} ms`}${before('answered')}${isLate(row) ? ` LATE${row.theirs ? ", and bb's own" : ''}` : ''}` : null,
    row.by === 'scroll' ? null : `${row.by === 'load' ? 'drawn' : 'done'} ${row.ended} ms${before('ended')}`,
    ...row.signs.map((sign) => `${isFlash(sign) ? 'FLASH ' : ''}"${sign.sign}" ${sign.ms} ms${sign.over ? '' : ' and on'}`),
    row.jumps === null ? 'jumps unknown' : jump ? `JUMPS ${jump.px} px at ${jump.at} ms: "${jump.what.slice(0, 40)}"` : null,
  ].filter(Boolean).join(' · ');
}

export default class {
  #rows = [];
  #unmeasured = [];
  #films = [];
  /** The seconds each journey took, so a run past its 3 minutes is traced to the one that made it so. */
  #took = {};

  printsToStdio() { return true; }

  onTestEnd(test, result) {
    const rows = result.annotations.filter(({ type }) => type === MEASURE).map(({ description }) => JSON.parse(description));
    this.#rows.push(...rows);
    const name = test.titlePath().slice(-3).join('-');
    this.#took[name] = Math.round(result.duration / 1000);
    process.stderr.write(`${name} ${this.#took[name]} s, `);
    if (result.status !== 'passed') this.#unmeasured.push(`${name}: ${stripVTControlCharacters([result.errors[0]?.message ?? result.status, result.errors[0]?.cause?.message].filter(Boolean).join('\n')).split('\n').filter(Boolean).slice(0, 3).join(' ')} (what it showed: ${result.attachments.find((each) => each.name === 'screenshot')?.path ?? 'no picture'})`);
    const video = result.attachments.find((each) => each.name === 'video')?.path;
    if (video && rows.length > 0) this.#films.push({ name, video, size: SIZES[rows[0].width], from: Math.max(0, rows[0].film / 1000 - BEFORE_S) });
  }

  onError(error) { this.#unmeasured.push(stripVTControlCharacters(error.message ?? String(error.value)).split('\n')[0]); }

  onEnd() {
    const { PRESS_WALK_OUT: out, FEEL_BESIDE: beside } = process.env;
    process.stderr.write('\n');
    const rows = this.#rows.sort((a, b) => a.journey.localeCompare(b.journey) || a.width.localeCompare(b.width) || a.speed.localeCompare(b.speed));
    const was = new Map(beside ? JSON.parse(readFileSync(beside, 'utf8')).rows.map((row) => [keyOf(row), row]) : []);
    for (const row of rows) console.log(lineOf(row, was.get(keyOf(row))));
    for (const each of this.#unmeasured) console.log(`NOT MEASURED ${each}`);
    writeFileSync(path.join(out, 'results.json'), JSON.stringify({ at: new Date().toISOString(), filmed: this.#films.length > 0, rows, unmeasured: this.#unmeasured, took: this.#took }, null, 1));
    if (this.#films.length > 0) {
      mkdirSync(path.join(out, 'films'), { recursive: true });
      for (const { name, video, from, size } of this.#films) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(from), '-i', video, '-an', '-vf', `crop=${size.width}:${size.height}:0:0`, '-c:v', 'libx264', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(out, 'films', `${name}.mp4`)]);
      console.log(`${this.#films.length} films: ${path.join(out, 'films')}. A run that films is slower: quote the numbers of one that does not.`);
    }
    const count = (test) => rows.filter(test).length;
    console.log(`${rows.length} measured: ${count(isLate)} late (over ${LATE_MS} ms), ${count((row) => isLate(row) && row.theirs)} of them bb's own, ${count((row) => row.signs.some(isFlash))} with a sign that flashes (under ${FLASH_MS} ms), ${count((row) => row.jumps?.length > 0)} with a jump, which Chrome alone can say. ${this.#unmeasured.length} not measured.`);
    // Other work on the Mac makes a run longer and its numbers higher: two runs compare at a like load.
    console.log(`The Mac had ${Math.round(loadavg()[1])} processes at work on its ${availableParallelism()} cores.`);
    return { status: this.#unmeasured.length > 0 || rows.length === 0 || rows.some(isWrong) ? 'failed' : 'passed' };
  }
}
