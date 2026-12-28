// The landing page runs the dashboard's own item, queue, controls and rules on made up messages.
import { createItem, el, mark, calm } from './item.js';
import { Queue } from './queue.js';
import { mountControls } from './controls.js';
import { mountPaper, lightLine } from './info.js';
import { SampleEngine, sampleItems, sampleInfo, LEAD as ID } from './sample.js';
import { NICHES, nicheIn } from './niches.js';

const R = window.Rules;
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => { const t = clamp(v); return t * t * (3 - 2 * t); };
const part = (p, a, b) => smooth((p - a) / (b - a));
const mix = (a, b, t) => a + (b - a) * t;

let toastTimer;
function toast(text, undo) {
  const t = $('toast');
  t.hidden = false;
  t.replaceChildren(el('<span></span>'));
  t.firstChild.textContent = text;
  if (undo) {
    const b = el('<button class="text" type="button">Undo</button>');
    b.addEventListener('click', () => { t.hidden = true; undo(); });
    t.append(b);
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
}
const say = (text) => { $('say').textContent = text; };

const now = Date.now();
const still = calm(); // the still version puts a card in every slot instead of moving one
const lane = matchMedia('(min-width: 901px)');
const slot = (name) => document.querySelector(`[data-slot=${name}]`);

/* One creator at a time. Their first message is the one this page follows, and by the app's own rules it leads every list below. */
let niche = nicheIn(location.search);
const seed = (id, list) => sampleItems(id, now)
  .filter((i) => i.id === ID || NICHES[id][list].includes(i.id))
  .map((i) => (i.kind === 'live' ? Object.assign(i, { lastAt: now + 86400000 }) : i)); // or a live question goes stale while someone reads
const fills = []; // everything that has to be filled in again when another creator is chosen
const filled = (f) => { fills.push(f); f(); };

const engine = new SampleEngine(niche, seed(niche, 'charge'), { live: true });
const one = () => engine.items.get(ID);

/* Cards that are only looked at. */
const spare = new SampleEngine(niche);
const drafted = (id, list) => { spare.use(id, seed(id, list)); return [...spare.items.values()]; };
const idle = { edits: new Map(), facts: new Map(), now: Date.now, act() {}, toggle() {}, pick() {}, resized() {}, sections: () => [], saveFact() {} };

const lit = (src) => lightLine($('paper4'), src || (stage === 3 && one().sources[0]) || null);
const only = (root, from, options) => {
  const q = new Queue(Object.assign({ root, engine: from, say, onToast: toast, arrivalsWait: false, over: Infinity, ctx: { lit } }, options));
  q.matches = (id) => id === ID;
  q.reset();
  return q;
};

/* The traveller: the hero's card, moved between empty slots. Where it is depends on the scroll position and nothing else. */
let stage = 0;
let telling = false;
const STAGES = [{ open: true }, { open: false }, { open: true }, { open: true }, { open: true }, { open: true, sent: true }];
const FLIPS = [0.45, 0.72, 0.5, 0.5, 0.05]; // how far along each leg the card takes its next state
const trip = $('trip');
const queue = only($('one'), engine, { say: (text) => { if (!telling) say(text); } });

const back = () => { const i = one(); Object.assign(i, { status: i.topic ? 'blocked' : i.draft || i.sentText ? 'ready' : 'fact', draft: i.sentText || i.draft, sentText: null, holdUntil: null, was: null }); engine.emit('item', ID); };
let kept = null;
function tell(next) {
  stage = next;
  const want = STAGES[stage];
  const i = one();
  telling = true;
  if (want.sent && !kept) {
    engine.flow.stop(ID);
    kept = Object.assign({}, i);
    Object.assign(i, { status: 'sent', sentText: i.sentText || i.draft || NICHES[niche].reply, sentAt: Date.now(), holdUntil: null });
    engine.emit('item', ID);
    queue.flush();
  } else if (!want.sent && kept) {
    Object.assign(i, kept);
    kept = null;
    engine.emit('item', ID);
  }
  if (!want.sent && !R.inQueue(i) || i.status === 'sending') back(); // pressed in one place, it is whole again in the next
  queue.settle();
  queue.focusNext = false;
  queue.openId = want.open ? ID : null;
  queue.layout();
  telling = false;
  lit(null);
}

/* What the note under the card says. */
(function note() {
  const p = $('oneNote');
  const first = p.textContent;
  engine.on((type, id) => {
    if (type !== 'niche' && (type !== 'item' || id !== ID || stage === 5)) return;
    const s = one().status;
    p.classList.toggle('on', s === 'sending' || s === 'sent' || s === 'skipped');
    if (s === 'sending') p.textContent = 'It waits five seconds before it goes, so you can still take it back.';
    else if (s === 'sent' || s === 'skipped') {
      p.textContent = s === 'sent' ? 'Finished work gets smaller. ' : 'Skipped. Nothing was sent. ';
      const again = el('<button class="text" type="button">Bring it back</button>');
      again.addEventListener('click', back);
      p.append(again);
    } else p.textContent = first;
  });
})();

$('makes').lastElementChild.innerHTML = Object.entries(NICHES).map(([id, n]) => `<label><input type="radio" name="for" value="${id}" autocomplete="off"><span>${n.tab}</span></label>`).join('');

/* The words around the card, and the way to the same creator's dashboard. */
filled(() => {
  document.querySelectorAll('[data-lang]').forEach((w) => { w.textContent = NICHES[niche].language; });
  document.querySelectorAll('a[href^="/demo"]').forEach((a) => { a.href = '/demo?for=' + niche; });
  $('makes').querySelector(`[value=${niche}]`).checked = true;
});

/* Three lines into one list. The order never changes on the way down, so no card can cross another. */
const flow = (function () {
  const root = $('flow');
  const lines = el('<svg class="lines" aria-hidden="true"></svg>');
  root.prepend(lines);
  const marks = R.CHANNELS.map((c) => { const m = el(mark(c)); root.append(m); return m; });
  let cards = [];
  filled(() => {
    cards.forEach((c) => c.node.remove());
    const items = drafted(niche, 'merge').filter((i) => i.id !== ID).sort(R.byUrgency(now));
    cards = items.map((i, n) => {
      const node = createItem(i, idle).node;
      root.append(node);
      return { node, channel: R.CHANNELS.indexOf(i.channel), twin: items.slice(0, n).some((x) => x.channel === i.channel) };
    });
  });
  const LIST = 170;
  let W; let xs; let paths; let shown; let small;
  function size() {
    W = root.clientWidth;
    small = Math.min(340, W * 0.8);
    xs = [0.2, 0.5, 0.8].map((x) => x * W);
    marks.forEach((m, i) => { m.style.left = xs[i] + 'px'; });
    cards.forEach((c) => { c.node.hidden = !lane.matches && c.twin; });
    shown = cards.filter((c) => !c.node.hidden);
    root.style.height = LIST + (shown.length + 1) * 68 + 'px';
    slot('list').style.top = LIST + 'px';
    lines.innerHTML = xs.map((x) => `<path d="M${x} 36V${LIST}"/><path class="ran" d="M${x} 36V${LIST}" pathLength="1" stroke-dasharray="1 1"/>`).join('');
    paths = [...lines.querySelectorAll('.ran')];
  }
  function draw() {
    const top = root.getBoundingClientRect().top / innerHeight;
    const p = still ? 1 : clamp((0.92 - top) / 0.5);
    const n = shown.length;
    paths.forEach((l) => { l.style.strokeDashoffset = 1 - part(p, 0, 0.6); });
    shown.forEach((c, k) => {
      const t = part(p, 0.1 + (n - 1 - k) * 0.06, 0.6 + (n - 1 - k) * 0.06); // the lowest goes first
      const width = mix(small, W, t);
      const x = mix(clamp((xs[c.channel] - small / 2) / (W - small)) * (W - small), 0, t);
      const s = c.node.style;
      s.width = width + 'px';
      s.transform = `translate(${x}px, ${mix(60 + k * 84, LIST + (k + 1) * 68, t)}px)`;
      s.borderRadius = t < 1 ? mix(16, 0, t) + 'px' : k === n - 1 ? '0 0 16px 16px' : '0';
      s.boxShadow = `0 10px 26px -12px rgb(23 25 28 / ${0.34 * (1 - t)})`;
    });
  }
  return { size, draw };
})();

/* The real controls, over the same message and the ones behind it. */
(function charge() {
  const rest = new Queue({ root: $('queue3'), engine, say, onToast: toast, arrivalsWait: false, openFirst: false, over: Infinity });
  rest.matches = (id) => id !== ID;
  rest.layout();
  mountControls($('panel3'), engine, { onToast: toast });
  let n;
  filled(() => { n = 0; });
  $('arrive').addEventListener('click', () => {
    const next = NICHES[niche].arrivals;
    const raw = next[n++ % next.length];
    engine.arrive(Object.assign({}, raw));
    say('A message arrived from ' + raw.name + '.');
  });
})();

/* The information box. The draft on the card depends on it. */
(function knows() {
  let timer;
  filled(() => {
    clearTimeout(timer);
    const box = sampleInfo(niche);
    const read = mountPaper($('paper4'), box.filter((s) => s.text).slice(0, 3), () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const page = read();
        await engine.saveInfo(box.map((s) => page.find((x) => x.title === s.title) || s));
        if (!R.needsYou(one()) || one().status === 'blocked') return;
        queue.ctx.edits.delete(ID);
        engine.act(ID, 'draft', {});
      }, 500);
    });
  });
})();

