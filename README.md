# ReplyLive

Instagram, WhatsApp and YouTube replies for a creator's own accounts. It picks up comments, direct messages, live chat messages and video comments, drafts a reply with Claude using the creator's own knowledge notes, and posts it once the creator approves, or on its own when automation is switched on.

This is the app running at app.143.lat, built to demonstrate the Instagram API with Unified Login, WhatsApp Embedded Signup and the YouTube Data API for Meta App Review.

## What it does

- Email sign-in with one preview access code (`SIGNIN_CODE`, checked on the server), one dashboard per account.
- **Instagram**: connect through Meta's unified login with `instagram_basic`, `instagram_manage_comments` and `instagram_manage_messages`. Comments, live comments and DMs arrive by webhook, with `X-Hub-Signature-256` verified before any payload is read. Public reply, private reply, and DM replies inside Instagram's 24 hour window.
- **WhatsApp**: connect a WhatsApp Business number with Meta Embedded Signup (JavaScript SDK, `config_id`, code exchanged on the server). Inbound messages arrive by webhook, and replies go out through the Cloud API. The 24 hour reply window is computed per contact and shown on the item, so a closed window is refused before it reaches Meta.
- **YouTube**: connect a channel with Google OAuth (`youtube.force-ssl`), read comments on the channel's videos and messages in an active live chat, and reply through `comments.insert` or `liveChatMessages.insert`.
- Reply drafts in Hindi, Hinglish or English, grounded in a creator knowledge box. Approve, edit or reject each draft. Nothing is posted without an explicit action.
- Every access token, refresh token and code stays on the server, encrypted at rest with AES-256-GCM. Nothing secret reaches the browser.
- Activity log that keeps the platform's exact error text next to a plain-language explanation.
- Honest states throughout: a failed API call is shown as failed, and nothing is simulated.

## How it runs

One Node process, no dependencies, Node 20.19 or later in the 20 line, or 22.7 or later (the tests import the browser modules, which older versions cannot do).

    cp .env.example .env      # fill in the values
    node server.js            # or: pm2 start server.js --name replylive

It listens on `127.0.0.1:8099` by default. In production nginx terminates TLS and proxies to it, with `proxy_buffering off` on `/api/stream` so dashboard updates arrive as they happen. The webhook paths have to be reachable over HTTPS with a valid certificate, because Meta will not deliver to a self-signed endpoint.

The demo at `/demo` runs on made up messages from `public/app/sample.js`, all in English. Nothing you do there is sent to the server.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/signin` | Sign-in page |
| POST | `/signin`, `/signout` | Start a session with an email and the access code, or end it |
| GET | `/dashboard` | Creator dashboard |
| GET | `/api/state` | Current account state as JSON |
| GET | `/api/stream` | Server-sent events, one item per activity change |
| GET | `/api/instagram/connect` | Start the Meta unified login |
| GET | `/api/instagram/callback` | OAuth redirect, exchanges the code for a token |
| POST | `/api/instagram/disconnect` | Delete the token and stop automation |
| GET, POST | `/api/instagram/webhook` | Verification challenge, then event notifications |
| GET | `/api/whatsapp/connect` | Embedded Signup page |
| POST | `/api/whatsapp/exchange` | Exchange the signup code, subscribe the WABA |
| POST | `/api/whatsapp/disconnect` | Delete the token and unsubscribe |
| GET, POST | `/api/whatsapp/webhook` | Verification challenge, then message notifications |
| GET | `/api/youtube/connect` | Start Google OAuth |
| GET | `/api/youtube/callback` | OAuth redirect, stores the refresh token |
| POST | `/api/youtube/disconnect` | Delete the refresh token |
| POST | `/api/knowledge` | Save the creator knowledge box |
| POST | `/api/settings` | Automation and approval-first switches |
| POST | `/api/event/:id/action` | `approve`, `private`, `edit` or `reject` one activity item |

## Quota

YouTube's default daily quota is 10,000 units per project. A comment thread read costs 1 unit, a comment reply 50, a live chat read 5 and a live chat message 20. Live chat is polled about once a minute while a dashboard is open, so a full day of polling costs roughly 7,200 units, which leaves little room for replies. Raise the quota in Google Cloud, or poll less often with `YT_POLL_MS`, before using this on a long stream.

## Configuration

Every value comes from the environment; see `.env.example`. `.env` and the `data` directory are ignored by git. No credentials, tokens or account data belong in this repository.

`SIGNIN_CODE` is the single code that opens any account on this copy. With it unset the sign-in form asks for the email alone, which is only safe on a machine nobody else can reach.

## Nightly backup

`scripts/backup-data.sh` packs `data/` and `.env` into one archive, reads the store back to prove the archive is whole, encrypts it with an age public key and copies it to Google Drive. A restore therefore comes back complete: the store, the connections and their tokens, and the settings.

The cron line on the server:

    30 22 * * * /opt/replylive/scripts/backup-data.sh >> /home/ubuntu/replylive-backup.log 2>&1

It reads its settings from `~/.replylive-backup.env`: `REPLYLIVE_DATA_DIR`, `REPLYLIVE_BACKUP_FOLDER`, `REPLYLIVE_AGE_RECIPIENT` and the `RCLONE_CONFIG_OFFSITE_*` values for the Drive remote. The private age key is not on the server, so the server cannot open its own off-site copies. Seven copies are kept, both on the server and in Drive.

Restore, with the private key:

    age --decrypt -i key.txt replylive-20261229T220000Z.tar.gz.age > replylive.tar.gz
    tar -xzf replylive.tar.gz -C /tmp
    pm2 stop replylive
    cp /tmp/data/replylive.json /opt/replylive/data/replylive.json
    cp /tmp/.env /opt/replylive/.env && chmod 600 /opt/replylive/.env
    pm2 start replylive
