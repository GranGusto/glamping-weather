'use strict';
/* Smoke test against the LIVE Open-Meteo API + the render pipeline.
 * Verifies: geocoding returns results, forecast returns 14 days / 336 hours,
 * wind in m/s, and buildDays produces 14 day objects with max/min + glamping flags.
 * Run: node test/smoke.js   (requires network)
 */
const assert = require('assert');
const { buildDays } = require('../app.js');

async function main() {
  // 1. Geocoding
  const gc = await fetch('https://geocoding-api.open-meteo.com/v1/search?name=k%C3%B8benhavn&count=5&language=da&format=json');
  assert.ok(gc.ok, 'geocoding HTTP ' + gc.status);
  const gd = await gc.json();
  assert.ok(Array.isArray(gd.results) && gd.results.length > 0, 'geocoding returned results');
  const found = gd.results[0];
  console.log('geocoding OK ->', found.name, found.latitude, found.longitude);

  // 2. Forecast with wind_speed_unit=ms
  const fc = await fetch('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
    latitude: String(found.latitude), longitude: String(found.longitude),
    hourly: 'temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,weather_code',
    daily: 'temperature_2m_max,temperature_2m_min',
    forecast_days: '14', wind_speed_unit: 'ms', timezone: 'auto',
  }));
  assert.ok(fc.ok, 'forecast HTTP ' + fc.status);
  const data = await fc.json();
  assert.strictEqual(data.hourly.time.length, 336, '336 hourly cells (14x24)');
  assert.strictEqual(data.daily.time.length, 14, '14 days');
  assert.strictEqual(data.hourly_units.wind_speed_10m, 'm/s', 'mean wind in m/s');
  assert.strictEqual(data.hourly_units.wind_gusts_10m, 'm/s', 'gusts in m/s');
  assert.strictEqual(data.hourly.weather_code.length, 336, 'weather_code present for all hours');
  console.log('forecast OK ->  336 hrs / 14 days, wind unit:', data.hourly_units.wind_gusts_10m,
    ', weather_code present');

  // 3. Render pipeline
  const days = buildDays(data.hourly, data.daily);
  assert.strictEqual(days.length, 14, 'buildDays -> 14 day objects');
  for (const d of days) {
    assert.ok(d.dayHours.length >= 1, 'day has day hours');
    assert.ok(typeof d.glamping === 'boolean');
  }
  const first = days[0];
  assert.ok(first.max != null || first.min != null, 'daily max/min present');
  console.log('buildDays OK ->', days.length, 'days,', days.filter((d) => d.glamping).length, 'glamping nights flagged');
  console.log('sample day:', first.date, 'max=', first.max, 'min=', first.min, 'glamping=', first.glamping);
  console.log('\nSMOKE PASSED');
}

main().catch((e) => { console.error('SMOKE FAILED:', e.message); process.exit(1); });
