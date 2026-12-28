'use strict';

const legal = require('./legal');

function esc(v) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const opts = { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true };
  try {
    return d.toLocaleString('en-IN', opts) + ' IST';
  } catch (e) {
    return d.toISOString();
  }
}

const BASE_CSS = `
@font-face{font-family:"Archivo";src:url(https://deepanshulathar.com/fonts/archivo-var.woff2) format("woff2");font-weight:100 900;font-stretch:62% 125%;font-display:swap}
:root{--paper:#F7F5F0;--card:#FFFFFF;--ink:#14141A;--muted:#5B6270;--violet:#1746D1;--violet-soft:#EDF1FE;--lime:#FFD23F;--line:rgba(17,19,23,.12);--line-soft:rgba(17,19,23,.07);--red:#B3261E;--green:#1B6E3C;--font:"Archivo",system-ui,-apple-system,"Segoe UI",sans-serif;--pad:clamp(20px,5vw,48px)}
*,*::before,*::after{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:400 17px/1.6 var(--font);-webkit-font-smoothing:antialiased}
h1,h2,h3{margin:0;font-weight:600;line-height:1.1;letter-spacing:-.03em}
p{margin:0}
a{color:inherit}
.wrap{max-width:1080px;margin:0 auto;padding:0 var(--pad)}
:focus-visible{outline:3px solid var(--violet);outline-offset:3px}
.top{border-bottom:1px solid var(--line-soft);background:var(--paper)}
.top-in{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:68px;padding-top:10px;padding-bottom:10px}
.brand{display:inline-block;text-decoration:none}
.brand b{display:block;font-size:19px;font-weight:600;letter-spacing:-.02em;line-height:1.1}
.brand span{display:block;margin-top:3px;font-size:11px;font-weight:600;letter-spacing:.11em;text-transform:uppercase;color:var(--muted)}
.top-right{display:flex;align-items:center;gap:12px;font-size:14px;color:var(--muted)}
.btn{display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;flex:0 0 auto;height:42px;padding:0 18px;border-radius:13px;background:var(--ink);color:#fff;font:600 14px/1 var(--font);text-decoration:none;border:0;cursor:pointer}
.btn:hover{background:#000}
.btn--violet{background:var(--violet)}
.btn--violet:hover{background:#1239ad}
.btn--ghost{background:transparent;color:var(--ink);border:1px solid var(--line)}
.btn--ghost:hover{background:rgba(17,19,23,.04)}
.btn--red{background:#fff;color:var(--red);border:1px solid rgba(179,38,30,.35)}
.btn--sm{height:36px;padding:0 14px;font-size:13px;border-radius:11px}
.card{background:var(--card);border:1px solid var(--line);border-radius:22px;padding:clamp(18px,2.4vw,26px)}
.card h2{font-size:17px}
.card h2 small{display:block;font-weight:500;font-size:12.5px;color:var(--muted);margin-top:4px;letter-spacing:0}
.muted{color:var(--muted)}
.chip{display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:999px;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;background:var(--violet-soft);color:var(--violet)}
.chip--lime{background:rgba(255,210,63,.3);color:#6B4B00}
.chip--ok{background:rgba(27,110,60,.12);color:var(--green)}
.chip--bad{background:rgba(179,38,30,.1);color:var(--red)}
/* long ids, links and emails must never widen the page */
body{overflow-wrap:anywhere}
article,.card,.row,.stat,.tile,p,span,b,pre,td,th,small,h1,h2,h3,label,form{min-width:0}
.card,article{overflow-wrap:anywhere}
@media (max-width:620px){
  .btn,.btn--sm{min-height:44px;padding:0 16px;font-size:14.5px}
  .btn--sm{height:auto;min-height:44px;padding:10px 14px}
  input,textarea,select{font-size:16px !important;min-height:46px}
  textarea{min-height:96px}
  input[type=checkbox]{width:22px;height:22px}
  .toggle{gap:10px}
  .top-in{min-height:60px}
  .top-right{gap:8px;font-size:13px;min-width:0}
  .top-right span{display:none}
  .wrap{padding:0 16px}
  h1.page{font-size:26px}
  .stat b{font-size:22px}
  .row{flex-wrap:wrap;gap:10px}
  .row > div{flex:1 1 100%}
  .row form{flex:0 0 100%;margin-top:4px}
  .row form .btn{width:100%}
}
@media (max-width:400px){
  .stats{grid-template-columns:1fr 1fr}
}
`;

