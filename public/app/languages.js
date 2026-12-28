// The one switch for Tamil. Set it to false and the site has none: no Tamil creator, viewer, reply or menu choice.
export const TAMIL = true;
export const LANGS = window.Rules.LANGS.filter((l) => TAMIL || l !== 'தமிழ்');
export const TAG = { Hinglish: 'hi-Latn', 'हिन्दी': 'hi', English: 'en', 'தமிழ்': 'ta' }; // for lang attributes
