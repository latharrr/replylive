'use strict';
// WhatsApp Cloud API + Embedded Signup helpers.
const { env } = require('./env');

const VERSION = env('GRAPH_VERSION', 'v27.0');
const GRAPH = 'https://graph.facebook.com/' + VERSION;

// WhatsApp may run on its own Meta app (a second app keeps its webhook callback
// separate from the Instagram one). Fall back to the main app when it does not.
function appId() {
  return env('WHATSAPP_APP_ID') || env('META_APP_ID');
}
function appSecret() {
  return env('WHATSAPP_APP_SECRET') || env('META_APP_SECRET');
}
function configId() {
  return env('WHATSAPP_CONFIG_ID');
}
function ready() {
  return !!(appId() && appSecret() && configId());
}
function missing() {
  const out = [];
  if (!appId()) out.push('WHATSAPP_APP_ID or META_APP_ID');
  if (!appSecret()) out.push('WHATSAPP_APP_SECRET or META_APP_SECRET');
  if (!configId()) out.push('WHATSAPP_CONFIG_ID');
  return out;
}

function formatError(err) {
  if (!err || typeof err !== 'object') return String(err);
  const bits = [];
  if (err.message) bits.push(err.message);
  if (err.code !== undefined) bits.push('code=' + err.code);
  if (err.error_subcode !== undefined) bits.push('subcode=' + err.error_subcode);
  if (err.error_user_title) bits.push(err.error_user_title);
  if (err.error_user_msg) bits.push(err.error_user_msg);
  if (err.fbtrace_id) bits.push('fbtrace=' + err.fbtrace_id);
  return bits.join(' | ');
}

async function graphJson(url, options) {
  const res = await fetch(url, options);
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : {};
  } catch (e) {
    body = { raw: String(text).slice(0, 400) };
  }
  if (!res.ok || (body && body.error)) {
    const err = new Error('WhatsApp API request failed');
    err.whatsapp = true;
    err.status = res.status;
    err.body = body;
    err.detail = body && body.error ? formatError(body.error) : String(text).slice(0, 300);
    throw err;
  }
  return body;
}

// Embedded Signup returns a code; exchanging it yields a business integration
// system user token that can act on the customer's WABA.
async function exchangeCode(code) {
  const url =
    GRAPH +
    '/oauth/access_token?client_id=' +
    encodeURIComponent(appId()) +
    '&client_secret=' +
    encodeURIComponent(appSecret()) +
    '&code=' +
    encodeURIComponent(code);
  return graphJson(url);
}

async function phoneNumbers(wabaId, token) {
  return graphJson(GRAPH + '/' + encodeURIComponent(wabaId) + '/phone_numbers?access_token=' + encodeURIComponent(token));
}

async function subscribeApp(wabaId, token) {
  return graphJson(GRAPH + '/' + encodeURIComponent(wabaId) + '/subscribed_apps?access_token=' + encodeURIComponent(token), {
    method: 'POST',
  });
}

async function unsubscribeApp(wabaId, token) {
  return graphJson(GRAPH + '/' + encodeURIComponent(wabaId) + '/subscribed_apps?access_token=' + encodeURIComponent(token), {
    method: 'DELETE',
  });
}

async function businessProfile(phoneNumberId, token) {
  return graphJson(
    GRAPH +
      '/' +
      encodeURIComponent(phoneNumberId) +
      '/whatsapp_business_profile?fields=verified_name,display_phone_number,quality_rating&access_token=' +
      encodeURIComponent(token)
  );
}

// Free-form text is only allowed inside 24 hours of the person's last message.
async function sendText(phoneNumberId, token, to, body) {
  return graphJson(GRAPH + '/' + encodeURIComponent(phoneNumberId) + '/messages?access_token=' + encodeURIComponent(token), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: String(to),
      type: 'text',
      text: { preview_url: false, body: String(body).slice(0, 4096) },
    }),
  });
}

const WINDOW_MS = 24 * 60 * 60 * 1000;

function windowState(lastInboundAt) {
  if (!lastInboundAt) {
    return { open: false, msLeft: 0, note: 'Nobody has messaged this number yet, so WhatsApp will not allow a free-form reply.' };
  }
  const left = Date.parse(lastInboundAt) + WINDOW_MS - Date.now();
  if (left <= 0) {
    return {
      open: false,
      msLeft: 0,
      note: 'The 24 hour reply window closed. WhatsApp only allows a free-form reply within 24 hours of the person\u2019s last message.',
    };
  }
  const hours = Math.floor(left / 3600000);
  const mins = Math.floor((left % 3600000) / 60000);
  return {
    open: true,
    msLeft: left,
    note: 'Reply window open, ' + (hours > 0 ? hours + 'h ' : '') + mins + 'm left.',
  };
}

// ---------------------------------------------------------------- templates
// A template lives on the WhatsApp Business Account, so creating one puts it in WhatsApp Manager
// under the same account, and Meta decides its status: PENDING first, then APPROVED or REJECTED.

async function listTemplates(wabaId, token) {
  const body = await graphJson(
    GRAPH + '/' + encodeURIComponent(wabaId) + '/message_templates?fields=id,name,status,language,category,components,rejected_reason&limit=200&access_token=' + encodeURIComponent(token)
  );
  return (body.data || []).map((t) => ({
    id: t.id,
    name: t.name,
    language: t.language,
    category: t.category,
    status: t.status,
    rejected: t.rejected_reason && t.rejected_reason !== 'NONE' ? t.rejected_reason : null,
    body: ((t.components || []).find((c) => String(c.type).toUpperCase() === 'BODY') || {}).text || '',
  }));
}

async function createTemplate(wabaId, token, { name, language, category, body }) {
  const out = await graphJson(GRAPH + '/' + encodeURIComponent(wabaId) + '/message_templates', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({
      name,
      language,
      category,
      components: [{ type: 'BODY', text: body }],
    }),
  });
  return out;
}

async function sendTemplate(phoneNumberId, token, to, { name, language }) {
  return graphJson(GRAPH + '/' + encodeURIComponent(phoneNumberId) + '/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: String(to),
      type: 'template',
      template: { name, language: { code: language } },
    }),
  });
}

module.exports = {
  VERSION,
  GRAPH,
  ready,
  missing,
  configId,
  appId,
  appSecret,
  formatError,
  exchangeCode,
  phoneNumbers,
  subscribeApp,
  unsubscribeApp,
  listTemplates,
  createTemplate,
  sendTemplate,
  businessProfile,
  sendText,
  windowState,
  WINDOW_MS,
};
