// The one dialog shape: a box over the dimmed app that asks one thing. Escape or a press outside the box closes it.
import { useEffect, useRef, type ReactNode } from "react";
import { motion } from "@/components/ui/motion";
import { cn } from "@/lib/utils";
import { ink, line, radius, space, surface, type } from "./tokens";

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);
  // It closes on the click: closed at the first touch, the rest of that tap opened the row under it. A drag out of the box
  // ends in a click on this ground too, so only a press that began on it counts.
  const began = useRef(false);
  return (
    <div
      data-scrim
      className={cn("fixed inset-0 z-50 flex items-center justify-center", surface.scrim)}
      onPointerDown={(event) => { began.current = event.target === event.currentTarget; }}
      onClick={(event) => { if (began.current && event.target === event.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn("flex w-72 max-w-[calc(100vw-24px)] flex-col shadow-lg", motion.fade, space.gap[3], space.pane, surface.raised, line.all, radius.box)}
      >
        <h2 className={cn(type.ask, ink[1])}>{title}</h2>
        {children}
      </div>
    </div>
  );
}
