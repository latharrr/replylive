// The one switch for Tamil. Set it to false and the site has none: no Tamil creator, viewer, reply or menu choice.
export const TAMIL = true;
export const LANGS = window.Rules.LANGS.filter((l) => TAMIL || l !== 'தமிழ்');
