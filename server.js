'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { loadEnv, env, required } = require('./lib/env');
loadEnv();

const { Store } = require('./lib/store');
const { encrypt, decrypt } = require('./lib/crypto');
const meta = require('./lib/meta');
const ai = require('./lib/ai');
const views = require('./lib/views');

const PORT = Number(env('PORT', '8099'));
const HOST = env('HOST', '127.0.0.1');
const DATA_DIR = env('DATA_DIR', path.join(__dirname, 'data'));
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_COOKIE = 'rl_session';

const store = new Store(path.join(DATA_DIR, 'replylive.json'));

function tokenKey() {
  const k = env('TOKEN_ENCRYPTION_KEY');
  if (!k) throw new Error('TOKEN_ENCRYPTION_KEY is not set');
  return k;
}

function configState() {
  const appId = env('META_APP_ID');
  const secret = env('META_APP_SECRET');
  const redirect = env('INSTAGRAM_REDIRECT_URI');
  const configId = env('INSTAGRAM_CONFIG_ID');
  const missing = [];
  if (!appId) missing.push('META_APP_ID');
  if (!secret) missing.push('META_APP_SECRET');
  if (!redirect) missing.push('INSTAGRAM_REDIRECT_URI');
  if (!configId) missing.push('INSTAGRAM_CONFIG_ID');
  if (missing.length) {
    return {
      ready: false,
      reason: 'The Instagram login is not configured on the server yet (missing ' + missing.join(', ') + ').',
      missing,
    };
  }
  return { ready: true, missing: [] };
}

// ---------------------------------------------------------------- live updates (SSE)
const streams = new Map(); // userId -> Set(res)

function push(userId, payload) {
  const set = streams.get(userId);
  if (!set || !set.size) return false;
  const data = 'data: ' + JSON.stringify(payload) + '\n\n';
  for (const res of set) {
    try {
      res.write(data);
    } catch (e) {
      /* client gone */
    }
  }
  return true;
}

// Push one rendered activity card. Records tShown the first time a client actually got it.
function pushEvent(userId, event, isNew) {
  const html = views.eventCard(event);
  const ok = push(userId, { kind: isNew ? 'new' : 'update', id: event.id, html, counts: store.countsFor(userId) });
  if (ok && !event.tShown) {
    store.updateEvent(event.id, { tShown: Date.now() });
  }
  return ok;
}

function hasLiveClient(userId) {
  const set = streams.get(userId);
  return !!(set && set.size);
}

