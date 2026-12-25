// The pictures the README and the guide show, each a page of the sample day (seed/day.py, docs) on a laptop or a phone.
// bin/ui-gallery --docs draws them all, with the gallery's checks, and writes them to docs/img once every check passes. It
// deletes what this list does not hold, so a page never shows a picture nobody can draw again. The test
// bb-plugin-visor/test/workflow.test.ts holds the list equal to the pictures the README and the guide link.

const LAPTOP = 'docs-laptop';
const PHONE = 'docs-phone';

/**
 * Each picture: its file, and the page it shows. A task's page names its seed and the stage it shows; another page names
 * itself. `ticks` ticks the row a command waits for, which sends nothing.
 */
export const PICTURES = [
  { file: 'built-report.png', kind: LAPTOP, seed: 'built', shows: 'built' },
  { file: 'overview-phone.png', kind: PHONE, page: 'overview' },
  { file: 'go-card-phone.png', kind: PHONE, seed: 'go', shows: 'build', ticks: true },
  { file: 'decisions.png', kind: LAPTOP, page: 'decisions' },
  { file: 'interview.png', kind: LAPTOP, seed: 'interview', shows: 'intent' },
  { file: 'intent-written-back.png', kind: LAPTOP, seed: 'understanding', shows: 'intent' },
  { file: 'plan-approval.png', kind: LAPTOP, seed: 'heavy-plan', shows: 'build' },
  { file: 'landing.png', kind: LAPTOP, seed: 'x-landing', shows: 'land' },
  { file: 'answer-task.png', kind: LAPTOP, seed: 'answer', shows: 'answer' },
];
