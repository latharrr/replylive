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
const whatsapp = require('./lib/whatsapp');
const youtube = require('./lib/youtube');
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

function waConfigState() {
  if (!whatsapp.ready()) {
    return {
      ready: false,
      reason: 'WhatsApp signup is not configured on the server yet (missing ' + whatsapp.missing().join(', ') + ').',
    };
  }
  return { ready: true };
}

function ytConfigState() {
  if (!youtube.ready()) {
    return {
      ready: false,
      reason: 'YouTube is not configured on the server yet (missing ' + youtube.missing().join(', ') + ').',
    };
  }
  return { ready: true };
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
  const platform = event.platform || 'instagram';
  if (platform === 'whatsapp') return sendWhatsAppReply(event, user, text);
  if (platform === 'youtube') return sendYouTubeReply(event, user, text);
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

async function sendWhatsAppReply(event, user, text) {
  const conn = store.waConnection(user.id);
  if (!conn) return store.updateEvent(event.id, { status: 'error', error: 'no connected WhatsApp number' });
  const token = connToken(conn);
  if (!token) {
    return store.updateEvent(event.id, {
      status: 'error',
      error: conn.test
        ? "Meta's test number has no access token on this server yet. Connect it with Embedded Signup, or paste the temporary token from WhatsApp, API setup, into the server, and the reply will send."
        : 'the stored WhatsApp token could not be read',
    });
  }
  const win = whatsapp.windowState(event.lastInboundAt || event.receivedAt);
  if (!win.open) {
    console.warn('whatsapp send refused locally: window closed for', event.id);
    return store.updateEvent(event.id, {
      status: 'error',
      replyText: text,
      windowOpen: false,
      windowNote: win.note,
      error: 'WhatsApp only allows a free-form reply inside the 24 hour window. ' + win.note,
    });
  }
  try {
    const body = await whatsapp.sendText(conn.phoneNumberId, token, event.waId || event.igsid, text);
    const mid = body.messages && body.messages[0] ? body.messages[0].id : null;
    const rec = store.addEvent({
      userId: user.id,
      platform: 'whatsapp',
      type: 'outbound_wa',
      sourceId: 'out:' + (mid || Date.now()),
      waId: event.waId || event.igsid,
      username: event.username || event.waId || 'contact',
      text,
      messageId: mid,
      status: 'sent',
      source: 'agent',
      tReceived: Date.now(),
      result: 'WhatsApp reply sent to ' + (event.username || event.waId) + ' \u00b7 message id ' + (mid || '(none returned)'),
    });
    pushEvent(user.id, rec, true);
    return store.updateEvent(event.id, {
      status: 'sent',
      replyText: text,
      sentAt: new Date().toISOString(),
      error: null,
      windowOpen: true,
      windowNote: win.note,
      result: 'WhatsApp reply sent \u00b7 message id ' + (mid || '(none returned)'),
    });
  } catch (err) {
    const summary = whatsapp.formatError(err.body ? err.body.error : err.detail || err.message);
    console.error('whatsapp send failed', event.id, summary);
    return store.updateEvent(event.id, { status: 'error', replyText: text, error: summary });
  }
}

async function ytAccessToken(conn) {
  if (!conn || !conn.refreshEnc) throw new Error('the stored YouTube refresh token could not be read');
  const refresh = decrypt(conn.refreshEnc, tokenKey());
  const out = await youtube.refreshAccessToken(refresh);
  return out.access_token;
}

async function sendYouTubeReply(event, user, text) {
  const conn = store.ytConnection(user.id);
  if (!conn) return store.updateEvent(event.id, { status: 'error', error: 'no connected YouTube channel' });
  try {
    const access = await ytAccessToken(conn);
    if (event.type === 'yt_live') {
      const body = await youtube.sendLiveChat(access, event.liveChatId, text);
      const id = body.id || null;
      const rec = store.addEvent({
        userId: user.id,
        platform: 'youtube',
        type: 'outbound_yt',
        sourceId: 'out:' + (id || Date.now()),
        username: event.username || 'viewer',
        text,
        messageId: id,
        status: 'sent',
        source: 'agent',
        tReceived: Date.now(),
        result: 'Posted in the YouTube live chat \u00b7 id ' + (id || '(none returned)'),
      });
      pushEvent(user.id, rec, true);
      return store.updateEvent(event.id, {
        status: 'sent',
        replyText: text,
        sentAt: new Date().toISOString(),
        error: null,
        result: 'Posted in the live chat \u00b7 id ' + (id || '(none returned)'),
      });
    }
    const body = await youtube.replyToComment(access, event.commentId, text);
    const id = body.id || null;
    const rec = store.addEvent({
      userId: user.id,
      platform: 'youtube',
      type: 'outbound_yt',
      sourceId: 'out:' + (id || Date.now()),
      username: event.username || 'viewer',
      text,
      messageId: id,
      status: 'sent',
      source: 'agent',
      tReceived: Date.now(),
      result: 'Replied to a YouTube comment \u00b7 comment id ' + (id || '(none returned)'),
    });
    pushEvent(user.id, rec, true);
    return store.updateEvent(event.id, {
      status: 'sent',
      replyText: text,
      sentAt: new Date().toISOString(),
      error: null,
      result: 'Reply posted on YouTube \u00b7 comment id ' + (id || '(none returned)'),
    });
  } catch (err) {
    const summary = err.youtube ? err.detail || err.message : err.message;
    console.error('youtube send failed', event.id, summary);
    return store.updateEvent(event.id, { status: 'error', replyText: text, error: summary });
  }
}

function waContactWindow(userId, waId) {
  let last = null;
  for (const e of store.data.events) {
    if (e.userId !== userId || e.platform !== 'whatsapp' || e.type !== 'wa_message') continue;
    if (String(e.waId) !== String(waId)) continue;
    if (!last || String(e.receivedAt) > String(last)) last = e.receivedAt;
  }
  return last;
}

async function handleWhatsAppPayload(payload) {
  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  for (const entry of entries) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      const phoneNumberId =
        (value.metadata && value.metadata.phone_number_id) ||
        (value.metadata && value.metadata.phone_number_id === 0 ? '0' : null);
      const conn = phoneNumberId ? store.waConnectionByPhoneNumberId(phoneNumberId) : null;
      const user = conn ? store.getUser(conn.userId) : null;
      if (!conn || !user) {
        store.data.meta.unmatchedWa = (store.data.meta.unmatchedWa || 0) + 1;
        store.data.meta.lastWaPayload = JSON.stringify({
          field: change.field,
          entryId: entry.id,
          keys: Object.keys(value),
          metadata: value.metadata || null,
          sample: JSON.stringify(value).slice(0, 700),
        }).slice(0, 1400);
        store.save();
        console.warn('whatsapp webhook unmatched: field=' + change.field + ' numberId=' + String(phoneNumberId) + ' keys=' + Object.keys(value).join(','));
        continue;
      }
      for (const st of value.statuses || []) {
        const rec = {
          id: st.id,
          status: st.status,
          timestamp: st.timestamp,
          recipient: st.recipient_id,
          errors: st.errors || null,
          at: new Date().toISOString(),
        };
        store.data.meta.lastWaStatuses = [rec].concat(store.data.meta.lastWaStatuses || []).slice(0, 10);
        store.save();
        console.log(
          'whatsapp status: ' +
            st.status +
            ' id=...' +
            String(st.id || '').slice(-14) +
            ' to=' +
            st.recipient_id +
            (st.errors ? ' err=' + JSON.stringify(st.errors).slice(0, 300) : '')
        );
      }
      const contacts = value.contacts || [];
      for (const msg of value.messages || []) {
        const sourceId = 'wa:' + msg.id;
        if (store.findEventBySource(sourceId)) continue;
        const profile = contacts.find((c) => c.wa_id === msg.from);
        const name = (profile && profile.profile && profile.profile.name) || msg.from;
        const text =
          (msg.text && msg.text.body) ||
          (msg.button && msg.button.text) ||
          (msg.interactive && msg.interactive.button_reply && msg.interactive.button_reply.title) ||
          (msg.image ? '[image]' : '') ||
          (msg.document ? '[document]' : '') ||
          (msg.audio ? '[voice note]' : '') ||
          '';
        if (!String(text).trim()) continue;
        const settings = store.settings(user.id);
        const receivedAt = msg.timestamp ? new Date(Number(msg.timestamp) * 1000).toISOString() : new Date().toISOString();
        const win = whatsapp.windowState(receivedAt);
        const event = store.addEvent({
          userId: user.id,
          platform: 'whatsapp',
          type: 'wa_message',
          sourceId,
          waId: msg.from,
          igsid: msg.from,
          username: name,
          text: String(text).slice(0, 2000),
          messageId: msg.id,
          lastInboundAt: receivedAt,
          windowOpen: win.open,
          windowNote: win.note,
          status: settings.automation ? 'drafting' : 'received',
          source: 'webhook',
          tReceived: Date.now(),
          rawTime: receivedAt,
        });
        pushEvent(user.id, event, true);
        if (settings.automation) draftForEvent(event, user).catch((e) => console.error('draft task failed', e.message));
      }
    }
  }
}

