// The living reply: one activity item, one element, from arrival to sent.
// Nothing here is rebuilt when the state changes. Parts are shown, hidden and moved.

const R = window.Rules;
export const TAG = { Hinglish: 'hi-Latn', 'हिन्दी': 'hi', English: 'en', 'தமிழ்': 'ta' }; // for lang attributes

const MARK = {
  instagram: '<path fill="#FF0069" d="M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"/>',
  whatsapp: '<path fill="#25D366" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>',
  youtube: '<path fill="#FF0000" d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z"/><path fill="#fff" d="M9.545 15.568V8.432L15.818 12z"/>',
};
export const mark = (channel) => `<svg class="mark" viewBox="0 0 24 24" role="img" aria-label="${R.CHANNEL_NAME[channel]}">${MARK[channel]}</svg>`;
export const ring = () => '<svg class="ring" viewBox="0 0 20 20" aria-hidden="true"><circle class="ring-fill" cx="10" cy="10" r="7.5"/><g class="ring-turn"><circle class="ring-line" cx="10" cy="10" r="7.5" pathLength="96"/></g><circle class="ring-dot" cx="10" cy="10" r="2.6"/><path class="ring-bar" d="M4 16 16 4"/><path class="ring-tick" d="M6.4 10.3 9 12.8 13.7 7.6"/></svg>';

export const el = (html) => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
};
export const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
let toastTimer;
export function toast(text, undo) {
  const t = document.getElementById('toast');
  clearTimeout(toastTimer);
  t.replaceChildren(el(`<span>${esc(text)}</span>`));
  if (undo) {
    const b = el('<button class="text" type="button">Undo</button>');
    b.addEventListener('click', () => { t.hidden = true; undo(); });
    t.append(b);
  }
  t.hidden = false;
  toastTimer = setTimeout(() => { t.hidden = true; }, 7000);
}
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
// The width follows the label.
const relabel = (box, label, text) => {
  if (label.textContent === text) return;
  const from = box.offsetWidth;
  label.textContent = text;
  const to = box.offsetWidth;
  if (from && to && from !== to && !calm()) box.animate([{ width: from + 'px' }, { width: to + 'px' }], { duration: 220, easing: EASE });
};
const show = (node, on) => { if (node.hidden === !!on) node.hidden = !on; };
const tongue = (text) => TAG[R.detectLang(text)]; // screen readers choose the voice by it

// Moves elements from where they were to where they are, and can be interrupted half way.
// `from` starts one node somewhere else, `right` names the nodes that hold on to their right edge.
export const MOVE = 200;
export function flip(nodes, change, frame, options) {
  const o = Object.assign({ duration: MOVE, right: [] }, options);
  const base = frame.getBoundingClientRect();
  const before = nodes.map((n) => (o.from && o.from.node === n ? o.from : { r: n.getBoundingClientRect(), f: parseFloat(getComputedStyle(n).fontSize) }));
  nodes.forEach((n) => { if (n._flip) n._flip.cancel(); });
  change();
  if (calm()) return;
  const base2 = frame.getBoundingClientRect();
  nodes.forEach((n, i) => {
    const a = before[i].r;
    const b = n.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const edge = o.right.includes(n) ? 'right' : 'left';
    const dx = a[edge] - base[edge] - (b[edge] - base2[edge]);
    const dy = a.top - base.top - (b.top - base2.top);
    const s = o.scale === false ? 1 : before[i].f / parseFloat(getComputedStyle(n).fontSize);
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(s - 1) < 0.01) return;
    const frames = [{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transform: 'none' }];
    // Coming from below, it clears the name sideways before it reaches that line.
    if (o.from && o.from.node === n) frames.splice(1, 0, { transform: `translate(0, ${dy / 2}px) scale(${(s + 1) / 2})` });
    n._flip = n.animate(frames, { duration: o.duration, easing: EASE });
  });
}

