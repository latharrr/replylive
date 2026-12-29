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

const LOGO = '<svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true"><circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" stroke-width="2.6" pathLength="96" stroke-dasharray="72 24" transform="rotate(-90 10 10)"/><circle cx="10" cy="10" r="2.8" fill="currentColor"/></svg>';

const CSS = `
.page{display:flex;flex-direction:column;min-height:100dvh;max-width:560px;margin:0 auto;padding:24px;overflow-wrap:anywhere}
.page>header a{display:inline-flex;gap:8px;align-items:center;min-height:44px;font-size:18px;font-weight:600;text-decoration:none}
.page main{flex:1;padding:clamp(40px,12vh,120px) 0 48px}
.page h1{font-size:var(--t32);line-height:1.15;letter-spacing:-.01em;text-wrap:balance}
.page main p{margin-top:12px;font-size:16px;max-width:52ch}
.page main h2{margin-top:32px;font-size:18px;text-wrap:balance}
.page main ul{margin-top:12px;padding-left:20px;list-style:disc}
.page main li{margin-top:8px;font-size:16px;max-width:52ch}
.page main .soft{color:var(--ink-soft);font-size:var(--t15)}
.page main .bad{color:var(--danger)}
.page form{margin-top:28px}
.page label{display:block;margin-bottom:6px;font-weight:600}
.page .line{flex-wrap:wrap;margin-top:24px}
.page form .line{margin-top:0}
.page .btn,.page .line input{min-height:44px;display:inline-flex;align-items:center;text-decoration:none}
.page .line input{flex:1 1 220px;font-size:16px}
.page pre{margin:20px 0 0;padding:12px 0 0;border-top:1px solid var(--line);white-space:pre-wrap;font:13px/1.5 ui-monospace,monospace;color:var(--ink-soft)}
.page footer{display:flex;flex-wrap:wrap;gap:0 16px;font-size:var(--t13);line-height:44px;color:var(--ink-soft)}
`;

