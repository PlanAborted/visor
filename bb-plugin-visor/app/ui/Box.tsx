// What a pane is built from: a Section (a labelled group of facts), a Box (a titled group in a frame), a Line (one
// short line with a mark and a trailing value), and EmptyState.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fill, ink, line, radius, space, surface, type, type Ink } from "./tokens";

/** A group of facts under its heading. 16 px between groups, 4 px to its facts. */
export function Section({ label, trailing, children }: { label: string | null; trailing?: ReactNode; children: ReactNode }) {
  return (
    <section className={cn("flex flex-col", space.gap[1])}>
      {label ? (
        <h4 className={cn("flex items-baseline justify-between gap-2", type.section, ink[1])}>
          <span className="min-w-0">{label}</span>
          {trailing ? <span className={cn(type.mono, "shrink-0")}>{trailing}</span> : null}
        </h4>
      ) : null}
      {children}
    </section>
  );
}

/** A titled frame: its title on top, its children under a hairline. `padded` holds them in one padded cell. */
export function Box({ title, padded = false, children }: { title: ReactNode; padded?: boolean; children?: ReactNode }) {
  return (
    <section className={cn("flex min-w-0 flex-col", radius.box, surface.box, line.all)}>
      <h4 className={cn("flex min-w-0 items-baseline justify-between gap-2", space.row, type.ask, ink[1])}>
        <span className="min-w-0 break-words">{title}</span>
      </h4>
      {children ? (
        <div className={cn("flex min-w-0 flex-col", line.top, padded ? space.row : "divide-y divide-border")}>{children}</div>
      ) : null}
    </section>
  );
}

/** One short line with a mark before it and an optional value after it. */
export function Line({ mark, children, trailing, ink: level = 1 }: { mark?: ReactNode; children: ReactNode; trailing?: ReactNode; ink?: Ink }) {
  return (
    <li className={cn("flex items-start", space.gap[3])}>
      <span className="inline-flex h-[18px] w-4 shrink-0 items-center justify-center max-md:h-5">
        {mark ?? <span className={cn("size-1", radius.dot, fill.other)} />}
      </span>
      <span className={cn("min-w-0 flex-1 [overflow-wrap:anywhere]", type.body, ink[level])}>{children}</span>
      {trailing ? <span className="flex h-[18px] shrink-0 items-center max-md:h-5">{trailing}</span> : null}
    </li>
  );
}

export function Lines({ children }: { children: ReactNode }) {
  return <ul className={cn("flex flex-col", space.gap[1])}>{children}</ul>;
}

/** What a list says when it holds nothing: the dimmest ink, always under a brighter heading. */
export function EmptyState({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p data-empty="" className={cn(type.body, ink[4], className)}>
      {children}
    </p>
  );
}

/** A short mono value beside content: a repo, a ticket key, a command. */
export function Chip({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <span title={title} className={cn("inline-block max-w-44 shrink-0 truncate px-1.5 py-px align-middle", radius.box, surface.raised, line.all, type.code, ink[2])}>
      {children}
    </span>
  );
}

/**
 * A file path whole, framed like a Chip but wrapping: the folders in a dim ink, the file name (with its line) in the
 * body ink. Each segment is a unit that wraps only after its slash, never at a hyphen inside it, and breaks anywhere
 * only when it alone is longer than the line.
 */
export function FilePath({ path }: { path: string }) {
  const segments = path.split("/");
  const file = segments.pop();
  return (
    <span className={cn("inline-block max-w-full px-1.5 py-px align-middle [overflow-wrap:anywhere]", radius.box, surface.raised, line.all, type.code)}>
      {segments.map((folder, index) => (
        <span key={index} className={cn("inline-block max-w-full", ink[3])}>
          {folder}/
        </span>
      ))}
      <span className={cn("inline-block max-w-full", ink[1])}>{file}</span>
    </span>
  );
}

/** Text in one of the roles of the type scale, in one of the inks or tones. */
export function Text({
  as: Tag = "span",
  role = "body",
  ink: level = 1,
  className,
  children,
}: {
  as?: "span" | "p" | "div" | "h3" | "h4";
  role?: keyof typeof type;
  ink?: Ink;
  className?: string;
  children: ReactNode;
}) {
  return <Tag className={cn(type[role], ink[level], className)}>{children}</Tag>;
}

/** Code, or what a command printed, in a box that scrolls past its height. `whole`: a command that waits for its press has no such limit, so nobody runs a part they did not see. */
export function Output({ whole = false, children }: { whole?: boolean; children: ReactNode }) {
  return <pre className={cn(!whole && "max-h-60 overflow-auto", "whitespace-pre-wrap [overflow-wrap:anywhere]", space.px[2], space.py[2], radius.box, surface.box, type.code, ink[2])}>{children}</pre>;
}