// ---------------------------------------------------------------- http helpers
function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie;
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function isHttps(req) {
  return (req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

function sessionCookie(req, value, maxAge) {
  const bits = [
    SESSION_COOKIE + '=' + encodeURIComponent(value),
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=' + (maxAge === undefined ? 60 * 60 * 24 * 14 : maxAge),
  ];
  if (isHttps(req)) bits.push('Secure');
  return bits.join('; ');
}

function currentUser(req) {
  const cookies = parseCookies(req);
  return store.sessionUser(cookies[SESSION_COOKIE]);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > (limit || 1024 * 1024)) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseForm(buf, contentType) {
  const text = buf.toString('utf8');
  if ((contentType || '').includes('application/json')) {
    try {
      return JSON.parse(text || '{}');
    } catch (e) {
      return {};
    }
  }
  const out = {};
  const params = new URLSearchParams(text);
  for (const [k, v] of params.entries()) {
    if (k in out) {
      if (Array.isArray(out[k])) out[k].push(v);
      else out[k] = [out[k], v];
    } else out[k] = v;
  }
  return out;
}

function send(res, status, body, headers) {
  const h = Object.assign({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }, headers || {});
  res.writeHead(status, h);
  res.end(body);
}

function sendHtml(res, status, html, headers) {
  send(res, status, html, Object.assign({ 'content-type': 'text/html; charset=utf-8' }, headers || {}));
}

function redirect(res, location, headers) {
  send(res, 302, '', Object.assign({ location }, headers || {}));
}

function sendJson(res, status, obj) {
  send(res, status, JSON.stringify(obj), { 'content-type': 'application/json; charset=utf-8' });
}

function requireUser(req, res) {
  const user = currentUser(req);
  if (!user) {
    redirect(res, '/signin');
    return null;
  }
  return user;
}

// ---------------------------------------------------------------- instagram work
const oauthStates = new Map();

function newState(userId) {
  const s = crypto.randomBytes(24).toString('hex');
  oauthStates.set(s, { userId, exp: Date.now() + 15 * 60 * 1000 });
  for (const [k, v] of oauthStates) if (v.exp < Date.now()) oauthStates.delete(k);
  return s;
}

function connToken(conn) {
  if (!conn || !conn.tokenEnc) return null;
  return decrypt(conn.tokenEnc, tokenKey());
}

function connectionForIgId(igId) {
  return (
    store.data.connections.find((c) => !c.disconnectedAt && String(c.igUserId) === String(igId)) || null
  );
}

async function sendApprovedReply(event, user, text) {
  const conn = store.connection(user.id);
  if (!conn) return store.updateEvent(event.id, { status: 'error', error: 'no connected Instagram account' });
  const token = connToken(conn);
  if (!token) return store.updateEvent(event.id, { status: 'error', error: 'stored token could not be read' });
  try {
    if (event.type === 'dm') {
      const body = await meta.sendMessage(conn.igUserId, event.igsid, text, token);
      const mid = body.message_id || body.id || null;
      const sentRecord = store.addEvent({
        userId: user.id,
        type: 'outbound_dm',
        sourceId: 'out:' + (mid || Date.now()),
        igsid: event.igsid,
        username: event.username || event.igsid,
        text,
        messageId: mid,
        status: 'sent',
        source: 'agent',
        tReceived: Date.now(),
        result: 'DM sent to @' + (event.username || event.igsid) + ' · message_id ' + (mid || '(none returned)'),
      });
      pushEvent(user.id, sentRecord, true);
      return store.updateEvent(event.id, {
        status: 'sent',
        replyText: text,
        sentAt: new Date().toISOString(),
        error: null,
        result: 'Replied in DM · message_id ' + (mid || '(none returned)'),
      });
    }
    const body = await meta.replyToComment(event.commentId, text, token);
    return store.updateEvent(event.id, {
      status: 'sent',
      replyText: text,
      sentAt: new Date().toISOString(),
      error: null,
      result: 'Public reply posted · comment id ' + (body.id || '(none returned)'),
    });
  } catch (err) {
    const summary = meta.errorSummary(err);
    console.error('send failed', event.id, summary);
    return store.updateEvent(event.id, {
      status: 'error',
      replyText: text,
      error: summary,
    });
  }
}

async function draftForEvent(event, user) {
  const settings = store.settings(user.id);
  const conn = store.connection(user.id);
  const knowledge = store.knowledge(user.id);
  try {
    const draft = await ai.draftReply({
      knowledge,
      blockedTopics: settings.blockedTopics,
      username: conn ? conn.username : '',
      text: event.text,
      kind: event.type === 'dm' ? 'dm' : 'comment',
      storyReply: !!(event.storyReply || /reply to your story/i.test(event.text || '')),
    });
    const patch = {
      draft: draft.reply,
      replyText: draft.reply,
      draftNote: draft.note || '',
      grounded: draft.grounded === true,
      draftModel: draft.model || null,
      status: 'draft',
      tDraft: Date.now(),
    };
    const updated = store.updateEvent(event.id, patch);
    pushEvent(user.id, updated, false);
    if (!settings.approvalFirst) {
      const sent = await sendApprovedReply(updated, user, draft.reply);
      pushEvent(user.id, sent, false);
    }
    return updated;
  } catch (err) {
    const detail = err.aiError ? 'AI error: ' + (err.detail || err.message) : 'AI error: ' + err.message;
    console.error('draft failed', event.id, detail);
    const failed = store.updateEvent(event.id, { status: 'error', error: detail });
    pushEvent(user.id, failed, false);
    return failed;
  }
}

async function handleWebhookPayload(payload) {
  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  for (const entry of entries) {
    const igId = entry && entry.id;
    const conn = connectionForIgId(igId);
    const user = conn ? store.getUser(conn.userId) : null;
    if (!conn || !user) {
      store.data.meta.unmatched = (store.data.meta.unmatched || 0) + 1;
      store.save();
      console.warn('webhook for unknown instagram account', String(igId).slice(0, 12));
      continue;
    }

    const changes = Array.isArray(entry.changes) ? entry.changes : [];
    for (const change of changes) {
      const field = change && change.field;
      if (field !== 'comments' && field !== 'live_comments') continue;
      const values = Array.isArray(change.value) ? change.value : [change.value];
      for (const value of values) {
        if (!value || !value.id) continue;
        const fromId = value.from && value.from.id ? String(value.from.id) : '';
        if (fromId && fromId === String(conn.igUserId)) continue; // our own reply
        const sourceId = 'comment:' + value.id;
        if (store.findEventBySource(sourceId)) continue;
        const settings = store.settings(user.id);
        const praise = isPraise(value.text);
        const event = store.addEvent({
          userId: user.id,
          type: field === 'live_comments' ? 'live_comment' : 'comment',
          sourceId,
          commentId: String(value.id),
          igsid: fromId,
          username: (value.from && value.from.username) || 'unknown',
          text: (value.text || '').slice(0, 2000),
          mediaId: value.media && value.media.id ? String(value.media.id) : null,
          mediaType: value.media && value.media.media_product_type ? String(value.media.media_product_type) : null,
          status: !settings.automation ? 'received' : praise ? 'skipped' : 'drafting',
          draftNote: praise ? 'Simple praise, left alone.' : null,
          source: 'webhook',
          tReceived: Date.now(),
          rawTime: value.created_time || null,
        });
        pushEvent(user.id, event, true);
        if (settings.automation && !praise) {
          draftForEvent(event, user).catch((e) => console.error('draft task failed', e.message));
        } else {
          store.updateEvent(event.id, { draftNote: 'Automation is off, so nothing was drafted.' });
          pushEvent(user.id, store.getEvent(event.id), false);
        }
      }
    }

    const messaging = Array.isArray(entry.messaging) ? entry.messaging : [];
    for (const msg of messaging) {
      const m = msg && msg.message;
      if (!m) continue;
      if (m.is_echo) continue;
      const senderId = msg.sender && msg.sender.id ? String(msg.sender.id) : '';
      if (!senderId || senderId === String(conn.igUserId)) continue;
      const sourceId = 'dm:' + (m.mid || senderId + ':' + (msg.timestamp || ''));
      if (store.findEventBySource(sourceId)) continue;
      const settings = store.settings(user.id);
      const story = m.reply_to && m.reply_to.story ? m.reply_to.story : null;
      const fallbackText = story
        ? '(reply to your story, no text)'
        : m.attachments
          ? '(attachment, no text)'
          : '';
      const event = store.addEvent({
        userId: user.id,
        type: 'dm',
        sourceId,
        igsid: senderId,
        username: 'igsid ' + senderId.slice(-6),
        storyReply: story,
        text: (m.text || fallbackText).slice(0, 2000),
        messageId: m.mid || null,
        status: settings.automation ? 'drafting' : 'received',
        source: 'webhook',
        tReceived: Date.now(),
        rawTime: msg.timestamp ? new Date(Number(msg.timestamp)).toISOString() : null,
      });
      pushEvent(user.id, event, true);
      if (settings.automation) {
        draftForEvent(event, user).catch((e) => console.error('draft task failed', e.message));
      } else {
        store.updateEvent(event.id, { draftNote: 'Automation is off, so nothing was drafted.' });
        pushEvent(user.id, store.getEvent(event.id), false);
      }
    }
  }
}

// ---------------------------------------------------------------- routing
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };

function serveStatic(req, res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const full = path.join(PUBLIC_DIR, rel);
  if (!full.startsWith(PUBLIC_DIR)) return false;
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return false;
  const ext = path.extname(full).toLowerCase();
  const headers = { 'content-type': MIME[ext] || 'application/octet-stream' };
  if (ext === '.html') headers['cache-control'] = 'no-cache';
  send(res, 200, fs.readFileSync(full), headers);
  return true;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname.replace(/\/+$/, '') || '/';

  try {
    // ---- health
    if (p === '/healthz') return sendJson(res, 200, { ok: true, uptime: process.uptime() });

    // ---- webhook (Meta calls these; no session)
    if (p === '/api/instagram/webhook') {
      if (req.method === 'GET') {
        const mode = url.searchParams.get('hub.mode');
        const token = url.searchParams.get('hub.verify_token');
        const challenge = url.searchParams.get('hub.challenge');
        const expected = env('INSTAGRAM_WEBHOOK_VERIFY_TOKEN');
        if (mode === 'subscribe' && expected && token === expected) {
          console.log('webhook verification ok');
          return send(res, 200, challenge || '', { 'content-type': 'text/plain' });
        }
        console.warn('webhook verification failed');
        return send(res, 403, 'verification failed', { 'content-type': 'text/plain' });
      }
      if (req.method === 'POST') {
        const raw = await readBody(req, 2 * 1024 * 1024);
        const sig = meta.verifySignature(raw, req.headers['x-hub-signature-256']);
        if (!sig.ok) {
          console.warn('webhook rejected:', sig.reason);
          return send(res, 401, 'invalid signature', { 'content-type': 'text/plain' });
        }
        let payload = {};
        try {
          payload = JSON.parse(raw.toString('utf8') || '{}');
        } catch (e) {
          return send(res, 400, 'bad json', { 'content-type': 'text/plain' });
        }
        send(res, 200, 'EVENT_RECEIVED', { 'content-type': 'text/plain' });
        handleWebhookPayload(payload).catch((e) => console.error('webhook processing failed', e.message));
        return;
      }
      return send(res, 405, 'method not allowed');
    }

    // ---- sign in / out
    if (p === '/signin' && req.method === 'GET') {
      if (currentUser(req)) return redirect(res, '/dashboard');
      return sendHtml(res, 200, views.signinPage({ error: url.searchParams.get('error'), email: url.searchParams.get('email') }));
    }
    if (p === '/signin.html') return redirect(res, '/signin');
    if (p === '/signin' && req.method === 'POST') {
      const body = parseForm(await readBody(req), req.headers['content-type']);
      const email = String(body.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) {
        return redirect(res, '/signin?error=' + encodeURIComponent('That email does not look right. Use an address like you@example.com.') + '&email=' + encodeURIComponent(email));
      }
      let user = store.findUserByEmail(email);
      if (!user) user = store.createUser(email);
      const token = store.createSession(user.id);
      return redirect(res, '/dashboard', { 'set-cookie': sessionCookie(req, token) });
    }
    if (p === '/signout' && req.method === 'POST') {
      const cookies = parseCookies(req);
      if (cookies[SESSION_COOKIE]) store.deleteSession(cookies[SESSION_COOKIE]);
      return redirect(res, '/', { 'set-cookie': sessionCookie(req, '', 0) });
    }

    // ---- dashboard
    if (p === '/dashboard' && req.method === 'GET') {
      const user = currentUser(req);
      if (!user) return redirect(res, '/signin');
      const conn = store.connection(user.id);
      const settings = store.settings(user.id);
      const notices = url.searchParams.get('msg') || '';
      const noticeKind = url.searchParams.get('kind') || '';
      return sendHtml(
        res,
        200,
        views.dashboardPage({
          user,
          conn,
          settings,
          knowledge: store.knowledge(user.id),
          events: store.eventsFor(user.id, 60),
          counts: store.countsFor(user.id),
          notices,
          noticeKind,
          configState: configState(),
        })
      );
    }

    // ---- settings + knowledge
    if (p === '/api/settings' && req.method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      const body = parseForm(await readBody(req), req.headers['content-type']);
      const blocked = String(body.blockedTopics || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20);
      const before = store.settings(user.id).automation;
      const saved = store.updateSettings(user.id, {
        automation: body.automation === 'on',
        approvalFirst: body.approvalFirst === 'on',
        blockedTopics: blocked,
      });
      // Turning automation back on drafts anything that arrived while it was off.
      let drafted = 0;
      if (saved.automation && !before) {
        const waiting = store.eventsFor(user.id, 60).filter((e) => e.status === 'received' && !e.draft);
        for (const e of waiting) {
          store.updateEvent(e.id, { status: 'drafting' });
          pushEvent(user.id, store.getEvent(e.id), false);
          draftForEvent(store.getEvent(e.id), user).catch((err) => console.error('catch-up draft failed', err.message));
          drafted++;
        }
      }
      const note = drafted ? 'Controls saved. Drafting ' + drafted + ' item(s) that arrived while automation was off.' : 'Controls saved.';
      return redirect(res, '/dashboard?kind=ok&msg=' + encodeURIComponent(note));
    }

    if (p === '/api/knowledge' && req.method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      const body = parseForm(await readBody(req), req.headers['content-type']);
      store.setKnowledge(user.id, String(body.knowledge || ''));
      return redirect(res, '/dashboard?kind=ok&msg=' + encodeURIComponent('Information saved. New replies use it from now on.'));
    }

    // ---- instagram connect / callback / disconnect
    if (p === '/api/instagram/connect' && req.method === 'GET') {
      const user = requireUser(req, res);
      if (!user) return;
      const cfg = configState();
      if (!cfg.ready) {
        return sendHtml(res, 503, views.errorPage({ title: 'Instagram login is not configured yet', message: cfg.reason }));
      }
      const state = newState(user.id);
      try {
        return redirect(res, meta.loginDialogUrl(state));
      } catch (err) {
        return sendHtml(res, 500, views.errorPage({ title: 'Could not start the Instagram login', message: err.message }));
      }
    }

    if (p === '/api/instagram/callback' && req.method === 'GET') {
      const user = requireUser(req, res);
      if (!user) return;
      const err = url.searchParams.get('error');
      const errDesc = url.searchParams.get('error_description') || url.searchParams.get('error_reason');
      if (err) {
        return sendHtml(
          res,
          400,
          views.errorPage({
            title: 'Instagram login was not completed',
            message: 'Meta returned an error instead of a code, so nothing was connected.',
            details: err + (errDesc ? ': ' + errDesc : ''),
          })
        );
      }
      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');
      const entry = state ? oauthStates.get(state) : null;
      if (!code) {
        return sendHtml(res, 400, views.errorPage({ title: 'No code in the callback', message: 'Meta did not send an authorization code back to this URL.' }));
      }
      if (!entry || entry.userId !== user.id) {
        return sendHtml(res, 400, views.errorPage({ title: 'Login state did not match', message: 'This callback was not started from your dashboard session, or it expired. Start the connection again from the dashboard.' }));
      }
      oauthStates.delete(state);
      try {
        const tok = await meta.exchangeCode(code);
        const accounts = await meta.assignedInstagramAccounts(tok.access_token);
        if (!accounts.length) {
          return sendHtml(
            res,
            400,
            views.errorPage({
              title: 'Login worked, but no Instagram account was shared',
              message: 'Meta returned an access token, but this business portfolio has no Instagram professional account assigned to the app. Share the account with the app in the dashboard and connect again.'
            })
          );
        }
        const igId = String(accounts[0].id);
        let profile = {};
        try {
          profile = await meta.instagramAccount(igId, tok.access_token);
        } catch (e) {
          profile = {};
        }
        let subscribed = true;
        let subscribeError = null;
        try {
          await meta.subscribeApp(igId, tok.access_token);
        } catch (e) {
          subscribed = false;
          subscribeError = meta.errorSummary(e);
        }
        store.setConnection({
          userId: user.id,
          igUserId: igId,
          username: profile.username || accounts[0].username || null,
          name: profile.name || null,
          businessId: null,
          configId: env('INSTAGRAM_CONFIG_ID'),
          tokenEnc: encrypt(tok.access_token, tokenKey()),
          tokenLast4: String(tok.access_token).slice(-4),
          tokenType: tok.token_type || 'bearer',
          subscribed,
          subscribeError,
        });
        const note = subscribed
          ? 'Instagram connected.'
          : 'Instagram connected, but subscribing the account to webhooks failed: ' + subscribeError;
        return redirect(res, '/dashboard?kind=' + (subscribed ? 'ok' : 'bad') + '&msg=' + encodeURIComponent(note));
      } catch (e) {
        return sendHtml(
          res,
          400,
          views.errorPage({
            title: 'The token exchange failed',
            message: 'Meta refused the code exchange. The exact error is below; nothing was stored.',
            details: meta.errorSummary(e),
          })
        );
      }
    }

    if (p === '/api/instagram/disconnect' && req.method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      const conn = store.connection(user.id);
      let note = 'Disconnected. The stored token is deleted and automation for this account has stopped.';
      let kind = 'ok';
      if (conn) {
        const token = (() => {
          try {
            return connToken(conn);
          } catch (e) {
            return null;
          }
        })();
        if (token) {
          try {
            await meta.unsubscribeApp(conn.igUserId, token);
          } catch (e) {
            kind = 'bad';
            note = 'Disconnected on this server and the token is deleted. Meta also refused to remove the webhook subscription: ' + meta.errorSummary(e);
          }
        }
        store.clearConnection(user.id);
      }
      store.updateSettings(user.id, { automation: false });
      return redirect(res, '/dashboard?kind=' + kind + '&msg=' + encodeURIComponent(note));
    }

    // ---- event actions
    const evMatch = /^\/api\/event\/([A-Za-z0-9_]+)\/action$/.exec(p);
    if (evMatch && req.method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      const event = store.getEvent(evMatch[1], user.id);
      if (!event) return sendHtml(res, 404, views.errorPage({ title: 'That item is gone', message: 'This activity item does not exist on your account.' }));
      const body = parseForm(await readBody(req), req.headers['content-type']);
      const action = String(body.action || '');
      const text = String(body.text || '').trim().slice(0, 2000);
      const settings = store.settings(user.id);
      if (!settings.automation) {
        return redirect(res, '/dashboard?kind=bad&msg=' + encodeURIComponent('Automation is off, so nothing was sent. Turn automation on in Controls first.'));
      }
      if (action === 'reject') {
        const rejected = store.updateEvent(event.id, { status: 'rejected', error: null });
        pushEvent(user.id, rejected, false);
        return redirect(res, '/dashboard?kind=ok&msg=' + encodeURIComponent('Reply rejected. Nothing was posted.'));
      }
      if (!text) {
        return redirect(res, '/dashboard?kind=bad&msg=' + encodeURIComponent('The reply box was empty, so nothing was sent.'));
      }
      if (action === 'private') {
        const conn = store.connection(user.id);
        if (!conn) return redirect(res, '/dashboard?kind=bad&msg=' + encodeURIComponent('No Instagram account is connected.'));
        const token = connToken(conn);
        try {
          const out = await meta.sendPrivateReply(conn.igUserId, event.commentId, text, token);
          const withPrivate = store.updateEvent(event.id, {
            privateReply: { messageId: out.message_id || null, recipientId: out.recipient_id || null, sentAt: new Date().toISOString() },
          });
          pushEvent(user.id, withPrivate, false);
          const sentRecord = store.addEvent({
            userId: user.id,
            type: 'outbound_dm',
            sourceId: 'out:' + (out.message_id || Date.now()),
            igsid: out.recipient_id || event.igsid || null,
            username: event.username || 'commenter',
            text,
            messageId: out.message_id || null,
            status: 'sent',
            source: 'agent',
            tReceived: Date.now(),
            result: 'Private reply to @' + (event.username || 'commenter') + ' · message_id ' + (out.message_id || '(none returned)'),
          });
          pushEvent(user.id, sentRecord, true);
          return redirect(res, '/dashboard?kind=ok&msg=' + encodeURIComponent('Private reply sent · message_id ' + (out.message_id || '(none returned)')));
        } catch (e) {
          const summary = meta.errorSummary(e);
          const withErr = store.updateEvent(event.id, { privateReply: { error: summary, sentAt: new Date().toISOString() } });
          pushEvent(user.id, withErr, false);
          return redirect(res, '/dashboard?kind=bad&msg=' + encodeURIComponent('Private reply failed: ' + summary));
        }
      }
      if (action === 'approve') {
        const updated = await sendApprovedReply(event, user, text);
        pushEvent(user.id, updated, false);
        const ok = updated.status === 'sent';
        return redirect(
          res,
          '/dashboard?kind=' + (ok ? 'ok' : 'bad') + '&msg=' + encodeURIComponent(ok ? updated.result : 'Send failed: ' + updated.error)
        );
      }
      return redirect(res, '/dashboard?kind=bad&msg=' + encodeURIComponent('Unknown action.'));
    }

    // ---- live updates for the open dashboard
    if (p === '/api/stream' && req.method === 'GET') {
      const user = currentUser(req);
      if (!user) return sendJson(res, 401, { error: 'not signed in' });
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
      res.write('retry: 2000\n\n');
      if (!streams.has(user.id)) streams.set(user.id, new Set());
      streams.get(user.id).add(res);
      const events = store.eventsFor(user.id, 60);
      res.write(
        'data: ' +
          JSON.stringify({ kind: 'init', counts: store.countsFor(user.id), html: events.map(views.eventCard).join('') }) +
          '\n\n'
      );
      const ping = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch (e) {
          /* gone */
        }
      }, 20000);
      req.on('close', () => {
        clearInterval(ping);
        const set = streams.get(user.id);
        if (set) {
          set.delete(res);
          if (!set.size) streams.delete(user.id);
        }
      });
      return;
    }

    // ---- read-only state for checks
    if (p === '/api/state' && req.method === 'GET') {
      const user = currentUser(req);
      if (!user) return sendJson(res, 401, { error: 'not signed in' });
      const conn = store.connection(user.id);
      return sendJson(res, 200, {
        user: { id: user.id, email: user.email },
        connection: conn
          ? { igUserId: conn.igUserId, username: conn.username, subscribed: conn.subscribed, connectedAt: conn.connectedAt }
          : null,
        settings: store.settings(user.id),
        counts: store.countsFor(user.id),
        events: store.eventsFor(user.id, 50),
        config: configState(),
      });
    }

    // ---- static + fallbacks
    if (req.method === 'GET' && serveStatic(req, res, p)) return;
    if (p === '/favicon.ico') return send(res, 204, '');
    if (req.method === 'GET') {
      return sendHtml(res, 404, views.errorPage({ title: 'Page not found', message: 'That page does not exist on app.143.lat.' }));
    }
    return send(res, 405, 'method not allowed');
  } catch (err) {
    console.error('request failed', req.method, p, err.message);
    try {
      return sendHtml(res, 500, views.errorPage({ title: 'Something went wrong', message: 'The server hit an error while handling this request.', details: err.message }));
    } catch (e) {
      return send(res, 500, 'error');
    }
  }
});

