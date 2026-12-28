// The worked example of a walk, which the walks of the areas copy: a question answered, and a command run on a Go.
// ui-gallery/walk.mjs says what each tool takes.
export const screens = {
  'example-asks': {
    reaches: ['bb-plugin-visor/app/asks/', 'bb-plugin-visor/app/ui/Sheet.tsx', 'bb-plugin-visor/domains/decisions/'],
    async walk({ press, reads }) {
      await reads('ask: one question', 'Which rate holds on a refund?', { not: /undefined|\[object/ });
      await press(
        { name: 'answer a question', on: 'ask: one question', steps: (page) => page.getByText('It goes.').filter({ visible: true }).first().click(), press: /^Answer/ },
        { act: 'decision_answer', gone: /^Answer: /m, record: (task) => task.decisions[0].status === 'answered' && task.decisions[0].choice === 0 },
      );
      await press(
        { name: 'run a command', on: 'ask: a command', steps: (page) => page.getByRole('checkbox').filter({ visible: true }).first().click(), press: /^(Run|Go)/ },
        { act: 'decision_answer', record: (task) => task.decisions[0].status === 'answered', calls: /^acli jira workitem transition --key SHOP-12/, within: 10_000 },
      );
    },
  },
};
