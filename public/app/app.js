import { el, esc, mark, createItem, calm, toast, EASE } from './item.js';
import { Queue } from './queue.js';
import { mountControls, holdButton } from './controls.js';
import { mountInfo } from './info.js';
import { mountTemplates } from './templates.js';
import { mountFirstRun, ACCESS } from './first.js';

const R = window.Rules;
const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const ICON = {
  queue: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="3.5" width="14" height="6.5" rx="2"/><path d="M4 13.5h12M4 17h8"/></svg>',
  sent: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 10.5l4.2 4L16.5 5.5"/></svg>',
  info: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3h7l3 3v11H5zM8 9h4M8 12.5h4"/></svg>',
  controls: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 6.5h6M14 6.5h3M3 13.5h3M11 13.5h6"/><circle cx="11.5" cy="6.5" r="2.3"/><circle cx="8.5" cy="13.5" r="2.3"/></svg>',
  templates: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="3.5" width="14" height="4.5" rx="1.5"/><rect x="3" y="10" width="14" height="6.5" rx="2"/><path d="M6 13.5h6"/></svg>',
  search: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.2"/><path d="M13 13l4 4"/></svg>',
};
const VIEWS = { queue: 'Queue', sent: 'Sent', templates: 'Templates', info: 'Information box' };
const small = matchMedia('(max-width: 820px)');

// ---------------------------------------------------------------- which engine
async function boot() {
  if (document.documentElement.dataset.live || location.pathname.startsWith('/dashboard')) {
    import('./letters.js').then((m) => m.keepUp()); // Hindi and Tamil letters, only where real messages are
    return (await import('./live.js')).connect();
  }
  const s = await import('./sample.js');
  const n = Math.min(5000, Number(query.get('n')) || 0);
  const now = Date.now();
  const first = query.has('first');
  return new s.SampleEngine(first || query.has('empty') ? [] : (n ? s.manyItems(n) : s.sampleItems(now)).concat(s.sampleHistory(now)), first);
}

let engine;
let queue;
let info;
let controls;
let templates;
let view = 'queue';

// ---------------------------------------------------------------- announcements
let sayTimer;
const saying = [];
function say(text) {
  saying.push(text);
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { $('say').textContent = saying.splice(0).slice(-3).join(' '); }, 250);
}

// ---------------------------------------------------------------- navigation
function tabs(root, list) {
  root.innerHTML = list.map((v) => `<button class="tab" type="button" data-view="${v}">${ICON[v]}<span>${v === 'info' && root.id === 'bottom' ? 'Info' : v === 'controls' ? 'Controls' : VIEWS[v]}</span>${v === 'queue' ? '<b></b>' : ''}</button>`).join('');
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) go(b.dataset.view, b); });
}

function go(next, from) {
  if (next === 'controls') return sheet(true);
  sheet(false);
  if (next === view && from) { $('mid').scrollTo({ top: 0 }); return; }
  view = next;
  for (const v of Object.keys(VIEWS)) $('view-' + v).hidden = v !== view;
  document.querySelectorAll('[data-view]').forEach((b) => { if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (location.hash.slice(1) !== view) history.replaceState(null, '', view === 'queue' ? location.pathname + location.search : '#' + view);
  document.title = VIEWS[view] + (engine.sample ? ' | ReplyLive demo' : ' | ReplyLive');
  $('mid').scrollTop = 0;
  if (view === 'sent') paintSent();
  if (view === 'templates' && templates) templates.refresh();
  if (view === 'queue') queue.layout();
  // On a phone the tapped icon travels up and becomes the title's icon.
  const to = $('view-' + view).querySelector('.title-i');
  if (from && to && to.offsetParent && !calm()) {
    const a = from.querySelector('svg').getBoundingClientRect();
    const b = to.getBoundingClientRect();
    to.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: 300, easing: EASE });
  }
}

