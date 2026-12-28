#!/usr/bin/env node
// stand-in.mjs - gh, acli and trelly inside the fence (bin/practice-fence links each name to it). It reaches no network,
// and writes every call as a line of calls.ndjson in the practice bb's folder: {at, tool, args, folder, failed}.
//
// gh answers for the pull requests of pulls.json (seeds.mjs), which stays as it began. What a merge, an edit or a new one
// makes of a pull request is kept in pulls/<its number>.json, so the next read shows it and a walk can take it back. A call it does not know fails and says so. A tool named in the file `fails` fails every call, as a
// real one does with no network: a walk writes it to see what a press shows then.
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const root = dirname(dirname(dirname(dirname(realpathSync(process.argv[1])))));
const tool = basename(process.argv[1]);
const args = process.argv.slice(2);
const at = (name) => join(root, name);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const pulls = existsSync(at('pulls.json')) ? read(at('pulls.json')) : {};
const kept = (number) => at(`pulls/${number}.json`);
const keep = (pull) => { mkdirSync(at('pulls'), { recursive: true }); writeFileSync(kept(pull.number), JSON.stringify(pull)); return ''; };
const pullAt = (url) => { const file = kept(url.split('/').pop()); return existsSync(file) ? read(file) : pulls[url]; };
/** The number of the first pull request a walk opens: past each one of pulls.json. */
const FIRST_NEW = 1000;

function gh() {
  const call = args.slice(0, 2).join(' ');
  const named = args[2]?.startsWith('https:') ? pullAt(args[2]) : null;
  const picked = (pull) => {
    const fields = option('--json').split(',');
    const unknown = fields.filter((field) => !(field in pull));
    if (unknown.length > 0) throw new Error(`no field ${unknown.join(', ')}`);
    return JSON.stringify(Object.fromEntries(fields.map((field) => [field, pull[field]])));
  };
  if (call === 'auth token') return 'stand-in';
  if (call === 'api user') return 'demo';
  if (call === 'search prs' || call === 'pr list' || call === 'run list') return '[]';
  if (call === 'pr view') {
    if (!named) throw new Error('no pull requests found for branch');
    return picked(named);
  }
  if (call === 'pr merge' && named) {
    Object.assign(named, { state: 'MERGED', mergeCommit: { oid: named.headRefOid } });
    return keep(named);
  }
  if (call === 'pr edit' && named) {
    if (option('--title')) named.title = option('--title');
    named.body = readFileSync(option('--body-file'), 'utf8');
    return keep(named);
  }
  if (call === 'pr create') {
    const number = FIRST_NEW + process.pid;
    const url = `https://github.com/demo/shop/pull/${number}`;
    keep({ ...Object.values(pulls)[0], number, url, state: 'OPEN', title: option('--title'), body: readFileSync(option('--body-file'), 'utf8'), headRefOid: `abc${number}`, mergeCommit: null, reviews: [], latestReviews: [], reviewDecision: '' });
    return url;
  }
  if (call === 'api graphql') {
    if (args.some((arg) => arg.startsWith('query=mutation'))) return JSON.stringify({ data: { addPullRequestReviewThreadReply: { comment: { url: 'https://github.com/demo/reply' } }, resolveReviewThread: { thread: { isResolved: true } } } });
    return JSON.stringify({ data: { viewer: { login: 'demo' }, repository: { pullRequest: { reviewThreads: { nodes: [] } } } } });
  }
  if (call === 'api --method') return '{}';
  throw new Error('no answer for this call');
}

function acli() {
  const [, , verb] = args;
  if (verb === 'view') return JSON.stringify({ key: args[3], fields: { summary: `Practice ticket ${args[3]}`, status: { name: 'In Progress' } } });
  if (verb === 'transition' || verb === 'comment') return 'done';
  throw new Error('no answer for this call');
}

const answers = { gh, acli, trelly: () => '{}' };
let said = null;
let failure = null;
try {
  if (existsSync(at('fails')) && readFileSync(at('fails'), 'utf8').split('\n').includes(tool)) throw new Error('error connecting: the walk makes this tool fail');
  said = answers[tool]();
} catch (cause) {
  failure = cause.message;
}
appendFileSync(at('calls.ndjson'), `${JSON.stringify({ at: Date.now(), tool, args, folder: process.cwd(), failed: failure })}\n`);
if (failure) {
  console.error(`${tool} stand-in: ${failure}`);
  process.exit(1);
}
if (said) console.log(said);
