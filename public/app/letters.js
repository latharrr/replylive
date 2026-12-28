// Hindi and Tamil letters. A file is fetched the first time there is text for it. Until then the device's own letters
// stand in. Ours take over only once they are complete, and fade in if that text is on screen.
import { calm } from './item.js';

const FACES = [
  [/[\u0900-\u097F]/, 'anek-devanagari', 'U+0900-097F, U+1CD0-1CF4, U+1CF7-1CF9, U+200C-200D, U+20A8, U+20F0, U+25CC, U+A830-A839, U+A8E0-A8FF, U+11B00-11B0A'],
  [/[\u0B80-\u0BFF]/, 'anek-tamil', 'U+0B82-0BFA, U+200C-200D, U+25CC'],
];
const asked = new Map();

export function inView() {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const box = new Range();
  let text = '';
  while (walk.nextNode()) {
    box.selectNode(walk.currentNode);
    const r = box.getBoundingClientRect();
    if (r.height && r.bottom > 0 && r.top < innerHeight) text += walk.currentNode.data;
  }
  return text;
}

async function load([has, file, unicodeRange]) {
  const face = await new FontFace('Anek', `url(/app/fonts/${file}.woff2)`, { weight: '400 700', unicodeRange }).load();
  const put = () => { document.fonts.add(face); dispatchEvent(new Event('resize')); }; // a line may break elsewhere, so everything is measured again
  if (calm() || !document.startViewTransition || !has.test(inView())) return put();
  const fade = document.startViewTransition(put);
  fade.ready.catch(() => {}); // it was skipped, which is fine
  addEventListener('scroll', () => fade.skipTransition(), { once: true, capture: true }); // the old picture would stay behind
  return fade.updateCallbackDone;
}

export const letters = (text) => Promise.all(FACES.filter(([has]) => has.test(text)).map((f) => {
  if (!asked.has(f)) asked.set(f, load(f).catch(() => {})); // offline: the device's letters stay
  return asked.get(f);
}));

/* For the dashboard, where messages arrive at any time. Whatever may be in any language there is marked dir=auto. */
export function keepUp() {
  const look = () => letters([...document.querySelectorAll('[dir=auto]')].map((n) => n.textContent).join());
  new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
  look();
}
