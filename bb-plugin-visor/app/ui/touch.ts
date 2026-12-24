// The iPhone's own touch under a press, in the bb app alone: a browser has none, and the person's haptics switch in bb
// holds here too. bb gives the page this bridge and names it in no plugin document (read at desktop-v0.52.0), so its
// capability is asked for each time, and nothing happens without it.
export const Touch = { picked: "selection", done: "success", failed: "warning" } as const;
export type Touch = (typeof Touch)[keyof typeof Touch];

const HAPTIC = "haptic";
interface NativeBridge {
  capabilities?: readonly string[];
  post?: (message: { type: typeof HAPTIC; kind: Touch }) => void;
}

export function touch(kind: Touch): void {
  const native = (globalThis as { bb?: { native?: NativeBridge } }).bb?.native;
  if (native?.capabilities?.includes(HAPTIC)) native.post?.({ type: HAPTIC, kind });
}
