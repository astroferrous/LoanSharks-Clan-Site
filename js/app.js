'use strict';
let D;   // data/site.json, written by tools/collect.py
const $ = s => document.querySelector(s), view = $('#view');
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = v => Number(v || 0).toLocaleString('en-GB', { maximumFractionDigits: Math.abs(v) < 100 ? 1 : 0 });
const short = v => v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e4 ? Math.round(v / 1e3) + 'K' : num(v);
const title = s => s.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
const metricName = m => METRIC_NAMES[m] || title(m);
const icon = (name, alt = '') => `<img src="assets/icons/${esc(name)}.png" alt="${esc(alt)}" title="${esc(alt)}" data-fallback>`;
const metric = m => `<span class="metric">${icon(m)}${esc(metricName(m))}</span>`;
const sum = (box, metrics) => metrics.reduce((t, m) => t + (box?.[m] || 0), 0);
const clanSum = (period, m) => D.players.reduce((t, p) => t + (p[period][m] || 0), 0);
const total = p => p.score ? Math.round(p.score.reduce((a, b) => a + b, 0) * 10) / 10 : 0;
const monthName = (label, style = 'long') => new Date(label + '-15T00:00:00Z').toLocaleString('en-GB', { month: style, timeZone: 'UTC' });
const day = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const thisMonth = () => Object.keys(D.months).sort().at(-1);
const eventName = e => e.title.replace(/^loansharks[\s-]*/i, '') || e.title;   // the clan's own name is left off
const isLive = e => Date.now() >= new Date(e.start) && Date.now() < new Date(e.end);
const TIERS = ['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster'];
const TYPES = { regular: 'main', ironman: 'ironman', hardcore: 'hardcore ironman', ultimate: 'ultimate ironman', group: 'group ironman' };
// The four kinds of KC, as listed in config.json: the name, icon, table heading and KC label for each.
const KINDS = { raids: ['Raids', 'chambers_of_xeric', 'Raid', 'Raid KC'], waves: ['Waves', 'sol_heredit', 'Challenge', 'Wave KC'], bosses: ['Bosses', 'vorkath', 'Boss', 'Boss KC'], skilling: ['Skilling Bosses', 'tempoross', 'Boss', 'Skilling Boss KC'], clues: ['Clue Scrolls', 'clue_scrolls_all', 'Clue tier', 'Clue KC'] };
const PARTS = ['PvM', 'Raids and waves', 'Collection log', 'Skilling', 'Events'];
const tierIcon = t => t < 0 ? 'ca' : 'ca_' + TIERS[t].toLowerCase();
const caIcon = t => icon(tierIcon(t), t < 0 ? 'No tier yet' : TIERS[t]);

function ago(t) {
  const m = Math.max(0, (Date.now() - new Date(t)) / 6e4);
  return m < 60 ? Math.floor(m) + 'm ago' : m < 1440 ? Math.floor(m / 60) + 'h ago' : Math.floor(m / 1440) + 'd ago';
}

const byName = name => D.players.find(p => p.name.toLowerCase() === name.toLowerCase());
const link = (name, inner) => `<a class="who" href="#player/${encodeURIComponent(name)}">${inner || esc(name)}</a>`;
const who = p => link(p.name, icon('role_' + p.role, title(p.role)) + (p.type !== 'regular' ? icon('type_' + p.type, title(TYPES[p.type] || p.type)) : '') + esc(p.name));
const whoName = name => { const p = byName(name); return p ? who(p) : `<span>${esc(name)}</span>`; };
const chips = (items, current) => `<div class="chips">${items.map(([href, label, img]) =>
  `<a class="chip" href="#${href}"${href === current ? ' aria-current="true"' : ''}>${img ? icon(img) : ''}${esc(label)}</a>`).join('')}</div>`;
const pageHead = (name, text = '', img = '') => `<div class="page"><h1>${img}${esc(name)}</h1>${text ? `<p>${text}</p>` : ''}</div>`;
const meter = (share, kind = '') => `<div class="bar ${kind}"><i style="width:${Math.max(1, share * 100)}%"></i></div>`;
const tile = (img, value, label, href, on) => `<${href ? `a href="#${href}"${on ? ' aria-current="true"' : ''}` : 'div'} class="tile">${icon(img)}<b>${value}</b><span>${esc(label)}</span></${href ? 'a' : 'div'}>`;

// Column headings that sort the rows under them. Each is [label, class, first click 'up' or 'down', current order].
const sortHead = cols => `<thead><tr>${cols.map(([h, cls = '', first = 'down', sorted]) =>
  `<th${cls ? ` class="${cls}"` : ''}${sorted ? ` aria-sort="${sorted}"` : ''}><button class="sort" data-first="${first}">${h}</button></th>`).join('')}</tr></thead>`;

// A search box that filters the member rows (those with data-find) of the table right after it.
const members_ = n => `${n} member${n === 1 ? '' : 's'}`;
const finder = (n, hint = 'Search members') => n > 5 ? `<div class="tools"><input class="find" type="search" placeholder="${hint}" aria-label="Search members"><span class="muted found">${members_(n)}</span></div>` : '';

// Ranked rows, each with a bar measured against first place. Equal values share a rank.
// A board with its own extra columns shows its bars there instead.
function board(list, value, limit = 100, label = 'Total', extra, heads = []) {
  const rows = list.map(p => [p, value(p)]).filter(r => r[1] > 0).sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name));
  if (!rows.length) return '<p class="muted">Nothing here yet.</p>';
  let rank = 0;
  const head = sortHead([['#', 'rank', 'up'], ['Player', '', 'up'], ...heads, [label, 'n', 'down', 'descending']]);
  return `${finder(Math.min(limit, rows.length))}<div class="scroll"><table>${head}<tbody>${rows.slice(0, limit).map(([p, v], i) => {
    if (!i || v !== rows[i - 1][1]) rank = i + 1;
    return `<tr class="r${rank}" data-find="${esc(p.name.toLowerCase())}"><td class="rank">${rank}</td><td>${who(p)}${extra ? '' : meter(v / rows[0][1])}</td>${extra ? extra(p) : ''}<td class="n" data-v="${v}">${num(v)}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}

