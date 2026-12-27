'use strict';
const crypto = require('crypto');
const { env, required } = require('./env');
const { safeEqual } = require('./crypto');

const GRAPH_VERSION = env('GRAPH_VERSION', 'v27.0');

function graphBase() {
  return 'https://graph.facebook.com/' + GRAPH_VERSION;
}

function loginDialogUrl(state) {
  const appId = required('META_APP_ID');
  const configId = required('INSTAGRAM_CONFIG_ID');
  const redirect = required('INSTAGRAM_REDIRECT_URI');
  const params = new URLSearchParams({
    client_id: appId,
    config_id: configId,
    redirect_uri: redirect,
    response_type: 'code',
    display: 'popup',
    prompt: 'login',
    state,
  });
  return 'https://www.facebook.com/dialog/oauth?' + params.toString();
}

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : {};
  } catch (e) {
    body = { raw: text.slice(0, 500) };
  }
  if (!res.ok || (body && body.error)) {
    const err = new Error('graph request failed');
    err.status = res.status;
    err.graphError = body && body.error ? body.error : body;
    throw err;
  }
  return body;
}

async function postJson(url, payload) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(payload || {}),
  });
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : {};
  } catch (e) {
    body = { raw: text.slice(0, 500) };
  }
  if (!res.ok || (body && body.error)) {
    const err = new Error('graph request failed');
    err.status = res.status;
    err.graphError = body && body.error ? body.error : body;
    throw err;
  }
  return body;
}

function errorSummary(err) {
  if (!err) return null;
  const g = err.graphError;
  if (g && typeof g === 'object') {
    const parts = [];
    if (g.message) parts.push(g.message);
    if (g.type) parts.push('type=' + g.type);
    if (g.code !== undefined) parts.push('code=' + g.code);
    if (g.error_subcode !== undefined) parts.push('subcode=' + g.error_subcode);
    if (g.fbtrace_id) parts.push('fbtrace_id=' + g.fbtrace_id);
    if (err.status) parts.push('http=' + err.status);
    return parts.join(' | ') || JSON.stringify(g).slice(0, 400);
  }
  return String(err.message || err).slice(0, 400);
}

// Step 1 of the OAuth callback: code -> Business Integration System User access token.
async function exchangeCode(code) {
  const appId = required('META_APP_ID');
  const appSecret = required('META_APP_SECRET');
  const redirect = required('INSTAGRAM_REDIRECT_URI');
  const params = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: redirect,
    code,
  });
  const body = await getJson(graphBase() + '/oauth/access_token?' + params.toString());
  if (!body.access_token) throw new Error('no access_token in token exchange response');
  return body;
}

async function assignedInstagramAccounts(token) {
  const body = await getJson(
    graphBase() + '/me/assigned_instagram_accounts?access_token=' + encodeURIComponent(token)
  );
  return Array.isArray(body.data) ? body.data : [];
}

async function instagramAccount(igId, token) {
  return getJson(
    graphBase() +
      '/' +
      encodeURIComponent(igId) +
      '?fields=username,name,profile_picture_url&access_token=' +
      encodeURIComponent(token)
  );
}

async function subscribeApp(igId, token) {
  // Meta requires subscribed_fields on this call; without it the API answers
  // "(#100) The parameter subscribed_fields is required."
  const fields = env('INSTAGRAM_SUBSCRIBED_FIELDS', 'comments,live_comments,messages');
  return postJson(
    graphBase() +
      '/' +
      encodeURIComponent(igId) +
      '/subscribed_apps?subscribed_fields=' +
      encodeURIComponent(fields) +
      '&access_token=' +
      encodeURIComponent(token),
    {}
  );
}

async function unsubscribeApp(igId, token) {
  const url =
    graphBase() + '/' + encodeURIComponent(igId) + '/subscribed_apps?access_token=' + encodeURIComponent(token);
  const res = await fetch(url, { method: 'DELETE' });
  const text = await res.text();
  let body = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch (e) {
    body = { raw: text.slice(0, 300) };
  }
  if (!res.ok || body.error) {
    const err = new Error('unsubscribe failed');
    err.status = res.status;
    err.graphError = body.error || body;
    throw err;
  }
  return body;
}

async function replyToComment(commentId, message, token) {
  return postJson(
    graphBase() + '/' + encodeURIComponent(commentId) + '/replies?access_token=' + encodeURIComponent(token),
    { message }
  );
}

async function sendPrivateReply(igUserId, commentId, text, token) {
  return postJson(
    graphBase() + '/' + encodeURIComponent(igUserId) + '/messages?access_token=' + encodeURIComponent(token),
    { recipient: { comment_id: commentId }, message: { text } }
  );
}

async function sendMessage(igUserId, recipientIgsid, text, token) {
  return postJson(
    graphBase() + '/' + encodeURIComponent(igUserId) + '/messages?access_token=' + encodeURIComponent(token),
    { recipient: { id: recipientIgsid }, messaging_type: 'RESPONSE', message: { text } }
  );
}

// X-Hub-Signature-256 over the exact raw body, keyed with the app secret.
function verifySignature(rawBody, header, secretOverride) {
  const secret = secretOverride || env('META_APP_SECRET');
  if (!secret) return { ok: false, reason: 'META_APP_SECRET is not set on the server' };
  if (!header) return { ok: false, reason: 'missing X-Hub-Signature-256 header' };
  const m = /^sha256=([0-9a-f]{64})$/i.exec(String(header).trim());
  if (!m) return { ok: false, reason: 'malformed X-Hub-Signature-256 header' };
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return { ok: safeEqual(expected, m[1].toLowerCase()), reason: 'signature mismatch' };
}

module.exports = {
  GRAPH_VERSION,
  graphBase,
  loginDialogUrl,
  exchangeCode,
  assignedInstagramAccounts,
  instagramAccount,
  subscribeApp,
  unsubscribeApp,
  replyToComment,
  sendPrivateReply,
  sendMessage,
  verifySignature,
  errorSummary,
};
