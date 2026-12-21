// The skills a task session selects, kept to those the plugin's installed folder holds: bb refuses the plugin's whole
// selection for a thread, its tools and its instructions with it, on one skill id it cannot find in that folder.
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { installedFolder } from "../../kernel/index.js";

/** The skills a task session selects. */
export const SESSION_SKILLS = ["run-task", "grilling"] as const;

/**
 * The session skills a thread selects, read at each of its configure calls: those whose SKILL.md the installed
 * folder holds. Each new set of missing skills goes to `missing` once it is delivered: a delivery that fails is tried
 * again at the next configure call. A plugin bb holds its own copy of selects every skill, as that copy keeps them.
 */
export async function createSessionSkills(bb: BbPluginApi, missing: (ids: readonly string[]) => Promise<void>): Promise<() => string[]> {
  const folder = await installedFolder(bb);
  let reported = "";
  return () => {
    if (folder === null) return [...SESSION_SKILLS];
    const absent = SESSION_SKILLS.filter((id) => !existsSync(join(folder, "skills", id, "SKILL.md")));
    const key = absent.join(",");
    if (key !== reported) {
      reported = key;
      if (absent.length > 0) {
        missing(absent).catch(() => {
          if (reported === key) reported = "";
        });
      }
    }
    return SESSION_SKILLS.filter((id) => !absent.includes(id));
  };
}
