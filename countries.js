////////////////////////////////////////////////////////////
// countries.js — the country a rider represents on the leaderboard.
//
// Stored as an ISO 3166-1 alpha-2 code ("FI"), shown as a flag and the
// country's name in the reader's language. The rider's choice is kept in
// localStorage `efoil_country`; the first guess comes from the browser. A signed-in
// rider's country comes from the app instead (offeredCountry in highscores.js).
////////////////////////////////////////////////////////////

export const COUNTRY_CODES = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS ' +
  'BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE ' +
  'EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM ' +
  'HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC ' +
  'LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA ' +
  'NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO ' +
  'TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'
).split(' ');

const KNOWN = new Set(COUNTRY_CODES);
const STORE_KEY = 'efoil_country';

/** "fi", " FI " or "UK" → "FI" / "GB"; anything else → "". */
export function cleanCountry(value) {
  let code = String(value || '').trim().toUpperCase();
  if (code === 'UK') code = 'GB';
  return KNOWN.has(code) ? code : '';
}

/** Regional-indicator flag for a code, "" when there is none. */
export function countryFlag(code) {
  const c = cleanCountry(code);
  if (!c) return '';
  return String.fromCodePoint(...[...c].map(ch => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

let names = null;
export function countryName(code) {
  const c = cleanCountry(code);
  if (!c) return '';
  try {
    if (!names) names = new Intl.DisplayNames(undefined, { type: 'region' });
    return names.of(c) || c;
  } catch {
    return c;
  }
}

/** Every country, sorted by name, for a picker. */
export function countryChoices() {
  return COUNTRY_CODES
    .map(code => ({ code, name: countryName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The country the browser's languages name. American English is what many computers are
 * set to anywhere, so it only counts as the United States with a clock on American time.
 */
export function guessCountry(langs, timeZone) {
  for (const lang of langs || []) {
    const locale = new Intl.Locale(lang);
    const region = cleanCountry(locale.region || locale.maximize().region);
    if (region === 'US' && !/^(America|US)\/|^Pacific\/Honolulu$/.test(timeZone || '')) continue;
    if (region) return region;
  }
  return '';
}

/** The rider's last choice, else a guess from the browser ("en-FI" → "FI"). */
export function savedCountry() {
  try {
    const saved = cleanCountry(localStorage.getItem(STORE_KEY));
    if (saved) return saved;
  } catch {}
  try {
    return guessCountry(navigator.languages, Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return '';
  }
}

export function rememberCountry(code) {
  try {
    const c = cleanCountry(code);
    if (c) localStorage.setItem(STORE_KEY, c);
    else localStorage.removeItem(STORE_KEY);
  } catch {}
}
