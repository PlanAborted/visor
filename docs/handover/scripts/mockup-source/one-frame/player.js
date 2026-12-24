// The frame around the mockup: which device, which theme, which moment, and the journeys to walk. Nothing of it is part of the design.
// In bare mode (?bare=1) only the window is drawn, for pictures.
(() => {
  const host = document.getElementById('player'), stage = document.getElementById('stage'), win = document.getElementById('win'), A = window.App;
  if (new URLSearchParams(location.search).has('bare')) { host.remove(); return; }
  const { S } = A, D = window.DESIGN, WAS = window.TODAY ?? {}, FROM = location.pathname.includes('/one-frame/') ? '../clickable/today/' : 'today/';
  // A journey: where it starts, what the person wants, when it is over, and what it costs today (presses and page changes, laptop then phone).
  const WALKS = [
    { name: 'Approve a plan', scene: 'day', lock: true, goal: 'A plan waits. Make its two choices, then approve it.', over: () => S.done.refund, today: [[4, 2], [4, 2]] },
    { name: 'Judge work with a gap', scene: 'day', goal: 'The double booking fix is finished, but one requirement is not met. Accept it, or ask for changes.', over: () => S.done.report, today: [[4, 2], [4, 2]] },
    { name: 'Answer a question', scene: 'day', goal: 'Tell Claude what a customer reads when no bakes are left.', over: () => S.done.credits, today: [[3, 1], [3, 2]] },
    { name: 'Run a real command', scene: 'all', goal: 'Let Claude fill in the old booking times on staging.', over: () => S.done.backfill, today: [[5, 1], [5, 2]] },
    { name: 'Free a stopped task', scene: 'day', goal: 'The staff calendar did not reach main. Find why, and settle it.', over: () => S.done.calendar, today: [[4, 1], [4, 2]] },
    { name: 'Post replies', scene: 'all', goal: 'Three replies about the opening hours are written for you. Read them, then post them.', over: () => S.done.hours, today: [[4, 1], [4, 2]] },
    { name: 'Merge a pull request', scene: 'all', goal: 'Bay on receipts is approved. Merge it.', over: () => S.done.bay, today: [[4, 1], [4, 2]] },
    { name: 'Move a long wait', scene: 'day', goal: 'One task has not moved for a day, because a colleague has not answered. Get it moving.', over: () => S.done.french, today: null, was: 'Today you find the wait in 2 presses, then write to Marie yourself in Slack.' },
    { name: 'Come back after hours away', scene: 'back', goal: 'See what was done and what was decided for you while you were away.', over: () => S.seen.since, today: [[4, 2], [8, 3]] },
    { name: 'Overrule the chief', scene: 'day', goal: 'The chief chose steps of 30 minutes for the next free slot. Decide that one yourself.', over: () => Object.keys(S.redo).length, today: [[6, 1], [8, 2]] },
    { name: 'Tell a session something', scene: 'day', goal: 'See what Claude does on the tips right now, then tell it to offer 5 percent too.', over: () => S.said.tips?.length, today: [[5, 1], [8, 5]] },
    { name: 'Start something new', scene: 'calm', goal: 'Ask for something new, in your own words.', over: () => S.said.chief?.length, today: [[3, 1], [4, 1]] },
    { name: 'Leave a task for later', scene: 'day', goal: 'Put Refund a bake away until Monday, then bring it back.', over: () => S.seen.off && !Object.keys(S.off).length, today: [[6, 0], [7, 0]] },
    { name: 'Hand a kind of ask over', scene: 'back', goal: 'Fix receipt rounding is finished with nothing missing. Accept it, then let the chief accept work like it from now on.', over: () => S.open['trust:short'] || S.open['kind:Finished work, nothing missing'], today: null, was: 'Today no screen offers it.' },
  ];
  let was = false, step = 0, walk = null, ended = false, theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  S.seen = {}; S.device = innerWidth < 760 ? 'phone' : 'laptop';
  const seg = (name, now, opts) => `<div class="p-seg" role="group" aria-label="${name}">${opts.map(([v, l]) => `<button data-set="${name}:${v}" aria-pressed="${v === now}">${l}</button>`).join('')}</div>`;
  const times = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const cost = ([a, b]) => `${times(a, 'press', 'presses')}, ${b === 0 ? 'no page change' : times(b, 'page change', 'page changes')}`;
  // Today's screen of the same place: a picture over the window, so the eye compares in one spot. Its second picture is what the press of today opens.
  const place = () => S.hash.replace(/^(task\/[^/]+).*/, '$1'), pictures = () => WAS[place()]?.[S.device === 'phone' ? 'p' : 'l'] ?? [];
  function sayWas() {
    const e = WAS[place()], l = pictures();
    if (!l.length) return `<p class="p-goal" role="status"><b>No picture of today for this place.</b> Pick one above, or go back to Proposed.</p>`;
    return `<p class="p-goal" role="status"><b>${step ? `Today, after "${e.press}".` : `Today: ${e.name[0].toLowerCase()}${e.name.slice(1)}.`}</b> ${step ? '' : e.note} ${l[1] ? `<button class="p-link" data-step="${step ? 0 : 1}">${step ? 'Back to what opens first' : `Press "${e.press}"`}</button>` : ''}</p>`;
  }
  function overlay() {
    let o = document.getElementById('was'); const l = pictures();
    if (!was || !l.length) { o?.remove(); return; }
    if (!o) { o = document.createElement('div'); o.id = 'was'; stage.append(o); o.addEventListener('click', () => { if (pictures()[1] && !step) { step = 1; overlay(); controls(); } }); }
    o.innerHTML = `<img src="${FROM}${l[Math.min(step, l.length - 1)]}" alt="Today: ${WAS[place()].name}">`;
  }
  function compare(to) { walk = null; const id = to.startsWith('task/') ? to.slice(5) : null; if (id && !D.scenes[S.scene].asks.includes(id) && D.ask[id]) { A.reset({ scene: 'all' }); S.seen = {}; } step = 0; A.go(to); overlay(); controls(); }
  function controls() {
    const w = walk === null ? null : WALKS[walk], today = w?.today?.[S.device === 'phone' ? 1 : 0];
    host.innerHTML = `<div class="p-row">${seg('view', was ? 'today' : 'new', [['new', 'Proposed'], ['today', 'Today']])}${seg('device', S.device, [['laptop', 'Laptop'], ['phone', 'Phone']])}${was ? '' : seg('theme', theme, [['dark', 'Dark'], ['light', 'Light']])}${was ? '' : seg('scene', S.scene, Object.entries(D.scenes).map(([k, s]) => [k, s.name]))}</div>
      ${was ? `<div class="p-walks"><span>The same task, today:</span>${Object.entries(WAS).map(([k, e]) => `<button data-was="${k}" aria-pressed="${k === place()}">${e.name}</button>`).join('')}</div>${sayWas()}` : `<div class="p-walks"><span>Walk a journey:</span>${WALKS.map((x, i) => `<button data-walk="${i}" aria-pressed="${i === walk}">${x.name}</button>`).join('')}</div>`}
      ${w && !was ? `<p class="p-goal" role="status">${ended ? `<b>Done with ${cost([S.presses, S.pages])}.</b> ${today ? `Today it takes ${cost(today)}.` : w.was}` : `<b>${w.goal}</b> ${S.presses ? `So far: ${cost([S.presses, S.pages])}.` : ''}`}</p>` : ''}`;
  }
  function fit() { // the window keeps its own size and is scaled to the room there is
    const room = stage.parentElement.clientWidth, phone = S.device === 'phone', w = phone ? 390 : Math.max(1180, Math.min(1360, room * 1.18)), h = phone ? 844 : 820, k = Math.min(1, room / w);
    win.style.width = `${w}px`; win.style.height = `${h}px`; win.style.transform = `scale(${k})`; stage.style.width = `${w * k}px`; stage.style.height = `${h * k}px`; stage.className = phone ? 'is-phone' : 'is-laptop';
  }
  const dress = () => { win.classList.remove('dark', 'light'); win.classList.add(theme); };
  function start(i) { const w = WALKS[i]; walk = i; ended = false; A.reset({ scene: w.scene }); S.seen = {}; A.go(w.lock && S.device === 'phone' ? 'lock' : 'overview'); S.presses = 0; S.pages = 0; S.cold = 0; controls(); }
  host.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.walk) return start(Number(b.dataset.walk));
    if (b.dataset.was) return compare(b.dataset.was);
    if (b.dataset.step) { step = Number(b.dataset.step); overlay(); return controls(); }
    const [k, v] = b.dataset.set.split(':');
    if (k === 'theme') { theme = v; dress(); return controls(); }
    if (k === 'view') { was = v === 'today'; step = 0; if (was && !pictures().length) return compare('overview'); overlay(); return controls(); }
    if (k === 'device') { S.device = v; fit(); if (walk !== null) return start(walk); if (S.hash === 'lock') S.hash = 'overview'; step = 0; A.draw(); overlay(); return controls(); }
    walk = null; A.reset({ scene: v }); S.seen = {}; A.go('overview'); return controls();
  });
  window.addEventListener('drawn', () => {
    if (S.hash === 'since') S.seen.since = true; if (Object.keys(S.off).length) S.seen.off = true;
    if (walk !== null && !ended && WALKS[walk].over()) ended = true;
    if (walk !== null) controls();
  });
  dress(); fit(); controls(); A.draw(); new ResizeObserver(fit).observe(stage.parentElement);
  window.Player = { WALKS, start };
})();
