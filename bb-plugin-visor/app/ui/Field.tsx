// The one field shape: a line of text, or a note as tall as what is typed in it.
import { createContext, useContext, useLayoutEffect, useRef, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { control, corner, frame, ink, line, radius, sheetInk, sheetType, surface, type } from "./tokens";

/** Whether a field stands on a sheet, where it takes the sheet's own look. */
export const OnSheet = createContext(false);
const SHEET_FIELD = cn("min-h-16 w-full border bg-background px-3 py-2.5 placeholder:text-current placeholder:opacity-60 focus:border-current outline-none", corner.row, frame.edge, sheetType.body, sheetInk[1], "pointer-coarse:text-[16px]");

const FIELD = cn(line.all, radius.box, surface.pane, type.field, ink[1], control.focus, "w-full px-2 placeholder:text-subtle-foreground");

/** One line of text: a search, a filter. */
export function Field({ className, ...props }: ComponentProps<typeof Input>) {
  // The vendored Input sets its own height under a coarse pointer: the phone height here must win over it.
  return <Input className={cn(FIELD, control.height, "max-md:pointer-coarse:h-11 py-0", className)} {...props} />;
}

/**
 * A note, an answer or a review, as tall as what is typed in it up to about twelve lines, past which it scrolls.
 * `whole`: a text that goes out as it stands has no such limit, so nobody sends a part they did not see.
 */
export function NoteField({ className, value, whole = false, ...props }: ComponentProps<"textarea"> & { value: string; whole?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const onSheet = useContext(OnSheet);
  const fit = (field: HTMLTextAreaElement) => {
    field.style.height = "auto";
    // The border's two pixels over the text's height; the class's max-height caps it, and past it the text scrolls.
    field.style.height = `${field.scrollHeight + 2}px`;
  };
  useLayoutEffect(() => {
    if (ref.current) fit(ref.current);
  }, [value]);
  // A field measured before its text took its final size or width (a pane that opens or narrows, a phone's larger
  // type that applies after the first layout) holds more text than it shows: it fits again whenever it is resized
  // and its text overflows below its max-height. A fit leaves no overflow, so it never calls itself again.
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    const watch = new ResizeObserver(() => {
      const capped = field.offsetHeight >= parseFloat(getComputedStyle(field).maxHeight);
      if (!capped && field.scrollHeight > field.clientHeight) fit(field);
    });
    watch.observe(field);
    return () => watch.disconnect();
  }, []);
  return (
    <textarea
      ref={ref}
      rows={2}
      value={value}
      {...props}
      className={cn(onSheet ? SHEET_FIELD : cn(FIELD, control.minHeight, "py-1"), whole ? "overflow-hidden" : "max-h-[280px] overflow-y-auto", "resize-none", className)}
    />
  );
}
