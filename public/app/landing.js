// The landing page runs the dashboard's own item, queue, controls and rules on made up messages.
import { createItem, el, esc, mark, calm, matches, EASE } from './item.js';
import { Queue } from './queue.js';
import { mountControls } from './controls.js';
import { mountPaper, lightLine, span } from './info.js';
import { SampleEngine, sampleItems, sampleInfo, sampleDraft, LEAD as ID } from './sample.js';
import { NICHES, nicheIn } from './niches.js';
import { LANGS, TAG } from './languages.js';
import { fate } from './fate.js';
import { letters, inView } from './letters.js';

const R = window.Rules;
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => { const t = clamp(v); return t * t * (3 - 2 * t); };
const part = (p, a, b) => smooth((p - a) / (b - a));
const mix = (a, b, t) => a + (b - a) * t;
/* A line with one step in it and round corners: along to x, up or down it, then along again. */
const step = (x1, y1, x, y2, x2) => {
  const r = Math.min(12, Math.abs(y2 - y1) / 2);
  const out = Math.sign(x - x1) * r;
  const down = Math.sign(y2 - y1) * r;
  return `M${x1} ${y1}H${x - out}q${out} 0 ${out} ${down}V${y2 - down}q0 ${down} ${r} ${down}H${x2}`;
};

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
  const again = () => {
    const b = el('<button class="text" type="button">Bring it back</button>');
    b.addEventListener('click', () => { back(); queue.focusOpen(); });
    return b;
  };
  return { engine, queue, one, back, again };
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
    const item = hero.one();
    p.textContent = ['sending', 'sent', 'skipped'].includes(item.status) ? fate(item, hero.engine.state.settings) : first;
    if (['sent', 'skipped'].includes(item.status)) p.append(' ', hero.again());
  });
})();

/* The same message at the head of everyone else's. */
const spare = new SampleEngine(niche);
$('marks').innerHTML = R.CHANNELS.map(mark).join('');
filled(() => {
  spare.use(niche, seed(NICHES[niche].rows));
  $('rows').replaceChildren(...[...spare.items.values()].sort(R.byUrgency(now)).map((i) => createItem(i, idle).node));
});

/* The card you just tried is the first row of that list. On a wide screen it stays in view while the list comes up,
   folds to one line, and lands on top. A line runs to it from its own channel and no other. */
const travel = (function () {
  const trip = $('trip');
  const wire = $('wire').firstElementChild;
  const { engine, queue, one, back } = hero;
  let folded = false;
  let tall = 0;
  function draw() {
    const o = $('story').getBoundingClientRect();
    if (o.bottom < 0 && folded) return;
    const moves = wide.matches && !still;
    const end = $('rows').getBoundingClientRect().top;
    const room = () => end - trip.getBoundingClientRect().top;
    if (queue.openId) tall = queue.heights.get(ID);
    const fold = moves && room() < tall + (folded ? 100 : 60);
    if (fold !== folded || (fold && queue.openId)) {
      if (fold && one().status === 'skipped') { back(); $('toast').hidden = true; }
      folded = fold;
      queue.openFirst = !fold;
      queue.openId = !fold && R.inQueue(one()) ? ID : null;
      queue.layout();
    }
    if (folded && queue.root.firstElementChild.offsetHeight > room()) queue.settle(); // scrolled faster than it folds
    trip.inert = folded && one().status !== 'sending'; // Undo has to work for as long as it is offered
    trip.classList.toggle('folded', folded);
    trip.classList.toggle('flying', folded && room() > queue.root.offsetHeight + 40); // its shadow is gone by the time it lands

    const k = still ? 1 : part(innerHeight - end, 0.3 * innerHeight, 0.58 * innerHeight);
    const list = moves ? queue.root : $('rows');
    const face = list.querySelector('.avatar');
    if (!k || !face) return wire.setAttribute('d', '');
    const icon = $('marks').children[R.CHANNELS.indexOf(one().channel)].getBoundingClientRect();
    const at = list.getBoundingClientRect();
    const half = face.offsetHeight / 2;
    const [ix, iy] = [icon.left - o.left, icon.top - o.top];
    const [fx, fy] = [at.left - o.left + face.offsetLeft, at.top - o.top + face.offsetTop];
    if (wide.matches) wire.setAttribute('d', step(ix + icon.width + 10, iy + icon.height / 2, ix + icon.width + 28, fy + half, fx - 8));
    else {
      const [x1, y1, x2, y2] = [ix + icon.width / 2, iy + icon.height + 5, fx + half, fy - 5];
      const r = Math.min((y2 - y1) / 2, Math.abs(x2 - x1) / 2);
      const s = Math.sign(x2 - x1) * r;
      wire.setAttribute('d', `M${x1} ${y1}V${(y1 + y2) / 2 - r}q0 ${r} ${s} ${r}H${x2 - s}q${s} 0 ${s} ${r}V${y2}`);
    }
    wire.style.strokeDashoffset = 1 - k;
  }
  engine.on(draw);
  return draw;
})();

