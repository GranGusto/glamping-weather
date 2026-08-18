'use strict';
/* Unit tests for isGlampingNight (pure function in app.js).
 * Run: node test/isGlampingNight.test.js  (or: npm test)
 */
const assert = require('assert');
const { isGlampingNight, buildDays } = require('../app.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { failed++; console.error('FAIL  ' + name + '\n      ' + e.message); }
}

function slot(precip, temp, gust) {
  return { precipitation: precip, temperature_2m: temp, wind_gusts_10m: gust };
}

/* --- isGlampingNight --------------------------------------------- */

test('passes when all 8 slots are dry, >=10°C, gusts <=10 m/s', () => {
  const nightslots = [];
  for (let i = 0; i < 8; i++) nightslots.push(slot(0, 12, 5));
  assert.strictEqual(isGlampingNight(nightslots), true);
});

test('passes at inclusive boundaries: exactly 10.0°C and 10.0 m/s', () => {
  const nightslots = [];
  for (let i = 0; i < 8; i++) nightslots.push(slot(0, 10.0, 10.0));
  assert.strictEqual(isGlampingNight(nightslots), true);
});

test('fails if any single slot has precipitation > 0', () => {
  const nightslots = [];
  for (let i = 0; i < 8; i++) nightslots.push(slot(0, 12, 5));
  nightslots[3] = slot(0.2, 12, 5); // a little rain on slot 4
  assert.strictEqual(isGlampingNight(nightslots), false);
});

test('fails if any slot is below 10°C (below boundary)', () => {
  const nightslots = [];
  for (let i = 0; i < 8; i++) nightslots.push(slot(0, 12, 5));
  nightslots[0] = slot(0, 9.9, 5);
  assert.strictEqual(isGlampingNight(nightslots), false);
});

test('fails if any slot gust is above 10 m/s (above boundary)', () => {
  const nightslots = [];
  for (let i = 0; i < 8; i++) nightslots.push(slot(0, 12, 5));
  nightslots[7] = slot(0, 12, 10.1);
  assert.strictEqual(isGlampingNight(nightslots), false);
});

// NOTE (Revie LOW): removed the former "mean wind does not affect" test — it
// was a no-op (just re-asserted the same slots). Mean wind is intentionally
// not part of isGlampingNight's signature, so there is nothing to test there.

test('correctly requires exactly 8 slots (7 → false)', () => {
  const nightslots = [];
  for (let i = 0; i < 7; i++) nightslots.push(slot(0, 12, 5));
  assert.strictEqual(isGlampingNight(nightslots), false);
});

test('correctly requires exactly 8 slots (9 → false)', () => {
  const nightslots = [];
  for (let i = 0; i < 9; i++) nightslots.push(slot(0, 12, 5));
  assert.strictEqual(isGlampingNight(nightslots), false);
});

test('empty input → false', () => {
  assert.strictEqual(isGlampingNight([]), false);
});

test('non-array / null input → false (does not crash)', () => {
  assert.strictEqual(isGlampingNight(null), false);
  assert.strictEqual(isGlampingNight(undefined), false);
});

test('NaN temperature fails the >=10 check', () => {
  const nightslots = [];
  for (let i = 0; i < 8; i++) nightslots.push(slot(0, 12, 5));
  nightslots[2] = slot(0, NaN, 5);
  assert.strictEqual(isGlampingNight(nightslots), false);
});

/* --- buildDays: night-window slot collection (23:00 → 06:00) ----- */

function makeHourly(dateStrs) {
  const time = [], temp = [], prec = [], gust = [], wind = [];
  for (const d of dateStrs)
    for (let h = 0; h <= 23; h++) {
      time.push(`${d}T${String(h).padStart(2, '0')}:00`);
      temp.push(12); prec.push(0); gust.push(5); wind.push(3);
    }
  return { time, temperature_2m: temp, precipitation: prec, wind_gusts_10m: gust, wind_speed_10m: wind };
}

test('buildDays collects 8 night slots and flags a clean night as glamping', () => {
  const hourly = makeHourly(['2026-08-17', '2026-08-18']);
  const daily = { time: ['2026-08-17', '2026-08-18'], temperature_2m_max: [18, 19], temperature_2m_min: [11, 12] };
  const days = buildDays(hourly, daily);
  // All hours are clean (prec 0, 12°C, gust 5) => both nights glamping.
  assert.strictEqual(days.length, 2);
  assert.strictEqual(days[0].nightSlots.length, 8, 'night slots = 8');
  assert.strictEqual(days[0].nightSlots[0].hour, 23);
  assert.strictEqual(days[0].nightSlots[7].hour, 6);
  assert.strictEqual(days[0].glamping, true);
});

test('buildDays: precipitation in one night slot breaks the glamping flag', () => {
  const hourly = makeHourly(['2026-08-17', '2026-08-18']);
  // Make 02:00 on 2026-08-18 rainy (midnight-night of the 17th).
  const idx = hourly.time.indexOf('2026-08-18T02:00');
  hourly.precipitation[idx] = 1.5;
  const hours = [];
  // Reconstruct the 8 night slots of night starting 2026-08-17 23:00.
  hours.push(slot(hourly.precipitation[hourly.time.indexOf('2026-08-17T23:00')], 12, 5));
  for (let h = 0; h <= 6; h++) {
    const i = hourly.time.indexOf('2026-08-18T' + String(h).padStart(2, '0') + ':00');
    hours.push(slot(hourly.precipitation[i], hourly.temperature_2m[i], hourly.wind_gusts_10m[i]));
  }
  assert.strictEqual(isGlampingNight(hours), false);
  assert.strictEqual(buildDays(hourly, { time: [], temperature_2m_max: [], temperature_2m_min: [] })[0].glamping, false);
});

/* --- report ------------------------------------------------------- */
console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) { process.exitCode = 1; }
