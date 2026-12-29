// What bin/feel says of what a page saw, a row at a time.
// Run: node --test ui-gallery/feel/*.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isWrong, lineOf } from './report.mjs';

const row = (more) => ({ journey: 'fold', name: 'open a fold', by: 'finger', width: 'phone', speed: 'slow', engine: 'chrome', answered: 40, ended: 130, tinted: 40, plain: 95, clicks: 1, signs: [], jumps: [], ...more });

test('a press says when it answered and when it was done, and past 100 ms it is late', () => {
  assert.equal(lineOf(row()), 'open a fold, phone slow · answers 40 ms · done 130 ms');
  assert.equal(isWrong(row({ answered: 100 })), false);
  assert.match(lineOf(row({ answered: 101 })), /answers 101 ms LATE/);
  assert.match(lineOf(row({ answered: null })), /answers never LATE/);
  assert.equal(isWrong(row({ answered: null })), true);
});

test('a late press that bb draws is said as its own, and fails nothing', () => {
  assert.match(lineOf(row({ answered: 120, theirs: true })), /answers 120 ms LATE, and bb's own/);
  assert.equal(isWrong(row({ answered: 120, theirs: true })), false);
});

test('a flash and the largest jump are said, and fail nothing', () => {
  const seen = row({ signs: [{ sign: 'Working…', ms: 120, over: true }, { sign: 'turning mark', ms: 1500, over: true }, { sign: 'Reading the task…', ms: 90, over: false }], jumps: [{ px: 64, at: 900, what: 'The next step' }, { px: 8, at: 20, what: 'x' }] });
  assert.equal(lineOf(seen), 'open a fold, phone slow · answers 40 ms · done 130 ms · FLASH "Working…" 120 ms · "turning mark" 1500 ms · "Reading the task…" 90 ms and on · JUMPS 64 px at 900 ms: "The next step"');
  assert.equal(isWrong(seen), false);
});

test('a browser that cannot see a jump says so', () => {
  assert.equal(lineOf(row({ engine: 'webkit', jumps: null })), 'open a fold, phone slow in WebKit, by mouse · answers 40 ms · done 130 ms · jumps unknown');
});

test('a scroll that began on a row is wrong when it pressed the row or left its tint', () => {
  const scroll = (more) => row({ by: 'scroll', name: 'scroll', ended: null, clicks: 0, scrolled: true, ...more });
  assert.equal(lineOf(scroll()), 'scroll, phone slow · pressed nothing, tint from 40 to 95 ms');
  assert.equal(isWrong(scroll()), false);
  assert.equal(isWrong(scroll({ tinted: null, plain: 0 })), false);
  assert.equal(isWrong(scroll({ plain: null })), true);
  assert.equal(isWrong(scroll({ clicks: 1 })), true);
  assert.match(lineOf(scroll({ scrolled: false })), /DID NOT scroll/);
  assert.equal(isWrong(scroll({ scrolled: false })), true);
});

test('a page that opens is never late, and says when it was drawn', () => {
  const load = row({ by: 'load', name: 'the Overview', answered: 900, ended: 1200 });
  assert.equal(lineOf(load), 'the Overview, phone slow · drawn 1200 ms');
  assert.equal(isWrong(load), false);
});

test('a number stands beside that of another run', () => {
  assert.equal(lineOf(row(), row({ answered: 128, ended: 131 })), 'open a fold, phone slow · answers 40 ms (was 128) · done 130 ms (was 131)');
});
