'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const { loadEnv, env, required } = require('./lib/env');
loadEnv();

const { Store } = require('./lib/store');
const { encrypt, decrypt } = require('./lib/crypto');
const meta = require('./lib/meta');
const whatsapp = require('./lib/whatsapp');
const youtube = require('./lib/youtube');
const ai = require('./lib/ai');
const views = require('./lib/views');
const R = require('./public/app/rules');
const Flow = require('./public/app/flow');
const { Activity } = require('./lib/activity');

const PORT = Number(env('PORT', '8099'));
const HOST = env('HOST', '127.0.0.1');
const DATA_DIR = env('DATA_DIR', path.join(__dirname, 'data'));
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_COOKIE = 'rl_session';

// One access code for the whole preview, checked here and never sent to the browser.
// With no code set the sign-in form asks for the email alone, which is only safe on a machine nobody else can reach.
const SIGNIN_CODE = env('SIGNIN_CODE', '').trim();
const SIGNIN_TRIES = 20;
const SIGNIN_WINDOW_MS = 15 * 60 * 1000;
const signinTries = new Map(); // address -> { count, first }

function signinAddress(req) {
  const real = req.headers['x-real-ip'];
  if (real) return String(real).trim();
  const chain = req.headers['x-forwarded-for'];
  if (chain) return String(chain).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

// '' when the code is accepted, otherwise the sentence the form shows.
function checkSigninCode(req, given) {
  const address = signinAddress(req);
  const now = Date.now();
  const seen = signinTries.get(address);
  if (seen && now - seen.first > SIGNIN_WINDOW_MS) signinTries.delete(address);
  const tries = signinTries.get(address);
  if (tries && tries.count >= SIGNIN_TRIES) {
    return 'Too many wrong codes from this address. Wait fifteen minutes and try again.';
  }
  const a = Buffer.from(String(given || '').trim().toUpperCase());
  const b = Buffer.from(SIGNIN_CODE.toUpperCase());
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
    signinTries.delete(address);
    return '';
  }
  if (tries) tries.count += 1;
  else signinTries.set(address, { count: 1, first: now });
  console.log('signin: wrong access code from ' + address);
  return 'That access code is not right.';
}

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
  const data = 'data: ' + JSON.stringify(Object.assign({ now: Date.now() }, payload)) + '\n\n';
  for (const res of set) {
    try {
      res.write(data);
    } catch (e) {
      /* client gone */
    }
  }
  return true;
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
  if (res.headOnly) {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body === undefined || body === null ? '' : String(body));
    h['content-length'] = buf.length;
    res.writeHead(status, h);
    return res.end();
  }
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

// For disconnecting, where an unreadable token must not get in the way.
function readToken(conn) {
  try {
    return connToken(conn);
  } catch (e) {
    return null;
  }
}

function connectionForIgId(igId) {
  return (
    store.data.connections.find((c) => !c.disconnectedAt && String(c.igUserId) === String(igId)) || null
  );
}

const connectionOf = (userId, channel) =>
  channel === 'whatsapp' ? store.waConnection(userId) : channel === 'youtube' ? store.ytConnection(userId) : store.connection(userId);

const activity = new Activity({
  store,
  push,
  draft: ai.draft,
  deliver,
  owner: (userId, channel) => {
    const c = connectionOf(userId, channel);
    return c ? c.username || c.verifiedName || c.title || '' : '';
  },
});

// ---------------------------------------------------------------- what the dashboard is told
function channelsFor(userId) {
  const config = { instagram: configState, whatsapp: waConfigState, youtube: ytConfigState };
  return Object.fromEntries(
    R.CHANNELS.map((channel) => {
      const c = connectionOf(userId, channel);
      const name = c && (channel === 'instagram' ? c.username && '@' + c.username : channel === 'whatsapp' ? c.displayPhone || c.verifiedName : c.title);
      return [channel, { connected: !!c, available: config[channel]().ready, name: name || '', problem: (c && c.problem) || null }];
    })
  );
}

function settingsFor(userId) {
  const s = store.settings(userId);
  return { automation: s.automation, approvalFirst: s.approvalFirst, blockedTopics: s.blockedTopics, channels: Object.assign({}, s.channels) };
}

