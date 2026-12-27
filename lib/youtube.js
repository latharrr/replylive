'use strict';
// YouTube Data API v3 helpers: channel, video comments, live chat.
const { env } = require('./env');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/youtube/v3';
const SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl';

// Daily quota is 10,000 units per project by default. These are the documented costs.
const QUOTA = {
  channelsList: 1,
  commentThreadsList: 1,
  commentsInsert: 50,
  liveBroadcastsList: 1,
  liveChatMessagesList: 5,
  liveChatMessagesInsert: 20,
};

function clientId() {
  return env('GOOGLE_CLIENT_ID');
}
function clientSecret() {
  return env('GOOGLE_CLIENT_SECRET');
}
function redirectUri() {
  return env('YOUTUBE_REDIRECT_URI') || 'https://app.143.lat/api/youtube/callback';
}
function ready() {
  return !!(clientId() && clientSecret());
}
function missing() {
  const out = [];
  if (!clientId()) out.push('GOOGLE_CLIENT_ID');
  if (!clientSecret()) out.push('GOOGLE_CLIENT_SECRET');
  return out;
}

function authUrl(state) {
  const q = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state: state || '',
  });
  return AUTH_URL + '?' + q.toString();
}

function formatError(payload) {
  if (!payload) return 'unknown error';
  const e = payload.error || payload;
  if (typeof e === 'string') return e;
  const bits = [];
  if (e.message) bits.push(e.message);
  if (e.code !== undefined) bits.push('code=' + e.code);
  if (Array.isArray(e.errors) && e.errors.length) {
    const reasons = e.errors.map((x) => x.reason).filter(Boolean);
    if (reasons.length) bits.push('reason=' + reasons.join(','));
  }
  return bits.length ? bits.join(' | ') : JSON.stringify(e).slice(0, 300);
}

async function request(url, options) {
  const res = await fetch(url, options);
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : {};
  } catch (e) {
    body = { raw: String(text).slice(0, 400) };
  }
  if (!res.ok || (body && body.error)) {
    const err = new Error('YouTube API request failed');
    err.youtube = true;
    err.status = res.status;
    err.body = body;
    err.detail = formatError(body);
    throw err;
  }
  return body;
}

async function exchangeCode(code) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: String(code),
      client_id: clientId(),
      client_secret: clientSecret(),
      redirect_uri: redirectUri(),
      grant_type: 'authorization_code',
    }).toString(),
  });
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : {};
  } catch (e) {
    body = { raw: String(text).slice(0, 300) };
  }
  if (!res.ok || body.error) {
    const err = new Error('Google refused the authorization code');
    err.youtube = true;
    err.status = res.status;
    err.detail = formatError(body);
    throw err;
  }
  return body;
}

async function refreshAccessToken(refreshToken) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: String(refreshToken),
      client_id: clientId(),
      client_secret: clientSecret(),
      grant_type: 'refresh_token',
    }).toString(),
  });
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : {};
  } catch (e) {
    body = { raw: String(text).slice(0, 300) };
  }
  if (!res.ok || body.error) {
    const err = new Error('Google refused the refresh token');
    err.youtube = true;
    err.status = res.status;
    err.detail = formatError(body);
    throw err;
  }
  return body;
}

function authHeaders(accessToken) {
  return { authorization: 'Bearer ' + accessToken };
}

async function channel(accessToken) {
  const body = await request(API + '/channels?part=snippet,contentDetails&mine=true', {
    headers: authHeaders(accessToken),
  });
  const item = (body.items || [])[0];
  if (!item) return null;
  return {
    channelId: item.id,
    title: item.snippet && item.snippet.title ? item.snippet.title : '',
    handle: item.snippet && item.snippet.customUrl ? item.snippet.customUrl : '',
    uploads: item.contentDetails && item.contentDetails.relatedPlaylists ? item.contentDetails.relatedPlaylists.uploads : null,
  };
}

async function commentThreads(accessToken, channelId, opts) {
  const o = opts || {};
  const q = new URLSearchParams({
    part: 'snippet',
    allThreadsRelatedToChannelId: channelId,
    order: 'time',
    maxResults: String(o.maxResults || 10),
    textFormat: 'plainText',
  });
  if (o.pageToken) q.set('pageToken', o.pageToken);
  return request(API + '/commentThreads?' + q.toString(), { headers: authHeaders(accessToken) });
}

async function videoTitle(accessToken, videoId) {
  const body = await request(API + '/videos?part=snippet&id=' + encodeURIComponent(videoId), { headers: authHeaders(accessToken) });
  return body.items && body.items[0] ? body.items[0].snippet.title : undefined;
}

async function replyToComment(accessToken, parentId, text) {
  return request(API + '/comments?part=snippet', {
    method: 'POST',
    headers: Object.assign({ 'content-type': 'application/json' }, authHeaders(accessToken)),
    body: JSON.stringify({ snippet: { parentId: String(parentId), textOriginal: String(text).slice(0, 10000) } }),
  });
}

// Google rejects broadcastStatus together with mine (incompatibleParameters), so list
// the channel's own broadcasts and keep the one that is actually live.
async function activeBroadcasts(accessToken) {
  const body = await request(API + '/liveBroadcasts?part=snippet,status&mine=true&maxResults=25', {
    headers: authHeaders(accessToken),
  });
  const live = (body.items || []).filter((b) => b.status && b.status.lifeCycleStatus === 'live');
  return { items: live };
}

async function liveChatMessages(accessToken, liveChatId, pageToken) {
  const q = new URLSearchParams({
    liveChatId: liveChatId,
    part: 'snippet,authorDetails',
    maxResults: '200',
  });
  if (pageToken) q.set('pageToken', pageToken);
  return request(API + '/liveChat/messages?' + q.toString(), { headers: authHeaders(accessToken) });
}

async function sendLiveChat(accessToken, liveChatId, text) {
  return request(API + '/liveChat/messages?part=snippet', {
    method: 'POST',
    headers: Object.assign({ 'content-type': 'application/json' }, authHeaders(accessToken)),
    body: JSON.stringify({
      snippet: { liveChatId: liveChatId, type: 'textMessageEvent', textMessageDetails: { messageText: String(text).slice(0, 200) } },
    }),
  });
}

module.exports = {
  videoTitle,
  SCOPE,
  QUOTA,
  ready,
  missing,
  redirectUri,
  authUrl,
  exchangeCode,
  refreshAccessToken,
  channel,
  commentThreads,
  replyToComment,
  activeBroadcasts,
  liveChatMessages,
  sendLiveChat,
  formatError,
};
