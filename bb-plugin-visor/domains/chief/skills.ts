// The skills a task session selects, kept to those the plugin's installed folder holds: bb refuses the plugin's whole
// selection for a thread, its tools and its instructions with it, on one skill id it cannot find in that folder.
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { installedFolder } from "../../kernel/index.js";

/** The skills a task session selects. */
export const SESSION_SKILLS = ["run-task", "grilling"] as const;

/**
 * The session skills a thread selects (selected), read at each of its configure calls: those whose SKILL.md the installed
 * folder holds. Each new set of missing skills goes to `missing` once it is delivered: a delivery that fails is tried
 * again at the next configure call. A plugin bb holds its own copy of selects every skill, as that copy keeps them.
 * where gives the instructions' line that names the installed run-task folder, or null for such a copy.
 */
export async function createSessionSkills(
  bb: BbPluginApi,
  missing: (ids: readonly string[]) => Promise<void>,
): Promise<{ selected: () => string[]; where: () => string | null }> {
  const folder = await installedFolder(bb);
  let reported = "";
  const selected = () => {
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
  // A folder that lacks the task skill names nowhere to read it, as selected drops it.
  return { selected, where: () => (folder === null || !existsSync(join(folder, "skills", "run-task", "SKILL.md")) ? null : skillFolderLine(folder)) };
}

/**
 * Where a session reads the task skill's files: bb hands a session a temporary copy of a skill, which a reload of the
 * plugin removes mid-task, while the installed folder stays. A plugin bb holds its own copy of names none: that copy stays.
 */
export const skillFolderLine = (folder: string) =>
  `The run-task skill's files are in ${join(folder, "skills", "run-task")}: read its stage files there, never in a temporary copy, which a plugin reload removes.`;
