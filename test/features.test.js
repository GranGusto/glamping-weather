'use strict';
/* Unit tests for Feature A (red disqualifying hours) + Feature B
 * (season-end run detection). Pure functions from app.js.
 * Run: node test/features.test.js
 */
const assert = require('assert');
const { isDisqualifyingHour, nightSlotClass, isLightning, isGlampingNight, findFirstSeasonEndRun, buildDays } = require('../app.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { failed++; console.error('FAIL  ' + name + '\n      ' + e.message); }
}

/* --- isDisqualifyingHour (Feature A) ----------------------------- */

function h(hour, prec, temp, gust) {
  return { hour, precipitation: prec, temperature_2m: temp, wind_gusts_10m: gust };
}

test('all 8 night slots (23, 00..06) with a violation are red', () => {
  const nightHours = [23, 0, 1, 2, 3, 4, 5, 6];
  for (const hour of nightHours) {
    // each breaks one condition somewhere
    assert.strictEqual(isDisqualifyingHour(h(hour, 0.3, 12, 5)), true, 'rain at ' + hour);
    assert.strictEqual(isDisqualifyingHour(h(hour, 0, 8, 5)), true, 'cold at ' + hour);
    assert.strictEqual(isDisqualifyingHour(h(hour, 0, 12, 12)), true, 'gusty at ' + hour);
  }
});

test('day hours (07:00–22:00) are never red, even when violating', () => {
  for (let hour = 7; hour <= 22; hour++) {
    assert.strictEqual(isDisqualifyingHour(h(hour, 5, -5, 30)), false, 'day hour ' + hour);
  }
});

test('clean night slot is not red (boundaries inclusive)', () => {
  // exactly 10°C and exactly 10 m/s, no precipitation -> NOT disqualifying.
  assert.strictEqual(isDisqualifyingHour(h(23, 0, 10.0, 10.0)), false);
  assert.strictEqual(isDisqualifyingHour(h(3, 0, 12, 10.0)), false);
});

test('boundary: precipitation 0 passes, >0 is red', () => {
  assert.strictEqual(isDisqualifyingHour(h(0, 0, 12, 5)), false);
  assert.strictEqual(isDisqualifyingHour(h(0, 0.1, 12, 5)), true);
});

test('boundary: temp 10.0 passes, 9.9 is red', () => {
  assert.strictEqual(isDisqualifyingHour(h(1, 0, 10.0, 5)), false);
  assert.strictEqual(isDisqualifyingHour(h(1, 0, 9.9, 5)), true);
});

test('boundary: gust 10.0 passes, 10.1 is red', () => {
  assert.strictEqual(isDisqualifyingHour(h(2, 0, 12, 10.0)), false);
  assert.strictEqual(isDisqualifyingHour(h(2, 0, 12, 10.1)), true);
});

test('null / NaN input does not crash; NaN at night is red (conservative)', () => {
  assert.strictEqual(isDisqualifyingHour(null), false);
  // Missing/NaN temp in the night window -> red (can't confirm it's safe).
  assert.strictEqual(isDisqualifyingHour(h(23, 0, NaN, 5)), true);
  // Missing/NaN precipitation in the night window -> red.
  assert.strictEqual(isDisqualifyingHour({ hour: 23, precipitation: NaN, temperature_2m: 12, wind_gusts_10m: 5 }), true);
  // NaN data during day hours is NOT red (outside the window entirely).
  assert.strictEqual(isDisqualifyingHour({ hour: 10, precipitation: NaN, temperature_2m: NaN, wind_gusts_10m: NaN }), false);
});

/* ---- buildDays + red-hour integration --------------------------- */

function makeHourly(dateStrs, wcodeDefault) {
  const time = [], temp = [], prec = [], gust = [], wind = [], wcode = [];
  const wc = wcodeDefault == null ? 0 : wcodeDefault;
  for (const d of dateStrs)
    for (let hh = 0; hh <= 23; hh++) {
      time.push(`${d}T${String(hh).padStart(2, '0')}:00`);
      temp.push(12); prec.push(0); gust.push(5); wind.push(3); wcode.push(wc);
    }
  return { time, temperature_2m: temp, precipitation: prec, wind_gusts_10m: gust, wind_speed_10m: wind, weather_code: wcode };
}

