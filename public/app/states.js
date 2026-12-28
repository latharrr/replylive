// Every state of the activity item on one page, built from the same component the queue uses.
import { createItem } from './item.js';
import { SampleEngine, sampleItems, sampleHistory, LEAD } from './sample.js';

const now = Date.now();
const engine = new SampleEngine(sampleItems(now));
const is = (id, extra) => Object.assign({}, engine.items.get(id), extra);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = (extra) => Object.assign({
  edits: new Map(), facts: new Map(), now: () => Date.now(), act: (id, name, p) => engine.act(id, name, p), toggle() {}, pick() {}, resized() {},
  sections: () => engine.state.info.map((s) => s.title), saveFact() {},
}, extra);

// The sample dashboard holds only messages that wait for someone, so this page makes the other states itself.
const STATES = [
  is('s9', { status: 'new', draft: null, sources: [] }),
  is('s8', { status: 'drafting', draft: 'DaVinci Resolve. ', sources: [] }),
  is(LEAD), is('s5'), is('s7'),
  is('s4', { status: 'sending', sentText: engine.items.get('s4').draft, holdMs: 5000, holdUntil: now + 5000 }),
  sampleHistory(now)[0],
  is('s3', { status: 'failed', errorAt: 'send', error: 'sample refusal' }),
];
const grid = document.getElementById('grid');
for (const s of STATES) {
  const box = document.createElement('section');
  grid.append(box);
  for (const open of [false, true]) {
    if (open && s.status === 'sent') continue; // a sent reply is one line
    const item = createItem(Object.assign({}, s, { id: s.id + open }), ctx({ act() {} }));
    box.append(item.node); // before it opens: words can only be lit on the page
    if (open) item.setOpen(true, { still: true });
  }
}

let card = null;
let run = 0;
engine.on((type, id) => { if (type === 'item' && card && id === card.item.id) { card.update(engine.items.get(id)); document.getElementById('log').textContent = window.Rules.LABEL[card.item.status]; } });
async function play() {
  const n = ++run;
  const id = 'play' + n;
  engine.add({ ...is(LEAD), id, at: Date.now(), status: 'new', draft: null, sources: [] });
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
