// A reload and Back, once for each kind of page: every page takes its place from its address (bb-plugin-visor/read/page.ts), so
// no press repeats them. A task's chat, its stages and its change are pages within its page, and task.mjs walks them there and back.
const OVERVIEW = '/plugins/visor/overview';
const inPlugin = (...paths) => paths.map((path) => `bb-plugin-visor/${path}`);

export const screens = {
  pages: {
    reaches: inPlugin('app/route.ts', 'read/page.ts', 'app/TaskPage.tsx', 'app/OverviewPage.tsx', 'app/DecisionsPage.tsx', 'app/ReviewsPage.tsx', 'app/MessagesPage.tsx'),
    walk({ trial, settled, shown, thread }) {
      const task = (on) => `/plugins/visor/task/${thread(on)}`;
      for (const [name, at, words] of [
        ['a task at work', task('day-tips'), 'Add tips at checkout'],
        ['a task that asks', task('ask: one question'), 'Which rate holds on a refund?'],
        ['a thread with no task', task('a thread with no task, at rest'), 'This thread carries no task.'],
        ['the day', `${OVERVIEW}/since`, 'Since you left'],
        ['the week', `${OVERVIEW}/week`, 'Where the time went'],
        ['the decisions', '/plugins/visor/decisions', 'What the chief decides, and what stays yours'],
        ['a kind of decision', '/plugins/visor/decisions/record/plans', 'Plans'],
        ['the reviews', '/plugins/visor/reviews', 'Colleagues ask for your review'],
        ['a review', '/plugins/visor/reviews/demo/shop/999', 'no longer asked'],
        // The practice bb runs with Slack off: with it on, each test of the messages reloads its page on its address.
        ['the messages', '/plugins/visor/messages', 'Slack is off on this laptop'],
      ]) {
        trial(`reload ${name}, then go back`, at, async (page, fault) => {
          const stands = async (when) => {
            if (new URL(page.url()).pathname !== at) fault(`${when}: is at ${new URL(page.url()).pathname}`);
            if (!(await shown(page)).includes(words)) fault(`${when}: does not show ${words}`);
          };
          await stands('opened');
          await page.reload();
          await settled(page);
          await stands('after a reload');
          await page.goBack();
          await settled(page);
          if (new URL(page.url()).pathname !== OVERVIEW) fault(`Back leads to ${new URL(page.url()).pathname}`);
        }, { set: () => [at, OVERVIEW] });
      }
    },
  },
};
