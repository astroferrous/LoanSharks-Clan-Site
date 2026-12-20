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
const isLive = e => Date.now() >= new Date(e.start) && Date.now() < new Date(e.end);
const TIERS = ['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster'];
const PARTS = ['PvM', 'Raids and waves', 'Collection log', 'Skilling', 'Events'];
const tierIcon = t => t < 0 ? 'ca' : 'ca_' + TIERS[t].toLowerCase();
const caIcon = t => icon(tierIcon(t), t < 0 ? 'No tier yet' : TIERS[t]);

function ago(t) {
  const m = Math.max(0, (Date.now() - new Date(t)) / 6e4);
  return m < 60 ? Math.floor(m) + 'm ago' : m < 1440 ? Math.floor(m / 60) + 'h ago' : Math.floor(m / 1440) + 'd ago';
}

const byName = name => D.players.find(p => p.name.toLowerCase() === name.toLowerCase());
const link = (name, inner) => `<a class="who" href="#player/${encodeURIComponent(name)}">${inner || esc(name)}</a>`;
const who = p => link(p.name, icon('role_' + p.role, title(p.role)) + (p.type !== 'regular' ? icon('type_' + p.type, title(p.type)) : '') + esc(p.name));
const whoName = name => { const p = byName(name); return p ? who(p) : `<span>${esc(name)}</span>`; };
const chips = (items, current) => `<div class="chips">${items.map(([href, label, img]) =>
  `<a class="chip" href="#${href}"${href === current ? ' aria-current="true"' : ''}>${img ? icon(img) : ''}${esc(label)}</a>`).join('')}</div>`;
const tile = (img, value, label, href) => `<${href ? `a href="#${href}"` : 'div'} class="tile">${icon(img)}<b>${value}</b><span>${esc(label)}</span></${href ? 'a' : 'div'}>`;

// Ranked rows. Equal values share a rank.
function board(list, value, limit = 100, extra = () => '', head = '') {
  const rows = list.map(p => [p, value(p)]).filter(r => r[1] > 0).sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name));
  if (!rows.length) return '<p class="muted">Nothing here yet.</p>';
  let rank = 0;
  return `<div class="scroll"><table>${head}<tbody>${rows.slice(0, limit).map(([p, v], i) => {
    if (!i || v !== rows[i - 1][1]) rank = i + 1;
    return `<tr class="r${rank}"><td class="rank">${rank}</td><td>${who(p)}</td>${extra(p)}<td class="n">${num(v)}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}

/* ------------------------------------------------------------ Home */
function feedList(items) {
  return `<ul class="feed">${items.map(a => {
    const img = a.item ? `<img src="data/items/${a.item}.png" alt="" data-fallback="log">`
      : icon(a.k === 'ca' ? 'ca_' + a.tier.toLowerCase() : a.k === 'join' ? 'harpoon' : a.icon || 'overall');
    const what = `<b class="yellow">${esc(a.text)}</b>`;
    const text = a.k === 'drop' ? `received ${what}${a.gp ? ` <span class="green">(${short(a.gp)})</span>` : ''}${a.slot ? ' and a new log slot' : ''}`
      : a.k === 'log' ? `logged ${what}`
      : a.k === 'ca' ? `completed ${what}`
      : a.k === 'join' || a.text.startsWith('maxed') ? esc(a.text) : `reached ${what}`;
    return `<li>${img}<span>${byName(a.p) ? link(a.p) : esc(a.p)} ${text}</span><time datetime="${a.t}" title="${esc(new Date(a.t).toLocaleString('en-GB'))}">${ago(a.t)}</time></li>`;
  }).join('') || '<li><span></span><span>Nothing here yet.</span></li>'}</ul>`;
}

const siteLinks = () => EVENT_SITES.map(s => `<a class="site-link" href="${esc(s.url)}">${icon(s.icon)}<span>${esc(s.name)}<small>${esc(s.about)}</small></span></a>`).join('');
const eventRows = (e, n) => `<div class="scroll"><table><tbody>${e.rows.slice(0, n).map(([name, v], i) =>
  `<tr class="r${i + 1}"><td class="rank">${i + 1}</td><td>${whoName(name)}</td><td class="n">${short(v)}</td></tr>`).join('')}</tbody></table></div>`;