function liveFor(userId) {
  const c = store.ytConnection(userId);
  return c && c.live && Date.now() - c.liveSeen < 3 * YT_POLL_MS ? c.live : null;
}

function snapshot(user) {
  const channels = channelsFor(user.id);
  return {
    user: { email: user.email },
    onboarded: !!user.onboarded || R.CHANNELS.some((c) => channels[c].connected),
    channels,
    settings: settingsFor(user.id),
    info: R.parseInfo(store.knowledge(user.id)),
    live: liveFor(user.id),
  };
}

const LOGIN_GONE = /code=190\b|invalid_grant|refresh token could not/i;
function setProblem(userId, channel, problem) {
  const c = connectionOf(userId, channel);
  if (!c || (c.problem || null) === problem) return;
  if (!problem && c.problem !== 'Login expired') return; // a working login does not fix a missing subscription
  c.problem = problem;
  store.save();
  push(userId, { kind: 'channels', value: channelsFor(userId) });
}

// Sends one reply. Returns a line for the record, or throws with what the platform said.
async function deliver(user, event, text) {
  const channel = event.platform || 'instagram';
  try {
    const conn = connectionOf(user.id, channel);
    if (!conn) throw new Error('no connected account for this channel');
    const result = await (channel === 'whatsapp' ? sendWhatsApp : channel === 'youtube' ? sendYouTube : sendInstagram)(conn, event, text);
    setProblem(user.id, channel, null);
    return result;
  } catch (err) {
    const said = channel === 'instagram' ? meta.errorSummary(err) : channel === 'whatsapp' ? whatsapp.formatError(err.body ? err.body.error : err.detail || err.message) : err.detail || err.message;
    if (LOGIN_GONE.test(said)) setProblem(user.id, channel, 'Login expired');
    throw new Error(said);
  }
}

async function sendInstagram(conn, event, text) {
  const token = connToken(conn);
  if (!token) throw new Error('the stored token could not be read');
  if (event.type === 'dm') {
    const body = await meta.sendMessage(conn.igUserId, event.igsid, text, token);
    return 'Replied in DM, message id ' + (body.message_id || body.id || 'not returned');
  }
  if (event.viaDm) {
    if (Date.now() - activity.item(event).at > 7 * 24 * 60 * 60 * 1000) throw new Error('private reply window closed');
    const body = await meta.sendPrivateReply(conn.igUserId, event.commentId, text, token);
    return 'Private reply sent, message id ' + (body.message_id || 'not returned');
  }
  const body = await meta.replyToComment(event.commentId, text, token);
  return 'Public reply posted, comment id ' + (body.id || 'not returned');
}

async function sendWhatsApp(conn, event, text) {
  const token = connToken(conn);
  if (!token) {
    throw new Error(
      conn.test
        ? "Meta's test number has no access token on this server yet. Connect it with Embedded Signup, or paste the temporary token from WhatsApp, API setup, into the server."
        : 'the stored token could not be read'
    );
  }
  const win = whatsapp.windowState(new Date(activity.item(event).windowAt).toISOString());
  if (!win.open) throw new Error('WhatsApp only allows a free-form reply inside the 24 hour window. ' + win.note);
  const body = await whatsapp.sendText(conn.phoneNumberId, token, event.waId || event.igsid, text);
  return 'WhatsApp reply sent, message id ' + ((body.messages && body.messages[0] && body.messages[0].id) || 'not returned');
}

async function ytAccessToken(conn) {
  if (!conn || !conn.refreshEnc) throw new Error('the stored refresh token could not be read');
  const out = await youtube.refreshAccessToken(decrypt(conn.refreshEnc, tokenKey()));
  return out.access_token;
}

async function sendYouTube(conn, event, text) {
  const access = await ytAccessToken(conn);
  const live = event.type === 'yt_live';
  const body = live ? await youtube.sendLiveChat(access, event.liveChatId, text) : await youtube.replyToComment(access, event.commentId, text);
  return (live ? 'Posted in the live chat, id ' : 'Reply posted on YouTube, comment id ') + (body.id || 'not returned');
}