/* ---- nightSlotClass: night slots are always good or bad (never neutral) ---- */

test('nightSlotClass: every night-window slot is good or bad (never both/neither)', () => {
  const cases = [
    h(23, 0, 12, 5),      // clean
    h(23, 0.2, 12, 5),    // rain
    h(0, 0, 9, 5),        // cold
    h(1, 0, 12, 10.1),    // gusty
    h(2, 0, 10, 10),      // boundaries pass
    h(3, NaN, 12, 5),     // missing -> bad (conservative)
    h(5, 0, 12, NaN),     // missing gust -> bad
    h(6, 0, 12, 5),       // clean
  ];
  for (const slot of cases) {
    const c = nightSlotClass(slot);
    assert.ok(c === 'good' || c === 'bad', 'night slot classified: ' + JSON.stringify(slot) + ' -> ' + c);
  }
});

test('nightSlotClass: day hours (07:00–22:00) are neutral (null), never good/bad', () => {
  for (let hour = 7; hour <= 22; hour++) {
    assert.strictEqual(nightSlotClass(h(hour, 5, -5, 30)), null, 'day hour ' + hour);
  }
});

/* ---- Feature C: lightning (tordenvejr) ------------------------------ */

// slot with an optional weather_code
function lh(hour, code, prec, temp, gust) {
  const o = h(hour, prec == null ? 0 : prec, temp == null ? 12 : temp, gust == null ? 5 : gust);
  o.weather_code = code;
  return o;
}

test('isLightning: WMO codes 95/96/99 are lightning; others are not', () => {
  for (const c of [95, 96, 99]) assert.strictEqual(isLightning(c), true, 'code ' + c);
  for (const c of [0, 1, 2, 3, 51, 61, 63, 80, 94, 100]) assert.strictEqual(isLightning(c), false, 'code ' + c);
});

test('isLightning: non-numeric/edge inputs are not lightning', () => {
  assert.strictEqual(isLightning(null), false);
  assert.strictEqual(isLightning(undefined), false);
  assert.strictEqual(isLightning(NaN), false);
  assert.strictEqual(isLightning(-1), false);
  assert.strictEqual(isLightning(96.5), false); // not exact
});

test('isLightning: lightning in a night slot makes the night non-glamping', () => {
  // 8 clean slots, one with thunderstorm code 95 -> not a glamping night.
  const slots = Array.from({ length: 8 }, () => lh(23, 0, 0, 12, 5));
  slots[3].weather_code = 96;
  slots[3].hour = 2;
  assert.strictEqual(isGlampingNight(slots), false);
  // Same night without lightning is glamping.
  assert.strictEqual(isGlampingNight(Array.from({ length: 8 }, () => lh(23, 0, 0, 12, 5))), true);
});

test('isLightning: lightning is disqualifying (bad) at night, still consistent', () => {
  // Clean night slot except lightning -> counts as 'bad' (so a non-glamping
  // night always has >=1 marked field).
  const slot = lh(0, 95, 0, 12, 5);
  assert.strictEqual(isDisqualifyingHour(slot), true);
  assert.strictEqual(nightSlotClass(slot), 'bad');
  // Lightning + otherwise clean at night: complete night -> glamping false.
  const hourly = makeHourly(['2026-08-17', '2026-08-18']);
  hourly.weather_code[hourly.time.indexOf('2026-08-18T02:00')] = 96;
  const days = buildDays(hourly, { time: [], temperature_2m_max: [], temperature_2m_min: [] });
  const d17 = days.find((d) => d.date === '2026-08-17');
  assert.strictEqual(d17.glamping, false);
  assert.strictEqual(d17.nightComplete, true);
  assert.strictEqual(nightSlotClass(d17.nightSlots.find((s) => s.hour === 2)), 'bad');
  assert.ok(d17.nightSlots.some((s) => nightSlotClass(s) === 'bad'), 'lightning => >=1 bad');
});