/* ------------------------------------------------------------ Home */
const personName = name => byName(name) ? link(name) : esc(name);
const when = t => `<time datetime="${t}" title="${esc(new Date(t).toLocaleString('en-GB'))}">${ago(t)}</time>`;
const RICH = 1e7;   // drops worth this much get a gold border
// Drops and log slots, laid out like the in-game Collection Log.
// The wiki finds an item's page from its ID, so noted, charged and (g) versions land on the right page.
const wikiItem = id => `https://oldschool.runescape.wiki/w/Special:Lookup?type=item&id=${encodeURIComponent(id)}`;
const itemGrid = items => `<div class="slots">${items.map(a => `<div class="slot${a.gp >= RICH ? ' rich' : ''}"><a class="wiki" href="${wikiItem(a.item)}" target="_blank" rel="noopener" title="${esc(a.text)} on the OSRS Wiki"><img src="data/items/${a.item}.png" alt="" data-fallback="log"><b>${esc(a.text)}</b></a>
  ${a.p ? `<span>${personName(a.p)}</span>` : ''}<span class="muted">${a.gp ? `<span class="green">${short(a.gp)}</span> ` : a.k === 'log' ? 'Log slot ' : ''}${when(a.t)}</span></div>`).join('')}</div>`;
const newsList = items => `<ul class="feed">${items.map(a => {
  const img = icon(a.k === 'ca' ? 'ca_' + a.tier.toLowerCase() : a.k === 'join' ? 'new_fish' : a.icon || 'overall');
  const what = `<b class="yellow">${esc(a.text)}</b>`;
  const text = a.k === 'ca' ? `completed ${what}` : a.k === 'join' || a.text.startsWith('maxed') ? esc(a.text) : `reached ${what}`;
  return `<li>${img}<span>${a.p ? personName(a.p) + ' ' + text : text.replace(/^./, c => c.toUpperCase())}</span>${when(a.t)}</li>`;
}).join('')}</ul>`;
function feedList(all, items = 12, news = 8) {
  const drops = all.filter(a => a.item).slice(0, items), rest = all.filter(a => !a.item).slice(0, news);
  return (drops.length ? itemGrid(drops) : '') + (rest.length ? newsList(rest) : '') || '<p class="muted">Nothing here yet.</p>';
}

const siteLinks = () => EVENT_SITES.map(s => `<a class="site-link" href="${esc(s.url)}">${icon(s.icon)}<span>${esc(s.name)}<small>${esc(s.about)}</small></span></a>`).join('');
const eventRows = (e, n) => `${finder(Math.min(n, e.rows.length))}<div class="scroll"><table>${sortHead([['#', 'rank', 'up'], ['Player', '', 'up'], ['Gained', 'n', 'down', 'descending']])}<tbody>${e.rows.slice(0, n).map(([name, v], i) =>
  `<tr class="r${i + 1}" data-find="${esc(name.toLowerCase())}"><td class="rank">${i + 1}</td><td>${whoName(name)}${meter(v / e.rows[0][1])}</td><td class="n" data-v="${v}">${short(v)}</td></tr>`).join('')}</tbody></table></div>`;
const eventPanel = (e, heading) => `<section class="panel"><h2>${icon(e.metric)}${heading}<a href="#events/${e.id}">Full results</a></h2>
  <p class="lead">${esc(eventName(e))}</p>${e.rows?.length ? eventRows(e, 3) : '<p class="muted">No results yet.</p>'}</section>`;

function discordPanel() {
  const d = D.discord;
  if (!d) return '';
  return `<section class="panel discord"><img src="assets/brand/banner.webp" alt="LoanSharks Discord banner">
    <div><span><b class="yellow">${num(d.members)}</b> members<br><span class="green">${num(d.online)} online</span></span><a class="join" href="${esc(d.url)}">Join the Discord</a></div></section>`;
}

function home(kind = 'all') {
  const label = thisMonth(), month = D.months[label].kc, live = D.events.filter(isLive), last = D.events.find(e => e.final);
  const kinds = [['home', 'All'], ['home/drop', 'Drops', 'coins'], ['home/log', 'Log slots', 'log'], ['home/milestone', 'Milestones', 'overall'], ['home/ca', 'Combat achievements', 'ca'], ['home/join', 'New members', 'new_fish']];
  const picks = D.feed.filter(a => kind === 'all' || a.k === kind || (kind === 'log' && a.slot));
  return `<div class="stack">
  <div class="hero"><h1>${monthName(label)} so far</h1><div class="hero-stats">
    <a href="#raids/raids"><b>${kcSum(month, D.raids)}</b><span>${icon('chambers_of_xeric')}raids KC</span></a>
    <a href="#boards/ehb/month"><b>${num(clanSum('month', 'ehb'))}</b><span>${icon('ehb')}EHB gained</span></a>
    <a href="#boards/overall/month"><b>${D.players.some(p => 'overall' in p.month) ? short(clanSum('month', 'overall')) : '–'}</b><span>${icon('overall')}XP gained</span></a>
  </div></div>
  <div class="tiles three">
    ${['waves', 'bosses', 'skilling'].map(k => tile(KINDS[k][1], kcSum(month, D[k]), KINDS[k][3], 'raids/' + k)).join('')}
    ${tile('ehp', num(clanSum('month', 'ehp')), 'hours skilled', 'boards/ehp/month')}
    ${tile('log', num(clanSum('month', 'collections_logged')), 'new log slots', 'boards/collections_logged/month')}
    ${tile('role_owner', D.players.length, 'clan members', 'members')}
  </div>
  <div class="two">
    <section class="panel" id="latest"><h2>Latest from the clan</h2>${chips(kinds, kind === 'all' ? 'home' : 'home/' + kind)}${kind === 'all' ? feedList(picks, 24, 40) : feedList(picks, 24, 25)}</section>
    <div class="stack">
      ${live.map(e => eventPanel(e, 'Live now')).join('')}
      ${discordPanel()}
      <section class="panel"><h2>Shark Score<a href="#score">See all</a></h2>${board(D.players, total, 5, 'Points')}</section>
      <section class="panel"><h2>${icon('ehb')}Hours bossed this week</h2>${board(D.players, p => p.week, 5, 'EHB')}</section>
      ${!live.length && last ? eventPanel(last, 'Last competition') : ''}
    </div>
  </div></div>`;
}

