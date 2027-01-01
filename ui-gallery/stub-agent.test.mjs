// The agent of the samples (seed/stub-agent.mjs): the prompt that makes a sample's thread leaves no line in it, as bb sends it.
// Run: node --test ui-gallery/stub-agent.test.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';

/** What the agent says to one prompt, whose texts are as bb 0.52.1 sends them: its instructions first, on a thread's first prompt. */
async function saidTo(t, ...texts) {
  const agent = spawn(process.execPath, [path.join(import.meta.dirname, 'seed/stub-agent.mjs')], { stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => agent.kill());
  agent.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'session/prompt', params: { sessionId: 'one', prompt: texts.map((text) => ({ type: 'text', text })) } })}\n`);
  const said = [];
  for await (const line of createInterface({ input: agent.stdout })) {
    const message = JSON.parse(line);
    if (message.id === 1) return said;
    said.push(message.params.update.content.text);
  }
}

const INSTRUCTIONS = '<system_instructions>\nYou run in bb.\n</system_instructions>';

test('the prompt that makes a thread leaves no line in it', async (t) => {
  assert.deepEqual(await saidTo(t, INSTRUCTIONS, 'Reply ready.'), []);
});

test('any other message gets the one line', async (t) => {
  assert.deepEqual(await saidTo(t, 'Carry out step 1.'), ['The work is done.']);
});
