// First run: connect one channel, say something about yourself, approve one example.
// The examples sit in the real queue, so the dashboard can open around the same card.
import { el, esc, mark } from './item.js';

const R = window.Rules;
export const ACCESS = {
  instagram: 'Asks to read comments and DMs on your account, so they can appear here, and to reply when you approve. ReplyLive never sees your password.',
  whatsapp: 'Asks for your WhatsApp Business number, so messages to it appear here and your replies come from it. Personal chats are not touched.',
  youtube: 'Asks to read comments and live chat on your channel, and to post replies as you. ReplyLive never sees your password.',
};
const QUESTIONS = [
  ['What do you make, and what do people know you for?', 'About me'],
  ['What do you sell, and what does it cost?', 'Prices'],
  ['How does delivery and payment work?', 'Shipping'],
  ['How should brands contact you?', 'Collabs'],
];
const EXAMPLES = [
  { id: 'ex1', channel: 'instagram', kind: 'comment', name: 'Example viewer 1', text: 'price kya hai?' },
  { id: 'ex2', channel: 'whatsapp', kind: 'dm', name: 'Example viewer 2', text: 'Hi, we are a small brand and would love to do a collab. Who do we write to?' },
  { id: 'ex3', channel: 'youtube', kind: 'comment', name: 'Example viewer 3', text: 'Which camera do you use?' },
];

export function mountFirstRun({ app, view, engine, queue, toast, done }) {
  app.classList.add('first-run', 'writing');
  const step = el('<div class="step"></div>');
  const logo = document.querySelector('.side .logo').cloneNode(true);
  view.prepend(logo, step);

  function connect() {
    step.innerHTML = `<p class="step-n">Step 1 of 3</p><h1 tabindex="-1">Connect one channel to begin</h1><p>The other two can wait. You can disconnect at any time.</p>
      <div class="connects">${R.CHANNELS.map((c) => { const a = engine.state.channels[c]; return `<div class="connect">${mark(c)}<b>${R.CHANNEL_NAME[c]}</b>${a.available === false ? '<span>Not available yet</span>' : `<button class="btn" type="button" data-channel="${c}">Connect ${R.CHANNEL_NAME[c]}</button>`}<p>${ACCESS[c]}</p></div>`; }).join('')}</div>
      <div class="line"><button class="text later" type="button">Look around first</button></div>`;
    step.querySelectorAll('[data-channel]').forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      b.textContent = 'Connecting';
      const r = await engine.connect(b.dataset.channel);
      if (r.ok) about();
      else { b.disabled = false; b.textContent = 'Try again'; toast(r.error); }
    }));
    step.querySelector('.later').addEventListener('click', about);
  }

  function about(byQuestion) {
    const asking = byQuestion === true;
    step.innerHTML = `<p class="step-n">Step 2 of 3</p><h1 tabindex="-1">${asking ? 'Four short questions' : 'Tell ReplyLive what it may say'}</h1><p>${asking ? 'Skip any you like. Your answers go into your information box.' : 'Paste anything: your bio, a price list, an old FAQ. ReplyLive answers only from this, and asks you when something is missing.'}</p>
      <form class="about">${asking ? QUESTIONS.map(([q, s]) => `<label>${q}<input data-section="${s}" dir="auto" autocomplete="off"></label>`).join('') : '<textarea aria-label="About you" dir="auto" placeholder="I teach physics to Class 11 and 12. Notes are free, the link is in the description. Full course ₹2,999. For brand work, write to..."></textarea>'}
      <div class="line"><button class="btn ink" type="submit">See three drafts</button><button class="text swap" type="button">${asking ? 'Paste something instead' : 'Answer four short questions instead'}</button></div></form>`;
    step.querySelector('.swap').addEventListener('click', () => about(!asking));
    step.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const b = step.querySelector('.btn');
      let info;
      if (asking) {
        info = R.parseInfo('');
        step.querySelectorAll('[data-section]').forEach((i) => { info.find((s) => s.title === i.dataset.section).text = i.value.trim(); });
      } else info = R.parseInfo(step.querySelector('textarea').value);
      b.disabled = true;
      const r = await engine.saveInfo(info);
      b.disabled = false;
      if (r.ok === false) return toast(r.error);
      examples();
    });
    focus();
  }

  function examples() {
    step.innerHTML = '<p class="step-n">Step 3 of 3</p><h1 tabindex="-1">Approve one to open your dashboard</h1><p>These three messages are examples. They were written by us, and nothing here is sent to anyone. <button class="text" type="button">Open the dashboard</button></p>';
    app.classList.remove('writing');
    EXAMPLES.forEach((x) => engine.addExample(Object.assign({}, x)));
    queue.reset();
    focus();
    const off = engine.on((type, id) => {
      if (type === 'item' && engine.items.get(id).status === 'sent') finish();
    });
    const finish = () => { off(); open(); };
    step.querySelector('button').addEventListener('click', finish);
  }

  // The card stays where it is on screen while the dashboard slides in around it.
  function open() {
    const card = queue.root;
    const before = card.getBoundingClientRect();
    engine.finish();
    app.classList.add('arriving');
    step.remove();
    logo.remove();
    app.classList.remove('first-run');
    done();
    const after = card.getBoundingClientRect();
    card.animate([{ transform: `translate(${before.left - after.left}px, ${before.top - after.top}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    setTimeout(() => app.classList.remove('arriving'), 400);
    toast('This is your dashboard. ReplyLive drafts, and nothing goes out until you approve it.');
  }

  const focus = () => step.querySelector('h1').focus({ preventScroll: true });
  if (R.CHANNELS.some((c) => engine.state.channels[c].connected)) about();
  else connect();
}
