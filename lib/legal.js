'use strict';

// The three legal pages served on app.143.lat itself: /privacy, /terms, /data-deletion.
// They are written for ReplyLive specifically: the app name, the three channels
// (Instagram, WhatsApp, YouTube), what is stored where, how data is deleted, and
// the contact address. Keep every section Meta and Google require for app review.

const EFFECTIVE = '28 December 2026';
const CONTACT = 'deepanshulathar@gmail.com';
const WHATSAPP = 'https://wa.me/918221016809';

const PAGES = {
  privacy: {
    title: 'Privacy policy',
    lede: 'What ReplyLive collects from Instagram, WhatsApp and YouTube, where it is kept, and how to have it deleted.',
    effective: EFFECTIVE,
    sections: [
      {
        h: 'Who we are',
        p: [
          'ReplyLive is an app made by Lathar Labs, an independent software studio run by Deepanshu Lathar in Delhi NCR, India. It runs at app.143.lat. This policy covers that app: the dashboard you sign in to, and the three channels it connects, Instagram, WhatsApp and YouTube.',
          'It is separate from the rest of deepanshulathar.com, which has its own privacy policy.',
        ],
      },
      {
        h: 'What ReplyLive does',
        p: [
          'You connect one or more channels. ReplyLive reads the comments, direct messages and live chat that arrive on them, writes a draft reply, and waits for you to approve it before anything is posted. Approval first is on by default.',
          'It also keeps a short activity log, so you can see what came in, what was drafted, what you approved or edited, and what was sent or refused.',
          'ReplyLive only sees the accounts you connect with your own login at Meta or Google. It has no access to anything else in those accounts.',
        ],
      },
      {
        h: 'Your ReplyLive account',
        ul: [
          'The email address you sign in with, and the access code you type to get in. The code is not stored against your account. One session cookie keeps you signed in.',
          'Your settings: whether automation is on, whether approval first is on, the topics you block, and the business information you write in the information box.',
        ],
      },
      {
        h: 'Instagram (Meta)',
        ul: [
          'When you connect an Instagram professional account through Instagram login, Meta gives us the account\u2019s Instagram user id, username and account type, and an access token limited to three permissions: instagram_business_basic, instagram_business_manage_comments and instagram_business_manage_messages.',
          'From Meta\u2019s webhooks we receive the comments, direct messages and story replies people send to that account: the text, the comment or message id, the time, and the sender\u2019s Instagram-scoped id. For a comment we also receive the commenter\u2019s username as Meta sends it.',
          'We do not receive your Instagram password, your followers, your insights, your other posts, or anything from an account you have not connected.',
        ],
      },
      {
        h: 'WhatsApp (Meta)',
        ul: [
          'When you connect a WhatsApp Business number, Meta gives us the WhatsApp Business Account id, the phone number id, the display name and an access token for the WhatsApp Cloud API.',
          'From Meta\u2019s webhooks we receive the messages people send to that number: the sender\u2019s WhatsApp id (their phone number as WhatsApp reports it), the message text or the type of attachment, and delivery and read statuses for the replies we send.',
          'We do not receive the contents of messages sent to any other number, and we do not read your phone\u2019s contact list.',
        ],
      },
      {
        h: 'YouTube (Google)',
        ul: [
          'When you connect a YouTube channel through Google sign-in, Google gives us the channel id and name, the Google account\u2019s email address, and a refresh token for the https://www.googleapis.com/auth/youtube.force-ssl scope.',
          'We use it to read the comments on your channel and the live chat of your live streams, and to post the replies you approve.',
          'We do not read your watch history, your subscribers, your private videos, your Google Drive, your Gmail or any other Google product.',
        ],
        phtml: [
          'ReplyLive uses YouTube API Services. <a href="https://policies.google.com/privacy">Google\u2019s Privacy Policy</a> explains how Google handles your data, and <a href="https://www.youtube.com/t/terms">YouTube\u2019s Terms of Service</a> apply to your use of YouTube.',
        ],
      },
      {
        h: 'The activity log',
        ul: [
          'For each comment, message or live chat line we store the text, the author\u2019s handle or id as the platform reports it, the draft we wrote, any edit you made, what you approved or rejected, the time, and the error text if Meta or Google refused a reply.',
          'The log keeps up to 1,000 items, counted across all accounts. When it is full, the oldest finished items are removed first.',
        ],
      },
      {
        h: 'Server logs',
        p: [
          'The server that hosts the app keeps standard request logs, such as IP address, the path requested and the time, to keep the service running and to investigate failures.',
        ],
      },
      {
        h: 'What we do not collect',
        ul: [
          'No passwords. Sign-in is your email address and the preview access code.',
          'No payment card details. There is no checkout in the app.',
          'No contact lists, address books or phone contacts.',
          'No advertising identifiers, no analytics or tracking cookies, and no third-party analytics or session-recording scripts.',
          'No location data.',
        ],
      },
      {
        h: 'How we use what we collect',
        ul: [
          'To show you what arrived and what still needs you.',
          'To write a draft reply from the message and the business information in your information box.',
          'To post a reply, a private reply, a direct message or a live chat message when you approve it, and only within the limits the platform sets. On WhatsApp that means the 24-hour customer service window unless you use an approved template.',
          'To show the counts at the top of the queue, and what is waiting, what was sent and what failed.',
          'To diagnose failures and keep the service secure.',
        ],
      },
      {
        h: 'AI drafting',
        p: [
          'Drafts are written by an AI model from Anthropic. To write one, we send the message text, the platform and the post, video or stream it came from, your account name, the topics you blocked, and the business information you wrote in the information box. When you answer a question or ask for a rewrite, we also send what you typed and the earlier draft. We do not send your access tokens, your email address or your other conversations.',
          'Nothing is posted until you approve it. Approval first is on by default and stays on unless you turn it off yourself.',
          'The information box is the only source a draft may use for facts about your business. If the answer is not there, ReplyLive asks you instead of inventing a price, a date or a link.',
        ],
      },
      {
        h: 'Cookies',
        p: [
          'One cookie, rl_session, keeps you signed in. It holds a random session token, not your email, and it is cleared when you sign out. There are no analytics, advertising or tracking cookies.',
          'The Instagram connect page loads Meta\u2019s JavaScript SDK from connect.facebook.net so the Instagram login window can open. Meta sets its own cookies there, under its own policy.',
        ],
      },
      {
        h: 'Where your data is kept',
        p: [
          'On a single server that we operate ourselves, in one data file. It is not a shared multi-tenant database, and there is no third-party CRM, data warehouse or analytics service in the path.',
          'Access tokens and refresh tokens are encrypted with AES-256-GCM before they are written to disk. The key lives in the server\u2019s environment, not in the app\u2019s code and not in its public repository. All traffic to app.143.lat is over HTTPS.',
        ],
      },
      {
        h: 'Who we share it with',
        ul: [
          'Meta, to read comments and messages and to send the replies you approve, on Instagram and WhatsApp.',
          'Google, to read comments and live chat and to post replies on YouTube.',
          'Anthropic, to write drafts, as described above.',
          'Our hosting provider, which runs the server.',
        ],
        p: [
          'We do not sell your data, rent it, share it with data brokers, or use it for advertising. We do not use it to train AI models.',
        ],
      },
      {
        h: 'Google user data',
        p: [
          'ReplyLive\u2019s use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.',
        ],
        ul: [
          'YouTube data is used only to read comments and live chat on the channel you connect, and to post the replies you approve.',
          'It is not used for advertising, not sold, and not transferred to anyone except as needed to run the feature you asked for.',
          'It is not used to train or improve generalized AI or machine learning models.',
          'No person reads it, except you, or us when you ask for support or when we must investigate a security issue.',
        ],
        p: [
          'You can revoke ReplyLive\u2019s access at any time at myaccount.google.com/permissions. That stops new data arriving. Data already stored is removed when you disconnect the channel here or ask us to delete it.',
        ],
      },
      {
        h: 'Instagram and WhatsApp data',
        p: [
          'Data from Meta\u2019s platforms is used only to provide the features described on this page. We follow the Meta Platform Terms and the WhatsApp Business Messaging Policy. We do not sell it or share it with data brokers. It is deleted when you disconnect the channel or ask us to delete it.',
        ],
      },
      {
        h: 'How long we keep it',
        ul: [
          'Access tokens and refresh tokens: until you disconnect the channel or delete your data. Disconnecting deletes them immediately.',
          'Comments, messages, drafts and the activity log: until you delete them, or until they fall off the 1,000-item limit.',
          'Your information box and settings: until you delete them.',
          'Your account email and session: until you ask us to delete the account.',
          'Server request logs: rotated by the hosting setup, and kept only for operations and security.',
        ],
      },
      {
        h: 'Your rights',
        p: [
          'You can ask to see what we hold, correct it, delete it, or withdraw your consent, at any time. Email ' + CONTACT + ' from the address you signed up with. We answer within 30 days.',
          'This includes your rights under India\u2019s Digital Personal Data Protection Act, 2023, and, where it applies to you, the UK GDPR and the EU GDPR. If you are in the UK or the EU, you also have the right to complain to your local data protection authority.',
          'Deleting your data is set out step by step on the Data deletion page.',
        ],
      },
      {
        h: 'Children',
        p: [
          'ReplyLive is a business tool and is not intended for anyone under 18. We do not knowingly collect data from children. If you believe a child\u2019s data has reached us, email us and we will delete it.',
        ],
      },
      {
        h: 'Security',
        p: [
          'HTTPS everywhere, tokens encrypted at rest, a single-tenant server, and no third-party analytics. No system is perfect: if you think someone has got into your account, email us and we will disconnect the channels and clear the sessions.',
        ],
      },
      {
        h: 'Changes to this policy',
        p: [
          'If this policy changes, we update this page and the effective date at the top. Material changes are also noted in the app.',
        ],
      },
      {
        h: 'Contact',
        p: [
          'Deepanshu Lathar, Lathar Labs, Delhi NCR, India. Email ' + CONTACT + ', or message the WhatsApp link in the footer.',
        ],
      },
    ],
  },

  terms: {
    title: 'Terms of service',
    lede: 'The terms for using ReplyLive, the assistant for Instagram, WhatsApp and YouTube accounts.',
    effective: EFFECTIVE,
    sections: [
      {
        h: 'Who we are',
        p: [
          'ReplyLive is run by Lathar Labs, Deepanshu Lathar, Delhi NCR, India. These terms are an agreement between you and Lathar Labs for the app at app.143.lat and the assistant it runs on your accounts.',
        ],
      },
      {
        h: 'The service',
        p: [
          'ReplyLive is an assistant for a creator\u2019s or business\u2019s accounts. It works on three channels: an Instagram professional account, a WhatsApp Business number, and a YouTube channel.',
          'On those channels it reads the comments, direct messages and live chat that arrive, writes a draft reply from the business information you give it, and posts the reply once you approve it. It can send one private reply to a person who commented, reply in a direct message, and reply in a live chat, and it shows you what is waiting, what was sent and what failed.',
        ],
      },
      {
        h: 'Eligibility and your account',
        ul: [
          'You must be 18 or older.',
          'You must own, or be authorised to manage, every account you connect.',
          'The email you sign in with is your account, so keep access to that mailbox. Anyone who can read that mailbox can sign in.',
          'One account per person or business. Do not share a sign-in.',
        ],
      },
      {
        h: 'Accounts you connect at Meta and Google',
        p: [
          'When you connect a channel you authorise Meta or Google to give ReplyLive access to it. Your use of those platforms is also governed by their own terms: the Meta Platform Terms, the Instagram Terms of Use, the WhatsApp Business Terms and Messaging Policy, the YouTube Terms of Service, and the Google APIs Terms of Service. Where those terms and these differ about that platform, the platform\u2019s terms apply to it.',
          'You can disconnect any channel at any time in the dashboard, and you can remove ReplyLive\u2019s access in your Instagram, Facebook or Google account settings.',
        ],
        phtml: [
          'By using ReplyLive you agree to be bound by <a href="https://www.youtube.com/t/terms">YouTube\u2019s Terms of Service</a>. ReplyLive uses YouTube API Services, and Google\u2019s <a href="https://policies.google.com/privacy">Privacy Policy</a> explains how Google handles your data.',
        ],
      },
      {
        h: 'Approval first, and your responsibility',
        p: [
          'Approval first is on by default: a draft is written and waits for you. You review it, and you can approve it, edit it, or reject it.',
          'You are responsible for what is posted from your accounts, including replies you approve without editing. Drafts are written by an AI model and can be wrong. Check anything that matters.',
        ],
      },
      {
        h: 'What ReplyLive will not do',
        ul: [
          'It will not invent a price, a fee, a date or a link. It answers from the information box you write, and asks you when the answer is not there.',
          'It will not promise to send details later, because it cannot send anything you have not approved.',
          'It will not send outside the limits the platform sets. On WhatsApp that means the 24-hour customer service window unless you use an approved template.',
          'It cannot delete a direct message once it is sent, on any channel.',
          'It does not post anything on its own while approval first is on.',
        ],
      },
      {
        h: 'Acceptable use',
        p: [
          'Do not use ReplyLive for spam, bulk unsolicited messaging, or messages to people who have not opted in to hear from your business on WhatsApp. Do not use it for anything illegal, deceptive, harassing or hateful, for adult content, or to promote regulated goods where that is not allowed. Do not scrape, do not try to get around the app\u2019s limits, and do not use it to break a platform\u2019s rules.',
          'If an account does, we can suspend or close it.',
        ],
      },
      {
        h: 'Fees and refunds',
        p: [
          'We agree fees in writing with each creator or business before the service starts. Fees are billed monthly, and the refund terms are set out in that same written agreement.',
          'Using the demo at app.143.lat and connecting an account during the review period costs nothing.',
        ],
      },
      {
        h: 'Availability and changes',
        p: [
          'We run the service with reasonable care, but we do not promise it will be uninterrupted or error free. It depends on Meta, Google and an AI model provider: their outages, rate limits and API changes can stop a reply being read or sent, and ReplyLive will show you the error when that happens.',
          'We can change features. We give notice of material changes.',
        ],
      },
      {
        h: 'Ending the service',
        p: [
          'You can disconnect any channel at any time in the dashboard and stop using the app. We can end the service with notice. When it ends, your data is handled as the Privacy policy and the Data deletion page describe.',
        ],
      },
      {
        h: 'Disclaimers',
        p: [
          'The service is provided as it is, to the extent the law allows. We do not promise that a platform will accept a given reply, or that a reply will produce any particular result.',
        ],
      },
      {
        h: 'Liability',
        p: [
          'We are not liable for indirect or consequential loss, lost profits, or loss of data caused by a platform. Our total liability to you is limited to the fees you paid in the three months before the claim. Nothing here limits liability that cannot be limited by law, including for fraud.',
        ],
      },
      {
        h: 'Governing law',
        p: ['These terms are governed by the laws of India, and the courts at Delhi NCR have jurisdiction.'],
      },
      {
        h: 'Changes to these terms',
        p: ['If these terms change, we update this page and the effective date at the top.'],
      },
      {
        h: 'Contact',
        p: ['Questions about these terms: ' + CONTACT + '.'],
      },
    ],
  },

  'data-deletion': {
    title: 'Delete your data',
    lede: 'How to delete the Instagram, WhatsApp and YouTube data ReplyLive holds, and how long it takes.',
    effective: EFFECTIVE,
    sections: [
      {
        h: 'The short version',
        p: [
          'Sign in at app.143.lat and use Delete my data, just below Sign out. That removes the account and everything stored for it, immediately. Disconnecting a single channel deletes just that channel\u2019s token.',
          'If you cannot sign in, email ' + CONTACT + ' from the address you sign in with. We complete verified requests within 30 days.',
        ],
      },
      {
        h: 'Delete one channel',
        p: [
          'Sign in at app.143.lat and choose Instagram, WhatsApp or YouTube under Accounts. On a phone, open Controls to find Accounts. Then press and hold "Hold to disconnect". That deletes the stored access token or refresh token immediately, and stops new comments or messages arriving for that channel.',
          'The comments, messages and drafts already in your activity log stay until they fall off the 1,000-item limit or you ask us to delete them.',
        ],
      },
      {
        h: 'Delete everything, from the dashboard',
        ul: [
          'Sign in at app.143.lat and find Sign out. It is at the bottom left on a large screen, and under the controls on a tablet. On a phone, open Controls and scroll to the end.',
          'Just below it, press Delete my data. Type delete in the box and press Delete my data again.',
          'It runs immediately: the account email, the settings and the information box, the Instagram, WhatsApp and YouTube tokens, and every comment, message, draft and delivery status stored for the account are removed from the app\u2019s data file.',
          'The session ends at the same moment, so you are signed out on that browser too.',
        ],
      },
      {
        h: 'Delete everything, by email',
        ul: [
          'Email ' + CONTACT + ' from the address you sign in with, with the subject "Delete my data".',
          'Include the email you sign in with, and the Instagram username, WhatsApp number or YouTube channel you connected.',
          'Say whether you want everything deleted, or only a particular period.',
          'We reply to confirm the request, and we delete within 30 days. You get an email when it is done.',
        ],
      },
      {
        h: 'What we delete',
        ul: [
          'Your account email and all its sessions.',
          'Your information box, your settings and the topics you blocked.',
          'The Instagram access token, and every comment, direct message, story reply and draft stored for that account.',
          'The WhatsApp access token, and every message, reply and delivery status stored for that number.',
          'The YouTube refresh token, and every comment, live chat line and draft stored for that channel.',
          'The activity log and the counts derived from it.',
        ],
      },
      {
        h: 'What we keep',
        p: [
          'Nothing beyond what the law requires us to keep, and only for as long as it requires. There is no separate backup copy: deleted items are removed from the app\u2019s data file, not archived somewhere else.',
        ],
      },
      {
        h: 'How long it takes',
        ul: [
          'Delete my data in the dashboard: immediate.',
          'Disconnecting a channel: the token is deleted immediately.',
          'An email request: within 30 days, usually much sooner. We tell you when it is done.',
          'Server request logs: rotated by the hosting setup, and not linked to your account.',
        ],
      },
      {
        h: 'Removing the app on Meta or Google',
        p: [
          'You can also remove ReplyLive from Instagram or Facebook under Settings, Apps and websites, and from your Google Account at myaccount.google.com/permissions. That stops new data arriving, but it does not delete what is already stored here, so also disconnect the channel in the app or email us.',
        ],
      },
      {
        h: 'If you cannot sign in',
        p: [
          'Email ' + CONTACT + ' from any address and tell us which account to delete. We may ask one question to confirm the account is yours before deleting it.',
        ],
      },
      {
        h: 'Contact',
        p: ['Email ' + CONTACT + ', or message the WhatsApp link in the footer.'],
      },
    ],
  },
};

module.exports = { PAGES, EFFECTIVE, CONTACT, WHATSAPP };