/* The dashboard. The card is there first, then the queue, the sidebar and the controls arrive around it, and it lands. */
const FAR = 2200;
const build = (function () {
  const section = $('build');
  const board = $('board');
  const stageBox = section.querySelector('.build-stage');
  const room = section.querySelector('.build-fit');
  const [base, side, list, controls] = [...board.children];
  const place = slot('board');
  const own = new SampleEngine(niche);
  const rows = new Queue({ root: $('queue5'), engine: own, openFirst: false, over: Infinity });
  rows.matches = (id) => id !== ID;
  rows.layout();
  mountControls($('panel5'), own);
  filled(() => {
    own.use(niche, seed(niche, 'board'));
    $('head5').textContent = R.queueSentence([...own.items.values()], own.state.settings, now);
  });
  $('accounts5').innerHTML = R.CHANNELS.map((c) => `<div class="account">${mark(c)}<span>${R.CHANNEL_NAME[c]}</span><small>Connected</small></div>`).join('');
  let fit = 1; let top = 0; let run = 1; let bw = 0; let sx = 0; let sy = 0; let k = 1;
  function size() {
    k = place.offsetWidth / trip.offsetWidth;
    document.documentElement.style.setProperty('--k', k);
    if (!lane.matches) board.style.height = place.offsetTop + place.offsetHeight + 14 + 68 + controls.offsetHeight + 'px';
    else board.style.height = '';
    bw = board.offsetWidth;
    fit = Math.min(1, (document.documentElement.clientWidth - 32) / bw, still ? 1 : room.clientHeight / board.offsetHeight);
    if (still) room.style.height = board.offsetHeight * fit + 'px';
    top = section.getBoundingClientRect().top + scrollY;
    run = section.offsetHeight - stageBox.offsetHeight;
    sx = list.offsetLeft + place.offsetLeft;
    sy = list.offsetTop + place.offsetTop;
  }
  const progress = () => (still ? 1 : clamp((scrollY - top) / run));
  const turned = (flat, tilt) => new DOMMatrix(`translateY(${mix(90, 0, flat)}px) scale(${fit * mix(0.8, 1, flat)}) rotateX(${mix(50, 0, flat) * tilt}deg) rotateZ(${mix(lane.matches ? -16 : -4, 0, flat) * tilt}deg)`);
  const flatness = (p) => part(p, 0.34, 0.8);
  function draw() {
    const r = section.getBoundingClientRect();
    if (!still && (r.bottom < -200 || r.top > innerHeight + 200)) return;
    const p = progress();
    board.style.transform = turned(flatness(p), 1).toString();
    const come = (node, a, b, from) => { const t = part(p, a, b); node.style.opacity = still ? 1 : clamp((p - a) / 0.09); node.style.transform = p < 1 ? `translate3d(${from.map((v, n) => mix(v, n === 2 && node !== base ? 1 : 0, t) + 'px').join()})` : ''; }; // 1 px up, so a layer never sinks into the slab
    come(base, 0.02, 0.3, [0, 0, -240]);
    come(list, 0.02, 0.3, [0, 0, -239]);
    come(side, 0.2, 0.48, [-220, 0, 120]);
    come(controls, 0.34, 0.62, lane.matches ? [240, 0, 160] : [0, 160, 60]);
  }
  // Where the board's slot is on the screen, as a matrix for the travelling card. `tilt` lets the card turn into the pose.
  function pose(p, tilt) {
    const r = room.getBoundingClientRect();
    const ox = r.left + r.width / 2;
    const oy = r.top + r.height / 2;
    const see = new DOMMatrix();
    see.m34 = -1 / FAR;
    return new DOMMatrix().translate(ox, oy).multiply(see).translate(-ox, -oy).translate(ox, r.top)
      .multiply(turned(flatness(p), tilt)).translate(-bw / 2 + sx, sy, mix(130, 0, part(p, 0.62, 0.86)) * (p < 1 ? 1 : 0)).scale(k);
  }
  return { own, size, draw, pose, progress, start: () => top, end: () => top + run };
})();