// The post or video a comment belongs to. Asked once, then remembered.
const places = new Map();
function place(id, ask) {
  if (!id) return Promise.resolve(undefined);
  if (places.size > 500) places.clear();
  if (!places.has(id)) places.set(id, ask().catch((e) => { places.delete(id); console.warn('title lookup failed:', e.detail || e.message); }));
  return places.get(id);
}
function igPlace(m) {
  const caption = String((m && m.caption) || '').split('\n')[0].trim();
  const kind = { REELS: 'Reel', STORY: 'Story' }[m && m.media_product_type] || 'Post';
  return caption ? kind + ': ' + (caption.length > 70 ? caption.slice(0, 69).trim() + '\u2026' : caption) : undefined;
}
// Instagram webhooks identify a DM sender only by an Instagram-scoped id, so the name
// has to be looked up once and remembered. Comments usually carry the username already.
const igNames = new Map();
async function igName(conn, igsid) {
  const id = String(igsid || '');
  if (!id || !conn) return null;
  if (igNames.has(id)) return igNames.get(id);
  try {
    const res = await fetch(
      meta.graphBase() + '/' + encodeURIComponent(id) + '?fields=name,username&access_token=' + encodeURIComponent(connToken(conn))
    );
    if (!res.ok) return null;
    const body = await res.json();
    const name = body && (body.username || body.name);
    if (!name) return null;
    if (igNames.size > 2000) igNames.clear();
    igNames.set(id, String(name));
    return String(name);
  } catch (e) {
    console.warn('instagram name lookup failed:', e.message);
    return null;
  }
}

// Meta names an attachment by kind. Say what it is in words, so a queue row never reads "(attachment, no text)".
const ATTACHMENT_NAME = { image: 'photo', video: 'video', audio: 'voice note', share: 'post', story_mention: 'story', ig_reel: 'reel', reel: 'reel', sticker: 'sticker', file: 'file', location: 'location' };
const attachmentName = (type) => ATTACHMENT_NAME[String(type || '').toLowerCase()] || 'attachment';

const igMedia = (conn, id) =>
  place(id, async () => {
    const res = await fetch(meta.graphBase() + '/' + id + '?fields=caption,media_product_type&access_token=' + encodeURIComponent(connToken(conn)));
    if (!res.ok) throw new Error('http ' + res.status);
    return igPlace(await res.json());
  });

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
          userId: conn.userId,
          status: st.status,
          timestamp: st.timestamp,
          recipient: st.recipient_id,
          errors: st.errors || null,
          at: new Date().toISOString(),
        };
        store.data.meta.lastWaStatuses = [rec].concat(store.data.meta.lastWaStatuses || []).slice(0, 10);
        const tplSend = (store.data.templateSends || []).find((t) => t.wamid && t.wamid === st.id);
        if (tplSend) {
          tplSend.status = st.status;
          tplSend.errors = st.errors || null;
          tplSend.statusAt = new Date().toISOString();
          push(tplSend.userId, { kind: 'templates', value: Date.now() });
        }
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
        activity.take(user, {
          userId: user.id,
          platform: 'whatsapp',
          type: 'wa_message',
          sourceId,
          waId: msg.from,
          username: name,
          text: String(text).slice(0, 4096),
          messageId: msg.id,
          source: 'webhook',
          rawTime: msg.timestamp ? new Date(Number(msg.timestamp) * 1000).toISOString() : null,
        });
      }
    }
  }
}

// YouTube has no push channel for comments or live chat, so it is polled. Comments are read for every
// connected channel, whether or not a dashboard is open, at 1 unit a poll. Live chat costs 5 units a
// poll and is only worth it while someone is watching, so that part still needs an open dashboard.
const YT_POLL_MS = Number(env('YT_POLL_MS', '60000'));
let ytPollBusy = false;
let ytPollSaid = false;

