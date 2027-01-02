'use strict';
// The real server, with the AI, Meta and Google stubbed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { encrypt } = require('../lib/crypto');
const ai = require('../lib/ai');
const { isPraise } = require('../lib/activity');
const R = require('../public/app/rules');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const KEY = 'test-key';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replylive-'));
const SENT = path.join(dir, 'sent.log');
const PORT = 20000 + (process.pid % 20000);
const base = 'http://127.0.0.1:' + PORT;
const ago = (ms) => new Date(Date.now() - ms).toISOString();
let child;
let out = '';

const seed = {
  users: [{ id: 'usr_a', email: 'a@example.com' }, { id: 'usr_b', email: 'b@example.com' }, { id: 'usr_c', email: 'c@example.com' }],
  settings: { usr_a: { automation: true, approvalFirst: true, blockedTopics: ['Refunds'] } }, // no channels key, as older versions wrote it
  knowledge: { usr_a: 'About: videos\n\n## Prices\nHoodie: \u20b91,299' },
  connections: [{ userId: 'usr_a', igUserId: 'ig1', username: 'maker', tokenEnc: encrypt('t', KEY), connectedAt: ago(1e6) }],
  waConnections: [{ userId: 'usr_a', phoneNumberId: 'pn1', wabaId: 'waba1', tokenEnc: encrypt('t', KEY), connectedAt: ago(1e6) }, { userId: 'usr_c', phoneNumberId: 'pn2', wabaId: 'waba2', tokenEnc: encrypt('t', KEY), connectedAt: ago(1e6) }],
  ytConnections: [{ userId: 'usr_a', channelId: 'me', title: 'Maker', refreshEnc: encrypt('r', KEY), connectedAt: ago(1e6) }],
  events: [
    { id: 'evt_o1', userId: 'usr_a', type: 'comment', sourceId: 'x1', commentId: 'x1', username: 'old', text: 'hoodie?', status: 'draft', draft: 'Old draft', replyText: 'Old draft', receivedAt: ago(5000) },
    { id: 'evt_o2', userId: 'usr_a', type: 'dm', igsid: '9', sourceId: 'x2', username: 'old', text: 'hoodie?', status: 'error', replyText: 'Tried', error: 'code=190', receivedAt: ago(5000) },
    { id: 'evt_o3', userId: 'usr_a', type: 'comment', sourceId: 'x3', username: 'old', text: 'hoodie?', status: 'sending', holdUntil: null, sentText: 'Half', receivedAt: ago(5000) },
    { id: 'evt_o4', userId: 'usr_a', type: 'outbound_dm', sourceId: 'x4', username: 'old', text: 'hi', status: 'sent', receivedAt: ago(5000) },
  ],
};

const CODE = 'PREVIEW-CODE';