// YouTube has no push channel for comments or live chat, so it is polled while a
// dashboard is open. Costs: 1 unit for comments, 5 for a live chat check.
const YT_POLL_MS = Number(env('YT_POLL_MS', '60000'));
let ytPollBusy = false;

async function pollYouTubeOnce() {
  if (ytPollBusy) return;
  ytPollBusy = true;
  try {
    for (const [userId, set] of streams) {
      if (!set.size) continue;
      const user = store.getUser(userId);
      const conn = user ? store.ytConnection(user.id) : null;
      if (!user || !conn) continue;
      let access;
      try {
        access = await ytAccessToken(conn);
      } catch (e) {
        console.error('youtube token refresh failed:', e.message);
        continue;
      }
      const settings = store.settings(user.id);
      try {
        const threads = await youtube.commentThreads(access, conn.channelId, { maxResults: 10 });
        for (const t of threads.items || []) {
          const top = t.snippet && t.snippet.topLevelComment;
          if (!top) continue;
          const sn = top.snippet || {};
          const sourceId = 'ytc:' + top.id;
          if (store.findEventBySource(sourceId)) continue;
          if (sn.authorChannelId && sn.authorChannelId.value === conn.channelId) continue;
          if (!isFresh(user, conn, sn.publishedAt)) continue;
          const praise = isPraise(sn.textDisplay);
          const event = store.addEvent({
            userId: user.id,
            platform: 'youtube',
            type: 'yt_comment',
            sourceId,
            commentId: top.id,
            username: sn.authorDisplayName || 'viewer',
            text: String(sn.textDisplay || '').slice(0, 2000),
            videoId: t.snippet && t.snippet.videoId,
            status: !settings.automation ? 'received' : praise ? 'skipped' : 'drafting',
            draftNote: praise ? 'Simple praise, left alone.' : null,
            source: 'youtube-poll',
            tReceived: Date.now(),
            rawTime: sn.publishedAt || null,
          });
          pushEvent(user.id, event, true);
          if (settings.automation && !praise) draftForEvent(event, user).catch((e) => console.error('draft task failed', e.message));
        }
      } catch (e) {
        console.error('youtube comment poll failed:', e.detail || e.message);
      }
      try {
        const live = await youtube.activeBroadcasts(access);
        const b = (live.items || [])[0];
        const liveChatId = b && b.snippet ? b.snippet.liveChatId : null;
        if (liveChatId) {
          if (conn.liveChatId !== liveChatId) store.setYtConnection(Object.assign({ userId: user.id }, conn, { liveChatId }));
          const page = await youtube.liveChatMessages(access, liveChatId, conn.liveChatPageToken || null);
          if (page.nextPageToken) store.setYtConnection(Object.assign({ userId: user.id }, conn, { liveChatId, liveChatPageToken: page.nextPageToken }));
          for (const m of page.items || []) {
            const sn = m.snippet || {};
            const author = m.authorDetails || {};
            const sourceId = 'ytl:' + m.id;
            if (store.findEventBySource(sourceId)) continue;
            if (sn.type !== 'textMessageEvent') continue;
            if (author.isChatOwner || author.isChatModerator) continue;
            const text = (sn.displayMessage || (sn.textMessageDetails && sn.textMessageDetails.messageText) || '').trim();
            if (!text) continue;
            if (author.channelId === conn.channelId) continue;
            const praise = isPraise(text);
            const event = store.addEvent({
              userId: user.id,
              platform: 'youtube',
              type: 'yt_live',
              sourceId,
              liveChatId,
              username: author.displayName || 'viewer',
              text: text.slice(0, 1000),
              status: !settings.automation ? 'received' : praise ? 'skipped' : 'drafting',
              draftNote: praise ? 'Simple praise, left alone.' : null,
              source: 'youtube-poll',
              tReceived: Date.now(),
              rawTime: sn.publishedAt || null,
            });
            pushEvent(user.id, event, true);
            if (settings.automation && !praise) draftForEvent(event, user).catch((e) => console.error('draft task failed', e.message));
          }
        }
      } catch (e) {
        console.error('youtube live chat poll failed:', e.detail || e.message);
      }
    }
  } finally {
    ytPollBusy = false;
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
      kind: event.type === 'dm' ? 'dm' : event.type === 'yt_live' ? 'live' : 'comment',
      platform: event.platform || 'instagram',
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
          waConn: store.waConnection(user.id),
          ytConn: store.ytConnection(user.id),
          waConfig: waConfigState(),
          ytConfig: ytConfigState(),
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

    // ---- whatsapp: Embedded Signup, webhook, disconnect
    if (p === '/api/whatsapp/connect' && req.method === 'GET') {
      const user = requireUser(req, res);
      if (!user) return;
      const cfg = waConfigState();
      if (!cfg.ready) {
        return sendHtml(res, 503, views.errorPage({ title: 'WhatsApp signup is not configured yet', message: cfg.reason }));
      }
      return sendHtml(
        res,
        200,
        views.whatsappConnectPage({
          user,
          appId: whatsapp.appId(),
          configId: env('WHATSAPP_CONFIG_ID'),
          version: env('GRAPH_VERSION', 'v27.0'),
        })
      );
    }

    if (p === '/api/whatsapp/exchange' && req.method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      let body = {};
      try {
        body = JSON.parse((await readBody(req, 256 * 1024)).toString('utf8') || '{}');
      } catch (e) {
        return sendJson(res, 400, { ok: false, error: 'Could not read the request.' });
      }
      const code = String(body.code || '');
      const wabaId = String(body.wabaId || '');
      const phoneNumberId = String(body.phoneNumberId || '');
      if (!code || !wabaId || !phoneNumberId) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Meta did not return a code, the WhatsApp Business Account and the number. Start the signup again and finish every step.',
        });
      }
      try {
        const tok = await whatsapp.exchangeCode(code);
        const token = tok.access_token;
        if (!token) throw new Error('Meta did not return an access token');
        let displayPhone = '';
        let verifiedName = '';
        try {
          const nums = await whatsapp.phoneNumbers(wabaId, token);
          const match =
            (nums.data || []).find((n) => String(n.id) === phoneNumberId) || (nums.data || [])[0] || null;
          if (match) {
            displayPhone = match.display_phone_number || '';
            verifiedName = match.verified_name || '';
          }
        } catch (e) {
          console.warn('whatsapp phone lookup failed:', e.detail || e.message);
        }
        let subscribed = false;
        let subscribeError = null;
        try {
          await whatsapp.subscribeApp(wabaId, token);
          subscribed = true;
        } catch (e) {
          subscribeError = whatsapp.formatError(e.body ? e.body.error : e.detail || e.message);
        }
        store.setWaConnection({
          userId: user.id,
          platform: 'whatsapp',
          wabaId,
          phoneNumberId,
          displayPhone,
          verifiedName,
          tokenEnc: encrypt(token, tokenKey()),
          tokenLast4: token.slice(-4),
          subscribed,
          subscribeError,
        });
        return sendJson(res, 200, {
          ok: true,
          message:
            'WhatsApp connected' +
            (verifiedName ? ' (' + verifiedName + ')' : '') +
            (subscribed
              ? '. Messages will arrive here.'
              : '. The webhook subscription failed, so messages will not arrive yet.'),
        });
      } catch (err) {
        return sendJson(res, 400, {
          ok: false,
          error: whatsapp.formatError(err.body ? err.body.error : err.detail || err.message),
        });
      }
    }

    if (p === '/api/whatsapp/webhook') {
      if (req.method === 'GET') {
        const mode = url.searchParams.get('hub.mode');
        const token = url.searchParams.get('hub.verify_token');
        const challenge = url.searchParams.get('hub.challenge');
        const expected = env('WHATSAPP_WEBHOOK_VERIFY_TOKEN') || env('INSTAGRAM_WEBHOOK_VERIFY_TOKEN');
        if (mode === 'subscribe' && expected && token === expected) {
          console.log('whatsapp webhook verification ok');
          return send(res, 200, challenge || '', { 'content-type': 'text/plain' });
        }
        console.warn('whatsapp webhook verification failed');
        return send(res, 403, 'verification failed', { 'content-type': 'text/plain' });
      }
      if (req.method === 'POST') {
        const raw = await readBody(req, 2 * 1024 * 1024);
        const sig = meta.verifySignature(raw, req.headers['x-hub-signature-256'], whatsapp.appSecret());
        if (!sig.ok) {
          console.warn('whatsapp webhook rejected:', sig.reason);
          return send(res, 401, 'invalid signature', { 'content-type': 'text/plain' });
        }
        let payload = {};
        try {
          payload = JSON.parse(raw.toString('utf8') || '{}');
        } catch (e) {
          return send(res, 400, 'bad json', { 'content-type': 'text/plain' });
        }
        send(res, 200, 'EVENT_RECEIVED', { 'content-type': 'text/plain' });
        handleWhatsAppPayload(payload).catch((e) => console.error('whatsapp webhook processing failed', e.message));
        return;
      }
      return send(res, 405, 'method not allowed');
    }

    if (p === '/api/whatsapp/disconnect' && req.method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      const conn = store.waConnection(user.id);
      if (conn) {
        const token = connToken(conn);
        if (token) {
          try {
            await whatsapp.unsubscribeApp(conn.wabaId, token);
          } catch (e) {
            console.warn('whatsapp unsubscribe failed:', e.detail || e.message);
          }
        }
        store.clearWaConnection(user.id);
      }
      return redirect(res, '/dashboard?kind=ok&msg=' + encodeURIComponent('WhatsApp disconnected and the token deleted.'));
    }

    // ---- youtube connect / callback / disconnect
    if (p === '/api/youtube/connect' && req.method === 'GET') {
      const user = requireUser(req, res);
      if (!user) return;
      const cfg = ytConfigState();
      if (!cfg.ready) {
        return sendHtml(res, 503, views.errorPage({ title: 'YouTube is not configured yet', message: cfg.reason }));
      }
      const state = newState(user.id);
      return redirect(res, youtube.authUrl(state));
    }

    if (p === '/api/youtube/callback' && req.method === 'GET') {
      const state = url.searchParams.get('state');
      const st = state ? oauthStates.get(state) : null;
      const user = st ? store.getUser(st.userId) : currentUser(req);
      if (state && oauthStates.has(state)) oauthStates.delete(state);
      if (!user) return sendHtml(res, 400, views.errorPage({ title: 'The YouTube sign-in could not be matched to your account', message: 'The sign-in link expired or belongs to another session. Start again from the dashboard.' }));
      const err = url.searchParams.get('error');
      if (err) {
        return sendHtml(res, 400, views.errorPage({ title: 'YouTube sign-in was not completed', message: 'Google returned an error instead of a code, so nothing was connected.', details: err }));
      }
      const code = url.searchParams.get('code');
      if (!code) return sendHtml(res, 400, views.errorPage({ title: 'YouTube sign-in was not completed', message: 'Google did not return a code.' }));
      try {
        const tok = await youtube.exchangeCode(code);
        if (!tok.refresh_token) {
          return sendHtml(res, 400, views.errorPage({ title: 'Google did not send a refresh token', message: 'Remove this app from your Google account permissions and connect again so Google issues a fresh refresh token.' }));
        }
        const info = await youtube.channel(tok.access_token);
        if (!info) {
          return sendHtml(res, 400, views.errorPage({ title: 'That Google account has no YouTube channel', message: 'Sign in with the account that owns the channel you want to answer comments for.' }));
        }
        store.setYtConnection({
          userId: user.id,
          platform: 'youtube',
          channelId: info.channelId,
          title: info.title,
          handle: info.handle,
          refreshEnc: encrypt(tok.refresh_token, tokenKey()),
          scope: tok.scope || youtube.SCOPE,
        });
        return redirect(res, '/dashboard?kind=ok&msg=' + encodeURIComponent('YouTube connected: ' + info.title));
      } catch (e) {
        return sendHtml(res, 400, views.errorPage({ title: 'YouTube connection failed', message: 'Google refused the exchange, so nothing was connected.', details: e.detail || e.message }));
      }
    }

    if (p === '/api/youtube/disconnect' && req.method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      store.clearYtConnection(user.id);
      return redirect(res, '/dashboard?kind=ok&msg=' + encodeURIComponent('YouTube disconnected and the refresh token deleted.'));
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
        if ((event.platform || 'instagram') !== 'instagram') {
          return redirect(res, '/dashboard?kind=bad&msg=' + encodeURIComponent('A private reply only exists on Instagram.'));
        }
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

    // ---- delete the whole account (dashboard "Delete my data")
    if (p === '/api/account/delete' && req.method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      const body = parseForm(await readBody(req), req.headers['content-type']);
      const typed = String(body.confirm || '').trim().toLowerCase();
      if (typed !== 'delete') {
        return redirect(res, '/dashboard?kind=bad&msg=' + encodeURIComponent('Type delete in the box to confirm. Nothing was deleted.'));
      }
      const removed = store.deleteUser(user.id);
      console.log('account deleted', user.id, JSON.stringify(removed));
      return redirect(res, '/deleted', { 'set-cookie': sessionCookie(req, '', 0) });
    }

    // ---- confirmation after a deletion
    if (p === '/deleted' && req.method === 'GET') return sendHtml(res, 200, views.deletedPage());

    // ---- legal pages (linked from every footer; no sign-in needed)
    if (req.method === 'GET') {
      const slug = p.replace(/^\/+/, '').replace(/\.html$/, '');
      if (slug === 'privacy' || slug === 'terms' || slug === 'data-deletion') {
        return sendHtml(res, 200, views.legalPage({ slug }));
      }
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
setInterval(pollYouTubeOnce, YT_POLL_MS).unref();

server.listen(PORT, HOST, () => {
  console.log('ReplyLive listening on http://' + HOST + ':' + PORT);
  const cfg = configState();
  if (!cfg.ready) console.log('config incomplete:', cfg.missing.join(', '));
});

process.on('unhandledRejection', (e) => console.error('unhandled rejection', e && e.message));
