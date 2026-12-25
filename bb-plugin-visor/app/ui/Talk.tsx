// A conversation on a sheet: each post with who wrote it and when over it, and beside it, or under it where the sheet is
// narrow, where it went.
import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { COLUMNS, HANG, PROOF } from "./columns";
import { rhythm, sheetInk, sheetType } from "./tokens";

export function Posts({ children }: { children: ReactNode }) {
  return <ul data-posts className={cn("flex min-w-0 flex-col", rhythm.item)}>{children}</ul>;
}

/** One post. `quiet`: it stands around the posts that matter. `under` is what hangs under its text: its thread, and the press that adds its author. */
export function Post({ who, went = null, quiet = false, under = null, children }: { who: ReactNode; went?: ReactNode; quiet?: boolean; under?: ReactNode; children: ReactNode }) {
  return (
    <li className={cn(HANG, COLUMNS, sheetType.body)}>
      <span aria-hidden="true" />
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className={cn(sheetType.aside, sheetInk[2])}>{who}</p>
        <p className={cn("whitespace-pre-wrap", quiet ? sheetInk[2] : sheetInk[1])}>{children}</p>
        {under}
      </div>
      {went ? <div data-proof className={cn(PROOF, sheetType.aside, sheetInk[2])}>{went}</div> : null}
    </li>
  );
}

/** The last item of a list of posts, which its sheet scrolls to once it draws: a conversation opens at its newest post. */
export function LastPost() {
  const end = useRef<HTMLLIElement>(null);
  // In braces: Chrome's scrollIntoView returns a promise, which React would call as the effect's clean-up.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, []);
  return <li ref={end} aria-hidden="true" className="-mt-3" />;
}

/** A field with its name over it, in a row of its own kind. */
export function Named({ label, children }: { label: string; children: ReactNode }) {
  return <label className={cn("flex min-w-0 flex-col", rhythm.detail, sheetType.aside, sheetInk[2])}><span>{label}</span>{children}</label>;
}