let sheetFrom;
function sheet(on) {
  const p = $('panel');
  if (p.classList.contains('up') === on) return;
  if (on) sheetFrom = document.activeElement;
  p.classList.toggle('up', on);
  $('mid').inert = on;
  $('bottom').inert = on;
  if (on) $('panelClose').focus({ preventScroll: true });
  else if (sheetFrom) sheetFrom.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- the queue's surroundings
// One count for the whole page. New messages are not in it until they join the list; "N new" is their count.
const listed = () => [...engine.items.values()].filter((i) => !queue.waiting.has(i.id));
const needing = () => listed().filter(R.needsYou);

function paintHead() {
  const s = engine.state;
  const items = listed();
  const now = Date.now();
  const text = !s.loaded ? 'Loading your queue' : R.queueSentence(items, s.settings, now);
  if ($('headline').textContent !== text) $('headline').textContent = text;
  const need = needing();
  document.querySelectorAll('[data-view=queue] b').forEach((b) => { b.textContent = need.length ? need.length : ''; });
  document.querySelectorAll('#filters button').forEach((b) => {
    const c = b.dataset.channel;
    const n = need.filter((i) => c === 'all' || i.channel === c).length;
    b.querySelector('b').textContent = n || '';
    b.setAttribute('aria-pressed', String(queue.filter === c));
    b.setAttribute('aria-label', (c === 'all' ? 'All' : R.CHANNEL_NAME[c]) + ', ' + R.plural(n, 'reply needs', 'replies need') + ' you');
  });
  slide();

  const n = queue.waiting.size;
  $('newPill').hidden = !n;
  if (n) $('newPill').textContent = n + ' new';

  const count = queue.list().length;
  const empty = $('empty');
  empty.hidden = count > 0 && s.loaded;
  if (!empty.hidden) {
    const connected = R.CHANNELS.some((c) => s.channels[c].connected);
    const kind = s.failed ? 'failed' : !s.loaded ? 'loading' : !connected ? 'none' : queue.filter !== 'all' && queue.order.length ? 'filter' : 'done';
    if (empty.dataset.kind !== kind + queue.filter) {
      empty.dataset.kind = kind + queue.filter;
      empty.classList.toggle('waiting', kind === 'loading');
      empty.innerHTML = {
        loading: '<div class="wait-row"><i></i><i></i><i></i></div>'.repeat(5),
        failed: '<h2>Your queue did not load.</h2><p>Nothing was sent or lost. Check your connection and try again.</p><button class="btn ink" data-do="reload" type="button">Try again</button>',
        none: '<h2>No channel is connected yet.</h2><p>Connect one and new messages will appear here. The others can wait.</p><button class="btn ink" data-do="connect" type="button">Connect a channel</button>',
        filter: `<h2>Nothing from ${R.CHANNEL_NAME[queue.filter] || ''} right now.</h2><p>Other channels still have messages.</p><button class="btn" data-do="all" type="button">Show all</button>`,
        done: '<p>New messages will appear here.</p>',
      }[kind];
    }
  }
  const pick = $('tools').querySelector('.picking');
  if (pick) {
    pick.hidden = !queue.picking;
    $('tools').querySelector('.select').hidden = queue.picking || count < 2;
    const b = pick.querySelector('.skip-all');
    b.disabled = !queue.picked.size;
    b.textContent = queue.picked.size ? 'Skip ' + queue.picked.size : 'Skip';
  }
}

function slide() {
  const on = document.querySelector('#filters [aria-pressed=true]');
  if (on) document.querySelector('#filters .bar').style.transform = `translateX(${on.offsetLeft}px) scaleX(${on.offsetWidth / 100})`;
}

function paintSettings() { $('saysBar').firstElementChild.textContent = R.sentence(engine.state.settings); const p = document.querySelector('.thumb-pause'); if (p) { const on = engine.state.settings.automation; p.textContent = on ? 'Pause' : 'Resume'; p.classList.toggle('on', !on); p.setAttribute('aria-label', on ? 'Pause everything' : 'Resume ReplyLive'); } }

function paintLive() {
  const live = engine.state.live;
  const bar = $('liveBar');
  bar.hidden = !live;
  if (!live) return;
  const s = Math.max(0, Math.floor((Date.now() - live.startedAt) / 1000));
  const t = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((x, i) => (i ? String(x).padStart(2, '0') : x)).join(':');
  if (!bar.firstChild) bar.append(el('<span class="live-t"></span>'), el('<time></time>'));
  bar.querySelector('.live-t').textContent = /^live/i.test(live.title) ? live.title : 'Live: ' + live.title;
  bar.querySelector('time').textContent = t;
}

function paintAccounts() {
  const ch = engine.state.channels;
  document.querySelectorAll('.accounts').forEach((root) => {
    root.innerHTML = R.CHANNELS.map((c) => {
      const a = ch[c];
      const health = a.problem || (a.connected ? 'Connected' : a.available === false ? 'Not available yet' : 'Not connected');
      return `<button class="account${a.connected && !a.problem ? '' : ' off'}" type="button" data-channel="${c}">${mark(c)}<span>${R.CHANNEL_NAME[c]}</span><small>${esc(health)}</small></button>`;
    }).join('');
  });
  document.querySelectorAll('.side-foot').forEach((f) => { f.innerHTML = engine.sample ? 'This is a demo. Nothing here is sent to anyone.' : esc(engine.state.user.email) + '<form method="post" action="/signout"><button class="text" type="submit">Sign out</button></form><button class="text erase" type="button">Delete my data</button>'; });
  paintNotices();
}

function paintNotices() {
  const out = [];
  if (!navigator.onLine) out.push('<div class="notice"><b>You are offline.</b> Your text is kept here, but nothing can be approved until you are back online.</div>');
  else if (engine.state.stale) out.push('<div class="notice"><b>Not up to date.</b> Trying to reach ReplyLive again.</div>');
  for (const c of R.CHANNELS) {
    const a = engine.state.channels[c];
    if (a.problem || (a.was && !a.connected)) out.push(`<div class="notice"><span><b>${R.CHANNEL_NAME[c]} is not connected.</b> New messages will not come in until you reconnect it.</span><button class="btn" type="button" data-channel="${c}">Reconnect</button></div>`);
  }
  if (engine.state.notice) out.push(`<div class="notice bad"><span>${esc(engine.state.notice)}</span></div>`);
  $('notices').innerHTML = out.join('');
}

function account(c) {
  const a = engine.state.channels[c];
  const d = el(`<dialog aria-label="${R.CHANNEL_NAME[c]}"><h2>${mark(c)}${R.CHANNEL_NAME[c]}</h2>
    <p>${a.connected ? 'Connected' + (a.name ? ' as <b>' + esc(a.name) + '</b>.' : '.') : a.available === false ? R.CHANNEL_NAME[c] + ' is not available yet.' : 'Not connected.'}</p>
    <p class="soft">${ACCESS[c]}</p>
    <div class="line">${a.connected ? '<button class="btn danger" type="button" data-do="cut">Hold to disconnect</button>' : a.available === false ? '' : `<button class="btn ink" type="button" data-do="connect">Connect ${R.CHANNEL_NAME[c]}</button>`}<button class="btn" type="button" data-do="close">Close</button></div></dialog>`);
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.querySelector('[data-do=close]').addEventListener('click', () => d.close());
  const join = d.querySelector('[data-do=connect]');
  if (join) join.addEventListener('click', async () => { const r = await engine.connect(c); d.close(); toast(r.ok ? R.CHANNEL_NAME[c] + ' is connected.' : r.error); });
  const cut = d.querySelector('[data-do=cut]');
  if (cut) holdButton(cut, async () => { a.was = true; const r = await engine.disconnect(c); d.close(); toast(r.message || (r.ok ? R.CHANNEL_NAME[c] + ' is disconnected. Nothing more will be read or sent there.' : r.error)); });
  d.showModal();
  d.querySelector('.line button').focus(); // not the first link in the text
}

function erase() {
  const d = el(`<dialog aria-label="Delete my data"><h2>Delete my data</h2>
    <p>This deletes your account and everything kept here: your settings, your information box, the access to your channels, and every message, draft and reply. You can't undo it.</p>
    <form method="post" action="/api/account/delete"><label>Type delete to confirm<input name="confirm" required pattern="\\s*[Dd][Ee][Ll][Ee][Tt][Ee]\\s*" title="Type the word delete" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    <div class="line"><button class="btn danger" type="submit">Delete my data</button><button class="btn" type="button">Cancel</button></div></form></dialog>`);
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.querySelector('[type=button]').addEventListener('click', () => d.close());
  d.showModal();
}

function shortcuts() {
  const d = el(`<dialog aria-label="Keyboard shortcuts"><h2>Keyboard shortcuts</h2><dl><dt>J, K</dt><dd>Next and previous</dd><dt>Enter</dt><dd>Approve and send</dd><dt>E</dt><dd>Edit the reply</dd><dt>R</dt><dd>Rewrite</dd><dt>S</dt><dd>Skip</dd><dt>${/Mac/.test(navigator.platform) ? 'Cmd' : 'Ctrl'} Z</dt><dd>Undo a reply that has not gone out yet, or your last skip</dd><dt>${/Mac/.test(navigator.platform) ? 'Cmd' : 'Ctrl'} Enter</dt><dd>Send while editing</dd><dt>/</dt><dd>Search</dd><dt>?</dt><dd>Show this list</dd></dl><div class="line"><button class="btn" type="button">Close</button></div></dialog>`);
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.querySelector('button').addEventListener('click', () => d.close());
  d.showModal();
}

// ---------------------------------------------------------------- sent and skipped
let sentShown = 60;
let sentRows = [];
let sentKey = '';
function paintSent() {
  if (view !== 'sent') return;
  const root = $('view-sent');
  const when = (i) => i.sentAt || i.holdUntil || i.at;
  const all = [...engine.items.values()].filter((i) => ['sending', 'sent', 'skipped'].includes(i.status)).sort((a, b) => when(b) - when(a));
  const key = all.map((i) => i.id + (i.status === 'skipped')).join() + sentShown;
  if (key === sentKey) { sentRows.forEach((r) => r.update(engine.items.get(r.item.id))); return; }
  sentKey = key;
  const open = sentRows.filter((r) => r.open).map((r) => r.item.id);
  sentRows = [];
  const skipped = all.filter((i) => i.status === 'skipped');
  const sent = all.filter((i) => i.status !== 'skipped');
  root.replaceChildren(el(`<div class="view-head"><span class="title-i">${ICON.sent}</span><h1 class="title">Sent</h1></div>`), el(`<p class="view-sub">${sent.length ? 'Everything that has gone out in your name. Open one to see what it answered.' : 'Nothing has been sent yet. Replies appear here once they go out.'}</p>`));
  const ctx = Object.assign({}, queue.ctx, {
    toggle(id) { const r = sentRows.find((x) => x.item.id === id); r.setOpen(!r.open); },
    act: async (id, name, p) => { const r = await engine.act(id, name, p); if (name === 'restore' && r.ok) toast('Back in your queue.'); else if (r && r.error) toast(r.error); return r; },
    resized() {},
  });
  const add = (items) => {
    const list = el('<div class="list" role="list"></div>');
    items.slice(0, sentShown).forEach((i) => { const r = createItem(i, ctx); if (open.includes(i.id)) r.setOpen(true, { still: true }); sentRows.push(r); list.append(r.node); });
    root.append(list);
    if (items.length > sentShown) { const b = el('<button class="btn" type="button">Show more</button>'); b.addEventListener('click', () => { sentShown += 60; paintSent(); }); root.append(b); }
  };
  if (sent.length) add(sent);
  if (skipped.length) { root.append(el('<h2 class="group">Skipped, nothing was sent</h2>')); add(skipped); }
}

// ---------------------------------------------------------------- search and commands
function mountSearch(root) {
  root.append(el(`<div class="search"><div class="search-box"><div class="line"><button class="icon" type="button" aria-label="Search and commands" aria-expanded="false">${ICON.search}</button><input type="text" role="combobox" aria-label="Search messages or type a command" aria-expanded="false" aria-controls="found" placeholder="Search, or type a command" autocomplete="off" tabindex="-1"></div><div class="found" id="found" role="listbox"></div></div></div>`));
  const box = root.querySelector('.search');
  const input = box.querySelector('input');
  const found = box.querySelector('.found');
  const button = box.querySelector('button');
  let hits = [];
  let at = 0;
  const commands = () => [
    [engine.state.settings.automation ? 'Pause everything' : 'Turn ReplyLive on', () => engine.set({ automation: !engine.state.settings.automation })],
    ['Go to Sent', () => go('sent')], ['Go to Information box', () => go('info')], ['Go to Queue', () => go('queue')],
    ['Select messages', () => { go('queue'); queue.setPicking(true); }], ['Keyboard shortcuts', shortcuts],
  ];
  const paint = () => {
    const q = input.value.trim().toLowerCase();
    const cmd = commands().filter(([t]) => !q || t.toLowerCase().includes(q)).map(([t, run]) => ({ t, run, note: 'Command' }));
    const msg = q ? [...engine.items.values()].filter((i) => (i.name + ' ' + i.text + ' ' + (i.sentText || '')).toLowerCase().includes(q)).slice(0, 12).map((i) => ({ t: i.name + ': ' + i.text, note: R.LABEL[i.status], channel: i.channel, run: () => show(i) })) : [];
    hits = msg.concat(cmd);
    at = Math.min(at, Math.max(0, hits.length - 1));
    found.innerHTML = hits.map((h, i) => `<button type="button" role="option" id="hit${i}" aria-selected="${i === at}" class="${i === at ? 'on' : ''}" tabindex="-1">${h.channel ? mark(h.channel) : '<i></i>'}<span dir="auto">${esc(h.t)}</span><small>${h.note}</small></button>`).join('') || '<p>No message or command matches that.</p>';
    input.setAttribute('aria-activedescendant', hits.length ? 'hit' + at : '');
  };
  const open = (on) => {
    box.classList.toggle('open', on);
    [button, input].forEach((n) => n.setAttribute('aria-expanded', String(on)));
    if (on) { input.value = ''; at = 0; paint(); input.focus(); } else input.blur();
  };
  button.addEventListener('click', () => open(!box.classList.contains('open')));
  input.addEventListener('input', () => { at = 0; paint(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { open(false); button.focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % (hits.length || 1); paint(); const on = found.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' }); }
    if (e.key === 'Enter' && hits[at]) { e.preventDefault(); open(false); hits[at].run(); }
  });
  found.addEventListener('pointerdown', (e) => e.preventDefault());
  found.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { open(false); hits[+b.id.slice(3)].run(); } });
  box.addEventListener('focusout', (e) => { if (!box.contains(e.relatedTarget)) box.classList.contains('open') && open(false); });
  return { open: () => { if (view !== 'queue') go('queue'); open(true); } };
}
function show(item) {
  if (!R.inQueue(item)) { go('sent'); const r = sentRows.find((x) => x.item.id === item.id); if (r) { r.setOpen(true); r.node.scrollIntoView({ block: 'center' }); } return; }
  go('queue');
  if (queue.waiting.has(item.id)) queue.admit();
  queue.setFilter('all');
  queue.openId = item.id;
  queue.layout();
  queue.reveal();
  queue.focusOpen();
}

// ---------------------------------------------------------------- keyboard
function keys(e, search) {
  queue.flush();
  const mod = e.metaKey || e.ctrlKey;
  const t = e.target;
  const row = queue.rows.get(queue.openId);
  const typing = t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'checkbox';
  if (document.querySelector('dialog[open]')) return;
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); return search.open(); }
  if (e.key === 'Escape' && $('panel').classList.contains('up')) return sheet(false);
  if (typing) {
    if (mod && e.key === 'Enter' && row && row.node.contains(t) && !e.repeat) { e.preventDefault(); row.approve(); }
    else if (e.key === 'Escape') { if (row && row.node.contains(t)) queue.focusOpen(); else t.blur(); }
    return;
  }
  if (view !== 'queue' || $('panel').classList.contains('up')) { if (e.key === '?') { e.preventDefault(); shortcuts(); } return; }
  if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); return queue.undo(); }
  if (mod || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'j' || k === 'k') { e.preventDefault(); return queue.move(k === 'j' ? 1 : -1); }
  if (k === '?') { e.preventDefault(); return shortcuts(); }
  if (k === '/') { e.preventDefault(); return search.open(); }
  if (e.repeat || !row) return; // holding a key down must never send a second reply
  if (k === 'enter' && !t.closest('button, a, input, label')) { e.preventDefault(); if (!row.approve()) row.edit(); }
  if (k === 'e') { e.preventDefault(); row.edit(); }
  if (k === 'r') { e.preventDefault(); row.rewrite(); }
  if (k === 's') queue.act(queue.openId, 'skip');
}

