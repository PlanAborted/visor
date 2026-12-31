// The visor plugin's frontend: the task list in the sidebar, the task page a task opens on (its list, its stages, its
// chat, and bb's side panel with the task's tabs), and in a thread's right panel the task's list and closable tabs.
import { definePluginApp, type ExperimentalSidebarNavigationProps } from "@get-bb/plugin-sdk/app";
import { automaticHeaderAction, notificationsHeaderAction, TaskPageSwitches, toolCallsHeaderAction } from "./app/ChiefSwitches";
import { ChiefTab, useChiefTabVisible } from "./app/ChiefTab";
import { DecisionsPage } from "./app/DecisionsPage";
import { DeferDialog } from "./app/DeferDialog";
import { deferAction } from "./app/deferrals";
import { holdAction } from "./app/holds";
import { laterAction, normalAction, urgentAction } from "./app/ranks";
import { MessagesPage, useMessagesBadge } from "./app/MessagesPage";
import { MessagesTab, useMessagesTabVisible } from "./app/MessagesTab";
import { OverviewPage, OverviewPresses } from "./app/OverviewPage";
import { HowIGotHere } from "./app/HowIGotHere";
import { QuietChat } from "./app/QuietChat";
import { KeepTrail } from "./app/route";
import { StartOnOverview } from "./app/StartOnOverview";
import { MarkVisit } from "./app/visit";
import { MOCKUP_OPENER, MockupTab } from "./app/AnswerParts";
import { AskDirective, KeptDirective, OnYouDirective, TaskDirective } from "./app/StatusLine";
import { ShowAction, ShowContext, showCommand } from "./app/ShowAction";
import { LIST_TABS, PANE_ICONS } from "./app/panel";
import { LIST_TAB_VIEWS, ListTab, useListTabVisible } from "./app/ListTab";
import { ReviewsPage, useReviewsBadge } from "./app/ReviewsPage";
import { TaskList } from "./app/TaskList";
import { STORY_LANGUAGE } from "./read/story";
import { OVERVIEW, PANEL_NAMES, TASK_PAGE_ID, TASK_PAGE_PATH } from "./read/page";
import { TaskMenuOverlay } from "./app/TaskMenu";
import { TaskPage, TaskPageTitle, useTaskPageTitle } from "./app/TaskPage";
import { PAGE_TABS } from "./app/PageTabs";
import { TAB_STRIP } from "./app/strip";
import { markPresses, PRESSED_CSS } from "./app/ui/pressed";
import { guardTap } from "./app/ui/tap";
import { STILL_CSS } from "@/components/ui/motion";

// The right panel shows the task's own panes. The buttons of bb's Info and Diff
// tabs leave bb's tab strip, on the desk and on the phone alike. On the desk
// the changed-files bar above the composer still opens Diff; on a phone the
// panel turns from Info and Diff to the task's pane (app/panel.tsx). The rules
// match each button's own pill and, on the desk, the tooltip around it, never
// the phone's strip that holds every pill. If bb changes its markup, the
// buttons simply come back.
const QUIET_PANEL_CSS = `
${TAB_STRIP} [data-tab-pill]:has(> button[aria-label="Show thread info panel"], > button[aria-label="Show diff panel"]),
${TAB_STRIP} > div:has(> [data-tab-pill] > button[aria-label="Show thread info panel"], > [data-tab-pill] > button[aria-label="Show diff panel"]) {
  display: none !important;
}`;

// The sidebar draws no New thread button: the new thread shortcut and the Home
// screen open one. bb's own Rail draws New thread alone in its header and the
// other destinations in its column, so this Rail reuses bb's column and gives no
// header. No bb setting hides New thread: a navigation provider draws it or not.
// experimental_Original is deprecated, and redrawing the column from
// experimental_useSidebarNavigation replaces it; a bb that drops it draws an
// empty rail, and the full gallery's sidebar check fails then.
function RailWithoutNewThread({ experimental_Original: BbRail }: ExperimentalSidebarNavigationProps) {
  return <BbRail />;
}

