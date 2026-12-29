// The user's choice whether a chat keeps its tool calls shown (the showToolCalls setting), carried into bb's own setting
// that folds a finished turn. While a turn runs, the page hides them by the same setting (app/QuietChat.tsx).
import type { BbPluginApi } from "@get-bb/plugin-sdk";

const TurnDisplay = { folded: "collapse", shown: "flat" } as const;

/** Has bb fold each provider's finished turns, or keep them flat. bb folds them by provider, and every provider's chat reads alike here. */
export async function foldTurns(bb: BbPluginApi, showToolCalls: boolean): Promise<void> {
  const display = showToolCalls ? TurnDisplay.shown : TurnDisplay.folded;
  const [{ generalSettings }, providers] = await Promise.all([bb.sdk.system.config(), bb.sdk.providers.list()]);
  const before = generalSettings.providerCompletedTurnDisplay;
  if (providers.every(({ id }) => before[id] === display)) return;
  await bb.sdk.system.updateGeneralSettings({ ...generalSettings, providerCompletedTurnDisplay: { ...before, ...Object.fromEntries(providers.map(({ id }) => [id, display])) } });
}