/* The route. */
const NAMES = ['hero', 'list', 'charge', 'knows', 'board', 'close'];
const slots = NAMES.map(slot);
const noteBox = $('oneNote');
let stops = [];
let legs = [];
let H = 0;
const moved = () => legs.length > 0 && scrollY > legs[0].a;

function fitSlots() {
  if (still) return;
  const h = parseFloat($('one').style.height) || 0;
  if (stage === 5) slots[5].style.height = h + 'px';
  else if (queue.openId === ID && R.inQueue(one()) && h && h !== H) { H = h; document.documentElement.style.setProperty('--h', h + 'px'); }
}

// A phone has no clear lane. After the first trip the card scrolls away with its section and slides in from the side, so it never crosses a heading.
const sideways = (i) => !lane.matches && i > 0;
const first = document.querySelector('.merge .words'); // the one heading it does cross on a phone waits until it has passed
function route() {
  const vh = innerHeight;
  const most = document.documentElement.scrollHeight - vh;
  stops = slots.map((s) => { const r = s.getBoundingClientRect(); return { x: r.left, y: r.top + scrollY, k: 1 }; });
  legs = stops.slice(0, 5).map((s, i) => {
    const next = stops[i + 1];
    if (sideways(i)) {
      const a = Math.max(s.y + (i === 1 ? 68 : H) + 24, i === 4 ? build.end() + vh : 0, (i === 3 ? build.start() - 0.1 * vh : next.y - 0.56 * vh) - 200);
      return { a, b: Math.max(a + 60, Math.min(a + 200, most)) };
    }
    const b = Math.min(i === 3 ? build.start() - 0.02 * vh : next.y - 0.36 * vh, most);
    const a = Math.max(8, i === 4 ? build.end() : i === 0 ? s.y - 0.06 * vh : s.y - 0.02 * vh);
    return { a, b: Math.max(b, a + 60) };
  });
}

