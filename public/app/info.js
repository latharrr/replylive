// The information box: a page you write on, with a place to try a question beside it.
import { el, esc, createItem, calm, matches } from './item.js';
import { holdButton } from './controls.js';
import { TAG } from './languages.js';

const R = window.Rules;
const MAX = 20000;
const HINT = {
  'About me': 'What you make and what you use',
  Prices: 'What you sell and what it costs',
  Shipping: 'Where you deliver, how long it takes, how people pay',
  Collabs: 'How brands should write to you',
  Links: 'Links you are happy for ReplyLive to share',
};

// Lights the words of a line that a reply used, inside editable text and without changing it. Returns where they are.
export function lightLine(root, src) {
  const lit = [];
  const box = src && [...root.querySelectorAll('.write')].find((w) => w.dataset.title === src.section);
  const walker = box && document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  for (let n = walker && walker.nextNode(); n && !lit.length; n = walker.nextNode()) {
    const at = n.data.indexOf(src.line);
    if (at >= 0) lit.push(...matches(src.words, src).map(([, , c, d]) => span(n, at + c, at + d)));
  }
  if (window.Highlight && CSS.highlights) CSS.highlights.set('source-line', new Highlight(...lit));
  return lit;
}
export const span = (node, from, to) => { const r = new Range(); r.setStart(node, from); r.setEnd(node, to); return r; };

export function mountPaper(root, sections, onEdit) {
  root.innerHTML = sections.map((s, i) => `<section><h2 id="sec-${root.id}-${i}">${esc(s.title)}</h2><div class="write" role="textbox" aria-multiline="true" aria-labelledby="sec-${root.id}-${i}" contenteditable="plaintext-only" dir="auto" lang="${TAG[R.detectLang(s.text)]}" data-title="${esc(s.title)}" data-empty="${esc(HINT[s.title] || 'Anything a viewer might ask about')}">${esc(s.text)}</div></section>`).join('');
  root.querySelectorAll('.write').forEach((w) => {
    if (w.contentEditable !== 'plaintext-only') w.contentEditable = 'true';
    w.addEventListener('input', () => { if (w.textContent === '\n') w.textContent = ''; onEdit(); });
  });
  return () => [...root.querySelectorAll('.write')].map((w) => ({ title: w.dataset.title, text: w.innerText.replace(/\u00a0/g, ' ').trim() }));
}

export function mountTry(root, engine, lit) {
  root.append(el(`<div class="try"><h2>Try a question</h2><p>Type what a viewer might ask. Nothing is sent.</p>
    <form class="line"><input aria-label="A question a viewer might ask" placeholder="price kya hai?" dir="auto" autocomplete="off"><button class="btn" type="submit">Try</button></form><div class="answer" role="list" aria-live="polite"></div></div>`));
  const box = root.querySelector('.answer');
  const input = root.querySelector('.try input');
  let run = 0;
  async function ask(text) {
    const id = 'try' + ++run;
    const base = { id, channel: 'instagram', kind: 'comment', name: 'A viewer', at: Date.now(), text, lang: R.detectLang(text), status: 'drafting', example: true, sources: [] };
    const card = createItem(base, { edits: new Map(), facts: new Map(), now: Date.now, act() {}, toggle() {}, pick() {}, resized() {}, sections: () => [], saveFact() {}, lit });
    card.node.classList.add('trial');
    card.setOpen(true, { still: true });
    box.replaceChildren(card.node);
    const r = await engine.ask(text);
    if (id !== 'try' + run) return;
    card.update(Object.assign(base, r.ok ? { status: r.status, topic: r.topic, draft: r.draft || null, sources: r.sources || [], question: r.question } : { status: 'failed', errorAt: 'draft', error: r.error }));
  }
  root.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); if (input.value.trim()) ask(input.value.trim()); });
  return { ask, input };
}

