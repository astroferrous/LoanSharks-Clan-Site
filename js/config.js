'use strict';
// Links shown on the Home and Events pages. Add a line for each new event site.
const EVENT_SITES = [
  { name: 'Coxmas', about: 'Chambers of Xeric bingo', url: 'https://astroferrous.github.io/LoanSharks-Christmas-Cox-2026/', icon: 'chambers_of_xeric' },
  { name: 'Escape the Theatre', about: 'Theatre of Blood event board', url: 'https://astroferrous.github.io/LoanSharks-Escape-The-Theatre/', icon: 'theatre_of_blood' },
];
// Names that differ from the Wise Old Man metric id.
const METRIC_NAMES = {
  chambers_of_xeric: 'Chambers of Xeric', chambers_of_xeric_challenge_mode: 'CoX: Challenge Mode',
  theatre_of_blood: 'Theatre of Blood', theatre_of_blood_hard_mode: 'ToB: Hard Mode',
  tombs_of_amascut: 'Tombs of Amascut', tombs_of_amascut_expert: 'ToA: Expert',
  the_fractured_archive: 'The Fractured Archive',
  sol_heredit: 'Fortis Colosseum', tzkal_zuk: 'The Inferno', tztok_jad: 'Fight Caves',
  ehb: 'Efficient hours bossed', ehp: 'Efficient hours played', collections_logged: 'Collection log',
};
