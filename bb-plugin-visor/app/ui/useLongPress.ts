// A finger held on a row opens its menu. Safari on an iPhone sends no event of its own for it, and the click that
// ends the press must not open the row as well.
import { useEffect, useRef, type HTMLAttributes, type PointerEvent } from "react";

/** How long a finger holds, in ms, and how far it may drift, in px, before the press is a scroll: iOS's own values. */
const HOLD_MS = 500;
export const DRIFT_PX = 10;

/** The handlers of a row. With no `open` it has none, and what stands around it takes the press. */
export function useLongPress(open: (() => void) | null): HTMLAttributes<HTMLElement> {
  const press = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const opened = useRef(false);
  const drop = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => drop, []);
  if (!open) return {};
  return {
    onPointerDown: (event: PointerEvent) => {
      opened.current = false;
      if (event.pointerType === "mouse" || !event.isPrimary) return;
      // bb's own menu around the row listens for the same press.
      event.stopPropagation();
      drop();
      const timer = setTimeout(() => {
        press.current = null;
        opened.current = true;
        open();
      }, HOLD_MS);
      press.current = { x: event.clientX, y: event.clientY, timer };
    },
    onPointerMove: (event) => {
      const from = press.current;
      if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > DRIFT_PX) drop();
    },
    onPointerUp: drop,
    onPointerCancel: drop,
    onClickCapture: (event) => {
      if (!opened.current) return;
      opened.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
    // Android sends its own event for the same hold.
    onContextMenu: (event) => {
      if (press.current || opened.current) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };
}