// ---------------------------------------------------------------- delivery bridge
// Meta accepts and verifies our webhook but is not delivering comment/DM events for
// this app yet, so while a dashboard is open we also read new comments and DMs from
// the API. Same ingestion path and the same drafting as a webhook event.
const POLL_MS = Number(env('POLL_MS', '6000'));
let pollBusy = false;

// Simple praise is left alone, as the public page promises. Short, no question,
// and nothing but praise words or emoji.
function isPraise(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t) return false;
  if (t.length > 40) return false;
  if (t.indexOf('?') >= 0) return false;
  const words = t.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  const praise = new Set([
    'cool', 'nice', 'awesome', 'good', 'great', 'thanks', 'thank', 'you', 'love', 'loved', 'superb', 'amazing',
    'best', 'wow', 'super', 'mast', 'mastt', 'badhiya', 'badiya', 'bdiya', 'shandar', 'zabardast', 'op', 'fire',
    'lit', 'beautiful', 'perfect', 'excellent', 'bro', 'bhai', 'sir', 'ji', 'very', 'so', 'much', 'bahut', 'bohot',
  ]);
  const emojiOnly = /^[\p{Emoji_Presentation}\p{Emoji}\s]+$/u.test(t);
  if (emojiOnly) return true;
  if (!words.length) return false;
  return words.every((w) => praise.has(w));
}