/* ------------------------------------------------------------ Leaderboards */
// Filter name in the address, its label and the account type it shows.
const FILTERS = [['everyone', 'All'], ['mains', 'Mains', 'regular'], ['irons', 'Irons', 'ironman'], ['hardcores', 'Hardcores', 'hardcore'], ['ultimates', 'Ultimates', 'ultimate'], ['groups', 'Groups', 'group']];
function boards(m = 'ehb', period = 'all', filter = 'everyone') {
  const main = ['ehb', ...Object.keys(KINDS), 'collections_logged', 'ehp', 'overall'], metrics = [...main, ...Object.keys(KINDS).flatMap(k => D[k])];
  if (!metrics.includes(m)) m = 'ehb';
  const field = { all: 'now', year: 'year', month: 'month' };
  if (!Object.hasOwn(field, period)) period = 'all';
  const name = k => KINDS[k] ? `All ${KINDS[k][3]}` : metricName(k);
  const option = k => `<option value="${k}"${k === m ? ' selected' : ''}>${esc(name(k))}</option>`;
  const byLabel = list => [...list].sort((a, b) => metricName(a).localeCompare(metricName(b)));
  const value = p => sum(p[field[period]], KINDS[m] ? D[m] : [m]);
  const type = FILTERS.find(f => f[0] === filter)?.[2];
  if (!type) filter = 'everyone';
  const list = type ? D.players.filter(p => p.type === type) : D.players;
  const best = !type && D.records[m];   // records are only kept for the whole clan
  return `<div class="stack">${pageHead('Leaderboards')}<section class="panel"><h2>${icon(KINDS[m]?.[1] || m)}${esc(name(m))}</h2>
  <div class="tools"><label for="metric">Show</label><select id="metric" data-rest="${period}/${filter}">${main.map(option).join('')}${Object.entries(KINDS).map(([k, [n]]) => `<optgroup label="${n}">${(k === 'bosses' ? byLabel(D[k]) : D[k]).map(option).join('')}</optgroup>`).join('')}</select></div>
  ${chips([['month', monthName(thisMonth())], ['year', D.year.label], ['all', 'All time']].map(([k, n]) => [`boards/${m}/${k}/${filter}`, n]), `boards/${m}/${period}/${filter}`)}
  ${chips(FILTERS.map(([k, n, t]) => [`boards/${m}/${period}/${k}`, n, t && t !== 'regular' ? 'type_' + t : '']), `boards/${m}/${period}/${filter}`)}
  ${board(list, value, 100, KINDS[m] || D.bosses.includes(m) ? 'KC' : { ehb: 'EHB', ehp: 'EHP', collections_logged: 'Slots', overall: 'XP' }[m] || 'KC')}
  ${type === 'group' || type === 'regular' ? '<p class="note">Group ironmen are only recognised once they sync with the RuneProfile plugin. Until then they count as mains.</p>' : ''}</section>
  ${best ? `<section class="panel"><h2>Best ever by a current member</h2><div class="scroll"><table>${sortHead([['Record', '', 'up', 'ascending'], ['Player', '', 'up'], ['Date', 'wide'], ['Amount', 'n']])}<tbody>${['day', 'week', 'month'].filter(k => best[k]?.length).map((k, i) =>
    `<tr><td data-v="${i}">Best ${k}</td><td>${whoName(best[k][0][0])}</td><td class="muted wide" data-v="${best[k][0][2]}">${day(best[k][0][2])}</td><td class="n" data-v="${best[k][0][1]}">${num(best[k][0][1])}</td></tr>`).join('')}</tbody></table></div></section>` : ''}</div>`;
}

/* ------------------------------------------------------------ PvM */
const kcCell = n => n === undefined ? '–' : num(n);   // not read from Wise Old Man yet
const complete = (box, list) => list.every(m => m in box);
const kcSum = (box, list) => complete(box, list) ? num(sum(box, list)) : '–';
function pvm(kind) {
  if (!Object.hasOwn(KINDS, kind)) kind = 'raids';
  const [name, img, unit, kc] = KINDS[kind], all = D[kind], label = thisMonth(), month = D.months[label].kc, year = D.year;
  const list = kind === 'bosses' ? [...all].sort((a, b) => (year.kc[b] || 0) - (year.kc[a] || 0) || metricName(a).localeCompare(metricName(b))) : all;
  const months = Object.entries(D.months).filter(([k]) => k.startsWith(year.label)).sort();
  const known = months.filter(([, v]) => complete(v.kc, all)), top = Math.max(1, ...known.map(([, v]) => sum(v.kc, all)));
  const table = `<section class="panel"><h2>${icon(img)}${name}</h2><div class="scroll"><table>${sortHead([[unit, '', 'up', kind === 'bosses' ? '' : 'ascending'], [monthName(label, 'short'), 'n'], [year.label, 'n', 'down', kind === 'bosses' ? 'descending' : ''], ['All time', 'n wide']])}<tbody>
    ${list.map((m, i) => `<tr><td data-v="${kind === 'bosses' ? metricName(m).toLowerCase() : i}"><a class="who" href="#boards/${m}/month">${metric(m)}</a></td><td class="n">${kcCell(month[m])}</td><td class="n">${kcCell(year.kc[m])}</td><td class="n wide">${kcCell(D.allTime[m])}</td></tr>`).join('')}
    <tr class="sum"><td>Total KC</td><td class="n">${kcSum(month, all)}</td><td class="n">${kcSum(year.kc, all)}</td><td class="n wide">${kcSum(D.allTime, all)}</td></tr></tbody></table></div>${complete(D.allTime, all) && complete(month, all) ? '' : '<p class="note">A dash means the KC is still being collected. It fills in over the next few hourly updates.</p>'}</section>`;
  const chart = `<section class="panel"><h2>${kc} by month, ${year.label}</h2><div class="chart">${months.map(([k, v]) => {
    const n = sum(v.kc, all);
    if (!complete(v.kc, all)) return `<div title="${monthName(k)}: still being collected"><b>–</b><span>${monthName(k, 'short').slice(0, 3)}</span></div>`;
    return `<div${v.current ? ' class="now"' : ''} title="${monthName(k)}: ${num(n)}"><b><span class="wide">${n >= 1e4 ? short(n) : num(n)}</span><span class="narrow">${n >= 1e3 ? (n / 1e3).toFixed(n < 1e4 ? 1 : 0) + 'K' : n}</span></b><i style="height:${n / top * 75}%"></i><span>${monthName(k, 'short').slice(0, 3)}</span></div>`;
  }).join('')}</div>${known.length < months.length ? '<p class="note">A dash means that month is still being collected.</p>' : ''}</section>`;
  const best = (period, when) => `<section class="panel"><h2>Most ${kc}, ${when}<a href="#boards/${kind}/${period}">See all</a></h2>${board(D.players, p => sum(p[period], all), 10, 'KC')}</section>`;
  const tops = [best('month', monthName(label)), best('year', year.label)], long = list.length > 20;
  return `<div class="stack">${pageHead('PvM')}<div class="tiles five">
    ${Object.entries(KINDS).map(([k, [, i, , n]]) => tile(i, kcSum(month, D[k]), `${n} in ${monthName(label)}`, 'raids/' + k, k === kind)).join('')}</div>
  ${long ? `<div class="half">${table}<div class="stack">${chart}${tops.join('')}</div></div>` : `<div class="half">${table}${chart}</div><div class="half">${tops.join('')}</div>`}
  <section class="panel"><h2>About these totals</h2><p class="note">KC means completions, so one Colosseum, Inferno or Fight Caves run counts once, not once per wave. The totals cover current members and only count what Wise Old Man saw. ${D.fresh} of ${D.players.length} members were updated there in the last 7 days, so the real totals are likely higher. The months can add up to less than the year, because kills made between two updates in different months only count towards the year.${kind === 'bosses' ? ' Regular bosses take turns being updated, so each one can be a few hours old.' : ''}</p></section></div>`;
}