// ---------------------------------------------------------------- start
(async () => {
  tabs($('tabs'), ['queue', 'sent', 'templates', 'info']);
  tabs($('bottom'), ['queue', 'sent', 'templates', 'info', 'controls']);
  $('bottom').append(el('<button class="thumb-pause" type="button"></button>'));
  $('filters').innerHTML = ['all'].concat(R.CHANNELS).map((c) => `<button type="button" data-channel="${c}">${c === 'all' ? 'All' : mark(c) + '<span class="f-name">' + R.CHANNEL_NAME[c] + '</span>'}<b></b></button>`).join('') + '<span class="bar" aria-hidden="true"></span>';
  engine = await boot();
  window.replylive = engine;
  const first = engine.state.loaded && !engine.state.onboarded;

  queue = new Queue({ root: $('queue'), scroller: $('mid'), engine, onChange: () => { if (queue) { paintHead(); paintSent(); if (controls) controls.recount(); } }, onToast: toast, say });
  window.replyliveQueue = queue;

  controls = mountControls($('controls'), engine, { onToast: toast, needing: () => needing().length });
  document.querySelector('.controls-rest').append(document.querySelector('.panel-accounts'));
  info = mountInfo($('view-info'), engine, { icon: ICON.info, toast });
  templates = mountTemplates($('view-templates'), engine, { icon: ICON.templates, toast });
  const tools = $('tools');
  const search = mountSearch(tools);
  tools.append(el('<button class="btn select" type="button">Select</button>'), el('<span class="picking" hidden><button class="btn skip-all" type="button">Skip</button><button class="btn" type="button">Done</button></span>'));
  tools.querySelector('.select').addEventListener('click', () => queue.setPicking(true));
  tools.querySelector('.skip-all').addEventListener('click', () => queue.skipPicked());
  tools.querySelector('.picking .btn:last-child').addEventListener('click', () => queue.setPicking(false));

  $('filters').addEventListener('click', (e) => { const b = e.target.closest('[data-channel]'); if (b) queue.setFilter(b.dataset.channel); });
  $('newPill').addEventListener('click', () => { queue.admit(); queue.focusOpen(); });
  $('saysBar').addEventListener('click', () => sheet(true));
  $('panelClose').addEventListener('click', () => sheet(false));
  $('veil').addEventListener('click', () => sheet(false));
  small.addEventListener('change', () => sheet(false));
  document.querySelector('.thumb-pause').addEventListener('click', async () => { await engine.set({ automation: !engine.state.settings.automation }); say(R.sentence(engine.state.settings)); });
  document.addEventListener('click', (e) => { const b = e.target.closest('.account, .notice [data-channel]'); if (b) account(b.dataset.channel); if (e.target.closest('.erase')) erase(); });
  $('empty').addEventListener('click', (e) => {
    const d = e.target.dataset.do;
    if (d === 'reload') location.reload();
    if (d === 'all') queue.setFilter('all');
    if (d === 'connect') account(R.CHANNELS.find((c) => engine.state.channels[c].available !== false) || 'instagram');
  });
  document.addEventListener('keydown', (e) => keys(e, search));
  addEventListener('online', () => paintNotices());
  addEventListener('offline', () => paintNotices());
  addEventListener('resize', slide);
  document.fonts.ready.then(slide);
  engine.on((type) => {
    if (type === 'settings') paintSettings();
    if (type === 'channels') { paintAccounts(); paintHead(); }
    if (type === 'live') paintLive();
    if (type === 'notice') paintNotices();
    if (type === 'reset') { paintSettings(); paintAccounts(); paintLive(); info.paint(); }
  });
  setInterval(paintLive, 1000);
  paintSettings(); paintAccounts(); paintLive(); paintHead();
  if (first) mountFirstRun({ app: $('app'), view: $('view-queue'), engine, queue, toast, done: () => { paintAccounts(); paintHead(); info.paint(); } });
  // What a connect page has to say when it comes back here.
  if (query.get('msg')) {
    if (query.get('kind') === 'bad') { engine.state.notice = query.get('msg'); paintNotices(); } else toast(query.get('msg'));
    history.replaceState(null, '', location.pathname + location.hash);
  }
  const start = location.hash.slice(1);
  go(VIEWS[start] ? start : 'queue');
})();
