import { useEffect, type RefObject } from "react";

/** A field that no longer takes words gives up the keyboard, which covers half of a phone. */
export function useGivesUpKeyboard(field: RefObject<HTMLElement | null>, off = false): void {
  useEffect(() => {
    if (off && document.activeElement === field.current) field.current?.blur();
  }, [field, off]);
}