/* ------------------------------------------------------------ Combat achievements */
function nextTier(ca) {
  let need = 0;
  for (let i = 0; i < TIERS.length; i++) {
    need += (i + 1) * ca.total[i];
    if (i > ca.tier) return { name: TIERS[i], need };
  }
}
function caBar(ca) {
  const n = nextTier(ca);
  return n ? `<span class="muted">${num(n.need - ca.points)} points to ${n.name}</span>${meter(ca.points / n.need, 'go')}` : '<span class="green">All tasks done</span>';
}
function combat(filter) {
  const list = D.players.filter(p => p.rp), tier = TIERS.findIndex(t => t.toLowerCase() === filter);
  const shown = tier < 0 ? list : list.filter(p => p.rp.ca.tier === tier);
  return `<div class="stack">${pageHead('Combat Achievements', 'Choose a tier to see who holds it. An Easy task is worth 1 point and a Grandmaster task is worth 6.')}<div class="tiles six">
    ${[5, 4, 3, 2, 1, 0].map(t => tile(tierIcon(t), list.filter(p => p.rp.ca.tier === t).length, TIERS[t], t === tier ? 'ca' : 'ca/' + TIERS[t].toLowerCase(), t === tier)).join('')}</div>
  <section class="panel"><h2>${tier < 0 ? 'Leaderboard' : TIERS[tier] + ' tier<a href="#ca">Show everyone</a>'}</h2>
  ${board(shown, p => p.rp.ca.points, 300, 'Points', p => `<td data-v="${p.rp.ca.tier}"><span class="metric">${caIcon(p.rp.ca.tier)}<span class="wide">${p.rp.ca.tier < 0 ? 'None' : TIERS[p.rp.ca.tier]}</span></span></td><td class="wide" data-v="${p.rp.ca.points}">${caBar(p.rp.ca)}</td>`,
    [['Tier'], ['Next tier', 'wide']])}
  <p class="note">${list.length} of ${D.players.length} members have synced. To appear here, install the RuneProfile plugin from the RuneLite Plugin Hub and sync your account.</p></section></div>`;
}

