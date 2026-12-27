# Future work

Ideas discussed but deliberately not built. Nothing here is in the running app.

## Live chat: stream instead of poll

Live chat is read today with liveChatMessages.list on a 60 second loop while a dashboard is open,
so a message can take up to a minute to appear.

The alternative is liveChatMessages.streamList, which holds a server-streaming connection and
pushes messages as they are posted. Each request costs 5 quota units, the same as list, but one
request covers a whole stream window: the server closes the connection after about ten seconds and
the client reconnects with the latest nextPageToken. Practical cost:

- poll every 60 s: 60 requests an hour, 300 units an hour, 7,200 a day
- stream, about 10 s windows: about 360 requests an hour, 1,800 units an hour, 43,200 a day

against a default quota of 10,000 units a day. Streaming is roughly six times more expensive while a
dashboard is open and delivers in seconds instead of up to a minute, so it should run only while
someone is watching, with the polling loop kept as the fallback when the stream endpoint errors, the
chat ends, or the quota is nearly exhausted.

## Live chat: only pick messages aimed at the creator

Today every live chat message becomes an activity item, which is noise during a busy stream. The
proposed rule: create an item only when the message mentions the channel handle or the creator's
name, or asks a direct question. Everything else is counted and ignored, and the card shows the rule
and both counts so it is clear why a message was picked or skipped. Each picked item carries its
reason ("mentions @handle", "asks a question") on the card.

## Live chat: a summary panel

A dashboard panel, refreshed about once a minute while a stream is running, grouping what the chat
is collectively asking: normalise each question, count the repeats, show the top handful with counts,
so the creator can answer the crowd once instead of replying to each message. The panel must show
when it last refreshed and say that it summarises rather than replies. Mentions and direct questions
still arrive instantly as individual items.