async function client(email) {
  const r = await fetch(base + '/signin', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ email, code: CODE }) });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const post = async (p, body) => (await fetch(base + p, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body || {}) })).json();
  const load = async () => (await fetch(base + '/api/app', { headers: { cookie } })).json();
  const find = async (ok) => {
    for (let i = 0; i < 60; i++) { const hit = (await load()).items.find(ok); if (hit) return hit; await wait(50); }
    throw new Error('item never arrived. ' + JSON.stringify((await load()).items.map((x) => [x.name, x.text, x.status])) + out.slice(-600));
  };
  const seen = [];
  const listen = async () => {
    const abort = new AbortController();
    const res = await fetch(base + '/api/stream', { headers: { cookie }, signal: abort.signal });
    (async () => { const d = new TextDecoder(); let b = ''; try { for await (const c of res.body) { b += d.decode(c, { stream: true }); const parts = b.split('\n\n'); b = parts.pop(); parts.filter((x) => x.startsWith('data:')).forEach((x) => seen.push(JSON.parse(x.slice(5)))); } } catch (e) { /* closed */ } })();
    return () => abort.abort();
  };
  return { cookie, post, load, find, listen, seen, act: (id, name, p) => post('/api/app/item/' + id, Object.assign({ name }, p)) };
}
async function hook(channel, payload) {
  const raw = JSON.stringify(payload);
  const sig = 'sha256=' + crypto.createHmac('sha256', 'secret').update(raw).digest('hex');
  const r = await fetch(base + '/api/' + channel + '/webhook', { method: 'POST', headers: { 'x-hub-signature-256': sig }, body: raw });
  assert.equal(r.status, 200);
}
const comment = (id, text) => hook('instagram', { entry: [{ id: 'ig1', changes: [{ field: 'comments', value: { id, text, from: { id: 'f' + id, username: 'viewer' + id }, media: { id: 'm1' } } }] }] });
const sent = () => (fs.existsSync(SENT) ? fs.readFileSync(SENT, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);

test.before(async () => {
  fs.writeFileSync(path.join(dir, 'replylive.json'), JSON.stringify(seed));
  child = spawn(process.execPath, ['-r', path.join(__dirname, 'support/stub-fetch.js'), 'server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { PATH: process.env.PATH, PORT, DATA_DIR: dir, SENT_LOG: SENT, TOKEN_ENCRYPTION_KEY: KEY, META_APP_SECRET: 'secret', META_APP_ID: '1', ANTHROPIC_API_KEY: 'k', POLL_MS: '300', YT_POLL_MS: '1500', SIGNIN_CODE: CODE, GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', YOUTUBE_CLIENT_ID: 'x', YOUTUBE_CLIENT_SECRET: 'x' },
  });
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/healthz')).ok) return; } catch (e) { /* starting */ } await wait(50); }
  throw new Error('server did not start\n' + out);
});
test.after(() => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

test('search engines get robots, a sitemap and one address, and unknown pages are a 404', async () => {
  const get = async (p) => { const r = await fetch(base + p); return { status: r.status, type: r.headers.get('content-type'), text: await r.text() }; };
  const robots = await get('/robots.txt');
  assert.match(robots.type, /^text\/plain/);
  assert.match(robots.text, /^Sitemap: https:\/\/app\.143\.lat\/sitemap\.xml$/m);
  const map = await get('/sitemap.xml');
  assert.match(map.type, /^application\/xml/);
  const home = map.text.match(/<loc>(.+?)<\/loc>/)[1];
  assert.ok((await get('/')).text.includes(`<link rel="canonical" href="${home}">`));
  const lost = await get('/no-such-page?x=<b>');
  assert.equal(lost.status, 404);
  assert.match(lost.text, /You opened <bdi>\/no-such-page<\/bdi>/);
  assert.match(lost.text, /href="\/signin"/);
  assert.ok(!(await get("/<i>'x")).text.includes('<i>'));
  assert.equal((await get('//evil.example/x')).status, 404);
  assert.equal((await get('/app/social.png')).type, 'image/png');
});

test('sign in needs the access code, and a wrong code opens nothing', async () => {
  const page = await (await fetch(base + '/signin')).text();
  assert.match(page, /name="code"/);
  assert.match(page, /checked on the server/);
  assert.ok(!page.includes('Anyone who types your email'));
  const post = (body) => fetch(base + '/signin', { method: 'POST', redirect: 'manual', body: new URLSearchParams(body) });
  const wrong = await post({ email: 'a@example.com', code: 'not-the-code' });
  assert.equal(wrong.status, 302);
  assert.match(wrong.headers.get('location'), /^\/signin\?error=That%20access%20code%20is%20not%20right\.&email=a%40example\.com$/);
  assert.equal(wrong.headers.get('set-cookie'), null);
  const none = await post({ email: 'a@example.com' });
  assert.equal(none.headers.get('set-cookie'), null);
  const right = await post({ email: 'a@example.com', code: ' preview-code ' });
  assert.equal(right.status, 302);
  assert.equal(right.headers.get('location'), '/dashboard');
  assert.match(right.headers.get('set-cookie'), /^rl_session=/);
  assert.match(await (await fetch(base + '/signin?error=That%20access%20code%20is%20not%20right.')).text(), /That access code is not right\./);
});

test('a DM that is only a photo is named as a photo and waits for him to say what to answer', async () => {
  const before = sent().length;
  await hook('instagram', { entry: [{ id: 'ig1', messaging: [{ sender: { id: 'photo-sender-1' }, message: { mid: 'mid-photo-1', attachments: [{ type: 'image', payload: { url: 'https://cdn.example/x.jpg' } }] } }] }] });
  const a = await client('a@example.com');
  const item = await a.find((i) => i.text === '(photo, no text)');
  assert.equal(item.status, 'fact');
  assert.match(item.question, /photo with no words/);
  assert.equal(item.draft, undefined);
  await wait(200);
  assert.equal(sent().length, before, 'nothing may be sent for a message with no words');
});

test('the legal pages open without signing in, and every footer links to them', async () => {
  const get = async (p) => { const r = await fetch(base + p); return { status: r.status, text: await r.text() }; };
  const footers = [await get('/'), await get('/signin'), await get('/no-such-page')];
  for (const [path, title] of [['/privacy', 'Privacy policy'], ['/terms', 'Terms of service'], ['/data-deletion', 'Delete your data']]) {
    const page = await get(path);
    assert.equal(page.status, 200);
    assert.ok(page.text.includes(`<h1>${title}</h1>`), path);
    for (const f of footers) assert.ok(f.text.includes(`href="${path}"`), path);
  }
  assert.match((await get('/privacy')).text, /uses YouTube API Services/);
});

test('signed out calls get 401, and nobody can touch another account', async () => {
  assert.equal((await fetch(base + '/api/app')).status, 401);
  assert.equal((await fetch(base + '/api/app/item/evt_o1', { method: 'POST' })).status, 401);
  const b = await client('b@example.com');
  assert.equal((await b.load()).items.length, 0);
  assert.equal((await b.act('evt_o1', 'approve', { text: 'stolen' })).ok, false);
});

test('messages from the old version are carried over, and half sent ones say so', async () => {
  const a = await client('a@example.com');
  const items = Object.fromEntries((await a.load()).items.map((i) => [i.id, i]));
  assert.equal(items.evt_o1.status, 'ready');
  assert.equal(items.evt_o1.draft, 'Old draft');
  assert.equal(items.evt_o2.status, 'failed');
  assert.equal(items.evt_o2.draft, 'Tried');
  assert.match(items.evt_o2.reason, /connect Instagram again/i);
  assert.equal(items.evt_o3.status, 'failed');
  assert.match(items.evt_o3.reason, /restarted/);
  assert.equal(items.evt_o4, undefined);
});

test('a comment is drafted with real sources, and sends once the moment it is approved', async () => {
  const a = await client('a@example.com');
  await comment('1', 'hoodie kitne ka hai');
  await comment('1', 'hoodie kitne ka hai');
  const it = await a.find((i) => i.name === 'viewer1' && i.status === 'ready');
  assert.equal(it.where, 'Reel: Winter hoodie drop');
  assert.equal(it.draft, 'Hoodie \u20b91,299 ka hai.');
  assert.deepEqual(it.sources, [{ section: 'Prices', line: 'Hoodie: \u20b91,299', words: 'Hoodie \u20b91,299' }]);
  assert.ok((await a.act(it.id, 'approve', { text: 'Final' })).ok);
  assert.equal((await a.act(it.id, 'approve', { text: 'Final' })).ok, false);
  assert.equal((await a.act(it.id, 'undo')).ok, false, 'there is no window to undo in any more');
  assert.equal((await a.find((i) => i.id === it.id && i.status === 'sent')).status, 'sent');
  assert.deepEqual(sent().filter((s) => /\/1\/replies$/.test(s.to)).map((s) => s.body.message), ['Final']);
});

test('a blocked topic never reaches the browser with a draft', async () => {
  const a = await client('a@example.com');
  const stop = await a.listen();
  await comment('2', 'refund kab aayega');
  await comment('3', 'mujhe amount wapas chahiye');
  for (const n of ['viewer2', 'viewer3']) assert.equal((await a.find((i) => i.name === n && i.status === 'blocked')).topic, 'Refunds');
  await wait(100);
  stop();
  const shown = a.seen.filter((m) => m.kind === 'item' && /viewer[23]/.test(m.item.name));
  assert.ok(shown.length >= 2);
  assert.ok(shown.every((m) => !m.item.draft), JSON.stringify(shown));
});

test('live questions group only when they ask the same thing, and one reply is posted', async () => {
  const a = await client('a@example.com');
  const stop = await a.listen();
  const g = await a.find((i) => i.kind === 'live' && i.people && i.status === 'ready');
  const all = (await a.load()).items.filter((i) => i.kind === 'live');
  assert.deepEqual(g.people.map((p) => p.name).sort(), ['Aman', 'Ritika']);
  assert.ok(all.some((i) => i.name === 'Joel'));
  assert.ok(!all.some((i) => i.name === 'Old'));
  assert.equal((await a.load()).state.live.title, 'Editing your clips');
  assert.equal((await a.find((i) => i.name === 'Bikash')).where, 'Video: Colour in 10 minutes');
  await a.act(g.id, 'approve', { text: g.draft });
  await wait(5300);
  stop();
  assert.equal(sent().filter((s) => /liveChat/.test(s.to)).length, 1);
});

test('switches, private replies, WhatsApp and expired logins', async () => {
  const a = await client('a@example.com');
  assert.equal((await a.post('/api/app/settings', { blockedTopics: ['x'.repeat(61)] })).ok, false);
  await a.post('/api/app/settings', { approvalFirst: false, automation: 'yes', junk: 1 });
  await hook('whatsapp', { entry: [{ changes: [{ value: { metadata: { phone_number_id: 'pn1' }, contacts: [{ wa_id: '91', profile: { name: 'Joseph' } }], messages: [{ id: 'w1', from: '91', timestamp: String(Math.floor(Date.now() / 1000)), text: { body: 'hoodie price' } }] } }] }] });
  const w = await a.find((i) => i.name === 'Joseph' && i.status === 'sent');
  assert.equal(w.auto, true);
  await a.post('/api/app/settings', { automation: false });
  assert.equal((await a.find((i) => i.id === w.id)).status, 'sent', 'a sent reply is not pulled back');
  assert.deepEqual((await a.load()).state.settings, { automation: false, approvalFirst: false, blockedTopics: ['Refunds'], channels: {} });

  await comment('4', 'hoodie size?');
  const c = await a.find((i) => i.name === 'viewer4');
  assert.equal(c.status, 'new');
  assert.ok((await a.act(c.id, 'private', { text: 'In your DM' })).ok);
  assert.ok((await a.act('evt_o1', 'approve', { text: 'EXPIRED' })).ok);
  await wait(400);
  assert.deepEqual(sent().filter((s) => s.body.recipient && s.body.recipient.comment_id).map((s) => s.body.message.text), ['In your DM']);
  const bad = await a.find((i) => i.id === 'evt_o1' && i.status === 'failed');
  assert.equal(bad.status, 'failed');
  assert.equal(bad.draft, 'EXPIRED');
  assert.equal((await a.load()).state.channels.instagram.problem, 'Login expired');
  assert.equal(sent().filter((s) => s.body.text && s.body.to === '91').length, 1, 'the WhatsApp reply went out at once, before automation was switched off');

  const r = await a.post('/api/whatsapp/disconnect');
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal((await a.load()).state.channels.whatsapp.connected, false);
});

test('a WhatsApp template is created through Meta, listed from Meta, and sent to a number', async () => {
  const a = await client('c@example.com');
  const list = await a.post('/api/app/templates', {});
  assert.ok(list.ok, JSON.stringify(list));
  assert.equal(list.templates.length, 1);
  assert.equal(list.templates[0].name, 'order_update');
  assert.equal(list.templates[0].status, 'APPROVED');
  assert.equal(list.templates[0].body, 'Hi! We will get back to you shortly.');

  const bad = await a.post('/api/app/template-create', { name: 'Bad Name', language: 'en_US', category: 'UTILITY', body: 'x' });
  assert.equal(bad.ok, false, 'a name with a space is refused before Meta sees it');

  const made = await a.post('/api/app/template-create', { name: 'order_update_2', language: 'en_US', category: 'UTILITY', body: 'Hello from ReplyLive.' });
  assert.ok(made.ok, JSON.stringify(made));
  assert.equal(made.status, 'PENDING');
  const created = sent().find((x) => x.to === '/message_templates');
  assert.equal(created.body.name, 'order_update_2');
  assert.equal(created.body.components[0].text, 'Hello from ReplyLive.');

  const sentBad = await a.post('/api/app/template-send', { name: 'order_update', language: 'en_US', to: '12' });
  assert.equal(sentBad.ok, false, 'a short number is refused before Meta sees it');

  const out = await a.post('/api/app/template-send', { name: 'order_update', language: 'en_US', to: '+91 82210 16809' });
  assert.ok(out.ok, JSON.stringify(out));
  assert.equal(out.to, '918221016809');
  const after = await a.post('/api/app/templates', {});
  assert.equal(after.sends.length, 1);
  assert.equal(after.sends[0].name, 'order_update');
  assert.equal(after.sends[0].status, 'sent');
  const wa = sent().find((x) => /\/pn2\/messages$/.test(x.to) && x.body.type === 'template');
  assert.equal(wa.body.template.name, 'order_update');
  assert.equal(wa.body.template.language.code, 'en_US');
});

test('the information box saves, and a question can be tried', async () => {
  const b = await client('b@example.com');
  assert.equal((await b.load()).state.onboarded, false);
  assert.ok((await b.post('/api/app/info', { sections: [{ title: 'Prices', text: 'Hoodie: \u20b91,299' }] })).ok);
  assert.equal((await b.load()).state.info.find((s) => s.title === 'Prices').text, 'Hoodie: \u20b91,299');
  const t = await b.post('/api/app/try', { question: 'hoodie price?' });
  assert.equal(t.status, 'ready');
  assert.equal(t.sources.length, 1);
  assert.equal((await b.post('/api/app/info', { sections: [{ title: 'Prices', text: 'x'.repeat(20001) }] })).ok, false);
  await b.post('/api/app/done');
  assert.equal((await b.load()).state.onboarded, true);
  for (const p of ['/dashboard', '/api/whatsapp/connect', '/signin?error=bad%3Cb%3E']) {
    const html = await (await fetch(base + p, { headers: p.startsWith('/signin') ? {} : { cookie: b.cookie } })).text();
    assert.match(html, /<html/, p);
    assert.ok(!html.includes('bad<b>'));
  }
});

test('a draft that promises to send something later becomes a question, unless the creator said it', () => {
  const read = (reply, o) => ai.parseDraft(JSON.stringify({ topic: null, grounded: true, reply, sources: [] }), Object.assign({ info: '' }, o));
  assert.equal(read('I\u2019ll send you the details soon.').grounded, false);
  const promise = read('I will send you the details soon.');
  assert.equal(promise.grounded, false);
  assert.match(promise.question, /^The draft promised to send something later/);
  assert.equal(read('I will send the list on Friday.', { fact: "Say I'll send the list on Friday" }).grounded, true);
  assert.equal(read('A Sony ZV-E10 with a 16 mm lens.').grounded, true);
});

test('Delete my data needs the word, then removes that account and nobody else', async () => {
  const gone = await client('leaving@example.com');
  const stays = await client('staying@example.com');
  for (const c of [gone, stays]) await c.post('/api/app/info', { sections: [{ title: 'Prices', text: 'Shoes: 900' }] });
  const knows = async (c) => /Shoes/.test(JSON.stringify(await c.load()));
  const erase = (confirm) => fetch(base + '/api/account/delete', { method: 'POST', redirect: 'manual', headers: { cookie: gone.cookie }, body: new URLSearchParams({ confirm }) });
  assert.match((await erase('yes')).headers.get('location'), /^\/dashboard\?kind=bad&msg=Type%20delete/);
  assert.ok(await knows(gone));
  const done = await erase(' Delete ');
  assert.equal(done.headers.get('location'), '/deleted');
  assert.match(done.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await fetch(base + '/api/app', { headers: { cookie: gone.cookie } })).status, 401);
  assert.ok(await knows(stays));
  assert.ok(!(await knows(await client('leaving@example.com'))));
  assert.match(await (await fetch(base + '/deleted')).text(), /<h1>Your data is deleted<\/h1>/);
});

test('half written model output never leaks, and praise is recognised', () => {
  assert.equal(ai.partialReply('{"topic": "Refunds", "grounded": true, "reply": "Sure'), '');
  assert.equal(ai.partialReply('{"topic": null, "grounded": false, "reply": "Sure'), '');
  assert.equal(ai.partialReply('{"topic": null, "grounded": true, "section": "", "reply": "Say \\"hi\\" \\u20'), 'Say "hi" ');
  assert.throws(() => ai.parseDraft('{"topic": null, "reply": "cut o', { info: '' }));
  assert.ok(isPraise('Bahut badhiya bhai \ud83d\udd25'));
  assert.ok(!isPraise('123'));
  assert.ok(!isPraise('nice, price?'));
  assert.notEqual(R.liveKey('hoodie price?'), R.liveKey('course price?'));
  assert.deepEqual(R.joinSources('A b c', [{ line: 'x', words: 'A' }, { line: 'x', words: 'b' }]), [{ line: 'x', words: 'A b' }]);
});