/* ------------------------------------------------------------ Shark Score */
function score() {
  const r = D.scoreRules, label = thisMonth(), past = Object.entries(D.months).filter(([, v]) => v.top?.length).sort().reverse();
  const max = [r.pvm.max, r.raids.max, r.log.max, r.skilling.max, r.events.max];
  const how = [`${r.pvm.perEhb} per efficient hour bossed`,
    `${r.raids.perKc.default} per raid or Fight Cave, ${r.raids.perKc.sol_heredit} per Colosseum, ${r.raids.perKc.tzkal_zuk} per Inferno`,
    `${r.log.perSlot} per new log slot`, `${r.skilling.perEhp} per efficient hour played`,
    `${r.events.places.join(', ')} for the top three in a clan competition, ${r.events.tookPart} for anyone else who gained, updated live and counted in the month it ends`];
  const bar = p => `<td class="wide" data-v="${total(p)}"><div class="bar parts" title="${PARTS.map((n, i) => `${n} ${num(p.score[i])}`).join(', ')}">${p.score.map((v, i) => `<i class="s${i}" style="width:${v}%"></i>`).join('')}</div></td>`;
  return `<div class="stack">${pageHead('Shark Score', 'A monthly score out of 100 for what you did in game. Each part has a cap, and everyone starts from zero on the 1st.')}
  <div class="half"><section class="panel"><h2>How it works</h2><table>${sortHead([['Part', '', 'up'], ['Max', 'n']])}<tbody>${PARTS.map((n, i) => `<tr><td data-v="${i}"><b class="yellow">${n}</b><br><span class="muted">${how[i]}</span></td><td class="n" data-v="${max[i]}">${max[i]} max</td></tr>`).join('')}</tbody></table></section>
  <section class="panel"><h2>Past winners</h2>${past.length ? `${finder(past.length)}<div class="scroll"><table>${sortHead([['Month', '', 'down', 'descending'], ['Winner', '', 'up'], ['Score', 'n']])}<tbody>${past.map(([k, v]) => `<tr data-find="${esc(v.top[0][0].toLowerCase())}"><td data-v="${k}">${monthName(k)} ${k.slice(0, 4)}</td><td>${whoName(v.top[0][0])}</td><td class="n">${num(v.top[0][1])}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No finished months yet.</p>'}</section></div>
  <section class="panel"><h2>${monthName(label)}</h2>
    <ul class="key wide">${PARTS.map((n, i) => `<li><i class="s${i}"></i>${n}</li>`).join('')}</ul>
    ${board(D.players.filter(p => p.score), total, 100, 'Score', bar, [['Parts', 'wide']])}</section></div>`;
}

/* ------------------------------------------------------------ Members and profiles */
const NEW_DAYS = 30;
const isNew = p => Date.now() - new Date(p.joined) < (NEW_DAYS + 1) * 864e5;   // join dates have no time, so the 30th day counts in full
function members(tab) {
  const fish = tab === 'new';
  const rank = p => { const i = D.roles.indexOf(p.role); return i < 0 ? 99 : i; };
  const list = D.players.filter(p => !fish || isNew(p)).sort((a, b) => (fish ? b.joined.localeCompare(a.joined) : rank(a) - rank(b)) || a.name.localeCompare(b.name));
  const count = `${list.length} member${list.length === 1 ? '' : 's'}`;
  return `<div class="stack">${fish ? pageHead('New Fish', `Joined in the last ${NEW_DAYS} days, newest first. Say hello!`) : pageHead('Members')}<section class="panel">
  ${chips([['members', 'All members'], ['members/new', 'New Fish', 'new_fish']], fish ? 'members/new' : 'members')}
  <div class="tools"><input class="find" type="search" placeholder="Search by name or rank" aria-label="Search members"><span class="muted found">${count}</span></div>
  <div class="scroll"><table>${sortHead([['Player', '', 'up'], ['Rank', 'wide', 'up', fish ? '' : 'ascending'], ['CA'], ['EHB', 'n'], ['Raids', 'n wide'], ['Joined', fish ? 'n' : 'n wide', 'down', fish ? 'descending' : '']])}<tbody id="roster">${list.map(p =>
    `<tr data-find="${esc((p.name + ' ' + title(p.role)).toLowerCase())}"><td>${who(p)}</td><td class="wide" data-v="${rank(p)}">${esc(title(p.role))}</td><td data-v="${p.rp ? p.rp.ca.points : ''}">${p.rp ? caIcon(p.rp.ca.tier) : ''}</td><td class="n">${num(p.now.ehb)}</td><td class="n wide">${num(sum(p.now, D.raids))}</td><td class="n muted${fish ? '' : ' wide'}" data-v="${p.joined || ''}">${day(p.joined)}</td></tr>`).join('') || '<tr><td colspan="6">No new members right now.</td></tr>'}</tbody></table></div></section></div>`;
}

// Laid out like the in-game skills tab. A skill too low for the hiscores shows a dash.
function skillsPanel(p) {
  if (!p.skills?.some(Boolean)) return '';
  const cells = D.skills.map((s, i) => {
    const v = p.skills[i];
    return `<div class="skill${v && v[0] >= 99 ? ' maxed' : ''}" title="${esc(metricName(s))}: ${v ? num(v[1]) + ' XP' : 'not on the hiscores'}">${icon(s)}<b>${v ? v[0] : '–'}</b><span>${v ? short(v[1]) : ''}</span></div>`;
  }).join('');
  return `<section class="panel"><h2>${icon('overall')}Skills</h2><div class="skills">${cells}</div>
    <p class="skill-total">Total level <b>${p.totalLevel ? num(p.totalLevel) : '–'}</b><span>${short(p.exp)} XP</span></p></section>`;
}

function player(name = '') {
  const p = byName(name);
  if (!p) return `<div class="stack">${pageHead('Player not found')}<section class="panel"><p>${esc(name)} isn't in the clan's Wise Old Man group. <a href="#members">See all members</a></p></section></div>`;
  const kinds = Object.entries(KINDS).map(([k, [n]]) => [n, D[k].filter(m => p.now[m]).sort((a, b) => k === 'bosses' ? p.now[b] - p.now[a] : 0)]).filter(([, l]) => l.length), rp = p.rp, month = monthName(thisMonth());
  const placed = D.events.flatMap(e => { const i = (e.rows || []).findIndex(r => r[0] === p.name); return i < 0 ? [] : [[e, i + 1, e.rows[i][1]]]; });
  const feed = p.feed || [];
  const place = D.players.filter(q => total(q) > total(p)).length + 1;
  const tiles = [tile('ehb', num(p.now.ehb), 'hours bossed'), tile('chambers_of_xeric', num(sum(p.now, D.raids)), 'raids'), tile('overall', short(p.exp), 'total XP'),
    ...rp ? [tile(tierIcon(rp.ca.tier), num(rp.ca.points), 'CA points'), tile('log', num(rp.log[0]), `of ${num(rp.log[1])} log slots`),
      tile('diary', num(rp.diaries[0]), `of ${num(rp.diaries[1])} diary tasks`), tile('quests', num(rp.quests[0]), `of ${num(rp.quests[1])} quest points`)]
      : p.now.collections_logged ? [tile('log', num(p.now.collections_logged), 'log slots')] : []];
  const about = `${esc(title(p.role))}${p.type !== 'regular' ? ', ' + esc(TYPES[p.type] || p.type) : ''}. Joined ${day(p.joined)}.
    <span class="links"><a href="https://wiseoldman.net/players/${encodeURIComponent(p.name)}">Wise Old Man</a>${rp ? `<a href="https://www.runeprofile.com/${encodeURIComponent(p.name)}">RuneProfile</a>` : ''}<a href="#${compareHash(p.name, '')}">Compare</a></span>`;
  return `<div class="stack">${pageHead(p.name, about, icon('role_' + p.role, title(p.role)))}<div class="tiles">${tiles.join('')}</div>
    <p class="note">Wise Old Man last updated this player ${ago(p.updated)}.${rp ? ` RuneProfile synced ${ago(rp.updated)}.` : ' Sync with the RuneProfile plugin to add combat achievements, quests and diaries.'}</p>
  <div class="half"><div class="stack">${skillsPanel(p)}<section class="panel"><h2>Kill count</h2>${kinds.length ? `<div class="scroll"><table>${kinds.map(([n, rows]) => `${sortHead([[n, '', 'up'], [month.slice(0, 3), 'n'], [D.year.label, 'n'], ['All time', 'n']])}<tbody>${rows.map(m =>
    `<tr><td>${metric(m)}</td><td class="n">${num(p.month[m])}</td><td class="n">${num(p.year[m])}</td><td class="n">${num(p.now[m])}</td></tr>`).join('')}</tbody>`).join('')}</table></div>` : '<p class="muted">No ranked KC yet.</p>'}</section>
  <section class="panel"><h2>Competitions</h2>${placed.length ? `<div class="scroll"><table>${sortHead([['#', 'rank', 'up'], ['Event', '', 'up'], ['Gained', 'n']])}<tbody>${placed.map(([e, i, v]) => `<tr class="r${i}"><td class="rank">${i}</td><td><a class="who" href="#events/${e.id}">${icon(e.metric)}${esc(eventName(e))}</a></td><td class="n" data-v="${v}">${short(v)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No results yet.</p>'}</section></div>
  <div class="stack"><section class="panel"><h2>Shark Score, ${month}</h2>${p.score ? `<p class="lead"><b class="yellow">${num(total(p))}</b> points, ranked ${place}</p><table>${sortHead([['Part', '', 'up'], ['Points', 'n']])}<tbody>${PARTS.map((n, i) => `<tr><td data-v="${i}">${n}</td><td class="n">${num(p.score[i])}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No points yet this month.</p>'}</section>
  ${rp ? `<section class="panel"><h2>Combat achievements</h2><div class="lead">${caBar(rp.ca)}</div><table>${sortHead([['Tier', '', 'up'], ['Tasks done', 'n']])}<tbody>${TIERS.map((t, i) => `<tr><td data-v="${i}"><span class="metric">${icon(tierIcon(i))}${t}</span></td><td class="n" data-v="${rp.ca.done[i]}">${rp.ca.done[i]} / ${rp.ca.total[i]}</td></tr>`).join('')}</tbody></table></section>` : ''}
  <section class="panel"><h2>Recent activity</h2>${feed.length ? feedList(feed, 99, 8) : '<p class="muted">Nothing recent.</p>'}</section></div></div></div>`;
}

/* ------------------------------------------------------------ Compare */
// The address is compare/first/second/period, so a comparison can be shared as a link.
const compareHash = (a, b, period = 'all') => ['compare', a, b, period].map(encodeURIComponent).join('/');
// One row is [label, first, second, how to show a value]. An unknown value is null, and nobody leads that row.
const leads = ([, a, b]) => a == null || b == null || a === b ? '' : a > b ? 'a' : 'b';
function versus(rows, a, b) {
  return `<table class="versus"><colgroup><col><col><col><col></colgroup><thead><tr><th class="a" colspan="2">${esc(a.name)}</th><th class="b" colspan="2">${esc(b.name)}</th></tr></thead><tbody>${rows.map(row => {
    const [label, x, y, draw = num] = row, lead = leads(row), both = (x || 0) + (y || 0);
    const cell = (v, side) => `<td class="${side}${lead === side ? ' lead' : ''}">${v == null ? '–' : draw(v, side)}</td>`;
    return `<tr>${cell(x, 'a')}<td class="what" colspan="2"><span class="metric">${label}</span>${x != null && y != null && both ? `<div class="bar split"><i style="width:${x / both * 100}%"></i><i style="width:${y / both * 100}%"></i></div>` : ''}</td>${cell(y, 'b')}</tr>`;
  }).join('')}</tbody></table>`;
}
function compare(nameA = '', nameB = '', period = 'all') {
  const field = { all: 'now', year: 'year', month: 'month' };
  if (!Object.hasOwn(field, period)) period = 'all';
  const a = byName(nameA), b = byName(nameB);
  const pick = (side, name, label) => `<input class="pick" type="search" list="names" data-side="${side}" value="${esc(name)}" placeholder="${label}" aria-label="${label}" autocomplete="off" spellcheck="false">`;
  const missing = [[nameA, a], [nameB, b]].filter(([n, p]) => n && !p).map(([n]) => `${n} isn't in the clan's Wise Old Man group.`);
  const hint = missing.join(' ') || (a && a === b ? 'Those are the same player. Pick someone else to compare.' : !a || !b ? `Pick ${a || b ? 'one more member' : 'two members'} to compare.` : '');
  const picker = `<section class="panel"><div class="picks" data-a="${esc(a?.name || '')}" data-b="${esc(b?.name || '')}" data-period="${period}">${pick('a', a?.name || nameA, 'First player')}
    ${a && b ? `<a class="chip" href="#${compareHash(b.name, a.name, period)}">Swap</a>` : '<span class="muted">vs</span>'}${pick('b', b?.name || nameB, 'Second player')}</div>
    <datalist id="names">${D.players.map(p => p.name).sort((x, y) => x.localeCompare(y)).map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist>
    <p class="note" role="status"${hint ? '' : ' hidden'}>${esc(hint)}</p></section>`;
  const head = pageHead('Compare', 'See how two members stack up.', icon('pvp_arena'));
  if (!a || !b || a === b) return `<div class="stack">${head}${picker}</div>`;

  const label = (img, text) => icon(img) + esc(text);
  const row = (img, text, get, draw) => [label(img, text), get(a), get(b), draw];
  const slots = p => p.rp?.log[0] ?? p.now.collections_logged ?? null;
  const overview = [
    row('ehb', 'Hours bossed', p => p.now.ehb ?? null), row('ehp', 'Hours skilled', p => p.now.ehp ?? null),
    row('overall', 'Total XP', p => p.exp ?? null, short), row('overall', 'Total level', p => p.totalLevel || null),
    row('ca', 'CA points', p => p.rp?.ca.points ?? null, (v, side) => `<span class="metric">${caIcon((side === 'a' ? a : b).rp.ca.tier)}${num(v)}</span>`),
    row('log', 'Log slots', slots), row('diary', 'Diary tasks', p => p.rp?.diaries[0] ?? null), row('quests', 'Quest points', p => p.rp?.quests[0] ?? null),
    row('harpoon', 'Shark Score this month', total),
  ];
  // Compared by XP, so two 99s can still be told apart.
  const skills = D.skills.map((s, i) => row(s, metricName(s), p => p.skills?.[i]?.[1] ?? null, (v, side) => `${(side === 'a' ? a : b).skills[i][0]}<small>${short(v)}</small>`));
  // The hiscores leave out low KC. That shows as a dash, but still counts as behind a player who is listed.
  const kills = when => Object.entries(KINDS).map(([k, [n, img]]) => {
    const box = p => p[field[when]], list = D[k].filter(m => box(a)[m] || box(b)[m]);
    if (k === 'bosses') list.sort((x, y) => sum(box(b), [y]) + sum(box(a), [y]) - sum(box(a), [x]) - sum(box(b), [x]));
    const kc = m => row(m, metricName(m), p => box(p)[m] || 0, v => v ? num(v) : when === 'all' ? '–' : '0');
    return [n, img, list.length ? [...list.map(kc), ...list.length > 1 ? [row(img, `All ${KINDS[k][3]}`, p => sum(box(p), D[k]))] : []] : []];
  }).filter(([, , rows]) => rows.length);
  const gained = period === 'all' ? [] : [['ehb', 'Hours bossed'], ['ehp', 'Hours skilled'], ['overall', 'XP gained', short], ['collections_logged', 'New log slots']].map(([m, text, draw]) => row(m === 'collections_logged' ? 'log' : m, text, p => p[field[period]][m] || 0, draw));

  // The score at the top is always the all-time one, whichever period the kill counts show.
  const every = [...overview, ...skills, ...kills('all').flatMap(([, , rows]) => rows)].map(leads);
  const card = (p, side) => { const n = every.filter(v => v === side).length; return `<div class="fighter ${side}"><h2>${who(p)}</h2><p class="muted">${esc(title(p.role))}${p.type !== 'regular' ? ', ' + esc(TYPES[p.type] || p.type) : ''}</p><p>Leads in <b>${n}</b> stat${n === 1 ? '' : 's'}</p></div>`; };
  const list = kills(period);
  return `<div class="stack">${head}${picker}
  <section class="panel fighters">${card(a, 'a')}${icon('pvp_arena')}${card(b, 'b')}</section>
  <div class="half"><div class="stack"><section class="panel"><h2>${icon('overall')}Overview</h2>${versus(overview, a, b)}${a.rp && b.rp ? '' : '<p class="note">A dash means that player hasn\'t synced with the RuneProfile plugin.</p>'}</section>
  <section class="panel"><h2>${icon('attack')}Skills</h2>${versus(skills, a, b)}</section></div>
  <section class="panel"><h2>${icon('chambers_of_xeric')}Kill count</h2>${chips([['month', monthName(thisMonth())], ['year', D.year.label], ['all', 'All time']].map(([k, n]) => [compareHash(a.name, b.name, k), n]), compareHash(a.name, b.name, period))}
  ${gained.length ? versus(gained, a, b) : ''}${list.map(([n, img, rows]) => `<h3>${icon(img)}${esc(n)}</h3>${versus(rows, a, b)}`).join('') || `<p class="muted">${gained.length ? 'No KC gained yet.' : 'No ranked KC yet.'}</p>`}
  ${period === 'all' ? '<p class="note">A dash means the KC is too low for the hiscores.</p>' : ''}</section></div></div>`;
}

/* ------------------------------------------------------------ Events */
// Competitions are sorted by the BOTW or SOTW in their Wise Old Man title. Anything else is Special.
const EVENT_KINDS = [['BOTW', 'vorkath'], ['SOTW', 'overall'], ['Special', 'chambers_of_xeric']];
const eventKind = e => /\bBOTW\b/i.test(e.title) ? 'BOTW' : /\bSOTW\b/i.test(e.title) ? 'SOTW' : 'Special';
function events(id) {
  const e = D.events.find(v => String(v.id) === id);
  if (e) return `<div class="stack">${pageHead(eventName(e), '', icon(e.metric))}<section class="panel"><h2>Results<a href="#events">All events</a></h2>
    <p class="lead">${day(e.start)} to ${day(e.end)}${e.rows ? `. ${e.rows.length} took part, gaining ${short(e.total)} in total.` : ''}</p>${e.rows?.length ? eventRows(e, 100) : '<p class="muted">No results yet.</p>'}</section></div>`;
  const wins = new Map();
  for (const v of D.events) if (v.final && v.rows?.length) wins.set(v.rows[0][0], (wins.get(v.rows[0][0]) || 0) + 1);
  const result = v => isLive(v) ? '<span class="green">Live now</span>' : v.rows?.length ? whoName(v.rows[0][0]) : `<span class="muted">${v.final ? 'No entries' : 'Not started'}</span>`;
  return `<div class="stack">${pageHead('Events')}<div class="two"><div class="stack">${EVENT_KINDS.map(([kind, img]) => {
    const list = D.events.filter(v => eventKind(v) === kind);
    return `<section class="panel"><h2>${icon(img)}${kind}</h2>${list.length ? `<div class="scroll"><table class="events">${sortHead([['Event', '', 'up'], ['Winner', '', 'up'], ['Started', 'n wide', 'down', 'descending']])}<tbody>${list.map(v =>
      `<tr><td><a class="who" href="#events/${v.id}">${icon(v.metric)}${esc(eventName(v))}</a></td><td>${result(v)}</td><td class="n wide muted" data-v="${v.start}">${day(v.start)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">None yet.</p>'}</section>`;
  }).join('')}</div>
  <div class="stack"><section class="panel"><h2>Most wins</h2>${finder(Math.min(10, wins.size))}<table>${sortHead([['Player', '', 'up'], ['Wins', 'n', 'down', 'descending']])}<tbody>${[...wins].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10).map(([n, w]) => `<tr data-find="${esc(n.toLowerCase())}"><td>${whoName(n)}</td><td class="n">${w}</td></tr>`).join('')}</tbody></table></section>
  <section class="panel"><h2>Event sites</h2>${siteLinks()}</section></div></div></div>`;
}

/* ------------------------------------------------------------ Page */
// Each page: its name, a short name for the phone menu, its icon and the function that draws it.
const PAGES = {
  home: ['Home', 'Home', 'overall', home], boards: ['Leaderboards', 'Ranks', 'ehb', boards], raids: ['PvM', 'PvM', 'chambers_of_xeric', pvm],
  ca: ['CAs', 'CAs', 'ca_grandmaster', combat], score: ['Shark Score', 'Score', 'harpoon', score], members: ['Members', 'Members', 'role_owner', members],
  compare: ['Compare', 'Compare', 'pvp_arena', compare],
  events: ['Events', 'Events', 'theatre_of_blood', events], player: [null, null, null, player],
};
let shownPage;
// Home: trim the milestones under the drops so the feed ends level with the column beside it.
function evenOut() {
  const feed = $('#latest'), side = feed?.nextElementSibling;
  if (!side) return;
  const rows = [...feed.querySelectorAll('.feed li')];
  if (feed.offsetTop !== side.offsetTop) {   // stacked on phones: 12 drops and 8 milestones, as before
    [...feed.querySelectorAll('.slot')].slice(12).forEach(r => r.remove());
    rows.slice(8).forEach(r => r.remove());
    return;
  }
  while (rows.length > 4 && feed.offsetHeight > side.offsetHeight) rows.pop().remove();
}
function route() {
  if (!D) return;
  let parts;
  try { parts = location.hash.slice(1).split('/').map(decodeURIComponent); } catch { parts = []; }
  let [page, ...args] = parts;
  if (!Object.hasOwn(PAGES, page)) { page = 'home'; args = []; }
  view.innerHTML = PAGES[page][3](...args);
  evenOut();
  const tab = page === 'player' ? 'members' : page;
  $('.tabs').innerHTML = Object.entries(PAGES).filter(([, v]) => v[0]).map(([k, v]) => `<a href="#${k}"${k === tab ? ' aria-current="page"' : ''}>${icon(v[2])}<span class="long">${esc(v[0])}</span><span class="short">${esc(v[1])}</span></a>`).join('');
  document.title = `${page === 'player' ? args[0] || 'Player' : PAGES[page][0]} · LoanSharks`;
  const here = page === 'player' ? page + args[0] : page;
  if (shownPage && shownPage !== here) { scrollTo(0, 0); view.focus({ preventScroll: true }); }
  shownPage = here;
}

// A missing picture is swapped for a generic icon, or hidden.
document.addEventListener('error', e => {
  const img = e.target;
  if (img.tagName !== 'IMG' || img.dataset.fallback === undefined) return;
  const next = img.dataset.fallback;
  delete img.dataset.fallback;
  if (next) img.src = `assets/icons/${next}.png`; else img.style.visibility = 'hidden';
}, true);
document.addEventListener('change', e => { if (e.target.id === 'metric') location.hash = `boards/${e.target.value}/${e.target.dataset.rest}`; });
// Compare: a finished name opens that comparison. Picking from the list counts as finished, typing waits for Enter.
function choose(input) {
  const box = input.parentElement, side = input.dataset.side, name = input.value.trim(), p = byName(name);
  if (name && !p) {
    const note = box.parentElement.querySelector('.note');
    note.textContent = `No member called ${name}.`;
    note.hidden = false;
    return;
  }
  const names = { a: box.dataset.a, b: box.dataset.b, [side]: p?.name || '' };
  const next = '#' + compareHash(names.a, names.b, box.dataset.period);
  if (next === location.hash) return;
  history.pushState(null, '', next);
  route();
  const other = side === 'a' ? 'b' : 'a';
  if (p && !names[other]) $(`.pick[data-side="${other}"]`)?.focus();
}
document.addEventListener('change', e => { if (e.target.matches('.pick') && e.target.isConnected) choose(e.target); });
document.addEventListener('input', e => {
  if (e.target.matches('.pick') && (!e.inputType || e.inputType === 'insertReplacementText') && byName(e.target.value.trim())) return choose(e.target);
  if (!e.target.classList.contains('find')) return;
  const q = e.target.value.trim().toLowerCase(), tools = e.target.parentElement;
  let n = 0;
  for (const row of tools.nextElementSibling.querySelectorAll('tbody tr[data-find]')) { row.hidden = !row.dataset.find.includes(q); n += !row.hidden; }
  tools.querySelector('.found').textContent = members_(n);
});

// Any table: a heading sorts the rows under it; clicking it again flips the order.
// A cell sorts by its data-v if it has one, otherwise by its text. Blank and dashed cells go last.
const sortKey = td => {
  const v = (td?.dataset.v ?? td?.textContent ?? '').trim();
  if (!v || v === '–') return null;
  const n = v.replace(/,/g, '').match(/^(-?\d+(?:\.\d+)?)([KMB])?$/);
  return n ? +n[1] * ({ K: 1e3, M: 1e6, B: 1e9 }[n[2]] || 1) : v.toLowerCase();
};
document.addEventListener('click', e => {
  const btn = e.target.closest('button.sort');
  if (!btn) return;
  const th = btn.parentElement, head = th.parentElement, col = [...head.children].indexOf(th), body = th.closest('thead').nextElementSibling;
  const up = th.hasAttribute('aria-sort') ? th.getAttribute('aria-sort') === 'descending' : btn.dataset.first === 'up';
  for (const h of head.children) h.removeAttribute('aria-sort');
  th.setAttribute('aria-sort', up ? 'ascending' : 'descending');
  const rows = [...body.rows], fixed = rows.filter(r => r.classList.contains('sum') || r.cells.length !== head.children.length);
  const keyed = rows.filter(r => !fixed.includes(r)).map(r => [sortKey(r.cells[col]), r]);
  keyed.sort(([a], [b]) => a === null || b === null ? (a === null) - (b === null)
    : (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true })) * (up ? 1 : -1));
  body.append(...keyed.map(([, r]) => r), ...fixed);
});

// The last good stats are kept in this browser, so a failed load shows those instead of an empty page.
const SAVED = 'loansharks-stats';
function show(next) {
  const before = D, changed = next.generated !== D?.generated;
  D = next;
  try { if (changed && !document.activeElement?.matches('.find, .pick, #metric')) route(); }
  catch (e) { D = before; throw e; }
}
function showSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED));
    if (saved) show(saved);
  } catch (e) {   // blocked, damaged, or saved by an older version of the site
    console.warn('The saved stats were skipped.', e);
    view.innerHTML = '';
    try { localStorage.removeItem(SAVED); } catch { }
  }
}
// Browsers won't fetch files for a page opened straight from a folder, so there the same stats load as a script.
const fromFolder = () => new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = 'data/site.js?' + Date.now();
  script.onload = () => { script.remove(); resolve(window.SITE_DATA); };
  script.onerror = () => { script.remove(); reject(Error('data/site.js is missing')); };
  document.head.append(script);
});
async function latest() {
  if (location.protocol === 'file:') return fromFolder();
  const r = await fetch('data/site.json', { cache: 'no-cache' });
  if (!r.ok) throw Error(`site.json returned ${r.status}`);
  return r.json();
}
async function refresh() {
  const status = $('.status');
  let failed = false;
  try {
    const next = await latest();
    show(next);
    try { localStorage.setItem(SAVED, JSON.stringify(next)); } catch { }   // storage can be full or turned off
  } catch (e) {
    console.error(e);
    failed = true;
    if (!D) { status.textContent = "The clan's stats couldn't be loaded. Try refreshing the page."; status.classList.add('old'); return; }
  }
  const old = Date.now() - new Date(D.generated) > 3 * 36e5;
  status.textContent = failed ? `Couldn't get the latest stats, so these are the saved ones from ${ago(D.generated)}. Trying again every 5 minutes.`
    : `Updated ${ago(D.generated)}${old ? '. The hourly update looks delayed.' : ''}`;
  status.classList.toggle('old', failed || old);
}
addEventListener('hashchange', route);
showSaved();
refresh();
setInterval(() => { if (!document.hidden) refresh(); }, 5 * 6e4);
