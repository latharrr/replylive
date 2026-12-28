// The landing page runs the dashboard's own item, queue, controls and rules on made up messages.
import { createItem, el, mark, calm } from './item.js';
import { Queue } from './queue.js';
import { mountControls } from './controls.js';
import { mountPaper, lightLine } from './info.js';
import { SampleEngine, sampleItems, sampleInfo, sampleDraft, LEAD as ID } from './sample.js';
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
const still = calm();
document.documentElement.classList.toggle('still', still);
const wide = matchMedia('(min-width: 901px)');

/* One creator at a time. Their first message is the one this page follows, and by the app's own rules it leads every list below. */
let niche = nicheIn(location.search);
const seed = (rest = []) => sampleItems(niche, now)
  .filter((i) => i.id === ID || rest.includes(i.id))
  .map((i) => (i.kind === 'live' ? Object.assign(i, { lastAt: now + 86400000 }) : i)); // or a live question goes stale while someone reads
const fills = []; // everything that has to be filled in again when another creator is chosen
const filled = (f) => { fills.push(f); f(); };

/* A card that works, with an engine of its own. */
function card(root) {
  const engine = new SampleEngine(niche);
  const queue = new Queue({ root, engine, say, onToast: toast, over: Infinity });
  const one = () => engine.items.get(ID);
  filled(() => engine.use(niche, seed(), { live: true }));
  const back = () => { const i = one(); Object.assign(i, { status: i.topic ? 'blocked' : i.draft || i.sentText ? 'ready' : 'fact', draft: i.sentText || i.draft, sentText: null, holdUntil: null, was: null }); engine.emit('item', ID); };
  return { engine, queue, one, back };
}
/* Cards that are only looked at. */
const idle = { edits: new Map(), facts: new Map(), now: Date.now, act() {}, toggle() {}, pick() {}, resized() {}, sections: () => [], saveFact() {} };

$('makes').lastElementChild.innerHTML = Object.entries(NICHES).map(([id, n]) => `<label><input type="radio" name="for" value="${id}" autocomplete="off"><span>${n.tab}</span></label>`).join('');

/* The words around the card, and the way to the same creator's dashboard. */
filled(() => {
  document.querySelectorAll('[data-lang]').forEach((w) => { w.textContent = NICHES[niche].language; });
  document.querySelectorAll('a[href^="/demo"]').forEach((a) => { a.href = '/demo?for=' + niche; });
  $('makes').querySelector(`[value=${niche}]`).checked = true;
});

/* The hero's card, and what the note under it says. */
const hero = card($('one'));
(function note() {
  const p = $('oneNote');
  const first = p.textContent;
  hero.engine.on((type, id) => {
    if (type !== 'niche' && (type !== 'item' || id !== ID)) return;
    const s = hero.one().status;
    if (s === 'sending') p.textContent = 'It waits five seconds before it goes, so you can still take it back.';
    else if (s === 'sent' || s === 'skipped') {
      p.textContent = s === 'sent' ? 'Finished work gets smaller. ' : 'Skipped. Nothing was sent. ';
      const again = el('<button class="text" type="button">Bring it back</button>');
      again.addEventListener('click', hero.back);
      p.append(again);
    } else p.textContent = first;
  });
})();

/* The same message at the head of everyone else's. */
const spare = new SampleEngine(niche);
$('marks').innerHTML = R.CHANNELS.map(mark).join('');
filled(() => {
  spare.use(niche, seed(NICHES[niche].rows));
  $('rows').replaceChildren(...[...spare.items.values()].sort(R.byUrgency(now)).map((i) => createItem(i, idle).node));
});

/* The real controls, over a card of their own. */
const charge = card($('card3'));
mountControls($('panel3'), charge.engine, { onToast: toast });

