// What every test run loads first. It lets Node run the TypeScript sources as they are: a relative "./x.js" specifier
// resolves to "./x.ts" when that file exists. It also drops git's variables (GIT_DIR, GIT_INDEX_FILE and the rest),
// which a git hook or `git bisect run` sets: a test's fixture repo would otherwise write to the repo running the tests
// (2026-12-05: a bisect's fixture `git init` made ~/.config bare and added branches to it). It points XDG_CACHE_HOME at
// an empty folder of the process's own, so a test reads no slot queue of the laptop's heavy-suite and writes no ranks
// where it reads them (2026-12-10: a real queue's notice reached a test that counted the chief's notices). It drops
// NODE_COMPILE_CACHE, which Node read as this process started: a Node process a test starts would otherwise add an entry
// for each script in a temporary folder, at every run.
import { mkdtempSync, rmSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
for (const name of Object.keys(process.env)) if (name.startsWith('GIT_')) delete process.env[name];
delete process.env.NODE_COMPILE_CACHE;
const cache = mkdtempSync(join(tmpdir(), 'work-test-cache-'));
process.env.XDG_CACHE_HOME = cache;
process.on('exit', () => rmSync(cache, { recursive: true, force: true }));
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && specifier.endsWith('.js')) {
      try { return nextResolve(`${specifier.slice(0, -3)}.ts`, context); } catch { /* a real .js file */ }
    }
    return nextResolve(specifier, context);
  },
});