const middle = (m, h) => { const q = m.transformPoint(new DOMPoint(trip.offsetWidth / 2, h / 2)); return [q.x / q.w, q.y / q.w]; };
function travel() {
  const s = scrollY;
  let i = legs.findIndex((l) => s < l.b);
  const end = i < 0;
  if (end) i = 5;
  const leg = legs[i];
  const t = end ? 0 : part(s, leg.a, leg.b);
  const pinned = s >= build.start() && s <= build.end();
  const h = $('one').offsetHeight;
  const flat = (n) => new DOMMatrix().translate(stops[n].x, stops[n].y - s);
  const from = i === 4 ? build.pose(build.progress(), 1) : flat(i);
  let m = from;
  if (t > 0) {
    // Ends at the next slot, turning on the way when that slot is on the tilted board.
    const goal = i === 3 ? build.pose(0, 1) : flat(i + 1);
    const pose = i === 3 ? build.pose(0, t) : new DOMMatrix().scale(mix(from.a, goal.a, t));
    const [bx, by] = middle(goal, h);
    const [ax, ay] = sideways(i) ? [bx + document.documentElement.clientWidth, by] : middle(from, h);
    const size = i === 3 ? mix(1 / build.pose(0, 0).a * build.pose(0, 0).m44, 1, t) : 1;
    pose.translateSelf(trip.offsetWidth / 2, h / 2).scaleSelf(size).translateSelf(-trip.offsetWidth / 2, -h / 2);
    const [cx, cy] = middle(pose, h);
    const across = sideways(i) ? t : i === 3 ? part(t, 0.5, 1) : i === 4 ? part(t, 0, 0.4) : t; // sideways only where the page is clear
    m = new DOMMatrix().translate(mix(ax, bx, across) - cx, mix(ay, by, t) - cy).multiply(pose);
  }
  trip.style.position = pinned ? 'fixed' : 'absolute';
  trip.style.transform = (pinned ? m : new DOMMatrix().translate(0, -$('main').getBoundingClientRect().top).multiply(m)).toString();
  trip.classList.toggle('fly', (t > 0 && t < 1) || (i === 4 && !end && build.progress() < 0.86));
  noteBox.classList.toggle('home', i === 0 && t < 0.02);
  const now = end ? 5 : i + (t >= (sideways(i) ? 0.01 : FLIPS[i]) ? 1 : 0);
  if (now !== stage) tell(now);
  first.classList.toggle('wait', !lane.matches && i === 0 && m.f < first.getBoundingClientRect().bottom - 20);
}