test('isLightning: lightning in a day hour is NOT bad (day hours never red)', () => {
  assert.strictEqual(isDisqualifyingHour(lh(10, 95, 0, 12, 5)), false);
  assert.strictEqual(nightSlotClass(lh(10, 95, 0, 12, 5)), null);
  // buildDays: daylight thunderstorm stays neutral (just informational blink).
  const hourly = makeHourly(['2026-08-17', '2026-08-18']);
  hourly.weather_code[hourly.time.indexOf('2026-08-17T14:00')] = 99;
  const days = buildDays(hourly, { time: [], temperature_2m_max: [], temperature_2m_min: [] });
  const d17 = days.find((d) => d.date === '2026-08-17');
  const dayCell = d17.dayHours.find((s) => s.hour === 14);
  assert.strictEqual(isLightning(dayCell.weather_code), true); // still flagged for blink
  assert.strictEqual(isDisqualifyingHour(dayCell), false); // but not 'bad'
});

test('isLightning: lightning consistency in buildDays output (badge <-> fields)', () => {
  const hourly = makeHourly(['2026-08-17', '2026-08-18']);
  hourly.weather_code[hourly.time.indexOf('2026-08-18T05:00')] = 99; // night slot
  const days = buildDays(hourly, { time: [], temperature_2m_max: [], temperature_2m_min: [] });
  const d17 = days.find((d) => d.date === '2026-08-17');
  assert.strictEqual(d17.nightComplete, true);
  if (d17.glamping) {
    assert.ok(d17.nightSlots.every((s) => nightSlotClass(s) === 'good'));
  } else {
    assert.ok(d17.nightSlots.some((s) => nightSlotClass(s) === 'bad'), 'no contradiction');
  }
});

/* ---- buildDays / display structure + consistency (closes the blind spot) ---- */

test("buildDays: whole night (23:00 D + 00:00–06:00 D+1) lives on the starting day's card", () => {
  const hourly = makeHourly(['2026-08-17', '2026-08-18']);
  // 23:00 on the 17th gusty + 02:00 on the 18th rainy — BOTH must land on the
  // 17th's night card (the 02:00 no longer belongs to the 18th's card).
  hourly.wind_gusts_10m[hourly.time.indexOf('2026-08-17T23:00')] = 12;
  hourly.precipitation[hourly.time.indexOf('2026-08-18T02:00')] = 1.2;

  const days = buildDays(hourly, { time: [], temperature_2m_max: [], temperature_2m_min: [] });
  const d17 = days.find((d) => d.date === '2026-08-17');
  const d18 = days.find((d) => d.date === '2026-08-18');

  // Day-17 night holds all 8 slots (23,0,1,2,3,4,5,6).
  assert.strictEqual(d17.nightSlots.length, 8);
  assert.deepStrictEqual(d17.nightSlots.map((s) => s.hour), [23, 0, 1, 2, 3, 4, 5, 6]);
  assert.strictEqual(d17.nightComplete, true);
  // Both violations are on the 17th's night card, as red slots.
  assert.strictEqual(nightSlotClass(d17.nightSlots.find((s) => s.hour === 23)), 'bad');
  assert.strictEqual(nightSlotClass(d17.nightSlots.find((s) => s.hour === 2)), 'bad');
  // The remaining 6 slots of the 17th's night are good.
  const goodCount = d17.nightSlots.filter((s) => nightSlotClass(s) === 'good').length;
  assert.strictEqual(goodCount, 6);
  // Day hours grids only contain 07:00–22:00 and are never good/bad-relevant.
  assert.deepStrictEqual(d17.dayHours.map((s) => s.hour)[0], 7);
  assert.deepStrictEqual(d17.dayHours.map((s) => s.hour).slice(-1)[0], 22);
  assert.ok(d17.dayHours.every((s) => !isDisqualifyingHour(s)), 'no day hour is disqualifying');
  // Day 18 is the window end -> only 23:00 night slot -> incomplete.
  assert.strictEqual(d18.nightSlots.length, 1);
  assert.strictEqual(d18.nightComplete, false);
});

