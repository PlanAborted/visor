// bb's own renderers inside a pane: Markdown (Mermaid included) and a file's diff. bb draws and sizes their
// controls, so the gallery's checks skip what lies inside data-host-component, but for an element that spills past it.
// bb widens a table, or a page a report draws, past its column up to --md-wide-block-max: the Markdown wrapper sets it to its own
// width, so each stays inside its box. A table too wide for it scrolls there.
import { useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { OnSheet } from "./Field";
import { FoldDepth } from "./Fold";
import { control, corner, frame, line, radius, sheetInk, sheetType, space, surface, tone, type } from "./tokens";
import { RECORDING, type PictureSize } from "../../model";
import { slackMarkdown } from "../../read/slackmark";
import { asWritten } from "./written";
import { experimental_Diff as BbDiff, Markdown as BbMarkdown } from "@get-bb/plugin-sdk/app";

const HEADINGS = "[&_:is(h1,h2,h3,h4,h5,h6)]:mt-3 [&_:is(h1,h2,h3,h4,h5,h6)]:mb-1 [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold";

// A Markdown file sits on the pane's type scale: its text and its headings at the body's size (type.body in
// tokens.ts), the headings set apart by weight, so a document's ## never outranks the pane's own Sections. Tailwind reads
// class names from the source text, so the values are written out whole here: a change to type.body changes them too.
const SCALE = cn(
  "[&_:is(p,li,td,th,blockquote)]:text-xs! [&_:is(p,li,td,th,blockquote)]:leading-[18px]!",
  "max-md:[&_:is(p,li,td,th,blockquote)]:text-sm! max-md:[&_:is(p,li,td,th,blockquote)]:leading-5!",
  HEADINGS,
  "[&_:is(h1,h2,h3,h4,h5,h6)]:text-xs! [&_:is(h1,h2,h3,h4,h5,h6)]:leading-[18px]!",
  "max-md:[&_:is(h1,h2,h3,h4,h5,h6)]:text-sm! max-md:[&_:is(h1,h2,h3,h4,h5,h6)]:leading-5!",
);

/** The same on a sheet: its words (sheetType.body in tokens.ts). */
const SHEET_SCALE = cn(
  "[&_:is(p,li,td,th,blockquote)]:text-[14px]! [&_:is(p,li,td,th,blockquote)]:leading-5!",
  "max-md:[&_:is(p,li,td,th,blockquote)]:text-[16px]! max-md:[&_:is(p,li,td,th,blockquote)]:leading-[22px]!",
  HEADINGS,
  "[&_:is(h1,h2,h3,h4,h5,h6)]:text-[14px]! [&_:is(h1,h2,h3,h4,h5,h6)]:leading-5!",
  "max-md:[&_:is(h1,h2,h3,h4,h5,h6)]:text-[16px]! max-md:[&_:is(h1,h2,h3,h4,h5,h6)]:leading-[22px]!",
);

/** The same in a fold on a sheet: a quiet detail's size (sheetType.aside in tokens.ts). */
const FOLD_SCALE = cn(
  "[&_:is(p,li,td,th,blockquote)]:text-[13px]! [&_:is(p,li,td,th,blockquote)]:leading-[18px]!",
  "max-md:[&_:is(p,li,td,th,blockquote)]:text-[14px]! max-md:[&_:is(p,li,td,th,blockquote)]:leading-5!",
  HEADINGS,
  "[&_:is(h1,h2,h3,h4,h5,h6)]:text-[13px]! [&_:is(h1,h2,h3,h4,h5,h6)]:leading-[18px]!",
  "max-md:[&_:is(h1,h2,h3,h4,h5,h6)]:text-[14px]! max-md:[&_:is(h1,h2,h3,h4,h5,h6)]:leading-5!",
);

export function Markdown(props: ComponentProps<typeof BbMarkdown>) {
  const onSheet = useContext(OnSheet);
  const folded = useContext(FoldDepth) > 0;
  return (
    <div data-host-component="" className={cn("min-w-0 overflow-x-auto [--md-wide-block-max:100%]", !onSheet ? SCALE : folded ? FOLD_SCALE : SHEET_SCALE)}>
      <BbMarkdown {...props} />
    </div>
  );
}

/**
 * A one-line text a session wrote, drawn with its code, bold and links: what only looks like markup in it, such as a
 * tag or a path, shows as text (written.ts). A file or a pull request's body, which holds HTML on purpose, takes Markdown.
 */
export function Written({ children }: { children: string }) {
  return <Markdown content={asWritten(children)} />;
}

export function SlackText({ children }: { children: string }) {
  return <Markdown content={slackMarkdown(children)} />;
}

/** The room of a picture whose size nobody read and this browser never drew: the shape of a window at a desk, as wide as the box. */
const UNSEEN: PictureSize = { width: 1600, height: 1000 };
/** A file's size stays with the browser: a picture kept under its name is seldom drawn anew, and a new size replaces it. */
const sizeKey = (threadId: string, file: string) => `work:picture:${threadId}:${file}`;
function seenSize(threadId: string, file: string): PictureSize | null {
  const [width, height] = (window.localStorage.getItem(sizeKey(threadId, file)) ?? "").split("x").map(Number);
  return width && height ? { width, height } : null;
}
const sizeOf = (drawn: EventTarget | null): PictureSize | null =>
  drawn instanceof HTMLImageElement ? { width: drawn.naturalWidth, height: drawn.naturalHeight }
  : drawn instanceof HTMLVideoElement ? { width: drawn.videoWidth, height: drawn.videoHeight }
  : null;

/**
 * One picture or recording on the thread's machine, open in a box, drawn by bb's Markdown so a press opens it at full
 * size. file is a path inside root, or an absolute path: bb serves either from the thread's machine; root is null while
 * it is read. The box has the picture's room from the start, by `size` or else the size this browser drew, so what is under it stays where it is. A file that does
 * not load is named in a line in place of bb's broken image.
 */
export function Picture({ threadId, root, file, caption, size }: { threadId: string; root: string | null; file: string; caption: string; size: PictureSize | null }) {
  const [state, setState] = useState<"loading" | "drawn" | "failed">("loading");
  const [seen] = useState(() => seenSize(threadId, file));
  const room = size ?? seen ?? UNSEEN;
  const onSheet = useContext(OnSheet);
  // These events of an image do not bubble: the box hears them in the capture phase, from inside bb's renderer, and
  // from before the paint, as a picture the browser holds loads at once.
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const holder = box.current;
    if (!holder) return;
    const drawn = ({ target }: Event) => {
      const size = sizeOf(target);
      if (!size) return;
      setState("drawn");
      if (size.width && size.height) window.localStorage.setItem(sizeKey(threadId, file), `${size.width}x${size.height}`);
    };
    const fail = ({ target }: Event) => {
      if (sizeOf(target)) setState("failed");
    };
    const heard = [["load", drawn], ["loadedmetadata", drawn], ["error", fail]] as const;
    for (const [event, hear] of heard) holder.addEventListener(event, hear, true);
    return () => {
      for (const [event, hear] of heard) holder.removeEventListener(event, hear, true);
    };
  }, [threadId, file]);
  if (state === "failed") return <p data-picture-failed={file} className={cn("[overflow-wrap:anywhere]", onSheet ? sheetType.aside : type.label, tone.bad)}>The picture does not load: {file}</p>;
  const path = file.split("/").map(encodeURIComponent).join("/");
  const recording = RECORDING.test(file);
  const from = root === null ? undefined : ({ threadId, rootPath: root, target: { kind: "thread-storage", threadId, path: "proof.md" } } as const);
  return (
    <div ref={box} className={cn("overflow-hidden [&_img]:my-0! [&_img]:block [&_img]:max-w-full [&_p]:m-0 [&_video]:max-w-full", radius.box, line.all, surface.box)}>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start *:[grid-area:1/1]">
        {state === "loading" ? <span aria-hidden="true" className="block max-w-full" style={{ width: room.width, aspectRatio: `${room.width} / ${room.height}` }} /> : null}
        {from ? <Markdown content={recording ? `<video controls src="${path}"></video>` : `![${caption}](${path})`} experimental_document={from} /> : null}
      </div>
      {recording ? <Markdown content={`[Open the recording](${path})`} experimental_document={from} /> : null}
    </div>
  );
}

