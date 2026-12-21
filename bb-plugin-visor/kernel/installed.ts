// Where bb installed the plugin from. Only bb knows it: the host runs a copy of the plugin's code.
import type { BbPluginApi } from "@get-bb/plugin-sdk";

/** How bb names the source of a plugin installed from a folder on its machine. */
const FOLDER_SOURCE = "path:";

/**
 * The folder bb installed the plugin from, or null when bb installed it from elsewhere (a registry, a git ref) and holds
 * a copy of its own, which keeps every file of the plugin's manifest.
 */
export async function installedFolder(bb: BbPluginApi): Promise<string | null> {
  const source = (await bb.sdk.plugins.getSource({ pluginId: bb.pluginId })).resolved;
  return source.startsWith(FOLDER_SOURCE) ? source.slice(FOLDER_SOURCE.length) : null;
}