async function pollYouTubeOnce() {
  if (ytPollBusy) return;
  ytPollBusy = true;
  try {
    const connected = store.data.users.filter((u) => store.ytConnection(u.id)).length;
    if (!ytPollSaid) {
      ytPollSaid = true;
      console.log('youtube: polling ' + connected + ' connected channel' + (connected === 1 ? '' : 's') + ' every ' + YT_POLL_MS + 'ms, dashboard open or not');
    }
    for (const user of store.data.users.slice()) {
      const conn = store.ytConnection(user.id);
      if (!conn) continue;
      const watching = (streams.get(user.id) || new Set()).size > 0;
      let access;
      try {
        access = await ytAccessToken(conn);
      } catch (e) {
        console.error('youtube token refresh failed:', e.message);
        if (LOGIN_GONE.test(e.message + ' ' + e.detail)) setProblem(user.id, 'youtube', 'Login expired');
        continue;
      }
      setProblem(user.id, 'youtube', null);
      try {
        const threads = await youtube.commentThreads(access, conn.channelId, { maxResults: 100 });
        for (const t of threads.items || []) {
          const top = t.snippet && t.snippet.topLevelComment;
          if (!top) continue;
          const sn = top.snippet || {};
          const sourceId = 'ytc:' + top.id;
          if (store.findEventBySource(sourceId)) continue;
          if (sn.authorChannelId && sn.authorChannelId.value === conn.channelId) continue;
          if (!isFresh(user, conn, sn.publishedAt)) continue;
          const videoId = t.snippet.videoId;
          const title = await place(videoId, () => youtube.videoTitle(access, videoId));
          console.log('youtube comment ' + sourceId + ' from ' + (sn.authorDisplayName || 'viewer') + ' on ' + videoId);
          activity.take(user, {
            userId: user.id,
            platform: 'youtube',
            type: 'yt_comment',
            sourceId,
            commentId: top.id,
            username: sn.authorDisplayName || 'viewer',
            text: String(sn.textDisplay || '').slice(0, 2000),
            videoId,
            where: title ? 'Video: ' + title : undefined,
            source: 'youtube-poll',
            rawTime: sn.publishedAt || null,
          });
        }
      } catch (e) {
        console.error('youtube comment poll failed:', e.detail || e.message);
      }
      if (!watching) continue;
      try {
        const live = await youtube.activeBroadcasts(access);
        const b = (live.items || [])[0];
        const liveChatId = b && b.snippet ? b.snippet.liveChatId : null;
        const was = JSON.stringify(liveFor(user.id));
        if (!liveChatId) conn.live = null;
        else {
          if (conn.liveChatId !== liveChatId) Object.assign(conn, { liveChatId, liveChatPageToken: null });
          conn.live = { title: b.snippet.title || 'YouTube stream', startedAt: Date.parse(b.snippet.actualStartTime) || Date.now() };
          conn.liveSeen = Date.now();
        }
        if (JSON.stringify(liveFor(user.id)) !== was) {
          store.save();
          push(user.id, { kind: 'live', value: liveFor(user.id) });
        }
        if (liveChatId) {
          const page = await youtube.liveChatMessages(access, liveChatId, conn.liveChatPageToken || null);
          if (page.nextPageToken) conn.liveChatPageToken = page.nextPageToken;
          store.save();
          for (const m of page.items || []) {
            const sn = m.snippet || {};
            const author = m.authorDetails || {};
            const at = Date.parse(sn.publishedAt) || Date.now();
            if (sn.type !== 'textMessageEvent') continue;
            if (author.isChatOwner || author.isChatModerator || author.channelId === conn.channelId) continue;
            if (Date.now() - at > R.LIVE_STALE) continue;
            const text = (sn.displayMessage || (sn.textMessageDetails && sn.textMessageDetails.messageText) || '').trim();
            if (!text) continue;
            activity.take(user, {
              userId: user.id,
              platform: 'youtube',
              type: 'yt_live',
              sourceId: 'ytl:' + m.id,
              liveChatId,
              username: author.displayName || 'viewer',
              text: text.slice(0, 1000),
              where: conn.live.title,
              source: 'youtube-poll',
              rawTime: sn.publishedAt || null,
              lastAt: at,
            });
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
        if (looksSystem(value.text)) continue;
        const mediaId = value.media && value.media.id ? String(value.media.id) : null;
        const where = await igMedia(conn, mediaId);
        activity.take(user, {
          userId: user.id,
          type: field === 'live_comments' ? 'live_comment' : 'comment',
          sourceId,
          commentId: String(value.id),
          igsid: fromId,
          username: (value.from && value.from.username) || (await igName(conn, fromId)) || 'Someone',
          text: (value.text || '').slice(0, 2000),
          mediaId,
          where: field === 'live_comments' ? 'Instagram Live' : where,
          source: 'webhook',
          rawTime: value.created_time || null,
        });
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
      const story = m.reply_to && m.reply_to.story ? m.reply_to.story : null;
      const attachment = Array.isArray(m.attachments) && m.attachments[0] ? attachmentName(m.attachments[0].type) : null;
      const fallbackText = story ? '(reply to your story, no text)' : attachment ? '(' + attachment + ', no text)' : '';
      if (looksSystem(m.text || fallbackText)) continue;
      activity.take(user, {
        userId: user.id,
        type: 'dm',
        sourceId,
        igsid: senderId,
        username: (await igName(conn, senderId)) || 'Instagram user ' + senderId.slice(-6),
        storyReply: story,
        attachment,
        text: (m.text || fallbackText).slice(0, 2000),
        messageId: m.mid || null,
        source: 'webhook',
        rawTime: msg.timestamp ? new Date(Number(msg.timestamp)).toISOString() : null,
      });
    }
  }
}

// ---------------------------------------------------------------- routing
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.woff2': 'font/woff2' };

function serveStatic(req, res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const full = path.join(PUBLIC_DIR, rel);
  if (!full.startsWith(PUBLIC_DIR)) return false;
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return false;
  const ext = path.extname(full).toLowerCase();
  const headers = { 'content-type': MIME[ext] || 'application/octet-stream' };
  headers['cache-control'] = ext === '.woff2' ? 'public, max-age=31536000' : 'no-cache';
  let body = fs.readFileSync(full);
  if (/^(text|application)\//.test(headers['content-type'])) {
    headers.vary = 'accept-encoding';
    if (/\bgzip\b/.test(req.headers['accept-encoding'])) { body = zlib.gzipSync(body); headers['content-encoding'] = 'gzip'; }
  }
  send(res, 200, body, headers);
  return true;
}

function disconnected(res, user, channel, message) {
  activity.release(user.id, channel);
  push(user.id, { kind: 'channels', value: channelsFor(user.id) });
  if (channel === 'youtube') push(user.id, { kind: 'live', value: null });
  return sendJson(res, 200, { ok: true, message });
}

const NO = (error) => ({ ok: false, error });
async function appCall(user, name, body) {
  const flow = activity.flow(user.id);
  if (name === 'settings') {
    const before = settingsFor(user.id);
    const patch = {};
    for (const k of ['automation', 'approvalFirst']) if (typeof body[k] === 'boolean') patch[k] = body[k];
    if (Array.isArray(body.blockedTopics)) {
      patch.blockedTopics = [...new Set(body.blockedTopics.map((t) => String(t).trim()).filter(Boolean))];
      if (patch.blockedTopics.length > 20 || patch.blockedTopics.some((t) => t.length > 60)) return NO('Keep it to 20 topics of up to 60 characters each. Nothing was changed.');
    }
    if (body.channels && typeof body.channels === 'object') {
      patch.channels = Object.assign({}, before.channels);
      for (const c of R.CHANNELS) if (typeof body.channels[c] === 'boolean') patch.channels[c] = body.channels[c];
    }
    store.updateSettings(user.id, patch);
    push(user.id, { kind: 'settings', value: settingsFor(user.id) });
    flow.settingsChanged(before);
    return { ok: true };
  }
  if (name === 'info') {
    if (!Array.isArray(body.sections)) return NO('Your information could not be read. Nothing was changed.');
    const text = R.serializeInfo(body.sections.map((s) => ({ title: String((s && s.title) || ''), text: String((s && s.text) || '') })));
    if (text.length > 20000) return NO('Your information box is over 20,000 characters. The last change was not saved.');
    store.setKnowledge(user.id, text);
    push(user.id, { kind: 'info', value: R.parseInfo(text) });
    return { ok: true };
  }
  if (name === 'try') {
    const text = String(body.question || '').trim().slice(0, 2000);
    if (!text) return NO('Type a question first.');
    const topics = store.settings(user.id).blockedTopics;
    const topic = R.matchTopic(text, topics);
    if (topic) return { ok: true, status: 'blocked', topic };
    const info = store.knowledge(user.id);
    const fact = body.fact ? String(body.fact).slice(0, 1000) : null;
    const item = { channel: 'instagram', kind: 'comment', text };
    try {
      return Object.assign({ ok: true }, Flow.verdict(await ai.draft(item, { info, topics, fact, lang: R.detectLang(text), owner: activity.owner(user.id, 'instagram') }), item, [info, fact], topics));
    } catch (e) {
      console.error('try a question failed', e.message);
      return NO((views.plainError(e.message) || 'ReplyLive could not write a draft.') + ' Try again.');
    }
  }
  if (name === 'templates') {
    const conn = store.waConnection(user.id);
    if (!conn || !conn.wabaId) return NO('Connect a WhatsApp Business number first. Templates belong to that account.');
    const token = connToken(conn);
    if (!token) return NO('The stored WhatsApp token could not be read. Reconnect the number.');
    try {
      const templates = await whatsapp.listTemplates(conn.wabaId, token);
      const mine = (store.data.templateSends || []).filter((t) => t.userId === user.id).slice(0, 20);
      return { ok: true, templates, sends: mine };
    } catch (e) {
      console.error('whatsapp template list failed:', e.detail || e.message);
      return NO('WhatsApp would not list the templates. ' + (e.detail || e.message));
    }
  }
  if (name === 'template-create') {
    const conn = store.waConnection(user.id);
    if (!conn || !conn.wabaId) return NO('Connect a WhatsApp Business number first.');
    const token = connToken(conn);
    if (!token) return NO('The stored WhatsApp token could not be read. Reconnect the number.');
    const tname = String(body.name || '').trim().toLowerCase();
    const language = String(body.language || '').trim();
    const category = String(body.category || '').trim().toUpperCase();
    const text = String(body.body || '').trim();
    if (!/^[a-z0-9_]{1,512}$/.test(tname)) return NO('A template name uses lowercase letters, numbers and underscores only, like order_update.');
    if (!/^[a-z]{2,3}(_[A-Z]{2})?$/.test(language)) return NO('Pick a language for the template.');
    if (!['MARKETING', 'UTILITY', 'AUTHENTICATION'].includes(category)) return NO('Pick a category: utility, marketing or authentication.');
    if (!text || text.length > 1024) return NO('The message has to be between 1 and 1024 characters.');
    try {
      const made = await whatsapp.createTemplate(conn.wabaId, token, { name: tname, language, category, body: text });
      push(user.id, { kind: 'templates', value: Date.now() });
      return { ok: true, id: made.id || null, status: made.status || 'PENDING', name: tname, language, category, body: text };
    } catch (e) {
      console.error('whatsapp template create failed:', e.detail || e.message);
      return NO('WhatsApp would not create the template. ' + (e.detail || e.message));
    }
  }
  if (name === 'template-send') {
    const conn = store.waConnection(user.id);
    if (!conn) return NO('Connect a WhatsApp Business number first.');
    const token = connToken(conn);
    if (!token) return NO('The stored WhatsApp token could not be read. Reconnect the number.');
    const to = String(body.to || '').replace(/[^0-9]/g, '');
    const tname = String(body.name || '').trim();
    const language = String(body.language || '').trim();
    if (to.length < 8 || to.length > 15) return NO('Type the number with its country code, digits only, like 918221016809.');
    if (!tname || !language) return NO('Pick a template first.');
    try {
      const out = await whatsapp.sendTemplate(conn.phoneNumberId, token, to, { name: tname, language });
      const wamid = (out.messages && out.messages[0] && out.messages[0].id) || null;
      const row = { id: 'tpl_' + crypto.randomBytes(6).toString('hex'), userId: user.id, name: tname, language, to, wamid, status: 'sent', at: new Date().toISOString() };
      store.data.templateSends = [row].concat(store.data.templateSends || []).slice(0, 50);
      store.save();
      push(user.id, { kind: 'templates', value: Date.now() });
      return { ok: true, wamid, to };
    } catch (e) {
      console.error('whatsapp template send failed:', e.detail || e.message);
      return NO('WhatsApp would not send the template. ' + (e.detail || e.message));
    }
  }
  if (name === 'done') {
    user.onboarded = true;
    store.save();
    return { ok: true };
  }
  const id = /^item\/([A-Za-z0-9_]+)$/.exec(name);
  if (!id) return NO('Unknown action.');
  if (!store.getEvent(id[1], user.id)) return NO('This message is no longer here.');
  const text = (v, max) => (v === undefined || v === null ? undefined : String(v).slice(0, max));
  return flow.act(id[1], String(body.name || ''), {
    text: text(body.text, 20000),
    lang: R.LANGS.includes(body.lang) ? body.lang : undefined,
    instruction: text(body.instruction, 500),
    fact: text(body.fact, 1000),
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL('http://localhost' + req.url); // joined, because a path like // is not a valid relative address
  const p = url.pathname.replace(/\/+$/, '') || '/';

  // Uptime monitors and link checkers often ask with HEAD. Answer it as GET, with
  // headers only, so a probe gets 200 instead of 405. The event stream is the one
  // route that must not be opened for a HEAD, because it never ends.
  if (req.method === 'HEAD') {
    res.headOnly = true;
    if (p === '/api/stream') return send(res, 200, '');
    req.method = 'GET';
  }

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
      return sendHtml(res, 200, views.signinPage({ error: url.searchParams.get('error'), email: url.searchParams.get('email'), code: Boolean(SIGNIN_CODE) }));
    }
    if (p === '/signin.html') return redirect(res, '/signin');
    if (p === '/signin' && req.method === 'POST') {
      const body = parseForm(await readBody(req), req.headers['content-type']);
      const email = String(body.email || '').trim().toLowerCase();
      const back = (message) => redirect(res, '/signin?error=' + encodeURIComponent(message) + '&email=' + encodeURIComponent(email));
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) {
        return back('That email does not look right. Use an address like you@example.com.');
      }
      if (SIGNIN_CODE) {
        const refusal = checkSigninCode(req, body.code);
        if (refusal) return back(refusal);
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
      serveStatic(req, res, '/app/app.html');
      return;
    }

    // ---- the dashboard's own calls, all JSON
    if (p === '/api/app' || p.startsWith('/api/app/')) {
      const user = currentUser(req);
      if (!user) return sendJson(res, 401, { ok: false, error: 'You are signed out.' });
      if (p === '/api/app' && req.method === 'GET') return sendJson(res, 200, { ok: true, now: Date.now(), items: activity.items(user.id), state: snapshot(user) });
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Not allowed.' });
      return sendJson(res, 200, await appCall(user, p.slice('/api/app/'.length), Object(parseForm(await readBody(req), 'application/json'))));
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
          problem: subscribed ? null : 'Messages are not arriving',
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
        const token = readToken(conn);
        if (token) {
          try {
            await whatsapp.unsubscribeApp(conn.wabaId, token);
          } catch (e) {
            console.warn('whatsapp unsubscribe failed:', e.detail || e.message);
          }
        }
        store.clearWaConnection(user.id);
      }
      return disconnected(res, user, 'whatsapp', 'WhatsApp is disconnected and its token is deleted.');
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
        return sendHtml(res, 400, views.errorPage({ title: 'YouTube sign-in was not completed', message: 'Google returned an error, so nothing was connected.', details: err }));
      }
      const code = url.searchParams.get('code');
      if (!code) return sendHtml(res, 400, views.errorPage({ title: 'YouTube sign-in was not completed', message: 'Google did not send back the code ReplyLive needs, so nothing was connected.' }));
      try {
        const tok = await youtube.exchangeCode(code);
        if (!tok.refresh_token) {
          return sendHtml(res, 400, views.errorPage({ title: 'YouTube sign-in was not completed', message: 'Google did not send the lasting login ReplyLive needs. Remove ReplyLive from your Google account permissions, then connect again.' }));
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
          problem: null,
        });
        return redirect(res, '/dashboard?kind=ok&msg=' + encodeURIComponent('YouTube connected: ' + info.title));
      } catch (e) {
        return sendHtml(res, 400, views.errorPage({ title: 'YouTube could not be connected', message: 'Google refused the last step, so nothing was connected.', details: e.detail || e.message }));
      }
    }

    if (p === '/api/youtube/disconnect' && req.method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      store.clearYtConnection(user.id);
      return disconnected(res, user, 'youtube', 'YouTube is disconnected and its token is deleted.');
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
            message: 'Meta returned an error, so nothing was connected.',
            details: err + (errDesc ? ': ' + errDesc : ''),
          })
        );
      }
      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');
      const entry = state ? oauthStates.get(state) : null;
      if (!code) {
        return sendHtml(res, 400, views.errorPage({ title: 'Instagram login was not completed', message: 'Meta did not send back the code ReplyLive needs, so nothing was connected.' }));
      }
      if (!entry || entry.userId !== user.id) {
        return sendHtml(res, 400, views.errorPage({ title: 'This Instagram login could not be matched to your account', message: 'It was not started from your dashboard, or it expired. Start again from the dashboard.' }));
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
          problem: null,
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
            title: 'Instagram could not be connected',
            message: 'Meta refused the last step, so nothing was stored. The exact error is below.',
            details: meta.errorSummary(e),
          })
        );
      }
    }

    if (p === '/api/instagram/disconnect' && req.method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      const conn = store.connection(user.id);
      let note = 'Instagram is disconnected and its token is deleted.';
      const token = conn && readToken(conn);
      if (token) {
        try {
          await meta.unsubscribeApp(conn.igUserId, token);
        } catch (e) {
          note += ' Meta did not remove the message subscription: ' + meta.errorSummary(e);
        }
      }
      store.clearConnection(user.id);
      return disconnected(res, user, 'instagram', note);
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
    if (req.method === 'GET' && serveStatic(req, res, p === '/demo' ? '/app/app.html' : p)) return;
    if (p === '/favicon.ico') return send(res, 204, '');
    if (req.method === 'GET') {
      return sendHtml(res, 404, views.notFoundPage({ path: p, signedIn: !!currentUser(req) }));
    }
    return send(res, 405, 'method not allowed');
  } catch (err) {
    console.error('request failed', req.method, p, err.message);
    try {
      return sendHtml(res, 500, views.errorPage({ title: 'Something went wrong on our side', message: 'ReplyLive could not finish that request. Try again in a minute.' }));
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

async function ingestComment(user, conn, c, media) {
  const sourceId = 'comment:' + c.id;
  if (store.findEventBySource(sourceId)) return false;
  if (String(c.from && c.from.id) === String(conn.igUserId)) return false;
  if (!isFresh(user, conn, c.timestamp)) return false;
  if (looksSystem(c.text, c.username)) return false;
  activity.take(user, {
    userId: user.id,
    type: 'comment',
    sourceId,
    commentId: String(c.id),
    igsid: c.from && c.from.id ? String(c.from.id) : null,
    username: c.username || (c.from && c.from.username) || 'Someone',
    text: (c.text || '').slice(0, 2000),
    mediaId: String(media.id),
    where: igPlace(media),
    source: 'api-poll',
    rawTime: c.timestamp || null,
  });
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
          meta.graphBase() + '/' + conn.igUserId + '/media?limit=2&fields=id,caption,media_product_type&access_token=' + encodeURIComponent(token)
        );
        const media = await mediaRes.json();
        if (media.error) console.error('poll comments refused:', media.error.message);
        setProblem(user.id, 'instagram', media.error && media.error.code === 190 ? 'Login expired' : null);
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
            await ingestComment(user, conn, c, m);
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
            activity.take(user, {
              userId: user.id,
              type: 'dm',
              sourceId,
              igsid: fromId,
              username: (msg.from && msg.from.username) || (await igName(conn, fromId)) || 'Instagram user ' + fromId.slice(-6),
              storyReply: story,
              text: String(msgText).slice(0, 2000),
              messageId: msg.id,
              source: 'api-poll',
              rawTime: msg.created_time || null,
            });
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

activity.start();
server.listen(PORT, HOST, () => {
  console.log('ReplyLive listening on http://' + HOST + ':' + PORT);
  const cfg = configState();
  if (!cfg.ready) console.log('config incomplete:', cfg.missing.join(', '));
});

process.on('unhandledRejection', (e) => console.error('unhandled rejection', e && e.message));
