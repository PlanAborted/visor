// The real-system hook (gate-real-systems.sh), asked as Claude Code asks it on a session's thread: whether a command
// waits for the user's Go, or a session runs it itself. The hook reads the folder from its input, as Claude Code gives
// it, so a folder that no longer exists is still asked about. Beside it, the run of an act the user's typed words asked
// for, which the hook classed asked, and the work accounts of the user's policy file, which the hooks read too: the
// GitHub login each work org's writes run as.
import { lstat, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { storeNeedSchema, type HostHandlers, type StoreNeed, type WorkAccount } from "../model/index.js";
import { MAX, run } from "./run.js";

/** A tool's path as the tools setting gives it, "~" standing for this machine's home folder. */
export const onThisMachine = (path: string) => path.replace(/^~(?=\/|$)/, homedir());

/** The user's policy file, linked from their private layer (docs/install.md says how); the hooks read it at the same path. */
const policyFile = () => join(homedir(), ".claude", "bb-policy.json");

/** The part of the policy file the plugin reads; the hooks read the rest. */
const policySchema = z.looseObject({
  workAccounts: z
    .array(z.looseObject({ org: z.string().min(1), login: z.string().min(1), folder: z.string().min(1).optional() }))
    .default([]),
});
/** How long an asked act or a read around it may run: an acli, gh or trelly call answers in a few seconds. */
const ACT_TIMEOUT_MS = 60_000;

/** A command on a thread, and the hook that classes it, as the tools setting names it. */
type Asked = { threadId: string; command: string; folder: string; hook: string };

async function askHook({ threadId, command, folder, hook }: Asked, args: string[]): Promise<string> {
  const asked = run(onThisMachine(hook), args, { env: { ...process.env, BB_THREAD_ID: threadId } });
  asked.child.stdin?.end(JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd: folder }));
  return (await asked).stdout.trim();
}

/** The hook's answer: nothing when it passes the command, a JSON decision when it holds it. */
export async function gateHolds(input: Asked): Promise<boolean> {
  return (await askHook(input, [])) !== "";
}

const KINDS = ["pass", "asked", "press", "state"] as const;
type Kind = (typeof KINDS)[number];

/** The hook's class of a command for an asked act: pass, or asked, press or state with what holds it. */
export async function gateClass(input: Asked): Promise<{ kind: Kind; what: string }> {
  const line = await askHook(input, ["--asked"]);
  const split = line.indexOf(":");
  const kind = (split < 0 ? line : line.slice(0, split)) as Kind;
  if (!KINDS.includes(kind)) throw new Error(`The real-system hook answered no class: ${line || "nothing"}`);
  return { kind, what: split < 0 ? "" : line.slice(split + 1) };
}

/** The password stores a command needs, as the hook reads them from its folder. */
export async function gateStores(input: Asked): Promise<StoreNeed[]> {
  return z.array(storeNeedSchema).parse(JSON.parse(await askHook(input, ["--stores"])));
}

/** Run a command in zsh in its folder: a login shell, so PATH finds acli, gh and trelly as in a terminal. */
export async function actRun({ command, folder }: { command: string; folder: string }): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await run("/bin/zsh", ["-lc", command], { cwd: folder, maxBuffer: MAX, timeout: ACT_TIMEOUT_MS });
    return { exitCode: 0, stdout, stderr };
  } catch (cause) {
    const failed = cause as { code?: unknown; stdout?: string; stderr?: string; message?: string; killed?: boolean };
    // A timeout kills the shell, and execFile gives no number then: the act's outcome is unknown, so it counts as failed.
    const exitCode = typeof failed.code === "number" ? failed.code : 1;
    return { exitCode, stdout: failed.stdout ?? "", stderr: failed.stderr || (failed.killed ? `Stopped after ${ACT_TIMEOUT_MS} ms.` : (failed.message ?? "")) };
  }
}

/**
 * The policy file's work accounts, each folder made absolute; none with no file. A file that cannot be read throws, and
 * so does a link to nothing: the policy hook refuses that case, so the plugin never reads it as no accounts.
 */
export async function workAccounts(): Promise<WorkAccount[]> {
  const file = policyFile();
  const text = await readFile(file, "utf8").catch(async (cause: NodeJS.ErrnoException) => {
    if (cause.code !== "ENOENT") throw cause;
    if (await lstat(file).then(() => true, () => false)) throw new Error(`${file} links to nothing`);
    return null;
  });
  if (text === null) return [];
  return policySchema.parse(JSON.parse(text)).workAccounts.map(({ org, login, folder }) => ({
    org,
    login,
    folder: folder ? onThisMachine(folder).replace(/\/+$/, "") : null,
  }));
}

export const gateHandlers: Pick<HostHandlers, "gateHolds" | "gateClass" | "gateStores" | "actRun" | "workAccounts"> = {
  gateHolds: async (input) => ({ held: await gateHolds(input) }),
  gateClass,
  gateStores: async (input) => ({ stores: await gateStores(input) }),
  actRun,
  workAccounts: async () => ({ accounts: await workAccounts() }),
};