// Only ingest things that are new since the account was connected (with a little slack),
// so opening the dashboard does not replay the creator's old inbox.
function isFresh(user, conn, isoOrSeconds) {
  if (!isoOrSeconds) return true;
  const t = typeof isoOrSeconds === 'number' ? isoOrSeconds * 1000 : Date.parse(isoOrSeconds);
  if (!t || Number.isNaN(t)) return true;
  const floor = Math.max(Date.parse(conn.connectedAt || 0) || 0, Date.now() - 2 * 60 * 60 * 1000);
  return t >= floor - 5 * 60 * 1000;
}

function looksSystem(text, username) {
  if (username && String(username).indexOf('__deleted__') === 0) return true;
  if (!text || !String(text).trim()) return true;
  return false;
}

async function ingestComment(user, conn, c, source) {
  const sourceId = 'comment:' + c.id;
  if (store.findEventBySource(sourceId)) return false;
  if (String(c.from && c.from.id) === String(conn.igUserId)) return false;
  if (!isFresh(user, conn, c.timestamp)) return false;
  if (looksSystem(c.text, c.username)) return false;
  const settings = store.settings(user.id);
  const praise = isPraise(c.text);
  const event = store.addEvent({
    userId: user.id,
    type: 'comment',
    sourceId,
    commentId: String(c.id),
    igsid: c.from && c.from.id ? String(c.from.id) : null,
    username: c.username || (c.from && c.from.username) || 'unknown',
    text: (c.text || '').slice(0, 2000),
    status: !settings.automation ? 'received' : praise ? 'skipped' : 'drafting',
    draftNote: praise ? 'Simple praise, left alone.' : null,
    source,
    tReceived: Date.now(),
    rawTime: c.timestamp || null,
  });
  pushEvent(user.id, event, true);
  if (settings.automation && !praise) {
    draftForEvent(event, user).catch((e) => console.error('draft task failed', e.message));
  }
  return true;
}