/* The information box, and the reply it allows. */
(function knows() {
  let timer;
  filled(() => {
    clearTimeout(timer);
    const box = sampleInfo(niche);
    const [item] = seed();
    const write = () => {
      const page = read();
      const out = sampleDraft(item, { facts: hero.engine.facts, info: R.serializeInfo(box.map((s) => page.find((x) => x.title === s.title) || s)) });
      $('said').textContent = out.grounded ? out.reply : out.question;
      lightLine($('paper4'), out.grounded ? out.sources[0] : null);
    };
    const read = mountPaper($('paper4'), box.filter((s) => s.text).slice(0, 3), () => { clearTimeout(timer); timer = setTimeout(write, 500); });
    write();
  });
})();

/* The dashboard. Its parts lie apart and faint, then come together as one flat page. */
const build = (function () {
  const section = $('build');
  const board = $('board');
  const room = section.querySelector('.build-fit');
  const [base, side, list, controls] = [...board.children];
  const own = new SampleEngine(niche);
  const queue = new Queue({ root: $('queue5'), engine: own, over: Infinity });
  mountControls($('panel5'), own);
  $('accounts5').innerHTML = R.CHANNELS.map((c) => `<div class="account">${mark(c)}<span>${R.CHANNEL_NAME[c]}</span><small>Connected</small></div>`).join('');
  filled(() => {
    own.use(niche, seed(NICHES[niche].rows));
    $('head5').textContent = R.queueSentence([...own.items.values()], own.state.settings, now);
  });
  const flat = () => still || !wide.matches;
  let fit = 1;
  function size() {
    board.style.height = wide.matches ? '' : queue.root.offsetTop + queue.heights.get(ID) + 14 + 68 + controls.offsetHeight + 'px';
    const across = (document.documentElement.clientWidth - 32) / board.offsetWidth;
    fit = Math.min(1, across, flat() ? 1 : room.clientHeight / board.offsetHeight);
    room.style.height = flat() ? board.offsetHeight * fit + 'px' : '';
    draw();
  }
  function draw() {
    const r = section.getBoundingClientRect();
    const early = innerHeight * 0.55; // it starts while the section is still coming in
    const p = flat() ? 1 : clamp((early - r.top) / (early + r.height - innerHeight));
    const t = part(p, 0.2, 0.85);
    board.style.transform = `translateY(${mix(70, 0, t)}px) scale(${fit * mix(0.82, 1, t)}) rotateX(${mix(46, 0, t)}deg) rotateZ(${mix(-14, 0, t)}deg)`;
    const come = (node, a, b, from) => {
      const k = part(p, a, b);
      node.style.opacity = mix(0.3, 1, k);
      node.style.transform = p < 1 ? `translate3d(${from.map((v, n) => mix(v, n === 2 && node !== base ? 1 : 0, k) + 'px').join()})` : ''; // 1 px up, so a layer never sinks into the slab
    };
    come(base, 0.05, 0.4, [0, 0, -120]);
    come(list, 0.05, 0.45, [0, 0, 40]);
    come(side, 0.15, 0.6, [-90, 0, 110]);
    come(controls, 0.25, 0.72, [110, 0, 150]);
  }
  return { size, draw };
})();

/* The same message at the end: answered, and only one line on a phone. */
let sent;
const rest = () => sent.setOpen(wide.matches, { still: true });
filled(() => {
  const { reply } = NICHES[niche];
  sent = createItem(Object.assign(seed()[0], { status: 'sent', sentText: reply, draft: reply, sentAt: now }), idle);
  $('card6').replaceChildren(sent.node);
  rest();
});
wide.addEventListener('change', rest);

let frame = 0;
addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; build.draw(); }); }, { passive: true });
addEventListener('resize', build.size);
document.fonts.addEventListener('loadingdone', build.size);
build.size();

/* What do you make? One answer changes the headline, the card, the queue, the controls, the information box and the dashboard. */
let asked = 0;
let fade = null;
function show(id) {
  niche = id;
  $('toast').hidden = true;
  fills.forEach((f) => f());
  build.size();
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
    if (!on || scrollY > 8) return;
    await change(id, 20000);
  }
  on = false;
})();
