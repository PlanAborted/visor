// Where task time goes, as the machine records it: the waits for its heavy-suite slot (bin/heavy-suite).
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { HostHandlers } from "../model/index.js";

/** bin/heavy-suite writes epoch seconds, and the plugin reads epoch ms. */
const MS_PER_SECOND = 1000;
/** The file bin/heavy-suite appends each wait to: "<started waiting>\t<got the slot>\t<folder>", in epoch seconds. */
const waitsFile = () => join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "heavy-suite.waits");

export const flowHandlers: Pick<HostHandlers, "slotWaits"> = {
  slotWaits: async ({ since }) => {
    const text = await readFile(waitsFile(), "utf8").catch((cause: NodeJS.ErrnoException) => {
      // No run on this machine has waited yet.
      if (cause.code === "ENOENT") return "";
      throw cause;
    });
    const waits = text
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => {
        const [start, got, folder] = line.split("\t");
        return { start: Number(start) * MS_PER_SECOND, got: Number(got) * MS_PER_SECOND, folder: folder ?? "" };
      })
      .filter((wait) => wait.got >= since);
    return { waits };
  },
};
