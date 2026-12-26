// What the user typed or picked and did not send yet, kept on this device: they can leave and come back to it.
import { useState } from "react";

/** A draft by its key, and how to change it. `initial` is what stands while the device keeps none. The third part drops what the device keeps and leaves the screen as it is, for a draft that was sent. */
export function useDraft(key: string, initial = ""): [string, (text: string) => void, () => void] {
  const [text, setText] = useState(() => window.localStorage.getItem(key) ?? initial);
  const forget = () => window.localStorage.removeItem(key);
  return [
    text,
    (next) => {
      setText(next);
      if (next === "") forget();
      else window.localStorage.setItem(key, next);
    },
    forget,
  ];
}