export function Diff(props: ComponentProps<typeof BbDiff>) {
  return (
    <div data-host-component="" className="min-w-0">
      <BbDiff {...props} />
    </div>
  );
}

/** bb's name for the press on a drawn Mermaid block that opens it full screen, with zoom and pan. */
const OPEN_MERMAID = "Open Mermaid diagram";
/** What bb draws in place of a Mermaid diagram it could not render: the source, in a code block. */
const DREW_SOURCE = "code.language-mermaid";
/** bb draws HTML-capable Markdown with a plain stand-in until its renderer loads, then draws the block again. */
const LOADING_HTML = '[aria-label="Loading embedded HTML"]';

/**
 * A press that opens a Mermaid drawing in bb's full-screen view, for a screen too narrow to draw it readably in
 * place. bb draws a block only once enough of it scrolls into view, and offers its full-screen press only once drawn:
 * the block stays in the page under the press, clipped to the press's box and transparent, and the press presses
 * bb's own button.
 */
export function MermaidOpener({ source, label, summary }: { source: string; label: string; summary: string }) {
  const block = useRef<HTMLDivElement>(null);
  const press = useRef<HTMLButtonElement>(null);
  const [asked, setAsked] = useState(false);
  const [failed, setFailed] = useState(false);
  // bb's buttons in the hidden block stay out of the Tab order: the press the user sees is the only stop.
  useEffect(() => {
    const holder = block.current;
    if (!holder) return;
    const unfocus = () => holder.querySelectorAll("button").forEach((button) => button.setAttribute("tabindex", "-1"));
    unfocus();
    const watch = new MutationObserver(unfocus);
    watch.observe(holder, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const holder = block.current;
    if (!asked || !holder) return;
    const open = () => {
      // A view opened on the stand-in's drawing closes when bb draws the block again.
      if (holder.querySelector(LOADING_HTML)) return false;
      const button = holder.querySelector<HTMLButtonElement>(`button[aria-label="${OPEN_MERMAID}"]`);
      // bb shows a diagram it could not draw as its source, with no button to open it.
      if (!button && holder.querySelector(DREW_SOURCE)) {
        setAsked(false);
        setFailed(true);
        return true;
      }
      if (!button) return false;
      setAsked(false);
      button.click();
      return true;
    };
    if (open()) return;
    // A press before bb finished drawing opens the view once its button appears.
    const watch = new MutationObserver(open);
    watch.observe(holder, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [asked]);
  return (
    // The press's own padding is the space around it, as in Behind.
    <div className="relative -my-3 flex flex-col">
      <button ref={press} type="button" aria-haspopup="dialog" onClick={() => setAsked(true)} className={cn("-mx-2 flex min-h-11 w-[calc(100%+16px)] cursor-pointer items-start gap-3 px-2 py-3 text-left", sheetType.aside, corner.row, control.focus, frame.hover)}>
        <span className={cn("min-w-0 flex-1 [overflow-wrap:anywhere]", sheetInk[1])}>
          {label}
          {summary ? <span className={cn("block", sheetInk[2])}>{summary}</span> : null}
        </span>
        <Icon name="Maximize2" aria-hidden="true" className={cn("h-[1lh] w-4 shrink-0 max-md:w-[18px]", sheetInk[2])} />
      </button>
      {/* bb's view hands focus back to its own button on close: it goes on to the press the user saw. */}
      <div
        ref={block}
        data-host-component=""
        aria-hidden="true"
        onFocus={() => press.current?.focus()}
        className="pointer-events-none absolute inset-0 overflow-hidden opacity-0"
      >
        <BbMarkdown content={`\`\`\`mermaid\n${source}\n\`\`\``} />
      </div>
      {failed ? (
        <div data-host-component="" className={cn("flex flex-col", space.gap[1])}>
          <span className={cn(type.label, tone.bad)}>bb could not draw this diagram: its source follows.</span>
          <BbMarkdown content={`\`\`\`\n${source}\n\`\`\``} />
        </div>
      ) : null}
    </div>
  );
}