export const initial = (name) => (/[\p{L}\p{N}]/u.exec(name || '') || ['?'])[0].toUpperCase();
// A colour chosen by name, so the same person always looks the same. The colours are in reply.css.
export const tint = (name) => 't' + [...(name || '')].reduce((a, c) => (a * 31 + c.codePointAt(0)) % 997, 7) % 5;
export const typeAndPlace = (item) => {
  const place = item.where || '';
  if (item.kind === 'dm' && /DM$|chat$/.test(place)) return place;
  if (!place) return R.KIND_NAME[item.kind];
  return item.kind === 'comment' ? 'Comment on ' + place : R.KIND_NAME[item.kind] + ', ' + place.replace(/^Live: /, '');
};

export function failure(item) {
  const channel = R.CHANNEL_NAME[item.channel];
  if (item.errorAt === 'draft') return (item.reason || 'ReplyLive could not write this draft.') + ' Nothing was sent. Try again, or answer it yourself.';
  return (item.reason || channel + ' did not accept this reply.') + ' Your text is saved. Try again.';
}

// The runs of words two texts share, longest first: [from, to] in a, then [from, to] in b. One short word alone proves nothing.
function shared(a, b) {
  const cut = (s) => [...s.matchAll(/₹?\d+(?:,\d+)*|[\p{L}\p{M}]+/gu)].map((m) => ({ w: m[0].toLowerCase(), from: m.index, to: m.index + m[0].length }));
  const x = cut(a);
  const y = cut(b);
  const runs = [];
  for (;;) {
    let best = { n: 0 };
    x.forEach((_, i) => y.forEach((__, j) => {
      let n = 0;
      while (x[i + n] && y[j + n] && !x[i + n].used && !y[j + n].used && x[i + n].w === y[j + n].w) n++;
      if (n > best.n) best = { i, j, n };
    }));
    const { i, j, n } = best;
    if (!n || (n === 1 && x[i].w.length < 4 && !/\d/.test(x[i].w))) return runs;
    for (let k = 0; k < n; k++) x[i + k].used = y[j + k].used = true;
    runs.push([x[i].from, x[i + n - 1].to, y[j].from, y[j + n - 1].to]);
  }
}
// Where a source shows in a reply: the words both have, or all of them when the two are in different languages.
// Null once the creator has changed what the source supported.
export function matches(reply, src) {
  const at = reply.indexOf(src.words);
  if (at < 0) return null;
  const runs = shared(src.words, src.line);
  return (runs.length ? runs : [[0, src.words.length, 0, src.line.length]]).map(([a, b, c, d]) => [a + at, b + at, c, d]);
}
// One highlight for the page. Each open card adds and removes only its own words.
const LIT = window.Highlight && CSS.highlights ? new Highlight() : null;
if (LIT) CSS.highlights.set('source', LIT);

let uid = 0;