function shell({ title, body, user, extraCss }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="robots" content="noindex" />
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%2314141A'/%3E%3Ccircle cx='32' cy='32' r='9' fill='%23FFD23F'/%3E%3Ccircle cx='32' cy='32' r='17' fill='none' stroke='%23FFD23F' stroke-opacity='.45' stroke-width='2.5'/%3E%3C/svg%3E" type="image/svg+xml" />
<style>${BASE_CSS}${extraCss || ''}</style>
</head>
<body>
<header class="top">
  <div class="wrap top-in">
    <a class="brand" href="/"><b>ReplyLive</b><span>by Lathar Labs</span></a>
    <div class="top-right">
      ${user ? `<span>${esc(user.email)}</span><form method="post" action="/signout" style="margin:0"><button class="btn btn--ghost btn--sm" type="submit">Sign out</button></form>` : `<a class="btn btn--ghost btn--sm" href="/">Back to ReplyLive</a>`}
    </div>
  </div>
</header>
${body}
<footer style="padding:32px 0 40px">
  <div class="wrap" style="font-size:13px;color:var(--muted);display:flex;gap:14px;flex-wrap:wrap">
    <span>ReplyLive by Lathar Labs</span>
    <a href="/data-deletion">Delete your data</a>
    <a href="/privacy">Privacy policy</a>
    <a href="/terms">Terms of service</a>
    <a href="https://wa.me/918221016809" target="_blank" rel="noopener">WhatsApp</a>
    <a href="mailto:deepanshulathar@gmail.com">deepanshulathar@gmail.com</a>
  </div>
</footer>
</body>
</html>`;
}

function signinPage({ error, email }) {
  const body = `
<main style="padding:clamp(40px,7vw,76px) 0 60px">
  <div class="wrap" style="max-width:620px">
    <p style="font-size:12px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)">Sign in</p>
    <h1 style="font-size:clamp(30px,4.6vw,44px);margin-top:16px">Sign in to ReplyLive</h1>
    <div class="card" style="margin-top:26px">
      <h2>Email sign in <small>Demo sign in: no password. The email is the account, and it stays on this server.</small></h2>
      ${error ? `<p style="margin-top:14px;color:var(--red);font-size:14.5px">${esc(error)}</p>` : ''}
      <form method="post" action="/signin" style="margin-top:18px;display:flex;gap:10px;flex-wrap:wrap">
        <input type="email" name="email" required placeholder="you@example.com" value="${esc(email || '')}"
          style="flex:1 1 260px;height:46px;padding:0 14px;border-radius:12px;border:1px solid var(--line);background:#fff;font:400 15.5px/1 var(--font);color:var(--ink)" />
        <button class="btn btn--violet" type="submit">Continue</button>
      </form>
      <p style="margin-top:16px;font-size:13.5px;color:var(--muted)">After signing in you can connect your Instagram professional account, add your information, and approve the replies before anything is posted.</p>
    </div>
  </div>
</main>`;
  return shell({ title: 'Sign in · ReplyLive', body });
}

function notice(text, kind) {
  if (!text) return '';
  const color = kind === 'bad' ? 'var(--red)' : kind === 'ok' ? 'var(--green)' : 'var(--ink)';
  const bg = kind === 'bad' ? 'rgba(179,38,30,.07)' : kind === 'ok' ? 'rgba(27,110,60,.08)' : 'var(--violet-soft)';
  return `<div style="margin-top:18px;padding:14px 16px;border-radius:14px;background:${bg};color:${color};font-size:14.5px;line-height:1.5">${esc(text)}</div>`;
}

function stateChip(ev) {
  switch (ev.status) {
    case 'sent':
      return /^outbound/.test(ev.type || '') ? '<span class="chip chip--ok">Sent</span>' : '<span class="chip chip--ok">Posted</span>';
    case 'auto_sent':
      return '<span class="chip chip--ok">Sent automatically</span>';
    case 'draft':
      return '<span class="chip chip--lime">Waiting for you</span>';
    case 'rejected':
      return '<span class="chip">Rejected</span>';
    case 'skipped':
      return '<span class="chip">Left alone</span>';
    case 'error':
      return '<span class="chip chip--bad">Failed</span>';
    case 'received':
      return '<span class="chip">Received</span>';
    case 'drafting':
      return '<span class="chip chip--lime">Drafting…</span>';
    default:
      return '<span class="chip">' + esc(ev.status) + '</span>';
  }
}


// Turns Meta's error strings into something a creator can act on, keeping the raw
// text underneath for anyone who needs it.
function plainError(raw) {
  const t = String(raw || '');
  if (/2534022|outside of allowed window|outside the allowed window/i.test(t)) {
    return 'Instagram refused this DM because it only allows a reply inside the 24 hour window that opens when the person messages you, and it has not accepted this person\u2019s message as an incoming message for the app yet. Ask them to send it again once message delivery is working, or reply to them inside Instagram.';
  }
  if (/code=190|Invalid OAuth access token/i.test(t)) {
    return 'Instagram rejected the saved login for this account. Disconnect and connect Instagram again.';
  }
  if (/code=100|Unsupported|does not exist/i.test(t)) {
    return 'The request was rejected because something it expected was missing or no longer exists, for example the comment or the person.';
  }
  if (/131047|re-engagement|24 hour|outside of allowed window/i.test(t) && /whatsapp|131047|re-engagement/i.test(t)) {
    return 'WhatsApp only allows a free-form reply inside the 24 hours after the person\u2019s last message. That window has closed, so the reply was refused before it could cost anything.';
  }
  if (/131037|display name approval/i.test(t)) {
    return 'Meta has not approved this number\u2019s display name yet, so it will not send from it. A newly connected number can send a few messages, then Meta holds it until the business and its name are verified: finish business verification in Meta Business Suite, then check the number\u2019s name in WhatsApp Manager and request review if it shows as pending.';
  }
  if (/131030|not in allowed list|recipient phone number not in/i.test(t)) {
    return 'This is Meta test number, and it can only message numbers added to its own test list. Add this number in WhatsApp, API setup, under To, manage phone number list, and send again.';
  }
  if (/131026|Message Undeliverable|recipient is not a valid/i.test(t)) {
    return 'WhatsApp could not deliver this because the number cannot receive messages on WhatsApp.';
  }
  if (/132000|132001|template/i.test(t)) {
    return 'WhatsApp needs a pre-approved template to start a new conversation. This reply can only be sent inside an open 24 hour window.';
  }
  if (/quotaExceeded|dailyLimitExceeded/i.test(t)) {
    return 'YouTube refused this because the project has used its daily quota. Replies cost 50 units each and live chat checks 5, against 10,000 units a day.';
  }
  if (/commentsDisabled/i.test(t)) {
    return 'YouTube refused this because comments are turned off for that video.';
  }
  if (/liveChatEnded|liveChatNotFound/i.test(t)) {
    return 'YouTube refused this because the live chat has ended or could not be found.';
  }
  if (/forbidden|insufficientPermissions|unauthorized/i.test(t)) {
    return 'The account is connected but is not allowed to do this. Disconnect and connect the channel again to grant the reply permission.';
  }
  return '';
}

function typeLabel(t) {
  if (t === 'dm') return 'DM received';
  if (t === 'outbound_dm') return 'DM sent';
  if (t === 'live_comment') return 'Live comment';
  if (t === 'wa_message') return 'WhatsApp message';
  if (t === 'outbound_wa') return 'WhatsApp reply sent';
  if (t === 'yt_comment') return 'YouTube comment';
  if (t === 'yt_live') return 'Live chat message';
  if (t === 'outbound_yt') return 'YouTube reply sent';
  return 'Comment';
}

function platformLabel(p) {
  if (p === 'whatsapp') return 'WhatsApp';
  if (p === 'youtube') return 'YouTube';
  return 'Instagram';
}

function eventCard(ev) {
  const platform = ev.platform || 'instagram';
  const isComment = ev.type === 'comment' || ev.type === 'live_comment';
  const canAct = ev.status === 'draft' || ev.status === 'error';
  const approveLabel =
    platform === 'whatsapp'
      ? 'Approve &amp; send WhatsApp reply'
      : platform === 'youtube'
      ? ev.type === 'yt_live'
        ? 'Approve &amp; post in live chat'
        : 'Approve &amp; reply to comment'
      : isComment
      ? 'Approve &amp; post reply'
      : 'Approve &amp; send DM';
  const replyValue = ev.replyText || ev.draft || '';
  const resultLine = ev.result
    ? `<p style="margin-top:10px;font-size:13px;color:var(--green)">${esc(ev.result)}</p>`
    : '';
  const plain = ev.error ? plainError(ev.error) : '';
  const saidBy = platform === 'whatsapp' ? 'WhatsApp said' : platform === 'youtube' ? 'YouTube said' : 'Meta said';
  const refusedBy = platformLabel(platform);
  const errorLine = ev.error
    ? `<div style="margin-top:10px"><p style="font-size:13.5px;color:var(--red);line-height:1.5">${esc(plain || refusedBy + ' refused this. The exact error is below.')}</p><p style="margin-top:4px;font-size:11.5px;color:var(--muted);word-break:break-word">${esc(saidBy)}: ${esc(ev.error)}</p></div>`
    : '';
  const privateLine = ev.privateReply
    ? ev.privateReply.messageId
      ? `<p style="margin-top:8px;font-size:13px;color:var(--green)">Private reply sent · message_id ${esc(ev.privateReply.messageId)}</p>`
      : `<p style="margin-top:8px;font-size:13px;color:var(--red);word-break:break-word">Private reply failed: ${esc(ev.privateReply.error || 'unknown error')}</p>`
    : '';
  const bridgeNote = ev.source === 'api-poll' && ev.type === 'dm'
    ? '<p style="margin-top:8px;font-size:11.5px;color:var(--muted)">Read from the Instagram API, not delivered by Meta\u2019s webhook. Instagram may refuse a reply to it.</p>'
    : '';
  const windowLine = ev.windowNote
    ? `<p style="margin-top:8px;font-size:12.5px;color:${ev.windowOpen === false ? 'var(--red)' : 'var(--muted)'}">${esc(ev.windowNote)}</p>`
    : '';
  const noteLine = ev.draftNote
    ? `<p style="margin-top:8px;font-size:12.5px;color:var(--muted)">Draft note: ${esc(ev.draftNote)}${ev.grounded === false ? ' · not found in your information, so it offers to confirm' : ''}</p>`
    : '';
  const form = canAct
    ? `<form method="post" action="/api/event/${esc(ev.id)}/action" style="margin-top:12px">
        <label style="display:block;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin-bottom:6px">Reply text (edit before approving if you want)</label>
        <textarea name="text" rows="3" style="width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line);font:400 15px/1.5 var(--font);color:var(--ink);background:#fff;resize:vertical">${esc(replyValue)}</textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
          <button class="btn btn--violet btn--sm" name="action" value="approve" type="submit">${approveLabel}</button>
          ${platform === 'instagram' && isComment ? '<button class="btn btn--ghost btn--sm" name="action" value="private" type="submit">Send private reply</button>' : ''}
          <button class="btn btn--red btn--sm" name="action" value="reject" type="submit">Reject</button>
        </div>
        ${platform === 'instagram' && isComment ? '<p style="margin-top:8px;font-size:12px;color:var(--muted)">Send private reply sends the text above as one DM to the commenter.</p>' : ''}
      </form>`
    : '';
  const timing = (function () {
    if (!ev.tReceived) return '';
    const bits = [];
    if (ev.tShown) bits.push('shown ' + ((ev.tShown - ev.tReceived) / 1000).toFixed(1) + 's after Meta sent it');
    if (ev.tDraft) bits.push('draft ' + ((ev.tDraft - ev.tReceived) / 1000).toFixed(1) + 's');
    return bits.length ? `<p style="margin-top:8px;font-size:11.5px;color:var(--muted)">${esc(bits.join(' · '))}</p>` : '';
  })();
  return `<article id="ev-${esc(ev.id)}" style="border:1px solid var(--line);border-radius:16px;padding:16px;background:#fff">
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
      <span class="chip${platform === 'instagram' ? '' : ' chip--lime'}">${esc(platformLabel(platform))}</span>
      <span class="chip">${esc(typeLabel(ev.type))}</span>
      <b style="font-size:14.5px">@${esc(ev.username || 'unknown')}</b>
      <span class="muted" style="font-size:12.5px">${esc(fmtTime(ev.receivedAt))}</span>
      ${stateChip(ev)}
    </div>
    <p style="margin-top:10px;font-size:15px;line-height:1.5">${esc(ev.text || '(no text)')}</p>
    ${ev.storyReply ? '<p style="margin-top:6px;font-size:12px;color:var(--muted)">Reply to your story' + (ev.storyReply.url ? ' · <a href="' + esc(ev.storyReply.url) + '" rel="noreferrer noopener" target="_blank">story link</a>' : '') + '</p>' : ''}
    ${bridgeNote}
    ${noteLine}
    ${windowLine}
    ${form}
    ${resultLine}
    ${errorLine}
    ${privateLine}
    ${timing}
  </article>`;
}

function dashboardPage({ user, conn, settings, knowledge, events, counts, notices, noticeKind, configState, waConn, ytConn, waConfig, ytConfig }) {
  const css = `
.dash{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:18px;margin-top:24px}
@media (max-width:880px){.dash{grid-template-columns:1fr}}
.stack{display:flex;flex-direction:column;gap:18px}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:16px}
@media (max-width:620px){.stats{grid-template-columns:repeat(2,1fr)}}
.stat{background:var(--paper);border:1px solid var(--line-soft);border-radius:14px;padding:12px 14px}
.stat b{display:block;font-size:24px;font-weight:600;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.stat span{display:block;margin-top:2px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);font-weight:600}
.row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--line-soft)}
.row:first-of-type{border-top:0}
.row b{font-size:14.5px;font-weight:600}
.row p{font-size:12.5px;color:var(--muted);margin-top:2px}
textarea.k{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line);font:400 14.5px/1.55 var(--font);color:var(--ink);background:#fff;resize:vertical}
.toggle{display:inline-flex;align-items:center;gap:8px;font-size:13.5px}
input[type=checkbox]{width:18px;height:18px;accent-color:var(--violet)}
h1.page{font-size:clamp(26px,3.6vw,34px);margin-top:14px}
`;
  const connBlock = conn
    ? `<div class="row" style="border-top:0;padding-top:0">
        <div>
          <b>@${esc(conn.username || 'instagram account')}</b>
          <p>Instagram professional account ID ${esc(conn.igUserId)}${conn.subscribed === false ? ' · webhook subscription failed, see the note below' : ' · webhooks subscribed'}</p>
        </div>
        <form method="post" action="/api/instagram/disconnect" style="margin:0"><button class="btn btn--red btn--sm" type="submit">Disconnect</button></form>
      </div>`
    : `<div class="row" style="border-top:0;padding-top:0">
        <div>
          <b>No Instagram account connected</b>
          <p>${configState.ready ? 'Connect your professional account to receive comments and DMs here.' : esc(configState.reason)}</p>
        </div>
        ${configState.ready ? '<a class="btn btn--violet" href="/api/instagram/connect">Connect Instagram</a>' : '<span class="btn btn--ghost" aria-disabled="true">Connect Instagram</span>'}
      </div>`;

  const wa = waConn
    ? `<div class="row" style="border-top:0;padding-top:0">
        <div>
          <b>${esc(waConn.verifiedName || waConn.displayPhone || 'WhatsApp number')}${waConn.test ? ' <span class="chip chip--lime">Test number</span>' : ''}</b>
          <p>${esc(waConn.displayPhone || 'number')} · WABA ${esc(String(waConn.wabaId || 'not known yet'))} · phone number ID ${esc(String(waConn.phoneNumberId || ''))}</p>
          ${waConn.test ? '<p style="margin-top:4px">Meta\u2019s test number. It can only message numbers on its own test list, up to five, and it cannot be used for App Review or real customers. ' + (waConn.tokenEnc ? '' : 'No access token is stored for it yet, so replies will not send until one is.') + '</p>' : ''}
        </div>
        <form method="post" action="/api/whatsapp/disconnect" style="margin:0"><button class="btn btn--red btn--sm" type="submit">Disconnect</button></form>
      </div>`
    : `<div class="row" style="border-top:0;padding-top:0">
        <div>
          <b>No WhatsApp number connected</b>
          <p>${waConfig && waConfig.ready ? 'Connect a WhatsApp Business number with Meta Embedded Signup. WhatsApp only allows a free-form reply inside 24 hours of the person\u2019s last message.' : esc((waConfig && waConfig.reason) || 'WhatsApp is not configured on the server yet.')}</p>
        </div>
        ${waConfig && waConfig.ready ? '<a class="btn btn--violet" href="/api/whatsapp/connect">Connect WhatsApp</a>' : '<span class="btn btn--ghost" aria-disabled="true">Connect WhatsApp</span>'}
      </div>`;

  const yt = ytConn
    ? `<div class="row" style="border-top:0;padding-top:0">
        <div>
          <b>${esc(ytConn.title || 'YouTube channel')}</b>
          <p>Channel ${esc(String(ytConn.channelId || ''))}${ytConn.liveChatId ? ' · live chat found' : ''} · replies allowed with youtube.force-ssl</p>
        </div>
        <form method="post" action="/api/youtube/disconnect" style="margin:0"><button class="btn btn--red btn--sm" type="submit">Disconnect</button></form>
      </div>`
    : `<div class="row" style="border-top:0;padding-top:0">
        <div>
          <b>No YouTube channel connected</b>
          <p>${ytConfig && ytConfig.ready ? 'Connect the channel with Google. Reads comments and live chat, and replies as the channel.' : esc((ytConfig && ytConfig.reason) || 'YouTube is not configured on the server yet.')}</p>
        </div>
        ${ytConfig && ytConfig.ready ? '<a class="btn btn--violet" href="/api/youtube/connect">Connect YouTube</a>' : '<span class="btn btn--ghost" aria-disabled="true">Connect YouTube</span>'}
      </div>`;

  const activity = events.length
    ? events.map(eventCard).join('')
    : `<p class="muted" style="font-size:14.5px">Nothing yet. When someone comments on your posts or sends a DM, it appears here with a drafted reply.</p>`;

  const body = `
