// The control surface. The sentence is written by the same rules that decide what is sent.
import { el, esc, mark, calm } from './item.js';

const R = window.Rules;
let uid = 0;

export const holdButton = (button, done) => {
  // A risky action needs held intent. Works with a pointer, Space or Enter.
  let timer = 0;
  let byKey;
  const start = (e) => {
    if (e.type === 'keydown' && (e.repeat || !['Enter', ' '].includes(e.key))) return;
    byKey = e.type === 'keydown';
    if (byKey) e.preventDefault();
    clearTimeout(timer);
    button.classList.add('holding');
    timer = setTimeout(() => { button.classList.remove('holding'); done(); }, 900);
  };
  const stop = () => { clearTimeout(timer); button.classList.remove('holding'); };
  button.addEventListener('pointerdown', start);
  button.addEventListener('keydown', start);
  ['pointerup', 'pointerleave', 'pointercancel', 'keyup'].forEach((t) => button.addEventListener(t, stop));
  // Safari takes focus off a button that is pressed with a mouse, so losing focus ends only a held key.
  button.addEventListener('blur', () => byKey && stop());
};

export function mountControls(root, engine, options) {
  // `needing` is how many messages need you. The dashboard passes its own, so both places show one number.
  const o = Object.assign({ onToast() {}, needing: () => [...engine.items.values()].filter(R.needsYou).length }, options);
  const n = ++uid;
  root.classList.add('controls');
  root.append(el(`<div class="controls-in"><div class="controls-top">
    <div class="says" aria-live="polite"><p class="says-main"></p><p class="says-more"></p></div>
    <button class="btn pause" type="button"><span class="pause-i" aria-hidden="true"></span><span class="pause-t"></span></button></div><div class="controls-rest">
    <div class="ctl master"><label for="auto${n}"><b>Automation</b></label><input class="switch" type="checkbox" role="switch" id="auto${n}"></div>
    <div class="ctl-channels">${R.CHANNELS.map((c) => `<div class="ctl"><label for="ch${n}${c}">${mark(c)}${R.CHANNEL_NAME[c]}</label><input class="switch" type="checkbox" role="switch" id="ch${n}${c}" data-channel="${c}"></div>`).join('')}</div>
    <div class="ctl first"><label for="first${n}"><b>Approval first</b><span>Every reply waits for you</span></label><input class="switch" type="checkbox" role="switch" id="first${n}"></div>
    <div class="confirm" hidden></div>
    <div class="never"><label for="never${n}"><b>Never answer</b></label>
      <div class="topics"></div>
      <form class="line"><input id="never${n}" autocomplete="off" placeholder="Add a topic"><button class="btn" type="submit">Add</button></form>
      <div class="suggest"></div>
      <p class="caught" aria-live="polite"></p></div>
  </div></div>`));
  const $ = (s) => root.querySelector(s);
  const auto = $('.master input');
  const first = $('.first input');
  const confirm = $('.confirm');
  const input = $('.never form input');
  const s = () => engine.state.settings;
  let resume = false;

  const save = async (patch) => {
    const r = await engine.set(patch);
    if (r && r.ok === false) o.onToast(r.error);
    paint();
  };
  auto.addEventListener('change', () => save({ automation: auto.checked }));
  $('.pause').addEventListener('click', () => { resume = s().automation; save({ automation: !s().automation }); });
  root.querySelectorAll('[data-channel]').forEach((c) => c.addEventListener('change', () => save({ channels: Object.assign({}, s().channels, { [c.dataset.channel]: c.checked }) })));

  first.addEventListener('change', () => {
    if (first.checked) { confirm.hidden = true; return save({ approvalFirst: true }); }
    // Turning approval off is the one switch that asks. Show what it would have done.
    first.checked = true;
    const would = [...engine.items.values()].filter((i) => i.status === 'ready' && i.draft && !i.own).slice(0, 2);
    confirm.innerHTML = `<p><b>Let ReplyLive send without asking?</b></p>
      ${would.length ? '<p>These would have gone out by themselves:</p>' + would.map((i) => `<blockquote><span dir="auto">${esc(i.text.slice(0, 90))}</span><b dir="auto">${esc(i.draft)}</b></blockquote>`).join('') : ''}
      <p>Every new reply will go out the moment it is written, including one that uses nothing from your information box. Each card says which it is.<span class="stay"></span></p>
      <div class="line"><button class="btn keep" type="button">Keep approving</button><button class="btn go" type="button">Send without asking</button></div>`;
    confirm.hidden = false;
    recount();
    confirm.querySelector('.keep').addEventListener('click', () => { confirm.hidden = true; first.focus(); });
    confirm.querySelector('.go').addEventListener('click', () => { confirm.hidden = true; save({ approvalFirst: false }); first.focus(); });
    confirm.querySelector('.keep').focus({ preventScroll: true });
    confirm.scrollIntoView({ block: 'nearest' }); // the question first, not only its buttons
  });

  function recount() {
    const stay = confirm.querySelector('.stay');
    const k = stay && !confirm.hidden ? o.needing() : 0;
    if (stay) stay.textContent = k ? ' The ' + (k === 1 ? 'message' : k + ' messages') + ' already in your queue will stay with you.' : '';
  }

  const caught = (topic) => [...engine.items.values()].filter((i) => R.inQueue(i) && R.matchTopic(i.text, [topic]));
  async function add(topic) {
    const t = topic.trim().slice(0, 60);
    if (!t || s().blockedTopics.some((x) => x.toLowerCase() === t.toLowerCase())) return;
    const hit = caught(t);
    const drafts = hit.filter((i) => i.draft).length;
    await save({ blockedTopics: s().blockedTopics.concat(t) });
    $('.caught').textContent = hit.length ? t + ' catches ' + R.plural(hit.length, 'message', 'messages') + ' in your queue.' + (drafts ? ' ' + R.plural(drafts, 'draft was', 'drafts were') + ' removed.' : '') : t + ' catches nothing in your queue right now.';
  }
  $('.never form').addEventListener('submit', (e) => { e.preventDefault(); add(input.value); input.value = ''; });
  $('.topics').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $('.caught').textContent = '';
    save({ blockedTopics: s().blockedTopics.filter((t) => t !== b.dataset.topic) });
    input.focus();
  });
  $('.suggest').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) add(b.dataset.topic); });

  function paint() {
    const main = R.sentence(s());
    const says = $('.says-main');
    if (says.textContent !== main) {
      says.innerHTML = main.split(/(?<=\.) /).map((p) => `<span>${esc(p)}</span>`).join(' ');
      if (!calm()) says.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    }
    $('.says-more').textContent = R.sentenceDetail(s());
    auto.checked = s().automation;
    first.checked = s().approvalFirst;
    if (!s().approvalFirst) confirm.hidden = true;
    root.querySelectorAll('[data-channel]').forEach((c) => { c.checked = (s().channels || {})[c.dataset.channel] !== false; c.disabled = !s().automation; });
    root.classList.toggle('is-off', !s().automation);
    $('.pause-t').textContent = s().automation ? 'Pause everything' : resume ? 'Resume' : 'Turn on';
    const topics = s().blockedTopics;
    $('.topics').innerHTML = topics.map((t) => `<button class="topic" type="button" data-topic="${esc(t)}" aria-label="Remove ${esc(t)}">${esc(t)}<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg></button>`).join('');
    const more = R.SUGGESTED_TOPICS.filter((t) => !topics.some((x) => x.toLowerCase() === t.toLowerCase()));
    $('.suggest').innerHTML = more.length ? '<span>Suggestions:</span> ' + more.map((t) => `<button class="text" type="button" data-topic="${esc(t)}">${esc(t)}</button>`).join(' ') : '';
  }
  engine.on((type) => {
    if (type === 'settings' || type === 'reset') paint();
    recount();
  });
  paint();
  return { paint, add, recount };
}
