// The top of the task's list: what the user asked the chief, in their own words, with the chief's ask one press away
// (read/asked.ts). A long text folds to its first lines. A task the chief started on a fault it found says so.
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { Task } from "../model";
import { askedOf } from "../read/asked";
import { Disclosure, ink, Section, space, Text, TextLink, type } from "./ui";

/** A text kept as written, its line breaks too, folded to its first lines until opened. */
function Words({ text, folds }: { text: string; folds: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("flex flex-col items-start", space.gap[1])}>
      {/* line-clamp-4 is FOLD_LINES (read/asked.ts): Tailwind reads only whole class names. */}
      <Text as="p" className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", folds && !open && "line-clamp-4")}>
        {text}
      </Text>
      {folds ? (
        <TextLink aria-expanded={open} onClick={() => setOpen((value) => !value)} className={cn(type.label, ink[2])}>
          {open ? "Show less" : "Show all"}
        </TextLink>
      ) : null}
    </div>
  );
}

export function AskedBlock({ task }: { task: Task }) {
  const view = askedOf(task.asked);
  if (!view) return null;
  return (
    <Section label={view.label}>
      <Words text={view.words} folds={view.folds} />
      {view.ask ? (
        <Disclosure label="The chief's ask">
          <Text as="p" ink={2} className="whitespace-pre-wrap [overflow-wrap:anywhere]">
            {view.ask}
          </Text>
        </Disclosure>
      ) : null}
    </Section>
  );
}