const eventPanel = (e, heading) => `<section class="panel"><h2>${icon(e.metric)}${heading}<a href="#events/${e.id}">Full results</a></h2>
  <p class="lead">${esc(e.title)}</p>${e.rows?.length ? eventRows(e, 3) : '<p class="muted">No results yet.</p>'}</section>`;

function discordPanel() {
  const d = D.discord;
  if (!d) return '';
  return `<section class="panel discord"><img src="assets/brand/banner.webp" alt="LoanSharks Discord banner">
    <div><span><b class="yellow">${num(d.members)}</b> members<br><span class="green">${num(d.online)} online</span></span><a class="chip" href="${esc(d.url)}">Join the Discord</a></div></section>`;
}

function home(kind = 'all') {
  const label = thisMonth(), month = D.months[label].kc, live = D.events.filter(isLive), last = D.events.find(e => e.final);
  const kinds = [['home', 'All'], ['home/drop', 'Drops', 'coins'], ['home/log', 'Log slots', 'log'], ['home/milestone', 'Milestones', 'overall'], ['home/ca', 'Combat achievements', 'ca'], ['home/join', 'New members', 'harpoon']];
  const picks = D.feed.filter(a => kind === 'all' || a.k === kind || (kind === 'log' && a.slot));
  return `<div class="stack">
  <section class="panel"><h2>${monthName(label)} so far</h2><div class="tiles">
    ${tile('chambers_of_xeric', num(sum(month, D.raids)), 'raids completed', 'raids')}
    ${tile('sol_heredit', num(sum(month, D.waves)), 'wave challenges completed', 'raids')}
    ${tile('ehb', num(clanSum('month', 'ehb')), 'hours bossed', 'boards/ehb/month')}
    ${tile('log', num(clanSum('month', 'collections_logged')), 'new log slots', 'boards/collections_logged/month')}
    ${tile('overall', D.players.length, 'clan members', 'members')}
  </div></section>
  <div class="two">
    <section class="panel"><h2>Latest from the clan</h2>${chips(kinds, kind === 'all' ? 'home' : 'home/' + kind)}${feedList(picks.slice(0, 25))}</section>
    <div class="stack">
      ${live.map(e => eventPanel(e, 'Live now')).join('')}
      ${discordPanel()}
      <section class="panel"><h2>Shark Score<a href="#score">See all</a></h2>${board(D.players, total, 5)}</section>
      <section class="panel"><h2>${icon('ehb')}Hours bossed this week</h2>${board(D.players, p => p.week, 5)}</section>
      ${!live.length && last ? eventPanel(last, 'Last competition') : ''}
      <section class="panel"><h2>Event sites</h2>${siteLinks()}</section>
    </div>
  </div></div>`;
}

/* ------------------------------------------------------------ Leaderboards */
function boards(m = 'ehb', period = 'all') {
  const metrics = ['ehb', 'raids', 'waves', 'collections_logged', 'ehp', ...D.raids, ...D.waves];
  if (!metrics.includes(m)) m = 'ehb';
  const field = { all: 'now', year: 'year', month: 'month' };
  if (!Object.hasOwn(field, period)) period = 'all';
  const groups = { raids: ['All raids', 'chambers_of_xeric'], waves: ['All waves', 'sol_heredit'] };
  const name = k => groups[k]?.[0] || metricName(k);
  const value = p => sum(p[field[period]], groups[m] ? D[m] : [m]);
  const best = D.records[m];
  return `<div class="stack"><section class="panel"><h2>${icon(groups[m]?.[1] || m)}${esc(name(m))}</h2>
  <div class="tools"><label for="metric">Leaderboard</label><select id="metric" data-period="${period}">${metrics.map(k => `<option value="${k}"${k === m ? ' selected' : ''}>${esc(name(k))}</option>`).join('')}</select></div>
  ${chips([['month', monthName(thisMonth())], ['year', D.year.label], ['all', 'All time']].map(([k, n]) => [`boards/${m}/${k}`, n]), `boards/${m}/${period}`)}
  ${board(D.players, value)}</section>
  ${best ? `<section class="panel"><h2>Best ever by a current member</h2><div class="scroll"><table><tbody>${['day', 'week', 'month'].filter(k => best[k]?.length).map(k =>
    `<tr><td>Best ${k}</td><td>${whoName(best[k][0][0])}</td><td class="muted wide">${day(best[k][0][2])}</td><td class="n">${num(best[k][0][1])}</td></tr>`).join('')}</tbody></table></div></section>` : ''}</div>`;
}