<main style="padding:clamp(28px,4vw,48px) 0 40px">
  <div class="wrap">
    <p style="font-size:12px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)">Dashboard</p>
    <h1 class="page">Replies waiting for you, and everything that was sent.</h1>
    ${notice(notices)}
    <div class="dash">
      <div class="stack">
        <section class="card">
          <h2>Instagram <small>Official Meta login. The token stays on this server.</small></h2>
          ${connBlock}
        </section>

        <section class="card">
          <h2>WhatsApp <small>Meta Embedded Signup. The token stays on this server.</small></h2>
          ${wa}
        </section>

        <section class="card">
          <h2>YouTube <small>Google sign-in with youtube.force-ssl. The refresh token stays on this server.</small></h2>
          ${yt}
          <p style="margin-top:10px;font-size:12px;color:var(--muted)">Quota: a live chat check costs 5 units, a comment reply 50, a live chat reply 20, against 10,000 units a day by default. Live chat is checked about once a minute while this dashboard is open.</p>
          <p style="margin-top:6px;font-size:12px;color:var(--muted)">ReplyLive uses YouTube API Services. <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a> &middot; <a href="https://policies.google.com/privacy">Google Privacy Policy</a></p>
        </section>

        <section class="card">
          <h2>Activity <small>Comments and DMs received on the connected account</small></h2>
          <div class="stats">
            <div class="stat"><b id="c-asked">${counts.asked}</b><span>Received</span></div>
            <div class="stat"><b id="c-answered">${counts.answered}</b><span>Replied</span></div>
            <div class="stat"><b id="c-pending">${counts.pending}</b><span>Waiting for you</span></div>
            <div class="stat"><b id="c-failed">${counts.failed}</b><span>Failed sends</span></div>
          </div>
          <div id="activity" style="display:flex;flex-direction:column;gap:12px;margin-top:18px">${activity}</div>
        </section>
      </div>

      <div class="stack">
        <section class="card">
          <h2>Controls</h2>
          <form method="post" action="/api/settings" style="margin-top:6px">
            <div class="row">
              <div><b>Automation</b><p>Off means nothing is drafted and nothing is sent.</p></div>
              <label class="toggle"><input type="checkbox" name="automation" value="on" ${settings.automation ? 'checked' : ''}/> On</label>
            </div>
            <div class="row">
              <div><b>Approval first</b><p>On means every reply waits for your approval.</p></div>
              <label class="toggle"><input type="checkbox" name="approvalFirst" value="on" ${settings.approvalFirst ? 'checked' : ''}/> On</label>
            </div>
            <div class="row" style="display:block">
              <div><b>Topics it must never answer</b><p>Comma separated. For these it will say the creator will confirm.</p></div>
              <input name="blockedTopics" value="${esc((settings.blockedTopics || []).join(', '))}" placeholder="refunds, medical advice"
                style="width:100%;margin-top:8px;height:42px;padding:0 12px;border-radius:12px;border:1px solid var(--line);font:400 14.5px/1 var(--font);background:#fff;color:var(--ink)" />
            </div>
            <button class="btn btn--violet btn--sm" type="submit" style="margin-top:14px">Save controls</button>
          </form>
        </section>

        <section class="card">
          <h2>Your information <small>Replies use only this. Nothing here means the reply says you will confirm.</small></h2>
          <form method="post" action="/api/knowledge" style="margin-top:12px">
            <textarea class="k" name="knowledge" rows="10" placeholder="Course or product name, fees, batch timings, links, common questions and answers...">${esc(knowledge)}</textarea>
            <button class="btn btn--violet btn--sm" type="submit" style="margin-top:12px">Save information</button>
          </form>
          <p style="margin-top:10px;font-size:12px;color:var(--muted)">Replies are written in the viewer's language: English, Hindi or Hinglish.</p>
        </section>

        <section class="card" id="delete">
          <h2>Delete my data <small>Removes this account, its channels, its tokens and its activity log from app.143.lat.</small></h2>
          <p style="margin-top:12px;font-size:14px">Disconnecting a channel deletes that channel's token immediately. This removes everything in one step: your email, your settings and information, the Instagram, WhatsApp and YouTube tokens, and every comment, message and draft in the activity log. It cannot be undone.</p>
          <form method="post" action="/api/account/delete" style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap;align-items:center">
            <input name="confirm" required autocomplete="off" aria-label="Type delete to confirm" placeholder="Type delete to confirm"
              style="flex:1 1 220px;height:44px;padding:0 14px;border-radius:12px;border:1px solid var(--line);background:#fff;font:400 15px/1 var(--font);color:var(--ink)" />
            <button class="btn btn--red" type="submit">Delete my data</button>
          </form>
          <p style="margin-top:10px;font-size:12px;color:var(--muted)">Prefer email? Write to <a href="mailto:deepanshulathar@gmail.com">deepanshulathar@gmail.com</a> from the address you sign in with, and it is done within 30 days.</p>
        </section>
      </div>
    </div>
  </div>
