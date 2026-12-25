// The gallery's check for raw Markdown (RAW_MARKS, checks.mjs): each mark it names, and honest text that is none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RAW_MARKS } from './checks.mjs';

test('a mark drawn as written is found', () => {
  for (const text of ['Print `ticket.bay`', 'the **bay** first', '**.env** is read', 'yes/**no**', 'Print the tip *once*', 'It _never_ prints', 'a ~~gone~~ line', '[the notes](docs/a.md)', 'a <b>bold</b> word',
    '::task{id="1"}', '| a |---|', 'Four stay: - A note', '# Result']) assert.match(text, RAW_MARKS, text);
});

test('honest text is no mark', () => {
  for (const text of ['src/** and lib/**, then src/**/*.ts', '**/.claude/ and **/dist, **/*.ts,**/*.js', '*.ts,(*.md), feature-*.ts', 'visor_*, chief_* and a*b', '2 * 3 * 4', 'pkg/__init__.py and _private', 'items[0] (the first)',
    'Expected <p> but got <div>', 'std::vector', 'It works. Then 3 - 1 = 2', 'at 16:02 - 16:10']) assert.doesNotMatch(text, RAW_MARKS, text);
});