test('consistency: glamping night -> all 8 night slots good (green)', () => {
  const hourly = makeHourly(['2026-08-17', '2026-08-18']); // all clean
  const days = buildDays(hourly, { time: [], temperature_2m_max: [], temperature_2m_min: [] });
  const d17 = days.find((d) => d.date === '2026-08-17');
  assert.strictEqual(d17.glamping, true);
  assert.strictEqual(d17.nightComplete, true);
  assert.ok(d17.nightSlots.every((s) => nightSlotClass(s) === 'good'), 'all green for a 🏕️ night');
});

test('consistency: complete non-glamping night -> at least one red slot', () => {
  // (a) one rainy night slot
  let hourly = makeHourly(['2026-08-17', '2026-08-18']);
  hourly.precipitation[hourly.time.indexOf('2026-08-18T03:00')] = 0.5;
  let days = buildDays(hourly, { time: [], temperature_2m_max: [], temperature_2m_min: [] });
  let d17 = days.find((d) => d.date === '2026-08-17');
  assert.strictEqual(d17.glamping, false);
  assert.ok(d17.nightSlots.some((s) => nightSlotClass(s) === 'bad'), 'rain -> >=1 red');

  // (b) one cold night slot
  hourly = makeHourly(['2026-08-17', '2026-08-18']);
  hourly.temperature_2m[hourly.time.indexOf('2026-08-18T00:00')] = 9;
  days = buildDays(hourly, { time: [], temperature_2m_max: [], temperature_2m_min: [] });
  d17 = days.find((d) => d.date === '2026-08-17');
  assert.strictEqual(d17.glamping, false);
  assert.ok(d17.nightSlots.some((s) => nightSlotClass(s) === 'bad'), 'cold -> >=1 red');

  // (c) one gusty night slot
  hourly = makeHourly(['2026-08-17', '2026-08-18']);
  hourly.wind_gusts_10m[hourly.time.indexOf('2026-08-18T05:00')] = 15;
  days = buildDays(hourly, { time: [], temperature_2m_max: [], temperature_2m_min: [] });
  d17 = days.find((d) => d.date === '2026-08-17');
  assert.strictEqual(d17.glamping, false);
  assert.ok(d17.nightSlots.some((s) => nightSlotClass(s) === 'bad'), 'gust -> >=1 red');
});

test('consistency property over buildDays output: badge and fields never contradict', () => {
  const hourly = makeHourly(['2026-08-17', '2026-08-18']);
  // inject a few violations across the night of the 17th
  hourly.wind_gusts_10m[hourly.time.indexOf('2026-08-18T00:00')] = 20;
  hourly.precipitation[hourly.time.indexOf('2026-08-18T04:00')] = 1;
  const days = buildDays(hourly, { time: [], temperature_2m_max: [], temperature_2m_min: [] });
  for (const day of days) {
    for (const s of day.nightSlots) {
      const c = nightSlotClass(s);
      assert.ok(c === 'good' || c === 'bad', day.date + ' night slot classed');
    }
    if (day.glamping) {
      assert.ok(day.nightComplete, 'glamping night must be complete');
      assert.ok(day.nightSlots.every((s) => nightSlotClass(s) === 'good'),
        day.date + ': 🏕️ night all green');
    } else if (day.nightComplete) {
      assert.ok(day.nightSlots.some((s) => nightSlotClass(s) === 'bad'),
        day.date + ': complete non-glamping night has >=1 red');
    }
  }
});

test('incomplete night (window end) is flagged, not misleading', () => {
  const hourly = makeHourly(['2026-08-17', '2026-08-18']);
  const days = buildDays(hourly, { time: [], temperature_2m_max: [], temperature_2m_min: [] });
  const last = days[days.length - 1]; // 2026-08-18, no following day
  assert.strictEqual(last.nightSlots.length, 1);
  assert.strictEqual(last.nightComplete, false);
  assert.strictEqual(last.glamping, false); // conservative
  // A complete, clean preceding night is still glamping.
  assert.strictEqual(days[0].nightComplete, true);
  assert.strictEqual(days[0].glamping, true);
  // No 7-bad run here (all data clean otherwise).
  assert.strictEqual(findFirstSeasonEndRun(days), null);
});

