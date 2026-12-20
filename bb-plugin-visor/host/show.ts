// A show on the Mac: show-tell (github.com/PlanAborted/show-tell) started detached, so it outlives a host worker, and read back
// from the folder it writes. A child of bb's host records with bb.app's Screen Recording and Microphone grants.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { access, lstat, mkdir, open, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { SHOWS, ShowStatus, showResultSchema, type HostHandlers, type ShowFolder, type ShowResult } from "../model/index.js";
import { onThisMachine } from "./gate.js";

/** bb's desktop app, which show-tell brings back to the front when a show stops. */
const BB_BUNDLE_ID = "dev.bb.desktop";

/** How often a wait looks for the result: show-tell writes it once, whole. */
const SHOW_LOOK_MS = 250;
/** The end of show-tell's own output a lost show reports. */
const LOG_TAIL_CHARS = 500;

const filesOf = (out: string) => ({
  result: join(out, "result.json"),
  pid: join(out, "show.pid"),
  log: join(out, "show.log"),
  started: join(out, "started.json"),
});
/** A show's folder name: the epoch ms it started at. */
const SHOW_ID = /^\d+$/;
/** A thread's folder name in the thread storage. */
const THREAD_ID = /^thr_[a-z0-9]+$/;
const startedSchema = z.array(z.string());

/** A file's text, or null when it is not there. */
const readIfThere = (path: string) =>
  readFile(path, "utf8").catch((cause: NodeJS.ErrnoException) => {
    if (cause.code === "ENOENT") return null;
    throw cause;
  });

/** Whether a path is a folder itself, never a symlink to one. */
const realFolder = (path: string) =>
  lstat(path).then(
    (stats) => stats.isDirectory(),
    (cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT") return false;
      throw cause;
    },
  );

/**
 * The real folders in a folder whose names match, sorted, or none when it is not there. A symlink is never one: a delete
 * through it would reach outside the thread storage.
 */
const foldersIn = async (path: string, name: RegExp) =>
  (
    await readdir(path, { withFileTypes: true }).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT" || cause.code === "ENOTDIR") return [];
      throw cause;
    })
  )
    .filter((entry) => entry.isDirectory() && name.test(entry.name))
    .map((entry) => entry.name)
    .sort();

async function readStarted(out: string): Promise<string[]> {
  const text = await readIfThere(filesOf(out).started);
  return text === null ? [] : startedSchema.parse(JSON.parse(text));
}

/** show-tell still runs on a show that has no result yet. */
async function recording(out: string): Promise<boolean> {
  if ((await readIfThere(filesOf(out).result)) !== null) return false;
  const pid = await readIfThere(filesOf(out).pid);
  return pid !== null && alive(Number(pid));
}

async function readResult(out: string): Promise<ShowResult | null> {
  const text = await readIfThere(filesOf(out).result);
  return text === null ? null : showResultSchema.parse(JSON.parse(text));
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export const showHandlers: Pick<HostHandlers, "showStart" | "showWait" | "showFrames" | "showFolders" | "showDelete" | "showStarted"> = {
  showStart: async ({ out, label, bin: named }) => {
    const bin = onThisMachine(named);
    await access(bin).catch(() => {
      throw new Error(`show-tell is not built at ${bin}: run the setup's bin/setup-bb`);
    });
    await mkdir(out, { recursive: true });
    const log = await open(filesOf(out).log, "w");
    try {
      const child = spawn(bin, ["--out", out, "--label", label, "--return-to", BB_BUNDLE_ID], { detached: true, stdio: ["ignore", log.fd, log.fd] });
      child.unref();
      await once(child, "spawn");
      await writeFile(filesOf(out).pid, String(child.pid));
    } finally {
      await log.close();
    }
    return {};
  },

  showWait: async ({ out, waitMs }) => {
    const until = Date.now() + waitMs;
    const pidText = await readIfThere(filesOf(out).pid);
    if (pidText === null) throw new Error(`The show at ${out} has no files: it was cleaned up, or never recorded in this thread.`);
    const pid = Number(pidText);
    for (;;) {
      const result = await readResult(out);
      if (result) return { result };
      if (!alive(pid)) {
        // It may have written its result between the read and the look at its process.
        const last = await readResult(out);
        if (last) return { result: last };
        const log = (await readFile(filesOf(out).log, "utf8")).trim().slice(-LOG_TAIL_CHARS);
        return { result: { status: ShowStatus.failed, error: `show-tell ended with no result${log ? `: ${log}` : "."}` } };
      }
      if (Date.now() >= until) return { result: null };
      await new Promise((done) => setTimeout(done, Math.min(SHOW_LOOK_MS, Math.max(0, until - Date.now()))));
    }
  },

  showFrames: async ({ paths }) => ({ frames: await Promise.all(paths.map(async (path) => (await readFile(path)).toString("base64"))) }),

  showFolders: async ({ root }) => {
    const shows: ShowFolder[] = [];
    for (const threadId of await foldersIn(root, THREAD_ID)) {
      const folder = join(root, threadId, SHOWS);
      if (!(await realFolder(folder))) continue;
      for (const showId of await foldersIn(folder, SHOW_ID)) {
        const out = join(folder, showId);
        shows.push({ threadId, showId, started: await readStarted(out), recording: await recording(out) });
      }
    }
    return { shows };
  },

  showDelete: async ({ out }) => {
    await rm(out, { recursive: true, force: true });
    return {};
  },

  showStarted: async ({ out, taskId }) => {
    const started = await readStarted(out);
    if (!started.includes(taskId)) await writeFile(filesOf(out).started, JSON.stringify([...started, taskId]));
    return {};
  },
};