/* ------------------------------------------------------------ Raids and waves */
function raids() {
  const label = thisMonth(), month = D.months[label].kc, year = D.year;
  const months = Object.entries(D.months).filter(([k]) => k.startsWith(year.label)).sort();
  const table = (name, one, list) => `<section class="panel"><h2>${name}</h2><div class="scroll"><table><thead><tr><th>${one}</th><th class="n">${monthName(label, 'short')}</th><th class="n">${year.label}</th><th class="n wide">All time</th></tr></thead><tbody>
    ${list.map(m => `<tr><td><a class="who" href="#boards/${m}/month">${metric(m)}</a></td><td class="n">${num(month[m])}</td><td class="n">${num(year.kc[m])}</td><td class="n wide">${num(D.allTime[m])}</td></tr>`).join('')}
    <tr class="sum"><td>Total</td><td class="n">${num(sum(month, list))}</td><td class="n">${num(sum(year.kc, list))}</td><td class="n wide">${num(sum(D.allTime, list))}</td></tr></tbody></table></div></section>`;
  const chart = (name, list) => {
    const top = Math.max(1, ...months.map(([, v]) => sum(v.kc, list)));
    return `<section class="panel"><h2>${name} by month, ${year.label}</h2><div class="chart">${months.map(([k, v]) => {
      const n = sum(v.kc, list);
      return `<div${v.current ? ' class="now"' : ''} title="${monthName(k)}: ${num(n)}"><b>${num(n)}</b><i style="height:${n / top * 75}%"></i><span>${monthName(k, 'short').slice(0, 3)}</span></div>`;
    }).join('')}</div></section>`;
  };
  return `<div class="stack"><div class="half">${table('Raids', 'Raid', D.raids)}${table('Waves', 'Challenge', D.waves)}</div>
  <div class="half">${chart('Raids', D.raids)}${chart('Waves', D.waves)}</div>
  <div class="half"><section class="panel"><h2>Top raiders, ${monthName(label)}<a href="#boards/raids/month">See all</a></h2>${board(D.players, p => sum(p.month, D.raids), 10)}</section>
  <section class="panel"><h2>Top raiders, ${year.label}<a href="#boards/raids/year">See all</a></h2>${board(D.players, p => sum(p.year, D.raids), 10)}</section></div>
  <section class="panel"><h2>About these totals</h2><p class="note">They cover current members and only count completions Wise Old Man saw. ${D.fresh} of ${D.players.length} members were updated there in the last 7 days, so the real totals are likely higher. The months can add up to less than the year, because kills made between two updates in different months only count towards the year.</p></section></div>`;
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
  return n ? `<div class="bar" title="${num(ca.points)} of ${num(n.need)} points for ${n.name}"><i style="width:${ca.points / n.need * 100}%"></i></div><small class="muted">${num(n.need - ca.points)} points to ${n.name}</small>` : '<span class="green">All tasks done</span>';
}
function combat(filter) {
  const list = D.players.filter(p => p.rp), tier = TIERS.findIndex(t => t.toLowerCase() === filter);
  const shown = tier < 0 ? list : list.filter(p => p.rp.ca.tier === tier);
  return `<div class="stack"><section class="panel"><h2>${icon('ca')}Combat achievement tiers</h2><div class="tiles six">
    ${[5, 4, 3, 2, 1, 0].map(t => tile(tierIcon(t), list.filter(p => p.rp.ca.tier === t).length, TIERS[t], t === tier ? 'ca' : 'ca/' + TIERS[t].toLowerCase())).join('')}</div>
    <p class="note">Choose a tier to see who holds it. Points are 1 for an Easy task up to 6 for a Grandmaster task.</p></section>
  <section class="panel"><h2>${tier < 0 ? 'Leaderboard' : TIERS[tier] + ' tier<a href="#ca">Show everyone</a>'}</h2>
  ${board(shown, p => p.rp.ca.points, 300, p => `<td><span class="metric">${caIcon(p.rp.ca.tier)}<span class="wide">${p.rp.ca.tier < 0 ? 'None' : TIERS[p.rp.ca.tier]}</span></span></td><td class="wide">${caBar(p.rp.ca)}</td>`,
    '<thead><tr><th></th><th>Player</th><th>Tier</th><th class="wide">Next tier</th><th class="n">Points</th></tr></thead>')}
  <p class="note">${list.length} of ${D.players.length} members have synced. To appear here, install the RuneProfile plugin from the RuneLite Plugin Hub and sync your account.</p></section></div>`;
}

