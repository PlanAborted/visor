// The heavy-suite slots, as the visor plugin reads and orders them: it writes each task's rank where heavy-suite reads
// it, and reads each slot's holder and waiters from heavy-suite itself, which owns their order (bin/heavy-suite).
import { readFileSync } from "node:fs";
import { rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { slotRunSchema, type HostHandlers } from "../model/index.js";
import { onThisMachine } from "./gate.js";
import { MAX, run } from "./run.js";

const cache = () => process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache");
/** The file heavy-suite reads each task's rank from: its RANKS. */
const ranksFile = () => join(cache(), "bb-rank.tsv");
const SLOT_FIELDS = ["slot", "state", "pid", "since", "rank", "folder", "command", "thread", "swarm"] as const;
/**
 * How long reading the slots may take: --queue reads a few files, and asks lsof of a
 * killed run's lock in a swarm's set, so a longer read is a heavy-suite that
 * does not know --queue (one from before it, during a sync) and waits for the slot instead. It is stopped then.
 */
const QUEUE_READ_MS = 10_000;

/**
 * The rank of the task whose worktree holds a folder, as heavy-suite reads it for a run no task's thread started: the longest listed folder that holds
 * it wins, and a folder no task holds, or no file, ranks below every task.
 */
export function rankOfFolder(folder: string): number {
  let text: string;
  try {
    text = readFileSync(ranksFile(), "utf8");
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") return Infinity;
    throw cause;
  }
  let best = { length: -1, rank: Infinity };
  for (const line of text.split("\n")) {
    const [listed, rank] = line.split("\t");
    if (!listed || !rank) continue;
    const holds = folder === listed || folder.startsWith(`${listed}/`);
    if (holds && listed.length > best.length) best = { length: listed.length, rank: Number(rank) };
  }
  return best.rank;
}

/** The file heavy-suite appends each stop for an urgent run to: its STOPS. */
const stopsFile = () => join(cache(), "heavy-suite.stops");
const MS_PER_SECOND = 1000;

/**
 * The time heavy-suite's stops for urgent runs cost the runs in these folders since a moment, in ms: from when each
 * took its slot to when it took it again. A command's time limit adds it back, as its run waited through no fault.
 */
export function stoppedMs(folders: readonly string[], sinceMs: number): number {
  let text: string;
  try {
    text = readFileSync(stopsFile(), "utf8");
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw cause;
  }
  let total = 0;
  for (const line of text.split("\n")) {
    const [took, again, folder] = line.split("\t");
    if (!folder || Number(took) * MS_PER_SECOND < sinceMs) continue;
    if (folders.some((each) => folder === each || folder.startsWith(`${each}/`))) total += (Number(again) - Number(took)) * MS_PER_SECOND;
  }
  return total;
}

export const slotHandlers: Pick<HostHandlers, "writeRanks" | "slotQueue" | "slotYield"> = {
  writeRanks: async ({ entries }) => {
    const file = ranksFile();
    const written = `${file}.${process.pid}`;
    await writeFile(written, entries.map((entry) => `${entry.folder}\t${entry.rank}\t${entry.level}\t${entry.thread}\t${entry.swarm}\n`).join(""));
    await rename(written, file);
    return { written: entries.length };
  },
  slotYield: async ({ pid }) => {
    const { stdout } = await run("ps", ["-o", "command=", "-p", String(pid)]).catch(() => ({ stdout: "" }));
    if (!stdout.includes("heavy-suite")) return { sent: false };
    process.kill(pid, "SIGUSR1");
    return { sent: true };
  },
  // heavy-suite where the tools setting names it; a test names its own copy in HEAVY_SUITE.
  slotQueue: async ({ heavySuite }) => {
    const { stdout } = await run(process.env.HEAVY_SUITE ?? onThisMachine(heavySuite), ["--queue"], { maxBuffer: MAX, timeout: QUEUE_READ_MS });
    const runs = stdout
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const fields = line.split("\t");
        const raw = Object.fromEntries(SLOT_FIELDS.map((name, index) => [name, fields[index] ?? ""]));
        return slotRunSchema.parse({ ...raw, pid: Number(raw.pid), since: Number(raw.since), rank: Number(raw.rank) });
      });
    return { runs };
  },
};
