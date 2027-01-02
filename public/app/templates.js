// WhatsApp templates. A template is a message Meta approves in advance, so it can be sent to
// anyone, not only inside the 24 hour window. Creating one here creates it on the business
// account itself, which is why it shows up in WhatsApp Manager as well.
import { el, esc, toast } from './item.js';

const LANGS = [
  ['en_US', 'English (US)'],
  ['en_GB', 'English (UK)'],
  ['en', 'English'],
  ['hi', 'Hindi'],
  ['en_IN', 'English (India)'],
  ['es', 'Spanish'],
  ['pt_BR', 'Portuguese (Brazil)'],
  ['ar', 'Arabic'],
];
const CATS = [
  ['UTILITY', 'Utility: an update about something the person already has'],
  ['MARKETING', 'Marketing: an offer or announcement'],
  ['AUTHENTICATION', 'Authentication: a code'],
];
const SAY = { APPROVED: 'Approved', PENDING: 'Waiting for Meta', REJECTED: 'Rejected', PAUSED: 'Paused', DISABLED: 'Disabled', IN_APPEAL: 'In appeal' };

export function mountTemplates(root, engine, o) {
  root.innerHTML = `
<div class="view-head"><span class="title-i">${o.icon}</span><h1 class="title">WhatsApp templates</h1></div>
<p class="view-sub">A template is a message Meta approves once, then you can send it to any number, even outside the 24 hour window. Creating one here creates it on your WhatsApp Business account, so it appears in WhatsApp Manager too.</p>
<div class="tpl">
  <form class="tpl-new" novalidate>
    <h2>New template</h2>
    <label for="tplName">Name</label>
    <div class="line"><input id="tplName" name="name" required autocomplete="off" spellcheck="false" placeholder="order_update"></div>
    <label for="tplLang">Language</label>
    <div class="line"><select id="tplLang" name="language">${LANGS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></div>
    <label for="tplCat">Category</label>
    <div class="line"><select id="tplCat" name="category">${CATS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></div>
    <label for="tplBody">Message</label>
    <div class="line"><textarea id="tplBody" name="body" rows="3" required maxlength="1024" placeholder="Hi! Thanks for writing to us. We will get back to you shortly."></textarea></div>
    <div class="line"><button class="btn ink" type="submit">Create template</button><span class="tpl-said" role="status"></span></div>
  </form>
  <div class="tpl-list" aria-live="polite"></div>
  <div class="tpl-sends" aria-live="polite"></div>
</div>`;

  const $ = (s) => root.querySelector(s);
  const said = $('.tpl-said');
  const list = $('.tpl-list');
  const sends = $('.tpl-sends');
  let templates = [];
  let busy = false;

  const chip = (status) => `<span class="tpl-chip ${esc(String(status || '').toLowerCase())}">${esc(SAY[status] || status || '')}</span>`;

  function paint() {
    if (!templates.length) {
      list.innerHTML = '<p class="tpl-empty">No templates yet. Create one above; Meta usually answers within a few minutes.</p>';
      return;
    }
    list.innerHTML = templates.map((t, i) => `
      <div class="tpl-row">
        <div class="tpl-head"><b>${esc(t.name)}</b>${chip(t.status)}<small>${esc(t.category)} · ${esc(t.language)}</small></div>
        <p class="tpl-body" dir="auto">${esc(t.body || '')}</p>
        ${t.rejected ? `<p class="tpl-bad">Meta rejected this one: ${esc(t.rejected)}</p>` : ''}
        ${t.status === 'APPROVED' ? `<div class="line"><input class="tpl-to" data-i="${i}" inputmode="numeric" autocomplete="off" placeholder="Number with country code, like 918221016809"><button class="btn" type="button" data-send="${i}">Send</button></div>` : ''}
      </div>`).join('');
  }

  async function load() {
    if (!engine.templates) { list.innerHTML = '<p class="tpl-empty">Connect a WhatsApp Business number to use templates.</p>'; return; }
    const r = await engine.templates();
    if (!r.ok) { list.innerHTML = `<p class="tpl-bad">${esc(r.error || 'Templates could not be read.')}</p>`; return; }
    templates = r.templates || [];
    paint();
    paintSends(r.sends || []);
  }

  function paintSends(rows) {
    if (!rows.length) { sends.innerHTML = ''; return; }
    sends.innerHTML = `<h2>Sent templates</h2>` + rows.map((s) => `
      <div class="tpl-send"><b>${esc(s.name)}</b> ${chip(String(s.status || '').toUpperCase())}<small>to ${esc(s.to)} · ${esc((s.at || '').slice(11, 16))} UTC</small></div>`).join('');
  }

  root.querySelector('.tpl-new').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const body = { name: $('[name=name]').value.trim(), language: $('[name=language]').value, category: $('[name=category]').value, body: $('[name=body]').value.trim() };
    if (!body.name || !body.body) { said.textContent = 'A name and a message are both needed.'; return; }
    busy = true;
    said.textContent = 'Creating…';
    const r = await engine.createTemplate(body);
    busy = false;
    if (!r.ok) { said.textContent = r.error || 'Meta would not create it.'; return; }
    said.textContent = 'Created. Meta is reviewing it.';
    form.reset();
    toast('Template ' + body.name + ' created');
    load();
  });

  list.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-send]');
    if (!b) return;
    const i = Number(b.dataset.send);
    const t = templates[i];
    const to = root.querySelector(`.tpl-to[data-i="${i}"]`).value.trim();
    if (!to) { toast('Type the number to send to first.'); return; }
    b.disabled = true;
    const r = await engine.sendTemplate({ name: t.name, language: t.language, to });
    b.disabled = false;
    if (!r.ok) { toast(r.error || 'WhatsApp would not send it.'); return; }
    toast('Sent to ' + to);
    load();
  });

  engine.on && engine.on('templates', () => load());
  return { refresh: load };
}
