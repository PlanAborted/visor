// What every background service of the plugin shares.

/** A background service's start that holds until bb aborts it, as bb's services must. */
export function untilAborted(signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
}
