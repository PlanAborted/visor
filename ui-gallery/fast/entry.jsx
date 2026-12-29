// The fast page: one of the visor plugin's panes, drawn from the plugin's built app on the SDK's test runtime, its
// reads answered by the fixture host (host.mjs) through POST /rpc/<method>. Once loaded it sets window.ready, or
// window.failed when it cannot load; window.show(kind, id, thread) then draws a slot in bb's frame for it (#frame), and
// window.probe() sets window.visible to the panes each seeded thread shows.
import * as React from 'react';
import * as reactDom from 'react-dom';
import * as jsxRuntime from 'react/jsx-runtime';
import * as clsx from 'clsx';
import * as classVarianceAuthority from 'class-variance-authority';
import * as tailwindMerge from 'tailwind-merge';
import * as zod from 'zod';
import { PatchDiff } from '@pierre/diffs/react';
import { installTestPluginRuntime, loadPluginApp, renderSlot } from '@get-bb/plugin-sdk/testing/app';

/**
 * The test runtime draws a diff as plain text, with no line a press can find. A page that sets window.linedDiffs draws it
 * by the library bb's own viewer is made of, under the same names in the same open shadow root.
 */
const withLines = (Plain) => function GalleryDiff(props) {
  if (!window.linedDiffs) return <Plain {...props} />;
  return <PatchDiff patch={props.patch} disableWorkerPool options={{ overflow: props.overflow, disableLineNumbers: props.showLineNumbers === false, disableFileHeader: true, diffStyle: 'unified' }} />;
};
/**
 * bb draws a thread's title text in a span that truncates on one line; the SDK's test ThreadTitle draws it bare. Every
 * install of the test runtime (renderSlot installs it again) gets bb's span around it, so a box that holds a title
 * fails here as it fails in bb.
 */
/** The test runtime draws each icon as an empty box. A shut fold with no arrow reads as a heading with nothing under it, so that one icon is drawn. */
const FOLD_ARROW = 'ChevronRight';
const withArrow = (Bare) => ({ name, fallback, ...props }) =>
  name === FOLD_ARROW ? <svg {...props} data-icon={name} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m9 5 7 7-7 7" /></svg> : <Bare name={name} fallback={fallback} {...props} />;
/** The test runtime prints Markdown as its text. A picture of a thread (app/ui/Host.tsx) is drawn at the address bb gives it. */
const PICTURE = /^!\[([^\]]*)\]\((.+)\)$/;
const withPictures = (Plain) => function GalleryMarkdown({ experimental_document: document, ...props }) {
  const [, caption, file] = PICTURE.exec(props.content) ?? [];
  if (!document || !file) return <Plain {...props} />;
  const { target: { threadId }, rootPath } = document;
  const src = `/api/v1/threads/${threadId}/${rootPath === '/' ? 'host-files' : 'thread-storage/files'}/${file.replace(/^\//, '')}`;
  return <p><img src={src} alt={caption} /></p>;
};
const withBbTitle = new WeakMap();
function bbTitled(sdk) {
  if (!withBbTitle.has(sdk)) {
    const Bare = sdk.ThreadTitle;
    withBbTitle.set(sdk, { ...sdk, Markdown: withPictures(sdk.Markdown), useBbNavigate: followed(sdk.useBbNavigate), experimental_Diff: withLines(sdk.experimental_Diff), experimental_Icon: withArrow(sdk.experimental_Icon), ThreadTitle: (props) => <span className="truncate whitespace-pre"><Bare {...props} /></span> });
  }
  return withBbTitle.get(sdk);
}
/** bb keeps a page mounted while its address changes under it; the test runtime only records the call, so the task's page follows it here. */
const FOLLOWED = 'task';
function followed(useRecorded) {
  return () => {
    const recorded = useRecorded();
    return React.useMemo(() => ({
      ...recorded,
      toPluginPanel: (path, options) => {
        recorded.toPluginPanel(path, options);
        if (path !== FOLLOWED || !options?.subPath) return;
        window.landed = options.subPath;
        window.route?.(options.subPath);
      },
      // The thread view is bb's own: the gallery runs what the plugin runs in it, which may send the thread on to its page.
      toThread: (threadId, options) => {
        recorded.toThread(threadId, options);
        window.threadView(threadId, options?.messageSeq);
      },
    }), [recorded]);
  };
}
/** The registration of a page whose address window.route(subPath) sets, as bb does on a navigation. */
const routed = (registration) => ({
  ...registration,
  component: (props) => {
    const [subPath, setSubPath] = React.useState(props.subPath);
    window.route = setSubPath;
    return <registration.component {...props} subPath={subPath} />;
  },
});
let runtime;
Object.defineProperty(globalThis, '__bbPluginRuntime', {
  configurable: true,
  get: () => runtime,
  set: (given) => { runtime = given.pluginSdkApp ? { ...given, pluginSdkApp: bbTitled(given.pluginSdkApp) } : given; },
});
globalThis.__bbPluginRuntime = { react: React, reactDom, jsxRuntime, clsx, classVarianceAuthority, tailwindMerge, zod };
installTestPluginRuntime();

