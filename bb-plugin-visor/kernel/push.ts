// A notification to the user's channels, through bb's push-notifications plugin.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { messageOf } from "./cli.js";

/** The plugin bb's notifications go through: phone, desktop and web. */
export const PUSH = "push-notifications";
const sentSchema = z.object({ ok: z.literal(true), channels: z.array(z.string()) });

/** Send a notification to the user's channels; a click on it opens the thread, if one is given. Returns the channels it reached. */
export async function push(bb: BbPluginApi, input: { title: string; body: string; threadId?: string }): Promise<string[]> {
  const { channels } = await bb.sdk.plugins.callRpc({ pluginId: PUSH, method: "notifications.send", input, outputSchema: sentSchema });
  return channels;
}

/** What failed with nobody waiting for it: kept in the log, and told to the chief and the phone, each once and whatever becomes of the other. */
export async function tellFault(bb: BbPluginApi, fault: { title: string; body: string; threadId?: string }, tellChief: (text: string) => Promise<void>): Promise<void> {
  bb.log.error(fault.body);
  const missed = (who: string) => (cause: unknown) => bb.log.error(`${who} was not told "${fault.title}": ${messageOf(cause)}`);
  await Promise.all([tellChief(fault.body).catch(missed("the chief")), push(bb, fault).catch(missed("the phone"))]);
}

/** bb's three channel switches, which every notice of bb goes through. */
const CHANNELS = ["mobileEnabled", "webEnabled", "desktopEnabled"] as const;

export async function channelsOn(bb: BbPluginApi): Promise<boolean> {
  const { values } = await bb.sdk.plugins.getSettings({ pluginId: PUSH });
  return CHANNELS.some((key) => values[key] !== false);
}

export async function setChannels(bb: BbPluginApi, on: boolean): Promise<void> {
  await bb.sdk.plugins.updateSettings({ pluginId: PUSH, values: Object.fromEntries(CHANNELS.map((key) => [key, on])) });
}
