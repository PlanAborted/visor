// A notification to the user's channels, through bb's push-notifications plugin.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

/** The plugin bb's notifications go through: phone, desktop and web. */
export const PUSH = "push-notifications";
const sentSchema = z.object({ ok: z.literal(true), channels: z.array(z.string()) });

/** Send a notification to the user's channels; a click on it opens the thread, if one is given. Returns the channels it reached. */
export async function push(bb: BbPluginApi, input: { title: string; body: string; threadId?: string }): Promise<string[]> {
  const { channels } = await bb.sdk.plugins.callRpc({ pluginId: PUSH, method: "notifications.send", input, outputSchema: sentSchema });
  return channels;
}

/** bb's three channel switches, which every notice of bb goes through. */
const CHANNELS = ["mobileEnabled", "webEnabled", "desktopEnabled"] as const;

/** Whether any channel takes a notification: off only when all three switches are off. */
export async function channelsOn(bb: BbPluginApi): Promise<boolean> {
  const { values } = await bb.sdk.plugins.getSettings({ pluginId: PUSH });
  return CHANNELS.some((key) => values[key] !== false);
}

/** Turn the three channels on or off together. */
export async function setChannels(bb: BbPluginApi, on: boolean): Promise<void> {
  await bb.sdk.plugins.updateSettings({ pluginId: PUSH, values: Object.fromEntries(CHANNELS.map((key) => [key, on])) });
}
