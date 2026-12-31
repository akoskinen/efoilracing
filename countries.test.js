import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanCountry, countryFlag, COUNTRY_CODES, guessCountry } from './countries.js';
import { normalizeLap, ghostTopKmh } from './cloud.js';

test('country codes are cleaned to ISO alpha-2', () => {
  assert.equal(cleanCountry(' fi '), 'FI');
  assert.equal(cleanCountry('UK'), 'GB');
  assert.equal(cleanCountry('EU'), '');
  assert.equal(cleanCountry('Finland'), '');
  assert.equal(cleanCountry(null), '');
  assert.ok(COUNTRY_CODES.length >= 249);
});

test('American English is no United States away from American time', () => {
  assert.equal(guessCountry(['en-US'], 'Europe/Helsinki'), '');
  assert.equal(guessCountry(['en-US', 'fi-FI'], 'Europe/Helsinki'), 'FI');
  assert.equal(guessCountry(['en'], 'Europe/Helsinki'), '');
  assert.equal(guessCountry(['en-US'], 'America/New_York'), 'US');
  assert.equal(guessCountry(['en-US'], 'Pacific/Honolulu'), 'US');
  assert.equal(guessCountry(['nl-NL', 'en-US'], 'Europe/Amsterdam'), 'NL');
  assert.equal(guessCountry(undefined, 'Europe/Helsinki'), '');
});

test('a flag is two regional indicators', () => {
  assert.equal(countryFlag('fi'), '🇫🇮');
  assert.equal(countryFlag(''), '');
});

test('a lap without a stored top speed takes it from its ghost', () => {
  const ghostData = [{ speedKmh: 30 }, { speedKmh: 47.5 }, { speedKmh: 41 }];
  assert.equal(ghostTopKmh(ghostData), 47.5);
  const lap = normalizeLap({ id: 'abcdefgh', time: 60, nickname: 'AK', ghostData, country: 'fi' });
  assert.equal(lap.topKmh, 47.5);
  assert.equal(lap.country, 'FI');
  const stored = normalizeLap({ id: 'abcdefgh', time: 60, nickname: 'AK', top_kmh: 52 });
  assert.equal(stored.topKmh, 52);
  assert.equal(stored.country, '');
});