export default definePluginApp((app) => {
  // The status lines in the chief's messages, read from each task's record when the message is drawn (app/StatusLine.tsx).
  app.slots.messageDirective({ id: "task", component: TaskDirective });
  app.slots.messageDirective({ id: "on-you", component: OnYouDirective });
  app.slots.messageDirective({ id: "ask", component: AskDirective });
  app.slots.messageDirective({ id: "kept", component: KeptDirective });
  app.slots.fileOpener({ id: MOCKUP_OPENER, title: "Mockup", extensions: [], component: MockupTab });
  // How Claude got to a longer turn's reply, folded under it (app/HowIGotHere.tsx).
  app.slots.experimental_codeFenceRenderer({ id: "how-i-got-here", languages: [STORY_LANGUAGE], component: HowIGotHere });
  // The task's own tab: its list. Each row opens a closable tab of the task (app/ListTab.tsx).
  app.slots.experimental_tab({
    context: { kind: "thread" },
    availability: "fixed",
    id: "task",
    title: "Task",
    icon: PANE_ICONS.task,
    layout: "flush",
    component: ListTab,
    useVisible: useListTabVisible,
  });
  for (const id of Object.keys(LIST_TABS) as (keyof typeof LIST_TABS)[]) {
    app.slots.experimental_tab({
      context: { kind: "thread" },
      availability: "action",
      id,
      title: LIST_TABS[id].title,
      icon: LIST_TABS[id].icon,
      layout: "flush",
      component: LIST_TAB_VIEWS[id].component,
      useVisible: LIST_TAB_VIEWS[id].useVisible,
    });
  }
  app.slots.experimental_tab({
    context: { kind: "thread" },
    availability: "fixed",
    id: "chief",
    title: "Chief",
    icon: PANE_ICONS.chief,
    layout: "flush",
    component: ChiefTab,
    useVisible: useChiefTabVisible,
  });
  // A task's Slack conversations, after its own panes: shown only while it holds one or a drafted message.
  app.slots.experimental_tab({
    context: { kind: "thread" },
    availability: "fixed",
    id: "messages",
    title: "Messages",
    icon: "MessageSquare",
    layout: "flush",
    component: MessagesTab,
    useVisible: useMessagesTabVisible,
  });
  // bb's side panel on the task page: the thread's Info, the task's Diff and its Messages (app/PageTabs.tsx).
  for (const tab of PAGE_TABS) {
    app.slots.experimental_tab({ ...tab, context: { kind: "nav-panel", panelId: TASK_PAGE_ID }, availability: "fixed" });
  }
  app.slots.navPanel({
    id: "overview",
    title: PANEL_NAMES[OVERVIEW]!,
    icon: "GridView",
    path: OVERVIEW,
    component: OverviewPage,
    headerContent: OverviewPresses,
  });
  app.slots.navPanel({
    id: "reviews",
    title: PANEL_NAMES["reviews"]!,
    icon: "GitPullRequestArrow",
    path: "reviews",
    component: ReviewsPage,
    experimental_useBadge: useReviewsBadge,
  });
  app.slots.navPanel({
    id: "messages",
    title: PANEL_NAMES["messages"]!,
    icon: "MessageSquare",
    path: "messages",
    component: MessagesPage,
    experimental_useBadge: useMessagesBadge,
  });
  app.slots.navPanel({
    id: "decisions",
    title: PANEL_NAMES["decisions"]!,
    icon: "Brain",
    path: "decisions",
    component: DecisionsPage,
  });
  app.slots.navPanel({
    id: TASK_PAGE_ID,
    title: "Task",
    icon: "ListTodo",
    path: TASK_PAGE_PATH,
    component: TaskPage,
    headerContent: TaskPageSwitches,
    experimental_headerTitle: TaskPageTitle,
    experimental_usePageTitle: useTaskPageTitle,
    experimental_hideFromNavigation: true,
  });
  app.slots.experimental_threadList({
    id: "tasks",
    title: "Tasks",
    description: "Threads as tasks: whose move it is, and how far the steps are.",
    component: TaskList,
  });
  app.slots.experimental_sidebarNavigation({
    id: "rail",
    title: "Rail without New thread",
    description: "bb's icon rail, with no New thread button.",
    placement: "rail",
    component: RailWithoutNewThread,
  });
  app.slots.experimental_threadAction(automaticHeaderAction);
  app.slots.experimental_threadAction(notificationsHeaderAction);
  app.slots.experimental_threadAction(toolCallsHeaderAction);
  app.slots.experimental_threadAction(deferAction);
  app.slots.experimental_threadAction(holdAction);
  app.slots.experimental_threadAction(urgentAction);
  app.slots.experimental_threadAction(normalAction);
  app.slots.experimental_threadAction(laterAction);
  app.slots.experimental_appOverlay({ id: "defer-date", component: DeferDialog });
  app.slots.experimental_appOverlay({ id: "task-menu", component: TaskMenuOverlay });
  // bb opens on the Overview at a fresh start; a thread's link still opens its thread (app/StartOnOverview.tsx).
  app.slots.experimental_appOverlay({ id: "start-on-overview", component: StartOnOverview });
  // The pages the window showed, so a way back leads to the one the user came from (app/route.ts).
  app.slots.experimental_appOverlay({ id: "keep-trail", component: KeepTrail });
  // When the user last touched visor, so the Overview says what went on since they left (app/visit.ts).
  app.slots.experimental_appOverlay({ id: "mark-visit", component: MarkVisit });
  // No tool call in a chat while its turn runs (app/QuietChat.tsx).
  app.slots.experimental_appOverlay({ id: "quiet-chat", component: QuietChat });
  // Show what to change, in every thread's composer, on the Mac (app/ShowAction.tsx).
  app.slots.experimental_appOverlay({ id: "show-context", component: ShowContext });
  app.composer.customize({ id: "show", scopes: ["thread"], actions: [{ id: "show", component: ShowAction }] });
  app.composer.experimental_registerCommand(showCommand);
  for (const [id, css] of Object.entries({ "quiet-panel": QUIET_PANEL_CSS, "still": STILL_CSS, "pressed": PRESSED_CSS })) {
    app.contentScripts.register({
      id,
      mount() {
        const style = document.createElement("style");
        style.dataset.workPlugin = id;
        style.textContent = css;
        document.head.appendChild(style);
        return () => style.remove();
      },
    });
  }
  app.contentScripts.register({ id: "mark-presses", mount: () => markPresses() });
  app.contentScripts.register({
    id: "guard-tap",
    mount() {
      // On the document, before React's own listener sees the click.
      document.addEventListener("click", guardTap, true);
      return () => document.removeEventListener("click", guardTap, true);
    },
  });
});
