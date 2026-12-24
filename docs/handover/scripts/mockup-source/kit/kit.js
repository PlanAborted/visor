// The mockup kit's helpers. A mockup page loads: ../kit/bb-vars.css, ../kit/tokyonight.css, ../kit/kit.css, its own css,
// then ../kit/icons.js, ../kit/world.js, ../kit/kit.js. Address options: ?theme=dark|light &palette=tokyonight|bb.
(() => {
  const q = new URLSearchParams(location.search);
  document.documentElement.classList.add(q.get('theme') === 'light' ? 'light' : 'dark');
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  /** One of bb's own icons, by its name (kit/icons.js holds 120). */
  const icon = (name, cls = '', title = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" ${title ? `role="img" aria-label="${esc(title)}"` : 'aria-hidden="true"'}>${window.BB_ICONS?.[name] ?? '<circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="1.5"/>'}</svg>`;
  /** Minutes as people say them: 34 min, 3 h, 26 h, 3 days. */
  const ago = (min) => (min < 1 ? 'now' : min < 60 ? `${Math.round(min)} min` : min < 60 * 48 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} days`);
  const RAIL = [['Home', 'Home'], ['Plug02', 'Plugins'], ['Zap', 'Skills'], ['GridView', 'Overview'], ['GitPullRequestArrow', 'Reviews'], ['MessageSquare', 'Messages'], ['Brain', 'Decisions'], ['MoreHorizontal', 'More']];
  /** bb's window at the laptop around a visor sidebar and page. on: the rail's page. */
  function laptop({ on = '', sidebar = '', title = '', end = '', page = '', badge = {} }) {
    return `<div class="bb"><nav class="bb-rail" aria-label="bb"><button aria-label="Toggle sidebar">${icon('PanelLeft')}</button><span class="gap"></span>${RAIL.map(([i, n]) => `<button aria-label="${n}" title="${n}" data-rail="${n.toLowerCase()}" ${on === n.toLowerCase() ? 'aria-current="page"' : ''}>${icon(i)}${badge[n.toLowerCase()] ? `<span class="count">${badge[n.toLowerCase()]}</span>` : ''}</button>`).join('')}<span class="push"></span><button aria-label="Settings">${icon('Settings')}</button></nav>
    <aside class="bb-side" aria-label="Your tasks"><div class="bb-side-top">${icon('ChevronLeft')}${icon('ChevronRight')}</div><div class="bb-side-list">${sidebar}</div><div class="bb-foot"><button aria-label="Phone">${icon('Smartphone')}</button><button aria-label="Provider usage">${icon('ChartColumn')}</button><button aria-label="Report a bug">${icon('Bug')}</button><button aria-label="More">${icon('MoreHorizontal')}</button></div></aside>
    <main class="bb-main"><header class="bb-title">${title}<span class="end">${end}${icon('PanelRight')}</span></header><div class="bb-page">${page}</div></main></div>`;
  }
  /** bb's window on a phone around a visor page. */
  const phone = ({ title = '', end = '', page = '' }) => `<div class="bbp"><header class="bbp-bar"><button aria-label="Open the list">${icon('PanelLeft')}</button><span>${title}</span><span class="end">${end}</span></header><div class="bbp-page">${page}</div></div>`;
  window.Kit = { esc, icon, ago, laptop, phone, query: q, isPhone: () => innerWidth < 768 };
})();
