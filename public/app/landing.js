// The card in the hero is the dashboard's own card, on one made up message.
import { el, toast } from './item.js';
import { Queue } from './queue.js';
import { SampleEngine, sampleItems, LEAD } from './sample.js';

const seed = () => sampleItems(Date.now()).filter((i) => i.id === LEAD);
const engine = new SampleEngine(seed());
const queue = new Queue({ root: document.getElementById('one'), engine, onToast: toast, over: Infinity, say: (text) => { document.getElementById('say').textContent = text; } });

// Sent or skipped, the card is gone. This is the way back.
const again = el('<button class="text" type="button" hidden>Try it again</button>');
again.addEventListener('click', () => {
  queue.trail = [];
  queue.ctx.edits.clear();
  engine.add(seed()[0]);
  engine.emit('item', LEAD);
  queue.focusOpen();
});
engine.on(() => { again.hidden = !['sent', 'skipped'].includes(engine.items.get(LEAD).status); });
document.getElementById('card').append(again);