</main>
<script>
(function () {
  var list = document.getElementById('activity');
  var map = { asked: 'c-asked', answered: 'c-answered', pending: 'c-pending', failed: 'c-failed' };
  var pending = new Map();
  function setCounts(c) {
    if (!c) return;
    Object.keys(map).forEach(function (k) {
      var el = document.getElementById(map[k]);
      if (el && c[k] !== undefined) el.textContent = c[k];
    });
  }
  function replaceItem(id, html) {
    var cur = document.getElementById('ev-' + id);
    if (!cur) {
      if (list.firstElementChild && list.firstElementChild.tagName === 'P') list.innerHTML = '';
      list.insertAdjacentHTML('afterbegin', html);
      return;
    }
    if (cur.contains(document.activeElement)) { pending.set(id, html); return; }
    cur.outerHTML = html;
  }
  document.addEventListener('focusout', function () {
    setTimeout(function () {
      if (!pending.size || list.contains(document.activeElement)) return;
      pending.forEach(function (h, id) {
        var cur = document.getElementById('ev-' + id);
        if (cur) cur.outerHTML = h;
      });
      pending.clear();
    }, 0);
  });
  if (!window.EventSource) return;
  var es = new EventSource('/api/stream');
  es.onmessage = function (e) {
    var m;
    try { m = JSON.parse(e.data); } catch (err) { return; }
    if (m.kind === 'init') {
      if (list) list.innerHTML = m.html || '<p class="muted" style="font-size:14.5px">Nothing yet. When someone comments on your posts or sends a DM, it appears here with a drafted reply.</p>';
      setCounts(m.counts);
      return;
    }
    if (m.kind === 'new' || m.kind === 'update') {
      if (list) replaceItem(m.id, m.html);
      setCounts(m.counts);
    }
  };
})();
</script>`;
  return shell({ title: 'Dashboard · ReplyLive', body, user, extraCss: css });
}

function errorPage({ title, message, details }) {
  const body = `
