// The skills a task session selects, kept to those the plugin's installed folder holds: bb refuses the plugin's whole
// selection for a thread, its tools and its instructions with it, on one skill id it cannot find in that folder.
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { BbPluginApi } from "@get-bb/plugin-sdk";

/** The skills a task session selects. */
export const SESSION_SKILLS = ["run-task", "grilling"] as const;

/** How bb names the source of a plugin installed from a folder on its machine. */
const FOLDER_SOURCE = "path:";

/**
 * The session skills a thread selects, read at each of its configure calls: those whose SKILL.md the installed
 * folder holds. Each new set of missing skills goes to `missing` once, not at each thread.
 */
export async function createSessionSkills(bb: BbPluginApi, missing: (ids: readonly string[]) => void): Promise<() => string[]> {
  const folder = await installedFolder(bb);
  let reported = "";
  return () => {
    if (folder === null) return [...SESSION_SKILLS];
    const absent = SESSION_SKILLS.filter((id) => !existsSync(join(folder, "skills", id, "SKILL.md")));
    const key = absent.join(",");
    if (key !== reported) {
      reported = key;
      if (absent.length > 0) missing(absent);
    }
    return SESSION_SKILLS.filter((id) => !absent.includes(id));
  };
}

/** The folder bb installed the plugin from, or null when bb installed it from elsewhere and holds its own copy. */
async function installedFolder(bb: BbPluginApi): Promise<string | null> {
  const source = (await bb.sdk.plugins.getSource({ pluginId: bb.pluginId })).resolved;
  if (source.startsWith(FOLDER_SOURCE)) return source.slice(FOLDER_SOURCE.length);
  bb.log.info(`the visor plugin is installed from ${source}, not a folder: a session selects every skill`);
  return null;
}