/* One question, answered in every language ReplyLive writes. */
filled(() => {
  const [item] = seed();
  const asked = R.detectLang(item.text);
  $('speakQ').textContent = item.text;
  $('speakQ').lang = TAG[asked];
  $('speakN').textContent = `The same answer in ${['', 'one', 'two', 'three', 'four'][LANGS.length]} languages.`;
  const info = R.serializeInfo(sampleInfo(niche));
  $('tongues').innerHTML = LANGS.map((lang) => `<div lang="${TAG[lang]}"><dt>${lang}${lang === asked ? '<span lang="en">, detected</span>' : ''}</dt><dd>${esc(sampleDraft(item, { lang, info, facts: hero.engine.facts }).reply)}</dd></div>`).join('');
});

/* What happens if: the real controls over a card of their own, and one sentence on what they mean for it. */
const charge = card($('card3'));
mountControls($('panel3'), charge.engine, { onToast: toast });
(function happens() {
  const says = $('fate');
  const first = says.textContent;
  let row; // on a phone the message is one line
  const fresh = () => { says.textContent = first; row = createItem(charge.one(), idle); $('row3').replaceChildren(row.node); };
  fresh();
  charge.engine.on((type, id) => {
    if (type === 'niche') return fresh();
    if (type !== 'settings' && (type !== 'item' || id !== ID)) return;
    const item = charge.one();
    row.update(item);
    const text = fate(item, charge.engine.state.settings);
    if (text) says.textContent = text;
    if (['sent', 'skipped'].includes(item.status)) says.append(' ', charge.again());
  });
})();

/* The information box, and the reply it allows. A thread runs from the reply's words to the line they came from. */
(function knows() {
  const section = $('knows');
  const said = $('said');
  const thread = $('thread').firstElementChild;
  let sources = [];
  let at = 0;
  let seen = still;
  let timer;

  function trace(draws) {
    const src = sources[at];
    const line = lightLine($('paper4'), src);
    const words = line.length ? matches(src.words, src).map(([a, b]) => span(said.children[at].firstChild, a, b)) : [];
    if (CSS.highlights) words.forEach((r) => CSS.highlights.get('source-line').add(r));
    if (!words.length || !seen) return thread.setAttribute('d', '');
    const o = section.getBoundingClientRect();
    const a = [...words.at(-1).getClientRects()].at(-1);
    const b = line[0].getClientRects()[0];
    // Along the foot of the words, across the gap beside the page (or down the margin of a phone), then along the foot of the line.
    const x = wide.matches ? $('paper4').getBoundingClientRect().left - o.left - 28 : 7;
    thread.setAttribute('d', step((wide.matches ? a.left : a.right) - o.left, a.bottom - o.top, x, b.bottom - o.top, b.right - o.left));
    if (draws && !still) thread.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 600, easing: EASE });
  }

  filled(() => {
    clearTimeout(timer);
    const box = sampleInfo(niche);
    const [item] = seed();
    const lang = TAG[item.lang || R.detectLang(item.text)];
    const write = () => {
      const page = read();
      const out = sampleDraft(item, { facts: hero.engine.facts, info: R.serializeInfo(box.map((s) => page.find((x) => x.title === s.title) || s)) });
      sources = out.grounded ? out.sources : [];
      const text = out.grounded ? sources.map((s) => s.words) : [out.question];
      const same = [...said.children].map((n) => n.firstChild.data).join('\n') === text.join('\n');
      if (!same) {
        at = 0;
        $('saidTo').textContent = out.grounded ? item.text : 'That is no longer on your page, so ReplyLive asks you:';
        said.replaceChildren(...text.map((words, i) => {
          const n = el(out.grounded ? `<button type="button" lang="${lang}"></button>` : '<p></p>');
          n.append(words);
          if (!out.grounded) return n;
          n.append(el(`<span class="sr" lang="en"> This comes from ${esc(sources[i].section)}.</span>`));
          const pick = () => { at = i; trace(true); };
          n.addEventListener('click', pick);
          n.addEventListener('focus', () => at !== i && pick());
          n.addEventListener('pointerenter', () => at !== i && pick());
          return n;
        }));
      }
      trace(!same);
    };
    const read = mountPaper($('paper4'), box.filter((s) => s.text).slice(0, 3), () => { trace(); clearTimeout(timer); timer = setTimeout(write, 500); });
    said.replaceChildren();
    write();
  });
  new IntersectionObserver(([e], watch) => { if (e.isIntersecting) { watch.disconnect(); seen = true; trace(true); } }, { threshold: 0.5 }).observe($('paper4'));
  addEventListener('resize', () => trace());
  document.fonts.addEventListener('loadingdone', () => trace());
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
const fit = () => { build.size(); travel(); };
addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; build.draw(); travel(); }); }, { passive: true });
addEventListener('resize', fit);
document.fonts.addEventListener('loadingdone', fit);
fit();
letters(inView());
// The languages further down are fetched on the visitor's first move, before they come into view.
['pointermove', 'pointerdown', 'touchstart', 'wheel', 'scroll', 'keydown'].forEach((e) => addEventListener(e, () => letters(document.body.textContent), { once: true, passive: true, capture: true }));

/* What do you make? One answer changes the headline, the card, the queue, the controls, the information box and the dashboard. */
let asked = 0;
let fade = null;
function show(id) {
  niche = id;
  $('toast').hidden = true;
  fills.forEach((f) => f());
  fit();
}
async function change(id, patience) {
  const mine = ++asked;
  const { question, reply } = NICHES[id];
  await Promise.race([letters(question + reply), wait(patience)]);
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