<main style="padding:clamp(40px,7vw,76px) 0 60px">
  <div class="wrap" style="max-width:720px">
    <p style="font-size:12px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)">ReplyLive</p>
    <h1 style="font-size:clamp(26px,3.6vw,34px);margin-top:14px">${esc(title)}</h1>
    <div class="card" style="margin-top:22px">
      <p style="font-size:15.5px;line-height:1.6">${esc(message)}</p>
      ${details ? `<pre style="margin-top:14px;white-space:pre-wrap;word-break:break-word;font-size:13px;background:var(--paper);border:1px solid var(--line-soft);border-radius:12px;padding:12px">${esc(details)}</pre>` : ''}
      <p style="margin-top:18px"><a class="btn btn--ghost btn--sm" href="/dashboard">Back to dashboard</a></p>
    </div>
  </div>
</main>`;
  return shell({ title: title + ' · ReplyLive', body });
}


function whatsappConnectPage({ user, appId, configId, version }) {
  const body = `
<main style="padding:clamp(28px,4vw,48px) 0 40px">
  <div class="wrap" style="max-width:720px">
    <p style="font-size:12px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)">WhatsApp</p>
    <h1 class="page">Connect a WhatsApp Business number.</h1>
    <section class="card" style="margin-top:20px">
      <p style="font-size:15px;line-height:1.6">Meta will open its own Embedded Signup window. Sign in with the Facebook account that manages the WhatsApp Business Account, pick the business and the number, and finish. Nothing is stored in this browser; the access token is exchanged on the server and encrypted.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:18px">
        <button class="btn btn--violet" id="wa-start" type="button" disabled>Start WhatsApp signup</button>
        <a class="btn btn--ghost" href="/dashboard">Back to dashboard</a>
      </div>
      <p id="wa-status" style="margin-top:14px;font-size:13.5px;color:var(--muted)">Loading Facebook&rsquo;s script&hellip;</p>
      <p style="margin-top:18px;font-size:12px;color:var(--muted)">App ${esc(appId)} &middot; configuration ${esc(configId)}</p>
    </section>
  </div>