export function createItem(item, ctx) {
  const n = ++uid;
  const node = el(`<div class="item" role="listitem" tabindex="-1" data-id="${esc(item.id)}" data-kind="${item.kind}">
    <div class="body">
      <span class="avatar"><span class="${tint(item.name)}">${esc(initial(item.name))}</span>${mark(item.channel)}</span>
      <span class="who"><b class="name" dir="auto"></b><span class="where"></span></span>
      <span class="state"><span class="pill">${ring()}<span class="pill-t"></span></span></span>
      <p class="msg" dir="auto"></p>
      <span class="when"></span>
      <button class="hit" type="button"></button>
      <button class="undo text" type="button" hidden>Undo</button>
      <label class="pick" hidden><input type="checkbox"><span class="sr">Select</span></label>
      <div class="work"></div>
    </div>
  </div>`);
  const $ = (s) => node.querySelector(s);
  const body = $('.body');
  const parts = { name: $('.name'), where: $('.where'), pill: $('.pill'), pillText: $('.pill-t'), msg: $('.msg'), when: $('.when'), hit: $('.hit'), undo: $('.undo'), avatar: $('.avatar'), who: $('.who'), state: $('.state'), pick: $('.pick') };
  let it = item;
  let open = false;
  let w = null; // the working area, built the first time the item opens
  let shown = null; // the draft text last written by ReplyLive
  const act = (name, payload) => ctx.act(it.id, name, payload);

  parts.hit.addEventListener('click', () => ctx.toggle(it.id));
  parts.undo.addEventListener('click', () => act('undo'));
  parts.pick.querySelector('input').addEventListener('change', (e) => ctx.pick(it.id, e.target.checked));

  function build() {
    const work = $('.work');
    work.innerHTML = `
      <button class="more text" type="button" hidden>Show the whole message</button>
      <div class="people" hidden><button class="people-pill" type="button" aria-expanded="false"><span class="people-row"></span><span class="people-t"></span></button><div class="people-list" hidden></div></div>
      <p class="note blocked-note" hidden></p>
      <p class="note error" role="alert" hidden></p>
      <form class="ask" hidden>
        <label class="ask-q" for="ask${n}"></label>
        <p class="ask-why">This is not in your information box, so there is no draft yet.</p>
        <div class="line"><input id="ask${n}" autocomplete="off" dir="auto" placeholder="Type the answer in your own words"><button class="btn primary" type="submit">Draft with this</button></div>
      </form>
      <div class="reply">
        <div class="reply-top"><span id="r${n}" class="reply-l">Reply</span>
          ${R.detectLang(it.text) === 'English' ? '' : `<span class="lang"><select aria-label="Reply language">${R.LANGS.map((l) => `<option>${l}</option>`).join('')}</select><span class="lang-t" aria-hidden="true"></span></span>`}
          <span class="count" aria-live="polite"></span></div>
        <div class="draft" role="textbox" aria-multiline="true" aria-labelledby="r${n}" dir="auto" data-empty="Write your reply"></div>
      </div>
      <div class="sources" hidden><p class="src-row"><span class="src-l">From your information box:</span> <span class="src-chips"></span></p><p class="src-line" dir="auto"></p></div>
      <div class="save" hidden><span>Save this to your information box?</span><select aria-label="Section"></select><button class="btn" type="button">Save</button><button class="text" type="button">No</button></div>
      <div class="rewrite" role="group" aria-label="Rewrite" hidden><form class="line"><input aria-label="Tell ReplyLive what to change" placeholder="Say what to change" dir="auto" autocomplete="off"><button class="btn" type="submit">Rewrite</button><button class="btn shut" type="button" aria-label="Close rewrite"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg></button></form><button class="btn" data-how="shorter" type="button">Shorter</button><button class="btn" data-how="warmer" type="button">Warmer</button></div>
      <div class="actions">
        <button class="btn primary send" type="button"><span class="send-t">Approve and send</span></button>
        <button class="btn draft-it" type="button">Draft a reply</button>
        <button class="btn re" type="button">Rewrite</button>
        <button class="btn own" type="button">Answer myself</button>
        <button class="btn skip" type="button">Skip</button>
        ${item.channel === 'instagram' && item.kind === 'comment' && ctx.privateReply ? '<button class="btn private" type="button">Send as a private DM</button>' : ''}
      </div>
      <p class="fine" hidden></p>`;
    const q = (s) => work.querySelector(s);
    w = { work, more: q('.more'), people: q('.people'), peoplePill: q('.people-pill'), peopleRow: q('.people-row'), peopleT: q('.people-t'), peopleList: q('.people-list'), blocked: q('.blocked-note'), error: q('.error'), ask: q('.ask'), askQ: q('.ask-q'), reply: q('.reply'), lang: q('.lang'), select: q('.lang select'), langT: q('.lang-t'), count: q('.count'), draft: q('.draft'), sources: q('.sources'), chips: q('.src-chips'), srcL: q('.src-l'), line: q('.src-line'), save: q('.save'), rewrite: q('.rewrite'), actions: q('.actions'), send: q('.send'), sendT: q('.send-t'), draftIt: q('.draft-it'), re: q('.re'), own: q('.own'), skip: q('.skip'), priv: q('.private'), fine: q('.fine') };

    w.more.addEventListener('click', () => { node.classList.add('whole'); w.more.hidden = true; ctx.resized(it.id); });
    w.draft.addEventListener('input', () => { if (w.draft.textContent === '\n') w.draft.textContent = ''; ctx.edits.set(it.id, value()); paintActions(); paintSources(); });
    w.draft.addEventListener('blur', () => { if (value() === (it.draft || '')) ctx.edits.delete(it.id); });
    w.send.addEventListener('click', approve);
    w.draftIt.addEventListener('click', () => act(it.status === 'skipped' ? 'restore' : 'draft'));
    w.skip.addEventListener('click', () => act('skip'));
    w.own.addEventListener('click', () => { ctx.edits.delete(it.id); act('own'); w.draft.focus(); });
    w.re.addEventListener('click', () => toggleRewrite());
    if (w.priv) w.priv.addEventListener('click', () => act('private', { text: value() }));
    if (w.lang) w.select.addEventListener('change', () => { ctx.edits.delete(it.id); act('draft', { lang: w.select.value }); });
    w.rewrite.addEventListener('click', (e) => { const how = e.target.dataset.how; if (how) rewrite(how); });
    const shut = () => { toggleRewrite(false); w.re.focus(); };
    w.rewrite.querySelector('.shut').addEventListener('click', shut);
    w.rewrite.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } });
    w.rewrite.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); const v = e.target.querySelector('input'); if (v.value.trim()) rewrite(v.value.trim()); v.value = ''; });
    w.ask.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = w.ask.querySelector('input').value.trim();
      if (!v) return;
      ctx.facts.set(it.id, { question: it.question, answer: v, section: it.section });
      act('draft', { fact: v });
      node.focus({ preventScroll: true });
    });
    const [saveIt, no] = w.save.querySelectorAll('button');
    saveIt.addEventListener('click', () => { const f = ctx.facts.get(it.id); ctx.facts.delete(it.id); ctx.saveFact(w.save.querySelector('select').value, f); show(w.save, false); ctx.resized(it.id); });
    no.addEventListener('click', () => { ctx.facts.delete(it.id); show(w.save, false); ctx.resized(it.id); });
    w.peoplePill.addEventListener('click', togglePeople);
    const point = (e) => { const c = e.target.closest('.src'); if (c) light(+c.dataset.i); };
    w.chips.addEventListener('pointerover', point);
    w.chips.addEventListener('focusin', point);
    w.chips.addEventListener('click', point);
    w.chips.addEventListener('pointerleave', () => { if (!w.chips.contains(document.activeElement)) light(-1); });
    w.chips.addEventListener('focusout', () => light(-1));
    // Pointing at words in the draft lights the source they came from.
    let lit = -1;
    w.draft.addEventListener('pointermove', (e) => {
      const c = document.caretPositionFromPoint ? document.caretPositionFromPoint(e.clientX, e.clientY) : null;
      const r = !c && document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
      const at = c ? c.offset : r ? r.startOffset : -1;
      const text = w.draft.textContent;
      const i = w.sources.hidden ? -1 : (it.sources || []).findIndex((s) => { const from = text.indexOf(s.words); return from >= 0 && at >= from && at <= from + s.words.length; });
      if (i !== lit) light(lit = i);
    });
    w.draft.addEventListener('pointerleave', () => { if (lit >= 0) light(lit = -1); });
  }

  const value = () => (w ? w.draft.innerText.replace(/\u00a0/g, ' ').replace(/\n$/, '') : '');
  const edited = () => !!(w && it.draft != null && value().trim() !== it.draft.trim());

  function toggleRewrite(force) {
    const on = force === undefined ? w.rewrite.hidden : force;
    show(w.rewrite, on);
    paintActions(); // the button and the open tool are never both there
    ctx.resized(it.id);
    if (on) w.rewrite.querySelector('input').focus();
  }
  function rewrite(how) { ctx.edits.delete(it.id); toggleRewrite(false); act('draft', { instruction: how }); node.focus({ preventScroll: true }); }

  // The few faces on the pill are the same elements that head the open list.
  function togglePeople() {
    const on = w.peopleList.hidden;
    const faces = [...w.peopleRow.children];
    flip(faces, () => {
      if (on) {
        w.peopleList.innerHTML = '';
        it.people.forEach((p, i) => {
          const row = el(`<div class="person"><span class="face-slot"></span><b dir="auto">${esc(p.name)}</b><span dir="auto" lang="${tongue(p.text)}">${esc(p.text)}</span></div>`);
          row.firstChild.append(faces[i] || el(`<span class="face ${tint(p.name)}">${esc(initial(p.name))}</span>`));
          w.peopleList.append(row);
        });
      } else faces.length || paintPeople(true);
      show(w.peopleList, on);
      w.people.classList.toggle('open', on);
      if (!on) paintPeople(true);
    }, node);
    w.peoplePill.setAttribute('aria-expanded', String(on));
    ctx.resized(it.id);
  }
  function paintPeople(force) {
    const many = it.people && it.people.length > 1;
    show(w.people, many);
    if (!many) return;
    set(w.peopleT, it.people.length + ' people asked about ' + (it.about || 'this') + '. One approval posts one reply.');
    if (w.peopleList.hidden || force) {
      const first = it.people.slice(0, 5).map((p) => p.name).join('|');
      if (w.peopleRow.dataset.first !== first || !w.peopleRow.children.length) {
        w.peopleRow.dataset.first = first;
        w.peopleRow.innerHTML = it.people.slice(0, 5).map((p) => `<span class="face ${tint(p.name)}">${esc(initial(p.name))}</span>`).join('');
      }
    }
  }

  // Lights the words the reply and the information box share, without touching the text being edited.
  // At rest that is the first source.
  let ranges = [];
  function light(i) {
    if (LIT) ranges.forEach((r) => LIT.delete(r));
    ranges = [];
    const src = open && !w.sources.hidden ? (it.sources || [])[Math.max(0, i)] : null;
    [...w.chips.children].forEach((c, k) => c.classList.toggle('on', k === i));
    let text;
    let runs = null;
    for (text of src ? w.draft.childNodes : []) if (text.nodeType === 3 && (runs = matches(text.data, src))) break;
    if (runs && LIT) ranges = runs.map(([a, b]) => { const r = new Range(); r.setStart(text, a); r.setEnd(text, b); LIT.add(r); return r; });
    if (src) {
      let at = 0;
      w.line.lang = tongue(src.line);
      const bits = (runs || []).map((r) => r.slice(2)).sort((a, b) => a[0] - b[0]).flatMap(([c, d]) => {
        const m = document.createElement('mark');
        m.textContent = src.line.slice(c, d);
        const before = src.line.slice(at, c);
        at = d;
        return [before, m];
      });
      w.line.replaceChildren(...bits, src.line.slice(at) + (runs ? '' : ' (you changed the words that came from this line)'));
    }
    if (ctx.lit) ctx.lit(runs ? src : null);
  }

  function paintSources() {
    const list = it.sources || [];
    const has = (it.status === 'ready' || it.status === 'sending') && !it.own && !!it.draft;
    show(w.sources, has);
    if (!has) return light(-1);
    set(w.srcL, list.length ? 'From your information box:' : 'This reply uses nothing from your information box.');
    const key = list.map((s) => s.section + s.line).join('|');
    if (w.chips.dataset.key !== key) {
      w.chips.dataset.key = key;
      w.chips.innerHTML = list.map((s, i) => `<button type="button" class="src" data-i="${i}">${esc(s.section)}</button>`).join('');
      if (!list.length) set(w.line, '');
    }
    light(-1);
  }

  function writeDraft() {
    const mine = ctx.edits.get(it.id);
    const d = it.draft || '';
    const editable = R.needsYou(it);
    w.draft.setAttribute('contenteditable', editable ? 'plaintext-only' : 'false');
    if (editable && w.draft.contentEditable !== 'plaintext-only') w.draft.setAttribute('contenteditable', 'true');
    if (it.status === 'drafting') {
      if (!d) { w.draft.textContent = ''; shown = ''; return; }
      if (d === shown) return;
      if (!d.startsWith(shown || '')) { w.draft.textContent = ''; shown = ''; }
      const add = document.createElement('span');
      add.className = 'words';
      add.textContent = d.slice((shown || '').length);
      w.draft.append(add);
      shown = d;
      return;
    }
    const want = it.status === 'sent' || it.status === 'sending' ? it.sentText || d : mine != null ? mine : d;
    shown = d;
    if (w.draft.textContent !== want || w.draft.childElementCount) { if (document.activeElement !== w.draft || mine == null) w.draft.textContent = want; }
  }

  function paintActions() {
    const s = it.status;
    const canSend = s === 'ready' || s === 'blocked' || s === 'failed' || s === 'fact';
    const text = canSend ? value().trim() : '';
    const lim = R.limit(it, text);
    const win = R.replyWindow(it, ctx.now());
    const wasDraft = !!it.draft && !it.own && s !== 'blocked';
    show(w.send, s !== 'new' && s !== 'fact' && s !== 'drafting' && s !== 'sent' && s !== 'skipped' && !(s === 'failed' && it.errorAt === 'draft' && !text));
    relabel(w.send, w.sendT, s === 'sending' ? 'Sending' : s === 'failed' && !edited() ? 'Try again' : !wasDraft ? 'Send your reply' : edited() ? 'Send edited reply' : it.people && it.people.length > 1 ? 'Approve and post once' : 'Approve and send');
    w.send.disabled = s !== 'sending' && (!text || lim.over || !!(win && win.closed));
    w.send.classList.toggle('busy', s === 'sending');
    set(w.count, lim.near ? lim.used + ' of ' + lim.max + (lim.unit === 'bytes' ? ' bytes' : '') : '');
    w.count.classList.toggle('over', lim.over);
    show(w.draftIt, s === 'new' || s === 'skipped' || (s === 'failed' && it.errorAt === 'draft'));
    set(w.draftIt, s === 'failed' ? 'Try again' : s === 'skipped' ? 'Put back in the queue' : 'Draft a reply');
    show(w.actions, s !== 'sent');
    show(w.re, s === 'ready' && !!it.draft && !it.example && w.rewrite.hidden);
    show(w.own, (s === 'ready' && !it.own) || s === 'new' || s === 'drafting' || s === 'fact');
    show(w.skip, R.inQueue(it));
    if (w.priv) { show(w.priv, s === 'ready' || s === 'blocked'); w.priv.disabled = !text; }
    if (win && (win.soon || win.closed) && R.needsYou(it)) {
      const ch = R.CHANNEL_NAME[it.channel];
      set(w.fine, win.closed ? ch + ' stopped accepting replies here after 24 hours. You can answer when they write again.' : ch + ' stops accepting replies in ' + R.left(win.left) + '. After that you can only answer if they write again.');
      show(w.fine, true);
    } else show(w.fine, false);
  }

  function paintWork() {
    const s = it.status;
    show(w.ask, s === 'fact');
    if (s === 'fact') set(w.askQ, it.question || '');
    show(w.blocked, s === 'blocked');
    if (s === 'blocked') set(w.blocked, 'You asked ReplyLive never to answer “' + it.topic + '”, so there is no draft.');
    show(w.error, s === 'failed' || (s === 'ready' && it.errorAt === 'draft' && it.error));
    if (!w.error.hidden) set(w.error, s === 'failed' ? failure(it) : 'ReplyLive could not rewrite this. The earlier draft is below.');
    show(w.reply, s !== 'new' && s !== 'fact' && !(s === 'skipped' && !it.draft) && !(s === 'failed' && it.errorAt === 'draft'));
    const lang = it.lang || 'English';
    w.draft.lang = TAG[lang];
    if (w.lang) {
      show(w.lang, (s === 'ready' || s === 'drafting' || s === 'sending') && !it.own && !it.example);
      w.select.value = lang;
      set(w.langT, lang + (it.langPicked ? '' : ', detected'));
    }
    writeDraft();
    paintPeople();
    paintSources();
    paintActions();
    if (s !== 'ready' && !w.rewrite.hidden) toggleRewrite(false);
    const f = ctx.facts.get(it.id);
    show(w.save, !!f && s === 'ready');
    if (f && s === 'ready') {
      const sel = w.save.querySelector('select');
      if (!sel.options.length) { sel.innerHTML = ctx.sections().map((t) => `<option>${esc(t)}</option>`).join(''); sel.value = f.section; if (!sel.value) sel.value = 'About me'; }
    }
    show(w.more, node.classList.contains('long') && !node.classList.contains('whole'));
  }

  function approve() {
    if (w.send.disabled || !w.send.offsetParent) return false;
    act('approve', { text: value() });
    return true;
  }

  function paint() {
    const s = it.status;
    node.dataset.status = s;
    node.classList.toggle('long', (it.text || '').length > 260);
    set(parts.name, it.name);
    set(parts.where, typeAndPlace(it));
    const one = s === 'sent' || (s === 'sending' && !open);
    const text = one && !open ? it.sentText || '' : it.text;
    set(parts.msg, text);
    parts.msg.lang = tongue(text);
    const label = it.example && s === 'sent' ? 'Approved' : R.LABEL[s];
    relabel(parts.pill, parts.pillText, label);
    node.classList.toggle('own', !!it.own);
    // While a reply waits, its ring is the countdown. It closes when the reply has gone.
    if (s === 'sending' && it.holdUntil) {
      node.style.setProperty('--hold', it.holdMs + 'ms');
      node.style.setProperty('--gone', Math.min(0, it.holdUntil - it.holdMs - Date.now()) + 'ms');
    }
    show(parts.undo, s === 'sending' && !!it.holdUntil);
    tick();
    parts.hit.setAttribute('aria-expanded', String(open));
    parts.hit.setAttribute('aria-label', label + '. ' + it.name + ', ' + R.CHANNEL_NAME[it.channel] + ' ' + typeAndPlace(it) + '. ' + (one ? it.sentText : it.text));
    if (w) paintWork();
  }

  function tick() {
    const y = it.status === 'sent' ? { text: R.ago(ctx.now() - it.sentAt) } : it.status === 'skipped' && it.stale ? { text: 'Chat moved on' } : R.why(it, ctx.now());
    set(parts.when, y.text + (it.people && it.people.length > 1 && it.status !== 'sent' ? ', ' + it.people.length + ' asked' : ''));
    parts.when.classList.toggle('caution', !!y.caution && R.inQueue(it));
  }

  function setOpen(on, options) {
    if (open === on) return;
    const o = options || {};
    const right = [parts.state, parts.when];
    const movers = [parts.avatar, parts.who, ...right];
    const change = () => {
      open = on;
      if (on && !w) build();
      node.classList.toggle('open', on);
      if (on) node.classList.remove('leaving');
      node.querySelector('.work').inert = !on;
      paint();
    };
    if (o.still) change();
    else {
      // A reply that was approved travels from where it was written into the one line that is left.
      let from = null;
      if (!on && w && (it.status === 'sending' || it.status === 'sent') && w.draft.firstChild) {
        const range = new Range();
        range.selectNodeContents(w.draft);
        from = { node: parts.msg, r: range.getBoundingClientRect(), f: parseFloat(getComputedStyle(w.draft).fontSize) };
      }
      if (parts.msg._flip) parts.msg._flip.cancel();
      flip(from ? movers.concat(parts.msg) : movers, change, node, { from, right });
      // The message changes size and place at once, so it arrives where it belongs instead of sliding past the name.
      if (!from && !calm()) parts.msg._flip = parts.msg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 130, delay: 70, fill: 'backwards' });
    }
  }

  paint();
  node.querySelector('.work').inert = true;
  return {
    node,
    body,
    get open() { return open; },
    get item() { return it; },
    update(next) { it = next; paint(); },
    setOpen,
    tick,
    approve,
    edit() { if (w && w.draft.offsetParent) { w.draft.focus(); const g = getSelection(); g.selectAllChildren(w.draft); g.collapseToEnd(); } else if (w && !w.ask.hidden) w.ask.querySelector('input').focus(); },
    rewrite: () => w && !(w.re.hidden && w.rewrite.hidden) && toggleRewrite(),
    picking(on, checked) { show(parts.pick, on); parts.pick.querySelector('input').checked = !!checked; },
    light: (i) => w && light(i),
  };
}
