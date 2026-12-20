// Git repos for the tests, hermetic and removed after. Importing this module points every git the
// test file runs, the plugin's own included, away from the user's config: no global or system
// config, no global ignore file, no detached maintenance (it writes a lock file in .git/objects
// while a fixture copies it), git's messages in English whatever the user's locale, and one fixed author.
import { after, type TestContext } from "node:test";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  LC_ALL: "C",
  GIT_CONFIG_COUNT: "2",
  GIT_CONFIG_KEY_0: "core.excludesFile",
  GIT_CONFIG_VALUE_0: "/dev/null",
  GIT_CONFIG_KEY_1: "maintenance.auto",
  GIT_CONFIG_VALUE_1: "false",
  GIT_AUTHOR_NAME: "test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "test",
  GIT_COMMITTER_EMAIL: "test@example.com",
});

/** macOS's stand-in for git: each call looks up the developer tools' folder before it runs the git there. */
const GIT_SHIM = "/usr/bin/git";
// The tests run thousands of git calls: where PATH finds the stand-in, they call the git it runs, directly.
if (execFileSync("which", ["git"], { encoding: "utf8" }).trim() === GIT_SHIM) {
  process.env.PATH = `${dirname(execFileSync("xcrun", ["--find", "git"], { encoding: "utf8" }).trim())}:${process.env.PATH}`;
}

/** The fixtures built in this test file, removed once its last test ends. */
const built: string[] = [];
after(() => {
  for (const dir of built) rmSync(dir, { recursive: true, force: true });
});

/** Runs git in `cwd` and returns its output, trimmed. */
export const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" }).trim();

/** Writes `file` in `cwd` and commits it. */
export function commit(cwd: string, file: string, text: string): void {
  writeFileSync(join(cwd, file), text);
  git(cwd, "add", file);
  git(cwd, "commit", "-qm", `edit ${file}`);
}

/** Shell that exits with failure once this test process is gone: a land command runs detached, so a killed test run would leave its loop running for good. */
export const EXIT_WITH_TEST = `kill -0 ${process.pid} 2>/dev/null || exit 1`;

/** A shell loop that holds a land command or a check while `gate` exists, running `each` on every turn, and ends with the test process. */
export function whileGate(gate: string, each = ""): string {
  return `while [ -e ${gate} ]; do ${EXIT_WITH_TEST}; ${each}sleep 0.05; done`;
}

/** A new folder, by its real path, removed once the test ends. */
export function tempDir(t: TestContext, prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * A folder that `build` fills once per test file, given to each test as its own copy. A copy keeps
 * no absolute path working: `build` makes no worktree and no remote, and the test adds them.
 */
export function fixture(prefix: string, build: (dir: string) => void): (t: TestContext) => string {
  let source: string | undefined;
  return (t) => {
    if (!source) {
      source = realpathSync(mkdtempSync(join(tmpdir(), `${prefix}fixture-`)));
      built.push(source);
      build(source);
    }
    const copy = tempDir(t, prefix);
    cpSync(source, copy, { recursive: true });
    return copy;
  };
}