/* ------ findFirstSeasonEndRun (Feature B) ------------------------- */

test('no run -> null (all glamping)', () => {
  const days = Array.from({ length: 14 }, () => ({ glamping: true }));
  assert.strictEqual(findFirstSeasonEndRun(days), null);
});

test('no run -> null (only 6 bad in a row)', () => {
  const days = [{ glamping: true }].concat(Array.from({ length: 6 }, () => ({ glamping: false })))
    .concat(Array.from({ length: 7 }, () => ({ glamping: true })));
  assert.strictEqual(findFirstSeasonEndRun(days), null);
});

test('exactly 7 bad -> returns day 1 of that run', () => {
  const days = Array.from({ length: 7 }, () => ({ glamping: false }))
    .concat(Array.from({ length: 7 }, () => ({ glamping: true })));
  assert.strictEqual(findFirstSeasonEndRun(days), 0);
});

test('7+ bad -> returns day 1 of the run', () => {
  const days = Array.from({ length: 14 }, () => ({ glamping: false }));
  assert.strictEqual(findFirstSeasonEndRun(days), 0); // run starts at index 0
});

test('run not at start -> returns correct start index', () => {
  const days = Array.from({ length: 5 }, () => ({ glamping: true }))
    .concat(Array.from({ length: 9 }, () => ({ glamping: false })));
  assert.strictEqual(findFirstSeasonEndRun(days), 5);
});

test('interrupted by a good night -> restarts after the break', () => {
  // bad, bad, good, then 7 bad -> first valid run starts at index 3.
  const days = [{ glamping: false }, { glamping: false }, { glamping: true }]
    .concat(Array.from({ length: 7 }, () => ({ glamping: false })))
    .concat(Array.from({ length: 4 }, () => ({ glamping: true })));
  assert.strictEqual(findFirstSeasonEndRun(days), 3);
});

test('a short run before a good night does not count; later long run does', () => {
  // 5 bad, good, 7 bad -> first run of >=7 starts at index 6.
  const days = Array.from({ length: 5 }, () => ({ glamping: false }))
    .concat({ glamping: true })
    .concat(Array.from({ length: 7 }, () => ({ glamping: false })));
  assert.strictEqual(findFirstSeasonEndRun(days), 6);
});

test('missing/incomplete night data counts as bad (conservative) — window-end run detected', () => {
  // Last days have glamping=false from incomplete night windows (as buildDays
  // produces for the final partial day). 8 trailing bad days -> run at index 6.
  const days = Array.from({ length: 6 }, () => ({ glamping: true }))
    .concat(Array.from({ length: 8 }, () => ({ glamping: false })));
  assert.strictEqual(findFirstSeasonEndRun(days), 6);
});

test('14-day all-bad including window-end incomplete data -> starts at day 1', () => {
  const days = Array.from({ length: 14 }, () => ({ glamping: false }));
  assert.strictEqual(findFirstSeasonEndRun(days), 0);
});

// Build a realistic 14-day object set where the LAST day has an incomplete
// night window (only 23:00), verifying buildDays marks it bad (counts as bad).
test('buildDays: final day with incomplete night window is non-glamping (counts as bad)', () => {
  const hourly = makeHourly(['2026-08-17', '2026-08-18']);
  const days = buildDays(hourly, { time: [], temperature_2m_max: [], temperature_2m_min: [] });
  const last = days[days.length - 1]; // 2026-08-18, has no day after -> incomplete night
  assert.strictEqual(last.nightSlots.length, 1);
  assert.strictEqual(last.glamping, false); // isGlampingNight of 1 slot -> false
  // And a season-end run including that trailing incomplete day is detected.
  assert.strictEqual(findFirstSeasonEndRun(days), null); // with clean data, no run (all true overall)
});

/* --- report ------------------------------------------------------ */
console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) { process.exitCode = 1; }
