# ReplyLive

Instagram automation for a creator's own professional account. It picks up comments and direct messages, drafts a reply with Claude using the creator's own knowledge notes, and posts the reply once the creator approves it, or on its own when automation is switched on.

This is the app running at app.143.lat, built to demonstrate the Instagram API with Unified Login for Meta App Review.

## What it does

- Email sign-in, one dashboard per account.
- Connect Instagram through Meta's unified login, asking for `instagram_basic`, `instagram_manage_comments` and `instagram_manage_messages`.
- The authorization code is exchanged for an access token on the server. The token is encrypted at rest and never reaches the browser.
- Webhook endpoint for `comments`, `live_comments` and `messages`, with `X-Hub-Signature-256` verified against the app secret before any payload is read.
- A polling bridge that reads comments and conversations from the Graph API every few seconds, so the dashboard stays current even when webhook delivery is not available.
- Reply drafts in Hindi, Hinglish or English, grounded in a creator knowledge box. Approve, edit or reject each draft. Nothing is posted without an explicit action.
- Private reply to a comment, and replies inside Instagram's 24 hour messaging window.
- Activity log that keeps Meta's exact error text next to a plain-language explanation of what went wrong.
- Disconnect deletes the stored token, removes the webhook subscription and turns automation off.
- Honest states throughout: a failed API call is shown as failed, and nothing is simulated.

## How it runs

One Node process, no dependencies, Node 18 or newer (it uses the built-in `fetch`).

    cp .env.example .env      # fill in the values
    node server.js            # or: pm2 start server.js --name replylive

It listens on `127.0.0.1:8099` by default. In production nginx terminates TLS and proxies to it, with `proxy_buffering off` on `/api/stream` so dashboard updates arrive as they happen. The webhook path has to be reachable over HTTPS with a valid certificate, because Meta will not deliver to a self-signed endpoint.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/signin` | Sign-in page |
| POST | `/signin`, `/signout` | Start or end a session |
| GET | `/dashboard` | Creator dashboard |
| GET | `/api/state` | Current account state as JSON |
| GET | `/api/stream` | Server-sent events, one item per activity change |
| GET | `/api/instagram/connect` | Start the Meta unified login |
| GET | `/api/instagram/callback` | OAuth redirect, exchanges the code for a token |
| POST | `/api/instagram/disconnect` | Delete the token and stop automation |
| GET, POST | `/api/instagram/webhook` | Verification challenge, then event notifications |
| POST | `/api/knowledge` | Save the creator knowledge box |
| POST | `/api/settings` | Automation and approval-first switches |
| POST | `/api/event/:id/action` | `approve`, `private`, `edit` or `reject` one activity item |

## Configuration

Every value comes from the environment; see `.env.example`. The app refuses to start without the Meta app id, app secret, configuration id, redirect URI, webhook verify token and token encryption key.

`.env` and the `data` directory are ignored by git. No credentials, tokens or account data belong in this repository.