function shell({ title, body }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | ReplyLive</title>
<meta name="robots" content="noindex">
<link rel="icon" href="/app/mark.svg" type="image/svg+xml">
<link rel="stylesheet" href="/app/reply.css">
<style>${CSS}</style>
</head>
<body>
<div class="page">
<header><a href="/">${LOGO}ReplyLive</a></header>
<main>${body}</main>
<footer>
  <span>ReplyLive by Lathar Labs</span>
  <a href="/data-deletion">Delete your data</a>
  <a href="/privacy">Privacy policy</a>
  <a href="/terms">Terms of service</a>
  <a href="https://wa.me/918221016809" target="_blank" rel="noopener">WhatsApp</a>
  <a href="mailto:deepanshulathar@gmail.com">deepanshulathar@gmail.com</a>
</footer>
</div>
</body>
</html>`;
}

function signinPage({ error, email, code }) {
  return shell({
    title: 'Sign in',
    body: `
<h1>Sign in to ReplyLive</h1>
<p>Type your email${code ? ' and the access code' : ''} to open your queue. If it is new here, an account is made for it.</p>
<form method="post" action="/signin">
  <label for="email">Email</label>
  <div class="line">
    <input id="email" type="email" name="email" required autocomplete="email" value="${esc(email || '')}"${error ? ' aria-invalid="true" aria-describedby="err"' : ''}>
  </div>
  ${code ? `<label for="code">Access code</label>
  <div class="line">
    <input id="code" type="text" name="code" required autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="The code you were sent">
  </div>` : ''}
  <div class="line">
    <button class="btn ink" type="submit">Continue</button>
  </div>
  ${error ? `<p class="bad" id="err" role="alert">${esc(error)}</p>` : ''}
</form>
<p class="soft">${code ? 'ReplyLive is in a limited preview. The code is checked on the server, and the same code opens any account in the preview, so keep it to yourself.' : 'Sign-in on this copy asks for the email alone, so anyone who types your email opens your account.'}</p>`,
  });
}

function errorPage({ title, message, details }) {
  return shell({
    title,
    body: `
<h1>${esc(title)}</h1>
<p>${esc(message)}</p>
${details ? `<pre>${esc(details)}</pre>` : ''}
<div class="line"><a class="btn" href="/dashboard">Back to your queue</a></div>`,
  });
}

function notFoundPage({ path, signedIn }) {
  return shell({
    title: 'Page not found',
    body: `
<h1>There is no page at this address</h1>
<p>You opened <bdi>${esc(path.length > 60 ? path.slice(0, 60) + '\u2026' : path)}</bdi>. Check the spelling, or go to one of these pages.</p>
<div class="line">
  <a class="btn ink" href="/">Home page</a>
  <a class="btn" href="/demo">Try the demo</a>
  ${signedIn ? '<a class="btn" href="/dashboard">Your queue</a>' : '<a class="btn" href="/signin">Sign in</a>'}
</div>`,
  });
}

function whatsappConnectPage({ appId, configId, version }) {
  return shell({
    title: 'Connect WhatsApp',
    body: `
<h1>Connect a WhatsApp Business number</h1>
<p>Meta opens its own window. Sign in with the Facebook account that manages the business, choose the number and finish every step.</p>
<p>ReplyLive can then read new messages to that number and send the replies you approve. The access token is encrypted on this server and never kept in this browser.</p>
<div class="line">
  <button class="btn ink" id="wa-start" type="button" disabled>Continue with Meta</button>
  <a class="btn" href="/dashboard">Not now</a>
</div>
<p class="soft" id="wa-status" role="status">Loading Facebook&rsquo;s script.</p>
<script>
(function () {
  var statusEl = document.getElementById('wa-status');
  var btn = document.getElementById('wa-start');
  var session = { wabaId: null, phoneNumberId: null };
  var ready = false;
  function say(text, bad) {
    statusEl.textContent = text;
    statusEl.style.color = bad ? 'var(--danger)' : '';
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
</script>`,
  });
}

// Turns Meta's error strings into something a creator can act on, keeping the raw
// text underneath for anyone who needs it.
function plainError(raw) {
  const t = String(raw || '');
  if (/^Meta's test number/.test(t)) return t;
  if (/^(no connected|the stored)/.test(t)) return 'The saved login for this channel is missing. Connect the channel again.';
  if (/invalid_grant/.test(t)) return 'Google no longer accepts the saved login for this channel. Connect YouTube again.';
  if (/^private reply window/.test(t)) return 'Instagram only allows a private reply within 7 days of the comment.';
  if (/^AI key/.test(t)) return 'The AI key is not set on this server, so ReplyLive cannot write drafts.';
  if (/^AI request failed \((429|5\d\d)\)|overloaded/i.test(t)) return 'The AI service is busy right now.';
  if (/aborted due to timeout|TimeoutError/i.test(t)) return 'The AI service took too long to answer.';
  if (/2534022|outside of allowed window|outside the allowed window/i.test(t)) {
    return 'Instagram refused this DM. It only allows a reply within 24 hours of the person\u2019s message, and it has not counted this message as received by the app yet. Ask them to send it again once messages are arriving, or reply inside Instagram.';
  }
  if (/code=190|Invalid OAuth access token/i.test(t)) {
    return 'Instagram rejected the saved login for this account. Disconnect and connect Instagram again.';
  }
  if (/code=100|Unsupported|does not exist/i.test(t)) {
    return 'This was refused because something it needs is missing or no longer exists, for example the comment or the person.';
  }
  if (/131047|re-engagement|24 hour|outside of allowed window/i.test(t) && /whatsapp|131047|re-engagement/i.test(t)) {
    return 'WhatsApp only allows a normal reply within 24 hours of the person\u2019s last message. That time is over, so this reply was refused and cost nothing.';
  }
  if (/131037|display name approval/i.test(t)) {
    return 'Meta has not approved this number\u2019s display name yet, so it will not send from it. A newly connected number can send a few messages, then Meta holds it until the business and its name are verified: finish business verification in Meta Business Suite, then check the number\u2019s name in WhatsApp Manager and request review if it shows as pending.';
  }
  if (/131030|not in allowed list|recipient phone number not in/i.test(t)) {
    return 'This is Meta’s test number, and it can only message numbers on its own test list. Add this number in WhatsApp, API setup, under To, Manage phone number list, then send again.';
  }
  if (/131026|Message Undeliverable|recipient is not a valid/i.test(t)) {
    return 'WhatsApp could not deliver this because the number cannot receive messages on WhatsApp.';
  }
  if (/132000|132001|template/i.test(t)) {
    return 'WhatsApp needs a pre-approved template to start a new conversation. This reply can only be sent within 24 hours of their last message.';
  }
  if (/quotaExceeded|dailyLimitExceeded/i.test(t)) {
    return 'YouTube refused this because ReplyLive has reached its daily limit there. Try again tomorrow.';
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

// Served on this address because Meta and Google check for them here. The text lives in legal.js.
function legalPage({ slug }) {
  const doc = legal.PAGES[slug];
  if (!doc) throw new Error('unknown legal page: ' + slug);
  const section = (s) => `<h2>${esc(s.h)}</h2>
${(s.p || []).map((t) => `<p>${esc(t)}</p>`).join('\n')}
${(s.phtml || []).map((h) => `<p>${h}</p>`).join('\n')}
${s.ul ? `<ul>${s.ul.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}`;
  return shell({
    title: doc.title,
    body: `<h1>${esc(doc.title)}</h1>
<p>${esc(doc.lede)}</p>
<p class="soft">ReplyLive by Lathar Labs. Effective ${esc(doc.effective)}.</p>
${doc.sections.map(section).join('\n')}`,
  });
}

function deletedPage() {
  return shell({
    title: 'Your data is deleted',
    body: `
<h1>Your data is deleted</h1>
<p>Your account, its channels, their access tokens and your activity log are gone from app.143.lat.</p>
<p>Instagram, Facebook and Google may still list ReplyLive as a connected app. You can remove it in your Instagram or Facebook settings under Apps and websites, and in your Google Account under Third-party access.</p>
<div class="line"><a class="btn ink" href="/">Home page</a></div>`,
  });
}

module.exports = { signinPage, whatsappConnectPage, errorPage, notFoundPage, legalPage, deletedPage, plainError };