async function pollOnce() {
  if (pollBusy) return;
  pollBusy = true;
  try {
    for (const [userId, set] of streams) {
      if (!set.size) continue;
      const user = store.getUser(userId);
      const conn = user ? store.connection(user.id) : null;
      if (!user || !conn) continue;
      let token;
      try {
        token = connToken(conn);
      } catch (e) {
        continue;
      }
      if (!token) continue;
      try {
        const mediaRes = await fetch(
          meta.graphBase() + '/' + conn.igUserId + '/media?limit=2&access_token=' + encodeURIComponent(token)
        );
        const media = await mediaRes.json();
        for (const m of media.data || []) {
          const cRes = await fetch(
            meta.graphBase() +
              '/' +
              m.id +
              '/comments?fields=id,text,username,timestamp,from&limit=10&access_token=' +
              encodeURIComponent(token)
          );
          const comments = await cRes.json();
          for (const c of comments.data || []) {
            await ingestComment(user, conn, c, 'api-poll');
          }
        }
      } catch (e) {
        console.error('poll comments failed:', e.message);
      }
      try {
        const convRes = await fetch(
          meta.graphBase() +
            '/' +
            conn.igUserId +
            '/conversations?platform=instagram&fields=id,updated_time&limit=3&access_token=' +
            encodeURIComponent(token)
        );
        const convs = await convRes.json();
        for (const conv of convs.data || []) {
          const msgRes = await fetch(
            meta.graphBase() +
              '/' +
              conv.id +
              '/messages?fields=id,message,from,created_time&limit=5&access_token=' +
              encodeURIComponent(token)
          );
          const msgs = await msgRes.json();
          for (const msg of msgs.data || []) {
            const fromId = msg.from && msg.from.id ? String(msg.from.id) : '';
            if (!fromId || fromId === String(conn.igUserId)) continue;
            const sourceId = 'dm:' + msg.id;
            if (store.findEventBySource(sourceId)) continue;
            if (!isFresh(user, conn, msg.created_time)) continue;
            if (String(msg.from && msg.from.username).indexOf('__deleted__') === 0) continue;
            const story = msg.reply_to && msg.reply_to.story ? msg.reply_to.story : null;
            const msgText = msg.message || (story ? '(reply to your story, no text)' : '');
            if (!String(msgText).trim()) continue;
            const settings = store.settings(user.id);
            const event = store.addEvent({
              userId: user.id,
              type: 'dm',
              sourceId,
              igsid: fromId,
              username: (msg.from && msg.from.username) || 'igsid ' + fromId.slice(-6),
              storyReply: story,
              text: String(msgText).slice(0, 2000),
              messageId: msg.id,
              status: settings.automation ? 'drafting' : 'received',
              source: 'api-poll',
              tReceived: Date.now(),
              rawTime: msg.created_time || null,
            });
            pushEvent(user.id, event, true);
            if (settings.automation) {
              draftForEvent(event, user).catch((e) => console.error('draft task failed', e.message));
            }
          }
        }
      } catch (e) {
        console.error('poll messages failed:', e.message);
      }
    }
  } finally {
    pollBusy = false;
  }
}

setInterval(pollOnce, POLL_MS).unref();

server.listen(PORT, HOST, () => {
  console.log('ReplyLive listening on http://' + HOST + ':' + PORT);
  const cfg = configState();
  if (!cfg.ready) console.log('config incomplete:', cfg.missing.join(', '));
});

process.on('unhandledRejection', (e) => console.error('unhandled rejection', e && e.message));
