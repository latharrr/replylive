// "What happens if": what the controls, as they stand, mean for one message.
// test/niches.test.js holds every sentence against what the engine then does.
const R = window.Rules;

export function fate(item, settings) {
  const from = R.CHANNEL_NAME[item.channel];
  const here = settings.channels[item.channel] !== false;
  switch (item.status) {
    case 'drafting': return ''; // it lasts half a second, so whatever stood before may stay
    case 'sending': return 'It goes out in 5 seconds, unless you press Undo.';
    case 'sent': return 'On your own account, your viewer would have it now.';
    case 'skipped': return 'You skipped it, so nothing was sent.';
    case 'blocked': return `The reply is yours to write and there is no draft, because this message matches “${item.topic}”.`;
    default:
  }
  if (item.own) return 'You are writing this one yourself, so it waits until you send it.';
  if (!item.draft) return R.mode(settings, item.channel) === 'off' ? `It waits here with no draft until you turn ${settings.automation ? from : 'Automation'} back on.` : 'It waits here for you.';
  if (!settings.automation) return 'This draft stays here, and nothing new is drafted until you turn Automation back on.';
  if (!here) return `This draft stays here, but the next ${from} message will wait with no draft.`;
  if (!settings.approvalFirst) return 'This one still waits for you, but the next one like it goes out 10 seconds after it is drafted, unless you press Undo.';
  if (Object.values(settings.channels).includes(false)) return `Nothing changes for this message, because it came from ${from} and ${from} is still on.`;
  return 'This draft waits here until you approve it.';
}