/**
 * Every rpc of the plugin, at bb's own URL, answered by the fixture host as bb's server answers it: a refusal rejects
 * with its message, and a call that reached no server carries bb's code for it. window.reads counts the reads in flight by method.
 */
window.reads = {};
const noTransport = (error) => { throw Object.assign(error, { code: 'transport_error' }); };
const rpc = new Proxy({}, {
  get: (_, method) => async (input) => {
    window.reads[method] = (window.reads[method] ?? 0) + 1;
    try {
      const answer = await (await fetch(`/api/v1/plugins/visor/rpc/${String(method)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input ?? null) }).catch(noTransport)).json();
      if (!answer.ok) throw new Error(answer.error?.message ?? `${String(method)} failed`);
      return answer.result;
    } finally {
      window.reads[method] -= 1;
    }
  },
});

/**
 * The frame bb draws a slot in, each kind's box and the boxes inside it, as bb lays them out at 1440, 700 and 390
 * wide (narrower than 48rem is bb's phone layout):
 * - tab: the right panel, under its 48 px toolbar at the window's right edge, half of what the 320 px sidebar leaves
 *   at desk width (less its 1 px seam), the whole width on a phone. A flush pane fills it; a padded one scrolls inside
 *   bb's padding.
 * - list: the sidebar's scrolling content, under its header, beside the 48 px rail; on a phone, the open sidebar
 *   over the page, beside its 60 px edge and above its footer.
 * - page: the main area under its 48 px header, right of the 320 px sidebar, the whole width on a phone.
 * - overlay: the whole window, over bb's app, where a dialog of the plugin opens.
 * On a phone a frame spans the window by its two edges, not by innerWidth: a slot is drawn before its frame, and a
 * bleed in it widens a phone's layout for that moment, so a width read then would stay too wide.
 */
const FRAMES = {
  tab: (phone, layout) => ({
    box: phone ? { left: 0, right: 0, top: 48, bottom: 0 } : { right: 0, top: 48, bottom: 0, width: (innerWidth - 320) / 2 - 1 },
    tone: 'bg-sidebar',
    inner: `<div class="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-sidebar"><div class="${layout === 'flush' ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'min-h-0 flex-1 overflow-x-auto overflow-y-auto p-4 pb-3'}"></div></div>`,
  }),
  list: (phone) => ({
    box: phone ? { left: 60, top: 48, bottom: 51, width: 274 } : { left: 48, top: 48, bottom: 47, width: 271 },
    tone: 'bg-sidebar',
    inner: '<div data-sidebar="content" class="flex min-h-0 flex-1 flex-col gap-2 overflow-auto bg-sidebar [scrollbar-gutter:stable]"></div>',
  }),
  page: (phone) => ({
    box: phone ? { left: 0, right: 0, top: 48, bottom: 0 } : { left: 320, top: 48, bottom: 0, width: innerWidth - 320 },
    tone: 'bg-background',
    inner: '<div class="flex min-h-0 min-w-0 flex-1 flex-col p-4 md:p-5"><div data-testid="plugin-panel-body" class="-m-4 flex min-h-0 flex-1 flex-col overflow-hidden md:-m-5"></div></div>',
  }),
  overlay: () => ({ box: { left: 0, right: 0, top: 0, bottom: 0 }, tone: 'bg-background', inner: '<div class="flex min-h-0 flex-1 flex-col"></div>' }),
};

/** Marks a slot's root as bb marks the root of each plugin region it draws: display contents, with bb's marks of the plugin. */
function markRoot(root) {
  root.className = 'contents';
  for (const mark of ['data-bb-plugin-root', 'data-bb-plugin-scope-work']) root.setAttribute(mark, '');
  root.dataset.bbPlugin = 'visor';
}

/**
 * Draws bb's frame of a kind (#frame) around a slot's root. The test runtime's container, where React listens for
 * events, becomes the root as bb draws it: display contents, with bb's marks of the plugin.
 */
function frame(kind, layout, root) {
  const { box, tone, inner } = FRAMES[kind](innerWidth < 768, layout);
  const outer = document.createElement('div');
  outer.id = 'frame';
  outer.className = `flex min-h-0 flex-col overflow-hidden ${tone}`;
  outer.style.cssText = `position: absolute; ${Object.entries(box).map(([side, px]) => `${side}: ${px}px`).join('; ')};`;
  outer.innerHTML = inner;
  markRoot(root);
  let slot = outer;
  while (slot.firstElementChild) slot = slot.firstElementChild;
  slot.append(root);
  document.body.append(outer);
}

/** Each pane each thread shows, by the pane's own useVisible, kept in window.visible as the reads land. */
function Probe({ threadIds, tabs }) {
  // A thread's panes only: the task page's tabs of bb's side panel read a page's address, not a thread.
  const ofThread = tabs.filter((tab) => tab.context?.kind !== 'nav-panel');
  window.visible = Object.fromEntries(threadIds.map((threadId) => [threadId, ofThread.filter((tab) => tab.useVisible({ threadId })).map((tab) => tab.id)]));
  return null;
}

/** What the plugin runs in bb's thread view, and draws nothing: whether the thread's own pane shows. */
function InThreadView({ threadId, tab }) {
  tab.useVisible({ threadId });
  return null;
}

try {
  const { threads, archived, all, projects, projectOf, cards = {} } = await (await fetch('/sidebar')).json();
  const app = await loadPluginApp(() => import('/app.js'));
  // bb's sidebar lists the threads that are not archived: a pane reads a thread it does not list as closed. The test
  // runtime gives one list to every caller, whatever lifecycles it asks, so the task list and the chief's
  // message, which ask the archived threads too, get their own.
  const sidebarThreads = { status: 'ready', threads, projects, sections: [], experimental_archived: null };
  const listThreads = { ...sidebarThreads, threads: [...threads, ...archived] };
  let shown = null;
  // While bb gives no answer, its SDK passes on the browser's own error.
  let reachable = true;
  const fetched = (answer) => async (input) => { if (!reachable) throw new TypeError('Failed to fetch'); return answer(input); };
  // bb's own reads a pane makes past the plugin's rpc: a thread's machine, where a cited file opens (host.mjs answers
  // the same), and its terminals, which the seeds have none of.
  const sdk = {
    threads: {
      storageLocation: fetched(async ({ threadId }) => ({ hostId: 'host_1', storageRootPath: `/storage/${threadId}` })),
      // The cards of bb's own that wait, which a scene puts in the sidebar's answer; what the page answers is kept for it.
      interactions: { list: fetched(async ({ threadId }) => cards[threadId] ?? []), resolve: async (answer) => { window.cardAnswered = answer; return {}; } },
    },
    terminals: { list: fetched(async () => ({ sessions: [] })) },
  };
  // bb Desktop on its own Mac, as the user runs it, draws the presses only the Mac has, such as Show; a phone, the
  // touch window, has none of them.
  const DESKTOP = { status: 'ready', servers: [{ active: true, kind: 'local' }] };
  const servers = matchMedia('(pointer: coarse)').matches ? null : DESKTOP;
  /**
   * Draws a slot in bb's frame, in place of the one drawn before: a thread's pane ('tab', by its id), the sidebar's
   * list ('list'), a page ('page', a task's page by its thread) or an overlay over the app ('overlay'). The plugin keeps its window's reads across
   * them, as in bb.
   */
  window.show = (kind, id, threadId) => {
    for (const each of [shown].flat()) each?.unmount();
    document.getElementById('frame')?.remove();
    history.replaceState(null, '', '/');
    const registration = { tab: app.tabs, list: app.threadLists, page: app.navPanels, overlay: app.appOverlays }[kind].find((each) => each.id === id);
    if (!registration) throw new Error(`the plugin registers no ${kind} ${id}`);
    const props = kind === 'tab' ? { threadId } : kind === 'list' ? { activeThreadId: null, onNavigate: () => {} } : kind === 'page' && threadId ? { subPath: threadId } : {};
    shown = renderSlot(kind === 'page' && id === FOLLOWED ? routed(registration) : registration, props, { rpc, pluginId: 'visor', context: { projectId: threadId ? projectOf[threadId] : null, threadId }, sidebarThreads: kind === 'list' ? listThreads : sidebarThreads, sdk, servers });
    frame(kind, registration.layout, shown.container);
  };
  /**
   * Draws a chief's message in the main area, as bb draws an assistant message's leaf directives: each of
   * `directives` ({ id, attributes }) by the plugin's messageDirective of that id, each a plugin region of its own.
   */
  window.showMessage = (directives, threadId) => {
    for (const each of [shown].flat()) each?.unmount();
    document.getElementById('frame')?.remove();
    const message = { id: 'msg_gallery', threadId, turnId: null, projectId: projectOf[threadId] ?? null };
    const body = document.createElement('div');
    frame('page', null, body);
    body.className = 'overflow-y-auto p-4 text-sm';
    for (const name of ['data-bb-plugin-root', 'data-bb-plugin-scope-work', 'data-bb-plugin']) body.removeAttribute(name);
    shown = directives.map((each) => {
      if (each.prose) {
        const paragraph = document.createElement('p');
        paragraph.className = 'mb-2 last:mb-0';
        paragraph.textContent = each.prose;
        body.append(paragraph);
        return null;
      }
      const registration = app.messageDirectives.find((one) => one.id === each.id);
      if (!registration) throw new Error(`the plugin registers no message directive ${each.id}`);
      const drawn = renderSlot(registration, { attributes: each.attributes, source: `::${each.id}`, message, openWorkspaceFile: null }, { rpc, pluginId: 'visor', context: { projectId: message.projectId, threadId }, sidebarThreads: listThreads, sdk, servers });
      markRoot(drawn.container);
      body.append(drawn.container);
      return drawn;
    });
  };
  /**
   * Opens a thread's view at bb's own address for it. window.landed is where the user ends, null until it is known: that
   * address, or the task page's the plugin sent the view on to. `state` is what bb's router keeps with the entry. After the
   * press, as bb draws a new screen.
   */
  window.threadView = (threadId, messageSeq, state = null) => {
    window.landed = null;
    setTimeout(() => {
      const address = `/threads/${threadId}${messageSeq === undefined ? '' : `#msg=${messageSeq}`}`;
      history.pushState(state, '', address);
      window.landed = address;
      const tab = app.tabs.find((each) => each.id === FOLLOWED);
      shown = [shown, renderSlot({ component: InThreadView }, { threadId, tab }, { rpc, pluginId: 'visor', context: { projectId: projectOf[threadId], threadId }, sidebarThreads, sdk, servers })].flat();
    });
  };
  /** Ends a show pressed in a thread's composer while bb shows a task's page at `subPath`, or no page of the plugin when null. */
  window.showOver = (threadId, subPath) => {
    window.landed = null;
    const context = { projectId: null, threadId: null, experimental_pluginPanel: subPath && { pluginId: 'visor', path: FOLLOWED, subPath } };
    shown = [shown, renderSlot(app.appOverlays.find((each) => each.id === 'show-context'), {}, { rpc, pluginId: 'visor', context, sidebarThreads, sdk, servers: DESKTOP })].flat();
    app.composerCommands.find((each) => each.id === 'show').run({ composer: { scope: { kind: 'thread', threadId }, text: '', replace: () => {} } });
  };
  /** Sends a signal of the plugin's server to what is drawn, as bb brings it to a page. One at a time: the test runtime draws nothing more once two overlap. */
  window.signal = async (channel, payload) => { for (const each of [shown].flat()) await each?.emitRealtime(channel, payload); };
  /** What bb's connection reads to what is drawn: 'reconnecting' is a bb that gives no answer. */
  window.connection = async (state) => { reachable = state === 'connected'; for (const each of [shown].flat()) await each?.setRealtimeConnectionState(state); };
  /** Draws the end of bb's title bar over a task's page and the menu's overlay beside it, as bb does on every page. */
  window.showBar = (threadId) => {
    const { headerContent } = app.navPanels.find((each) => each.id === FOLLOWED);
    const overlay = app.appOverlays.find((each) => each.id === 'task-menu');
    const context = { rpc, pluginId: 'visor', context: { projectId: projectOf[threadId], threadId }, sidebarThreads, sdk, servers };
    const drawn = [renderSlot({ component: headerContent }, { subPath: threadId }, context), renderSlot(overlay, {}, context)];
    const strip = document.createElement('div');
    strip.style.cssText = 'position: absolute; top: 0; right: 0; height: 48px; display: flex; align-items: center;';
    for (const each of drawn) markRoot(each.container);
    strip.append(drawn[0].container);
    document.getElementById('frame').after(strip, drawn[1].container);
    shown = [shown, { unmount: () => { for (const each of drawn) each.unmount(); strip.remove(); } }].flat();
  };
  /** Takes Defer's Pick a date on a thread's menu, as bb's menu does: the defer-date overlay asks for the day. */
  window.pickDate = (threadId) => app.threadActions.find((each) => each.id === 'defer')
    .item({ thread: { id: threadId, archivedAt: null }, data: { rpc, deferrals: {}, chiefId: null } })
    .run({ value: 'pick' });
  /** Draws no pane: sets window.visible to the panes each seeded thread shows. */
  window.probe = () => {
    renderSlot({ component: Probe }, { threadIds: all, tabs: app.tabs }, { rpc, pluginId: 'visor', sidebarThreads });
  };
  window.ready = true;
} catch (error) {
  window.failed = String(error?.stack ?? error);
}