/* ------------------------------------------------------------ Shark Score */
function score() {
  const r = D.scoreRules, label = thisMonth(), past = Object.entries(D.months).filter(([, v]) => v.top?.length).sort().reverse();
  const max = [r.pvm.max, r.raids.max, r.log.max, r.skilling.max, r.events.max];
  const how = [`${r.pvm.perEhb} per efficient hour bossed`,
    `${r.raids.perKc.default} per raid or Fight Cave, ${r.raids.perKc.sol_heredit} per Colosseum, ${r.raids.perKc.tzkal_zuk} per Inferno`,
    `${r.log.perSlot} per new log slot`, `${r.skilling.perEhp} per efficient hour played`,
    `${r.events.places.join(', ')} for the top three in a clan competition, ${r.events.tookPart} for anyone else who gained`];
  const bar = p => `<td class="wide"><div class="bar" title="${PARTS.map((n, i) => `${n} ${num(p.score[i])}`).join(', ')}">${p.score.map((v, i) => `<i class="s${i}" style="width:${v}%"></i>`).join('')}</div></td>`;
  return `<div class="stack"><section class="panel"><h2>Shark Score, ${monthName(label)}</h2>
    <p class="lead">A monthly score out of 100 for what you did in game. Each part has a cap, and everyone starts from zero on the 1st.</p>
    <ul class="key wide">${PARTS.map((n, i) => `<li><i class="s${i}"></i>${n}</li>`).join('')}</ul>
    ${board(D.players.filter(p => p.score), total, 100, bar)}</section>
  <div class="half"><section class="panel"><h2>How it works</h2><table><tbody>${PARTS.map((n, i) => `<tr><td><b class="yellow">${n}</b><br><span class="muted">${how[i]}</span></td><td class="n">${max[i]} max</td></tr>`).join('')}</tbody></table></section>
  <section class="panel"><h2>Past winners</h2>${past.length ? `<div class="scroll"><table><tbody>${past.map(([k, v]) => `<tr><td>${monthName(k)} ${k.slice(0, 4)}</td><td>${whoName(v.top[0][0])}</td><td class="n">${num(v.top[0][1])}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No finished months yet.</p>'}</section></div></div>`;
}

/* ------------------------------------------------------------ Members and profiles */
const NEW_DAYS = 30;
const isNew = p => Date.now() - new Date(p.joined) < (NEW_DAYS + 1) * 864e5;   // join dates have no time, so the 30th day counts in full
function members(tab) {
  const fish = tab === 'new';
  const rank = p => { const i = D.roles.indexOf(p.role); return i < 0 ? 99 : i; };
  const list = D.players.filter(p => !fish || isNew(p)).sort((a, b) => (fish ? b.joined.localeCompare(a.joined) : rank(a) - rank(b)) || a.name.localeCompare(b.name));
  const count = `${list.length} member${list.length === 1 ? '' : 's'}`;
  return `<section class="panel"><h2>${fish ? icon('new_fish') + 'New Fish' : 'Members'}</h2>
  ${chips([['members', 'All members'], ['members/new', 'New Fish', 'new_fish']], fish ? 'members/new' : 'members')}
  ${fish ? `<p class="lead">Joined in the last ${NEW_DAYS} days, newest first. Say hello!</p>` : ''}<div class="tools"><input id="search" type="search" placeholder="Search by name or rank" aria-label="Search members"><span class="muted" id="found">${count}</span></div>
  <div class="scroll"><table><thead><tr><th>Player</th><th class="wide">Rank</th><th>CA</th><th class="n">EHB</th><th class="n wide">Raids</th><th class="n${fish ? '' : ' wide'}">Joined</th></tr></thead><tbody id="roster">${list.map(p =>
    `<tr data-find="${esc((p.name + ' ' + title(p.role)).toLowerCase())}"><td>${who(p)}</td><td class="wide">${esc(title(p.role))}</td><td>${p.rp ? caIcon(p.rp.ca.tier) : ''}</td><td class="n">${num(p.now.ehb)}</td><td class="n wide">${num(sum(p.now, D.raids))}</td><td class="n${fish ? '' : ' wide'}">${day(p.joined)}</td></tr>`).join('') || '<tr><td colspan="6">No new members right now.</td></tr>'}</tbody></table></div></section>`;
}

function player(name = '') {
  const p = byName(name);
  if (!p) return `<section class="panel"><h2>Player not found</h2><p>${esc(name)} isn't in the clan's Wise Old Man group. <a href="#members">See all members</a></p></section>`;
  const rows = [...D.raids, ...D.waves].filter(m => p.now[m]), rp = p.rp, month = monthName(thisMonth());
  const placed = D.events.flatMap(e => { const i = (e.rows || []).findIndex(r => r[0] === p.name); return i < 0 ? [] : [[e, i + 1, e.rows[i][1]]]; });
  const feed = D.feed.filter(a => a.p.toLowerCase() === p.name.toLowerCase()).slice(0, 10);
  const place = D.players.filter(q => total(q) > total(p)).length + 1;
  const tiles = [tile('ehb', num(p.now.ehb), 'hours bossed'), tile('chambers_of_xeric', num(sum(p.now, D.raids)), 'raids'), tile('overall', short(p.exp), 'total XP'),
    ...rp ? [tile(tierIcon(rp.ca.tier), num(rp.ca.points), 'CA points'), tile('log', num(rp.log[0]), `of ${num(rp.log[1])} log slots`),
      tile('diary', num(rp.diaries[0]), `of ${num(rp.diaries[1])} diary tasks`), tile('quests', num(rp.quests[0]), `of ${num(rp.quests[1])} quest points`)]
      : p.now.collections_logged ? [tile('log', num(p.now.collections_logged), 'log slots')] : []];
  return `<div class="stack"><section class="panel"><div class="profile-head"><h2>${icon('role_' + p.role, title(p.role))}${esc(p.name)}</h2><span class="muted">${esc(title(p.role))}${p.type !== 'regular' ? ', ' + esc(p.type) : ''}. Joined ${day(p.joined)}</span>
    <span class="links"><a href="https://wiseoldman.net/players/${encodeURIComponent(p.name)}">Wise Old Man</a>${rp ? `<a href="https://www.runeprofile.com/${encodeURIComponent(p.name)}">RuneProfile</a>` : ''}</span></div>
    <div class="tiles">${tiles.join('')}</div>
    <p class="note">Wise Old Man last updated this player ${ago(p.updated)}.${rp ? ` RuneProfile synced ${ago(rp.updated)}.` : ' Sync with the RuneProfile plugin to add combat achievements, quests and diaries.'}</p></section>
  <div class="half"><div class="stack"><section class="panel"><h2>Raids and waves</h2>${rows.length ? `<div class="scroll"><table><thead><tr><th></th><th class="n">${month.slice(0, 3)}</th><th class="n">${D.year.label}</th><th class="n">All time</th></tr></thead><tbody>${rows.map(m =>
    `<tr><td>${metric(m)}</td><td class="n">${num(p.month[m])}</td><td class="n">${num(p.year[m])}</td><td class="n">${num(p.now[m])}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No ranked completions yet.</p>'}</section>
  <section class="panel"><h2>Competitions</h2>${placed.length ? `<div class="scroll"><table><tbody>${placed.map(([e, i, v]) => `<tr class="r${i}"><td class="rank">${i}</td><td><a class="who" href="#events/${e.id}">${icon(e.metric)}${esc(e.title)}</a></td><td class="n">${short(v)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No results yet.</p>'}</section></div>
  <div class="stack"><section class="panel"><h2>Shark Score, ${month}</h2>${p.score ? `<p class="lead"><b class="yellow">${num(total(p))}</b> points, ranked ${place}</p><table><tbody>${PARTS.map((n, i) => `<tr><td>${n}</td><td class="n">${num(p.score[i])}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No points yet this month.</p>'}</section>
  ${rp ? `<section class="panel"><h2>Combat achievements</h2>${caBar(rp.ca)}<table><tbody>${TIERS.map((t, i) => `<tr><td><span class="metric">${icon(tierIcon(i))}${t}</span></td><td class="n">${rp.ca.done[i]} / ${rp.ca.total[i]}</td></tr>`).join('')}</tbody></table></section>` : ''}
  <section class="panel"><h2>Recent activity</h2>${feed.length ? feedList(feed) : '<p class="muted">Nothing recent.</p>'}</section></div></div></div>`;
}

/* ------------------------------------------------------------ Events */
function events(id) {
  const e = D.events.find(v => String(v.id) === id);
  if (e) return `<section class="panel"><h2>${icon(e.metric)}${esc(e.title)}<a href="#events">All events</a></h2>
    <p class="lead">${day(e.start)} to ${day(e.end)}${e.rows ? `. ${e.rows.length} took part, gaining ${short(e.total)} in total.` : ''}</p>${e.rows?.length ? eventRows(e, 100) : '<p class="muted">No results yet.</p>'}</section>`;
  const wins = new Map();
  for (const v of D.events) if (v.final && v.rows?.length) wins.set(v.rows[0][0], (wins.get(v.rows[0][0]) || 0) + 1);
  const result = v => isLive(v) ? '<span class="green">Live now</span>' : v.rows?.length ? whoName(v.rows[0][0]) : `<span class="muted">${v.final ? 'No entries' : 'Not started'}</span>`;
  return `<div class="two"><section class="panel"><h2>Competitions</h2><div class="scroll"><table><thead><tr><th>Event</th><th>Winner</th><th class="n wide">Started</th></tr></thead><tbody>${D.events.map(v =>
    `<tr><td><a class="who" href="#events/${v.id}">${icon(v.metric)}${esc(v.title)}</a></td><td>${result(v)}</td><td class="n wide">${day(v.start)}</td></tr>`).join('')}</tbody></table></div></section>
  <div class="stack"><section class="panel"><h2>Most wins</h2><table><tbody>${[...wins].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10).map(([n, w]) => `<tr><td>${whoName(n)}</td><td class="n">${w}</td></tr>`).join('')}</tbody></table></section>
  <section class="panel"><h2>Event sites</h2>${siteLinks()}</section></div></div>`;
}

/* ------------------------------------------------------------ Page */
const PAGES = { home: ['Home', home], boards: ['Leaderboards', boards], raids: ['Raids & Waves', raids], ca: ['Combat Achievements', combat], score: ['Shark Score', score], members: ['Members', members], events: ['Events', events], player: [null, player] };
let shownPage;
function route() {
  if (!D) return;
  let parts;
  try { parts = location.hash.slice(1).split('/').map(decodeURIComponent); } catch { parts = []; }
  let [page, ...args] = parts;
  if (!Object.hasOwn(PAGES, page)) { page = 'home'; args = []; }
  view.innerHTML = PAGES[page][1](...args);
  const tab = page === 'player' ? 'members' : page;
  $('.tabs').innerHTML = Object.entries(PAGES).filter(([, v]) => v[0]).map(([k, v]) => `<a href="#${k}"${k === tab ? ' aria-current="page"' : ''}>${esc(v[0])}</a>`).join('');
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
document.addEventListener('change', e => { if (e.target.id === 'metric') location.hash = `boards/${e.target.value}/${e.target.dataset.period}`; });
document.addEventListener('input', e => {
  if (e.target.id !== 'search') return;
  const q = e.target.value.trim().toLowerCase();
  let n = 0;
  for (const row of $('#roster').rows) { row.hidden = !row.dataset.find.includes(q); n += !row.hidden; }
  $('#found').textContent = `${n} member${n === 1 ? '' : 's'}`;
});

// The last good stats are kept in this browser, so a failed load shows those instead of an empty page.
const SAVED = 'loansharks-stats';
function show(next) {
  const before = D, changed = next.generated !== D?.generated;
  D = next;
  try { if (changed && !document.activeElement?.matches('#search, #metric')) route(); }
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
