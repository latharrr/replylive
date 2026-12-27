// Every state of the activity item on one page, built from the same component the queue uses.
import { createItem } from './item.js';
import { SampleEngine, sampleItems } from './sample.js';

const now = Date.now();
const base = Object.fromEntries(sampleItems(now).map((i) => [i.id, i]));
const engine = new SampleEngine([], {});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = (extra) => Object.assign({
  edits: new Map(), facts: new Map(), now: () => Date.now(), act: (id, name, p) => engine.act(id, name, p), toggle() {}, pick() {}, resized() {},
  sections: () => engine.state.info.map((s) => s.title), saveFact() {},
}, extra);

const src = [{ section: 'Prices', line: 'Zip hoodie: ₹1,299, sizes S to XXL.', words: 'Zip hoodie ₹1,299 ka hai.' }, { section: 'Shipping', line: 'Cash on delivery is available for ₹50 extra.', words: 'Haan, COD mil jayega, ₹50 extra lagega.' }];
const reply = 'Zip hoodie ₹1,299 ka hai. Haan, COD mil jayega, ₹50 extra lagega.';
const STATES = [
  Object.assign({}, base.s9, { text: 'price', status: 'new' }),
  Object.assign({}, base.s7, { status: 'drafting', draft: 'अगला बैच 12 जनवरी ' }),
  Object.assign({}, base.s6, { status: 'ready', draft: reply, sources: src }),
  Object.assign({}, base.s2, { status: 'fact', question: 'Which microphone do you use?', section: 'About me' }),
  Object.assign({}, base.s5, { status: 'blocked', topic: 'Refunds' }),
  Object.assign({}, base.s11, { status: 'sending', draft: 'Haan, preset pack Lightroom mobile mein chalega.', sources: [{ section: 'Prices', line: 'Lightroom preset pack: ₹499. The presets work in Lightroom mobile and desktop.', words: 'Haan, preset pack Lightroom mobile mein chalega.' }], sentText: 'Haan, preset pack Lightroom mobile mein chalega.', holdMs: 5000 }),
  Object.assign({}, base.s14, { status: 'sent', sentText: 'ஜிப் ஹூடியின் விலை ₹1,299.', draft: 'ஜிப் ஹூடியின் விலை ₹1,299.', sentAt: now - 60000 }),
  Object.assign({}, base.s13, { status: 'failed', draft: 'Delivery takes 4 to 6 working days.', errorAt: 'send', error: 'x' }),
];
const grid = document.getElementById('grid');
for (const s of STATES) {
  s.lang = window.Rules.detectLang(s.text);
  if (s.status === 'sending') s.holdUntil = now + 5000;
  const box = document.createElement('section');
  for (const open of [false, true]) {
    if (open && s.status === 'sent') continue; // a sent reply is one line
    const item = createItem(Object.assign({}, s, { id: s.id + open }), ctx({ act() {} }));
    if (open) item.setOpen(true, { still: true });
    box.append(item.node);
  }
  grid.append(box);
}

let card = null;
let run = 0;
engine.on((type, id) => { if (type === 'item' && card && id === card.item.id) { card.update(engine.items.get(id)); document.getElementById('log').textContent = window.Rules.LABEL[card.item.status]; } });
async function play() {
  const n = ++run;
  const id = 'play' + n;
  engine.add(Object.assign({}, base.s6, { id, at: Date.now() }));
  const next = createItem(engine.items.get(id), ctx());
  document.getElementById('one').replaceChildren(next.node);
  card = next;
  await wait(500);
  card.setOpen(true);
  await wait(400);
  await engine.act(id, 'draft');
  await wait(1200);
  if (n !== run || card.item.status !== 'ready') return;
  engine.act(id, 'approve', { text: engine.items.get(id).draft });
  card.node.classList.add('leaving');
  await wait(80);
  card.setOpen(false);
}
document.getElementById('play').addEventListener('click', play);
play();
