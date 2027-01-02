// An HTML page a session made, drawn whole: at the full width it is given and as tall as the page is, so only visor's own page scrolls.
import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { documentOf, fitAgain, fitIn, fitTo, fromPage, lookMessage, themeCss, vwOf, type PageSize } from "./drawn-page";
import { Loading } from "./Loading";

/** The page's text, the address its relative files load from, and the styles it is given beside its own. */
export interface PageSource {
  html: string;
  base: string;
  css: string;
}

/** The width of a box, kept as it is resized. */
function useWidth<E extends HTMLElement>(): [React.RefObject<E | null>, number] {
  const ref = useRef<E>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry?.contentRect.width ?? 0)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** The room of a page this browser never drew: about half a phone's screen. */
const UNSEEN_PX = 400;
const heightKey = (threadId: string, file: string) => `work:page:${threadId}:${file}`;

function theme(): string {
  const root = document.documentElement;
  const style = getComputedStyle(root);
  return themeCss(root.classList.contains("dark"), (name) => style.getPropertyValue(name));
}

/** The frame of a page: bb's theme as it changes, and the tabs its links open. `vw` is the room a share of its window is one of, null for its own frame. */
function PageFrame({ title, source, vw = null, onSize, ...props }: { title: string; source: PageSource; vw?: number | null; onSize?: (size: PageSize) => void } & Pick<ComponentProps<"iframe">, "className" | "style" | "onLoad">) {
  const frame = useRef<HTMLIFrameElement>(null);
  // A new document starts the page anew: a new theme or a new room reaches the one that stands.
  const [content] = useState(() => documentOf(source.html, { ...source, theme: theme(), screen: window.innerHeight }));
  const tell = useCallback(() => frame.current?.contentWindow?.postMessage(lookMessage(theme(), vw), "*"), [vw]);
  const sized = useRef(onSize);
  useEffect(() => { sized.current = onSize; });
  useEffect(() => {
    const hear = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const said = fromPage(event.data);
      if (said && "size" in said) sized.current?.(said.size);
      // The page can send this with no press: only a press of the user's in it opens a tab.
      if (said && "link" in said && document.activeElement === frame.current && navigator.userActivation?.isActive !== false) window.open(said.link, "_blank", "noopener,noreferrer");
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, []);
  // bb changes its theme by the root's class and style, or by a sheet in the head.
  useEffect(() => {
    tell();
    const watch = new MutationObserver(tell);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [tell]);
  // The sandbox lets the page's scripts run, and reach nothing of bb. A page that loads itself again has the look it began with.
  return <iframe {...props} ref={frame} title={title} srcDoc={content} sandbox="allow-scripts allow-forms" onLoad={(event) => { tell(); props.onLoad?.(event); }} />;
}

/**
 * It keeps its room while `source` is read, by the height this browser last drew. A page that needs more than the width is laid
 * out as wide as it needs, and drawn smaller.
 */
export function DrawnPage({ threadId, file, title, source }: { threadId: string; file: string; title: string; source: PageSource | null }) {
  const [box, room] = useWidth<HTMLDivElement>();
  const [fit, setFit] = useState(() => fitIn(0, Number(window.localStorage.getItem(heightKey(threadId, file))) || UNSEEN_PX));
  if (room > 0 && fit.room !== room) setFit(fitAgain(fit, room));
  const [drawn, setDrawn] = useState(false);
  if (!drawn && fit.height !== null) setDrawn(true);
  useEffect(() => {
    if (fit.height !== null) window.localStorage.setItem(heightKey(threadId, file), String(fit.shown));
  }, [threadId, file, fit]);
  return (
    <div ref={box} data-drawing={file} data-waits={fit.height === null ? "" : undefined} className="relative w-full overflow-hidden" style={{ height: fit.shown }}>
      {source === null ? <Loading /> : null}
      {source !== null && fit.room > 0 ? (
        <PageFrame
          title={title}
          source={source}
          vw={vwOf(fit)}
          onSize={(size) => setFit((fit) => fitTo(fit, size))}
          // A page that says no size is still seen.
          onLoad={() => setDrawn(true)}
          className={cn("block max-w-none origin-top-left border-0", !drawn && "opacity-0")}
          style={{ width: fit.wide, height: fit.height ?? fit.shown / fit.scale, transform: fit.scale < 1 ? `scale(${fit.scale})` : undefined }}
        />
      ) : null}
    </div>
  );
}

/** The page at its own size, in a room of its own that it fills: there it scrolls. */
export const PageAtSize = (props: { title: string; source: PageSource }) => <PageFrame {...props} className="block size-full border-0" />;