if (still) {
  document.documentElement.classList.add('still');
  trip.style.position = 'static';
  ['charge', 'knows'].forEach((n) => only(slot(n), engine));
  only(slot('list'), engine, { openFirst: false }).toggle = () => {};
  only(slot('board'), build.own);
  const done = new SampleEngine(niche);
  const last = only(slot('close'), done);
  filled(() => {
    const { reply } = NICHES[niche];
    done.use(niche, [Object.assign(seed(niche, 'board')[0], { status: 'sent', sentText: reply, draft: reply, sentAt: now })]);
    last.trail = [ID]; last.openId = ID; last.layout();
  });
  stage = 3; // the source line stays lit beside the card that uses it
  lit(null);
}

/* Every creator's card is as tall as the tallest one, so changing creator moves nothing. */
let wide = 0;
function level() {
  if (trip.offsetWidth === wide) return;
  wide = trip.offsetWidth;
  const box = el('<div class="trip" style="--tall: 0px; visibility: hidden"><div class="queue"></div></div>');
  $('main').append(box);
  const tall = Object.keys(NICHES).map((id) => {
    const card = createItem(drafted(id, 'merge')[0], idle);
    box.firstChild.replaceChildren(card.node);
    card.setOpen(true, { still: true });
    return card.body.offsetHeight;
  });
  box.remove();
  document.documentElement.style.setProperty('--tall', Math.max(...tall) + 'px');
}

let frame = 0;
const paint = () => { flow.draw(); build.draw(); if (!still) travel(); };
const draw = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; paint(); }); };
const size = () => { level(); fitSlots(); flow.size(); build.size(); if (!still) route(); draw(); };
addEventListener('scroll', draw, { passive: true });
addEventListener('resize', size);
queue.onChange = fitSlots;
size();
document.fonts.addEventListener('loadingdone', () => { wide = 0; size(); });
// One frame later: size() changes the height that is being watched.
let late = 0;
new ResizeObserver(() => { cancelAnimationFrame(late); late = requestAnimationFrame(() => { size(); paint(); }); }).observe($('main'));

/* What do you make? One answer changes the headline, the card, the queue, the controls, the information box and the dashboard. */
let asked = 0;
let fade = null;
function show(id) {
  niche = id;
  kept = null;
  $('toast').hidden = true;
  engine.use(niche, seed(niche, 'charge'), { live: true });
  fills.forEach((f) => f());
  if (!still) tell(stage);
  lit(null);
  queue.settle();
  size();
  paint();
}
async function change(id, patience) {
  const mine = ++asked;
  const { question, reply } = NICHES[id];
  await Promise.race([document.fonts.load('400 18px Anek', question + reply).catch(() => {}), wait(patience)]);
  if (mine !== asked) return;
  if (still || !document.startViewTransition) return show(id);
  fade = document.startViewTransition(() => show(id));
  fade.ready.catch(() => {}); // it was skipped, which is fine
}
$('makes').addEventListener('change', (e) => {
  const id = e.target.value;
  const url = new URL(location);
  url.searchParams.set('for', id);
  history.replaceState(history.state, '', url);
  change(id, 600);
  say(`Showing ${NICHES[id].tab}. They ask in ${NICHES[id].language}.`);
});

/* Left alone, the page shows each creator once and comes back to the first. Any input ends that for good. */
(async function play() {
  if (still || new URLSearchParams(location.search).has('for')) return;
  let on = true;
  const stop = () => {
    if (!on) return;
    on = false;
    asked++;
    if (fade) fade.skipTransition();
  };
  ['pointerdown', 'touchstart', 'wheel', 'scroll', 'keydown'].forEach((e) => addEventListener(e, stop, { passive: true, capture: true }));
  for (const id of [...Object.keys(NICHES).slice(1), niche]) {
    do await wait(3600); while (document.hidden);
    if (!on || moved()) return;
    await change(id, 20000);
  }
  on = false;
})();