export function mountInfo(root, engine, o) {
  root.innerHTML = `<div class="view-head"><span class="title-i">${o.icon}</span><h1 class="title">Information box</h1></div>
    <p class="view-sub">ReplyLive answers only from what is written here. If something is missing, it asks you.</p>
    <div class="info"><div class="paper"><div id="paper"></div><div class="files" aria-live="polite"></div>
      <div class="paper-foot"><button class="btn add-s" type="button">Add a section</button><label class="btn">Add a text file<input class="sr" type="file" accept=".txt,.md,.csv,text/plain" multiple></label><button class="btn danger clear" type="button">Hold to clear</button><span class="saved" role="status"></span></div>
      <div class="drop" aria-hidden="true"></div></div><div class="beside"></div></div>`;
  const $ = (s) => root.querySelector(s);
  const paper = $('.paper');
  const saved = $('.saved');
  let read;
  let timer;
  let dirty = false;

  async function save() {
    clearTimeout(timer);
    if (!dirty) return;
    const sections = read();
    const size = R.serializeInfo(sections).length;
    if (size > MAX) { saved.textContent = 'Too long by ' + (size - MAX) + ' characters. Not saved yet.'; return; }
    dirty = false;
    saved.textContent = 'Saving';
    const r = await engine.saveInfo(sections);
    if (r.ok === false) dirty = true;
    saved.textContent = r.ok === false ? r.error : dirty ? 'Saving' : 'Saved';
  }
  const edit = () => { dirty = true; saved.textContent = ''; clearTimeout(timer); timer = setTimeout(save, 900); };
  function paint() {
    if (dirty || $('#paper').contains(document.activeElement)) return;
    read = mountPaper($('#paper'), engine.state.info, edit);
  }
  paper.addEventListener('focusout', save);
  addEventListener('beforeunload', (e) => { if (dirty) { save(); e.preventDefault(); } });
  const append = (title, text) => { const s = read().concat({ title, text }); engine.state.info = s; read = mountPaper($('#paper'), s, edit); dirty = true; };
  $('.add-s').addEventListener('click', () => {
    const f = el('<form class="line"><input aria-label="Section name" placeholder="Section name" maxlength="40"><button class="btn" type="submit">Add</button></form>');
    $('.add-s').replaceWith(f);
    f.querySelector('input').focus();
    const back = () => f.isConnected && f.replaceWith(addButton);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const t = f.querySelector('input').value.trim().replace(/^#+\s*/, '');
      back();
      if (!t || read().some((s) => s.title.toLowerCase() === t.toLowerCase())) return;
      append(t, '');
      [...root.querySelectorAll('.write')].pop().focus();
    });
    f.addEventListener('focusout', (e) => { if (!f.contains(e.relatedTarget)) back(); });
  });
  const addButton = $('.add-s');
  holdButton($('.clear'), async () => {
    const before = read();
    const put = async (s) => { dirty = false; engine.state.info = s; read = mountPaper($('#paper'), s, edit); const r = await engine.saveInfo(s); if (r.ok === false) o.toast(r.error); };
    await put(before.map((s) => ({ title: s.title, text: '' })));
    o.toast('Information box cleared.', () => put(before));
  });

  async function files(list) {
    for (const f of list) {
      const row = el(`<div class="file"><i></i><span>${esc(f.name)}</span></div>`);
      $('.files').append(row);
      const fail = (why) => { row.innerHTML = `<span class="danger">${esc(f.name)}: ${why}</span>`; };
      if (!/\.(txt|md|csv)$/i.test(f.name) && !/^text\//.test(f.type)) { fail('only text files can be read. Paste the words instead.'); continue; }
      if (f.size > MAX * 4) { fail('this file is too long. Paste the parts viewers ask about.'); continue; }
      const reader = new FileReader();
      reader.onprogress = (e) => row.firstChild.style.setProperty('--p', e.loaded / (e.total || 1));
      const text = await new Promise((ok) => { reader.onload = () => ok(reader.result); reader.onerror = () => ok(null); reader.readAsText(f); });
      if (text === null) { fail('could not be read. Try again.'); continue; }
      row.firstChild.style.setProperty('--p', 1);
      if (!calm()) await new Promise((ok) => setTimeout(ok, 320));
      row.firstChild.replaceWith(el('<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.4 3.2L13 5"/></svg>'));
      append(f.name.replace(/\.\w+$/, '').slice(0, 40), text.replace(/^##\s+/gm, '').trim());
      await save();
    }
  }
  $('input[type=file]').addEventListener('change', (e) => { files([...e.target.files]); e.target.value = ''; });
  paper.addEventListener('dragover', (e) => {
    if (![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault();
    paper.classList.add('dropping');
  });
  paper.addEventListener('dragleave', (e) => { if (!paper.contains(e.relatedTarget)) paper.classList.remove('dropping'); });
  paper.addEventListener('drop', (e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); paper.classList.remove('dropping'); files([...e.dataTransfer.files]); });

  mountTry($('.beside'), { ask: async (q) => { await save(); return engine.ask(q); } }, (src) => lightLine(root, src));
  engine.on((type) => { if (type === 'info') paint(); });
  paint();
  return { paint };
}
