// The parts of an answer that its sheet draws while it waits and once it is over: its mockups and pictures, and its draft or report whole.
import { useState } from "react";
import { experimental_FilePreview as FilePreview, useBbNavigate, useRpc, type PluginFileOpenerProps } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { AnswerArtifact } from "../model";
import { useRead } from "./data";
import { Reading, ReadFailed } from "./frame";
import { readMockup } from "./mockup";
import * as ui from "./ui";
import { Seen } from "./BuiltSections";

/**
 * The mockups and pictures of what the answer found or proposes, drawn first. A mockup is an HTML page in the thread's
 * storage folder, drawn whole in visor's own frame: bb's, as in the chat, stops at a height and reaches past its column.
 * Several mockups take one press each, by its caption.
 */
export function Shown({ threadId, artifact }: { threadId: string; artifact: AnswerArtifact }) {
  const { mockups, media } = artifact.body;
  return (
    <div className={cn("flex flex-col", ui.space.gap[4])}>
      {/* A new version may name other mockups: keyed by it, the first tab shows again. */}
      {mockups.length > 0 ? <Mockups key={artifact.version} threadId={threadId} artifact={artifact} /> : null}
      {media.length > 0 ? <Seen threadId={threadId} media={media} /> : null}
    </div>
  );
}

function Mockups({ threadId, artifact }: { threadId: string; artifact: AnswerArtifact }) {
  const mockups = artifact.body.mockups;
  const [chosen, setChosen] = useState(0);
  const mockup = mockups[chosen]!;
  return (
    <figure data-mockup className={cn("flex flex-col", ui.space.gap[2])}>
      {mockups.length > 1 ? (
        <div role="radiogroup" aria-label="Mockups" onKeyDown={ui.walkRadios} className={cn("flex flex-wrap", ui.space.gap[2])}>
          {mockups.map((each, index) => (
            <ui.WayPress key={index} chosen={index === chosen} onClick={() => setChosen(index)}>
              {each.caption}
            </ui.WayPress>
          ))}
        </div>
      ) : (
        <figcaption className={cn(ui.sheetType.aside, ui.sheetInk[2])}>{mockup.caption}</figcaption>
      )}
      <Mockup key={mockup.file} threadId={threadId} mockup={mockup} />
    </figure>
  );
}

function Mockup({ threadId, mockup: { file, caption } }: { threadId: string; mockup: AnswerArtifact["body"]["mockups"][number] }) {
  const navigate = useBbNavigate();
  const read = useRead(() => readMockup(threadId, file), [threadId, file]);
  const press = ui.useAct();
  const open = async () => {
    if (!navigate.experimental_openFilePreview({ target: { kind: "thread-storage", threadId, path: file }, location: null, opener: MOCKUP_OPENER })) throw new Error("bb did not open the mockup.");
  };
  return (
    <>
      <div><ui.TextLink className={ui.sheetType.aside} onClick={() => press.run(open, { ownResult: true })}>Open it larger</ui.TextLink></div>
      <ui.Failed reason={press.error} />
      {read.at === "failed" ? (
        <ReadFailed what="The mockup" why={read.why} onRetry={read.retry} />
      ) : (
        <ui.DrawnPage threadId={threadId} file={file} title={caption} source={read.at === "ready" ? read.data : null} />
      )}
    </>
  );
}

/** The opener app.tsx registers for a mockup: bb's own draws a page without bb's theme, which visor's page kit is written with. */
export const MOCKUP_OPENER = "mockup";

/** A mockup in a tab of bb's side panel, at its own size, under bb's own header of a file. */
export function MockupTab({ path, source: { threadId }, Original }: PluginFileOpenerProps) {
  if (threadId === null) return <Original />;
  return <FilePreview target={{ kind: "thread-storage", threadId, path }} renderPreview={() => <MockupAtSize threadId={threadId} file={path} />} />;
}

function MockupAtSize({ threadId, file }: { threadId: string; file: string }) {
  const read = useRead(() => readMockup(threadId, file), [threadId, file]);
  return <Reading read={read} what="The mockup">{(source) => <ui.PageAtSize title={file} source={source} />}</Reading>;
}

/** The draft or the report, a Markdown file in the thread's storage folder, drawn whole by bb's own renderer. */
export function Document({ threadId, of = "answer" }: { threadId: string; of?: "answer" | "built" }) {
  const rpc = useRpc<typeof rpcContract>();
  const read = useRead(() => rpc.call("answer_document", { threadId, of }), [rpc, threadId, of]);
  return <Reading read={read} what="The document">{(document) => <DocumentText threadId={threadId} read={document} />}</Reading>;
}

function DocumentText({ threadId, read }: { threadId: string; read: { root: string; file: string; text: string } }) {
  return (
    <div className="[&_img]:max-w-full">
      <ui.Markdown
        content={read.text}
        experimental_document={{ threadId, rootPath: read.root, target: { kind: "thread-storage", threadId, path: read.file } }}
      />
    </div>
  );
}