</main>
<script>
(function () {
  var statusEl = document.getElementById('wa-status');
  var btn = document.getElementById('wa-start');
  var session = { wabaId: null, phoneNumberId: null };
  var ready = false;
  function say(text, bad) {
    statusEl.textContent = text;
    statusEl.style.color = bad ? 'var(--red)' : 'var(--muted)';
  }
  function enable() {
    btn.disabled = false;
    btn.removeAttribute('aria-disabled');
  }
  window.fbAsyncInit = function () {
    try {
      FB.init({ appId: '${esc(appId)}', autoLogAppEvents: true, xfbml: false, version: '${esc(version)}' });
      ready = true;
      enable();
      say('Ready. Start the signup when you are.');
    } catch (e) {
      say('Facebook answered, but it could not start: ' + e.message, true);
    }
  };
  (function (d, s, id) {
    if (d.getElementById(id)) return;
    var js = d.createElement(s);
    js.id = id;
    js.async = true;
    js.defer = true;
    js.crossOrigin = 'anonymous';
    js.src = 'https://connect.facebook.net/en_US/sdk.js';
    js.onerror = function () {
      say('Facebook\u2019s script could not load. Something on this computer is blocking connect.facebook.net, usually an ad blocker or a privacy extension. Allow it for app.143.lat and reload this page.', true);
    };
    var first = d.getElementsByTagName(s)[0];
    first.parentNode.insertBefore(js, first);
  })(document, 'script', 'facebook-jssdk');
  setTimeout(function () {
    if (!ready && !window.FB) {
      say('Facebook\u2019s script has not loaded after six seconds. A blocker is the usual cause: allow connect.facebook.net for app.143.lat and reload.', true);
    }
  }, 6000);
  window.addEventListener('message', function (event) {
    var origin = '';
    try { origin = new URL(event.origin).hostname; } catch (e) { return; }
    if (!/facebook\.com$/.test(origin)) return;
    try {
      var data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      if (data && data.type === 'WA_EMBEDDED_SIGNUP' && data.data) {
        if (data.data.waba_id) session.wabaId = data.data.waba_id;
        if (data.data.phone_number_id) session.phoneNumberId = data.data.phone_number_id;
        if (data.event === 'CANCEL' || data.event === 'ERROR') {
          say('Meta closed the signup before it finished, so nothing was connected. Start again when you are ready.', true);
        }
      }
    } catch (e) {}
  });
  btn.addEventListener('click', function () {
    if (!window.FB) {
      say('Facebook\u2019s script is not on the page, so the signup window cannot open. Allow connect.facebook.net for app.143.lat, reload, and try again.', true);
      return;
    }
    if (!ready) {
      say('Facebook is still starting up. Give it a second and click again.', true);
      return;
    }
    say('Opening Meta signup\u2026 If no window appears, your browser blocked the popup: allow popups for app.143.lat.');
    try {
      FB.login(function (response) {
        var code = response && response.authResponse && response.authResponse.code;
        if (!code) {
          say('Meta did not return a code, so nothing was connected. If the window closed on its own, start again.', true);
          return;
        }
        if (!session.wabaId || !session.phoneNumberId) {
          say('Meta returned a code but not the WhatsApp Business Account and number. Finish the whole signup window, including the number step, then start again.', true);
          return;
        }
        say('Finishing on the server\u2026');
        fetch('/api/whatsapp/exchange', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code: code, wabaId: session.wabaId, phoneNumberId: session.phoneNumberId }),
        })
          .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
          .then(function (out) {
            if (!out.ok || !out.body.ok) {
              say(out.body.error || 'The server could not finish the connection.', true);
              return;
            }
            window.location.href = '/dashboard?kind=ok&msg=' + encodeURIComponent(out.body.message || 'WhatsApp connected.');
          })
          .catch(function (e) { say('Could not reach the server: ' + e.message, true); });
      }, {
        config_id: '${esc(configId)}',
        response_type: 'code',
        override_default_response_type: true,
        extras: { setup: {} },
      });
    } catch (e) {
      say('Meta signup could not open: ' + e.message, true);
    }
  });
})();
</script>`;
  return shell({ title: 'Connect WhatsApp', body, user });
}

// Legal pages served on app.143.lat itself: /privacy, /terms, /data-deletion.
const LEGAL_CSS = `
.prose h2{font-size:20px;margin-top:34px;letter-spacing:-.02em}
.prose p{margin-top:12px;font-size:16px;line-height:1.65;color:var(--ink)}
.prose ul{margin:12px 0 0;padding-left:20px}
.prose li{margin-top:9px;font-size:16px;line-height:1.6}
.legal-lede{font-size:18px;line-height:1.6;color:var(--muted);margin-top:14px;max-width:60ch}
.legal-eff{margin-top:16px;font-size:12px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.legal-nav{margin-top:36px;font-size:13.5px;color:var(--muted);display:flex;gap:10px;flex-wrap:wrap}
@media (max-width:620px){.prose h2{font-size:18px;margin-top:26px}.prose p,.prose li{font-size:15.5px}.legal-lede{font-size:16.5px}}
`;

function legalPage({ slug }) {
  const doc = legal.PAGES[slug];
  if (!doc) throw new Error('unknown legal page: ' + slug);
  const body = `
<main style="padding:clamp(26px,5vw,52px) 0 20px">
  <div class="wrap" style="max-width:760px">
    <h1 style="font-size:clamp(28px,5.4vw,40px)">${esc(doc.title)}</h1>
    <p class="legal-lede">${esc(doc.lede)}</p>
    <p class="legal-eff">ReplyLive by Lathar Labs · Effective ${esc(doc.effective)}</p>
    <article class="prose" style="margin-top:6px">
      ${doc.sections
        .map(
          (s) => `<h2>${esc(s.h)}</h2>
      ${(s.p || []).map((t) => `<p>${esc(t)}</p>`).join('\n      ')}
      ${(s.phtml || []).map((h) => `<p>${h}</p>`).join('\n      ')}
      ${s.ul ? `<ul>${s.ul.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}`
        )
        .join('\n      ')}
    </article>
    <div class="legal-nav">
      <a href="/">Back to ReplyLive</a><span>·</span>
      <a href="/data-deletion">Delete your data</a><span>·</span>
      <a href="/privacy">Privacy policy</a><span>·</span>
      <a href="/terms">Terms of service</a><span>·</span>
      <a href="https://wa.me/918221016809" target="_blank" rel="noopener">WhatsApp</a>
    </div>
  </div>
</main>`;
  return shell({ title: doc.title + ' · ReplyLive', body, extraCss: LEGAL_CSS });
}

function deletedPage() {
  const body = `
<main style="padding:clamp(40px,7vw,76px) 0 60px">
  <div class="wrap" style="max-width:620px">
    <p style="font-size:12px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)">Deleted</p>
    <h1 style="font-size:clamp(28px,4.6vw,40px);margin-top:14px">Your data is deleted</h1>
    <p style="margin-top:16px">The account, its channels, its tokens and its activity log are gone from app.143.lat. The Instagram, WhatsApp and YouTube access this app held is revoked with them.</p>
    <p style="margin-top:12px">You can also remove ReplyLive in your Instagram or Facebook settings under Apps and websites, and in your Google Account under Third-party access.</p>
    <p style="margin-top:22px"><a class="btn btn--violet" href="/">Back to ReplyLive</a></p>
  </div>
</main>`;
  return shell({ title: 'Data deleted · ReplyLive', body });
}

module.exports = { shell, signinPage, dashboardPage, whatsappConnectPage, legalPage, deletedPage, errorPage, esc, fmtTime, eventCard };
