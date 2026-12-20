// The one dialog shape: a box over the dimmed app that asks one thing. Escape or a press outside the box closes it.
import { useEffect, type ReactNode } from "react";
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
  return (
    <div className={cn("fixed inset-0 z-50 flex items-center justify-center", surface.scrim)} onPointerDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn("flex w-72 max-w-[calc(100vw-24px)] flex-col shadow-lg", space.gap[3], space.pane, surface.raised, line.all, radius.box)}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <h2 className={cn(type.ask, ink[1])}>{title}</h2>
        {children}
      </div>
    </div>
  );
}
