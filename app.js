'use strict';

/* ============================================================
 * Glamping Weather — pure logic (unit-testable)
 * ============================================================ */

/**
 * Decide whether a single calendar night is a "glamping night".
 * Input: exactly 8 hourly forecast slots for 23:00, 00:00, 01:00,
 * 02:00, 03:00, 04:00, 05:00, 06:00 (local time).
 * Each slot: { precipitation, temperature_2m, wind_gusts_10m }.
 *
 * Returns true iff EVERY slot satisfies:
 *   precipitation === 0
 *   temperature_2m >= 10  (10.0 passes, inclusive)
 *   wind_gusts_10m <= 10  (10.0 passes, inclusive)
 *
 * Any violation — or a wrong number of slots — => false.
 */
function isGlampingNight(hours) {
  if (!Array.isArray(hours) || hours.length !== 8) return false;
  for (const h of hours) {
    if (h == null) return false;
    if (h.precipitation !== 0) return false;
    if (!(h.temperature_2m >= 10)) return false; // NaN fails
    if (!(h.wind_gusts_10m <= 10)) return false; // NaN fails
    if (isLightning(h.weather_code)) return false; // thunder/lightning disqualifies
  }
  return true;
}

/**
 * Is the WMO weather code a lightning/thunderstorm code?
 * Lightning codes: 95 (thunderstorm), 96 (thunderstorm + slight hail),
 * 99 (thunderstorm + heavy hail). All other codes (0/1/2/3/51/61/…) are not.
 * Accepts numbers (and numeric strings); anything else is false.
 */
function isLightning(weatherCode) {
  const c = Number(weatherCode);
  return c === 95 || c === 96 || c === 99;
}

/**
 * Is a single hourly slot "disqualifying" for sleeping out — i.e. it sits in
 * the night window (23:00 or 00:00–06:00, the same 8 slots isGlampingNight
 * inspects) AND at least one condition is broken:
 *   precipitation > 0  OR  temperature_2m < 10  OR  wind_gusts_10m > 10.
 * Day hours (07:00–22:00) are never disqualifying (irrelevant to tent sleep).
 * Slot shape: { hour, precipitation, temperature_2m, wind_gusts_10m }.
 * Lightning (weather_code 95/96/99) is also disqualifying at night.
 */
function isDisqualifyingHour(h) {
  if (h == null) return false;
  const nightWindow = h.hour === 23 || h.hour <= 6; // 23:00 and 00:00..06:00
  if (!nightWindow) return false;
  // Conservative: missing/NaN readings in the night window count as
  // disqualifying (consistent with isGlampingNight treating bad data as fail).
  if (typeof h.precipitation !== 'number' || isNaN(h.precipitation)) return true;
  if (typeof h.temperature_2m !== 'number' || isNaN(h.temperature_2m)) return true;
  if (typeof h.wind_gusts_10m !== 'number' || isNaN(h.wind_gusts_10m)) return true;
  if (h.precipitation > 0) return true;
  if (h.temperature_2m < 10) return true;
  if (h.wind_gusts_10m > 10) return true;
  if (isLightning(h.weather_code)) return true; // thunder/lightning
  return false;
}

/**
 * Classify a single slot for night display: every night-window slot is ALWAYS
 * either 'good' (green: ok for the tent) or 'bad' (red: disqualifying) — never
 * neutral. Day hours (07:00–22:00) are neutral and return null.
 */
function nightSlotClass(h) {
  if (h == null) return null;
  const nightWindow = h.hour === 23 || h.hour <= 6; // 23:00 and 00:00..06:00
  if (!nightWindow) return null; // day hours are neutral
  return isDisqualifyingHour(h) ? 'bad' : 'good';
}

/**
 * Find the FIRST run of >= 7 consecutive non-glamping days (season-end
 * suggestion). Returns the index of the first day of that run, or null if no
 * such run exists in the window. `days` is an array of {glamping: boolean}
 * (e.g. from buildDays). Days with missing/incomplete night data already
 * report glamping=false, so they count as "bad" (conservative) here.
 */
function findFirstSeasonEndRun(days) {
  if (!Array.isArray(days)) return null;
  const n = days.length;
  let runStart = -1;
  for (let i = 0; i < n; i++) {
    const bad = !days[i].glamping;
    if (bad && runStart === -1) runStart = i;
    if (!bad && runStart !== -1) {
      if (i - runStart >= 7) return runStart;
      runStart = -1; // good night breaks the run; restart later
    }
  }
  if (runStart !== -1 && n - runStart >= 7) return runStart; // run reaches window end
  return null;
}

/**
 * Group hourly forecast into day objects. Each day card owns:
 *  - dayHours: this calendar day's 07:00–22:00 cells (neutral display), and
 *  - nightSlots: the ENTIRE night starting this day (23:00 this day + 00:00–
 *    06:00 next day) so night data is displayed as one unit under the day the
 *    night starts — no night hour belongs to another day's card.
 * `nightComplete` is true iff all 8 night slots are present (the window's
 * final day has only the 23:00 slot -> incomplete, still conservative).
 * `hourly` / `daily` mirror the Open-Meteo response shape (arrays by time).
 */
function buildDays(hourly, daily) {
  if (!hourly || !hourly.time) return [];

  // Map date-string -> { hourIndex -> slot }
  const byDate = new Map();
  for (let i = 0; i < hourly.time.length; i++) {
    const t = hourly.time[i];
    let yi = t.indexOf('-'), mi = t.indexOf('-', yi + 1);
    const dateStr = t.slice(0, 10);
    const hour = Number(t.slice(11, 13));
    if (!byDate.has(dateStr)) byDate.set(dateStr, new Map());
    byDate.get(dateStr).set(hour, {
      time: t,
      hour,
      temperature_2m: hourly.temperature_2m[i],
      precipitation: hourly.precipitation[i],
      wind_gusts_10m: hourly.wind_gusts_10m[i],
      wind_speed_10m: hourly.wind_speed_10m ? hourly.wind_speed_10m[i] : null,
      weather_code: hourly.weather_code ? hourly.weather_code[i] : null,
    });
  }

  // Map daily date-string -> {max, min}
  const dailyMap = new Map();
  if (daily && daily.time) {
    for (let i = 0; i < daily.time.length; i++) {
      dailyMap.set(String(daily.time[i]).slice(0, 10), {
        max: daily.temperature_2m_max[i],
        min: daily.temperature_2m_min[i],
      });
    }
  }

  const dates = [...byDate.keys()].sort();
  const days = [];
  for (let d = 0; d < dates.length; d++) {
    const dateStr = dates[d];
    const nextStr = dates[d + 1];
    const cells = [...byDate.get(dateStr).values()].sort((a, b) => a.hour - b.hour);

    // Night slots: 23:00 of this date + 00:00..06:00 of the next date.
    const nightSlots = [];
    const self = byDate.get(dateStr);
    if (self.has(23)) nightSlots.push(self.get(23));
    if (nextStr) {
      const next = byDate.get(nextStr);
      for (let h = 0; h <= 6; h++) if (next.has(h)) nightSlots.push(next.get(h));
    }

    const dm = dailyMap.get(dateStr) || {};
    days.push({
      date: dateStr,
      label: labelForDate(dateStr),
      nightSlots,
      nightComplete: nightSlots.length === 8,
      dayHours: cells.filter((c) => c.hour >= 7 && c.hour <= 22),
      glamping: isGlampingNight(nightSlots),
      max: dm.max,
      min: dm.min,
    });
  }
  return days;
}

function labelForDate(dateStr) {
  try {
    // Parse as local date to avoid UTC shift surprises.
    const [y, m, d] = dateStr.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString('da-DK', {
      weekday: 'short', day: 'numeric', month: 'short',
    });
  } catch (e) {
    return dateStr;
  }
}

function longDate(dateStr) {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString('da-DK', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    });
  } catch (e) {
    return dateStr;
  }
}

/* ============================================================
 * Export pure logic for Node unit tests (no DOM needed)
 * ============================================================ */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { isGlampingNight, buildDays, isDisqualifyingHour, nightSlotClass, isLightning, findFirstSeasonEndRun };
}

/* ============================================================
 * DOM / app wiring (only in a browser)
 * ============================================================ */
if (typeof document !== 'undefined') {
  initApp();
}

async function initApp() {
  const $ = (id) => document.getElementById(id);
  const input = $('location-input');
  const suggestions = $('location-suggestions');
  const statusLine = $('status-line');
  const loading = $('loading');
  const errorEl = $('error');
  const forecastEl = $('forecast');
  const seasonBannerEl = $('season-banner');

  // ---- defaults -------------------------------------------------
  const DEFAULT_LOC = { name: 'Snejbjerg (fallback)', latitude: 56.13291, longitude: 8.90353, fallback: true };

  let debounceTimer = null;
  async function resolveAndLoad(lat, lon, meta) {
    setError(null);
    loading.hidden = false;
    forecastEl.hidden = true;
    statusLine.textContent = meta && meta.name ? `Viser: ${meta.name}` : 'Henter vejr…';
    try {
      const data = await fetchForecast(lat, lon);
      const days = buildDays(data.hourly, data.daily);
      renderSeasonBanner(seasonBannerEl, days);
      renderForecast(forecastEl, days, data);
      loading.hidden = true;
      forecastEl.hidden = false;
    } catch (e) {
      loading.hidden = true;
      setError('Kunne ikke hente vejret. Tjek forbindelsen og prøv igen.');
      console.error(e);
    }
  }

  async function loadDefault() {
    statusLine.textContent = 'Bestemmer lokation…';
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolveAndLoad(pos.coords.latitude, pos.coords.longitude,
            { name: 'Din nuværende lokation' });
        },
        () => {
          statusLine.textContent = 'Geolokation utilgængelig — bruger fallback: ' + DEFAULT_LOC.name;
          resolveAndLoad(DEFAULT_LOC.latitude, DEFAULT_LOC.longitude, DEFAULT_LOC);
        },
        { timeout: 8000, maximumAge: 600000 }
      );
    } else {
      statusLine.textContent = 'Geolokation ikke understøttet — bruger fallback: ' + DEFAULT_LOC.name;
      resolveAndLoad(DEFAULT_LOC.latitude, DEFAULT_LOC.longitude, DEFAULT_LOC);
    }
  }

  // ---- location autocomplete ------------------------------------
  input.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    const q = input.value.trim();
    if (q.length < 2) { suggestions.hidden = true; suggestions.innerHTML = ''; return; }
    debounceTimer = setTimeout(() => searchLocations(q), 350); // >= 300 ms
  });

  document.addEventListener('click', (e) => {
    if (!suggestions.contains(e.target) && e.target !== input) suggestions.hidden = true;
  });

  async function searchLocations(q) {
    try {
      const { signal } = fetchWithTimeout();
      const res = await fetch(
        'https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(q) +
        '&count=5&language=da&format=json', { signal });
      if (!res.ok) throw new Error('geocoding ' + res.status);
      const data = await res.json();
      const results = (data.results || []).slice(0, 5);
      renderSuggestions(results);
    } catch (e) {
      suggestions.innerHTML = '<div class="empty">Søgning fejlede (eller timeout). Prøv igen.</div>';
      suggestions.hidden = false;
    }
  }

  function renderSuggestions(results) {
    if (!results.length) {
      suggestions.innerHTML = '<div class="empty">Ingen resultater</div>';
      suggestions.hidden = false;
      return;
    }
    suggestions.innerHTML = '';
    results.forEach((r) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = [r.name, r.admin1, r.country].filter(Boolean).join(', ');
      b.addEventListener('click', () => {
        input.value = [r.name, r.admin1].filter(Boolean).join(', ');
        suggestions.hidden = true;
        resolveAndLoad(r.latitude, r.longitude, { name: input.value });
      });
      suggestions.appendChild(b);
    });
    suggestions.hidden = false;
  }

  // ---- forecast fetch -------------------------------------------
  function fetchWithTimeout(ms) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(new Error('timeout')), ms || 10000);
    return { signal: ctrl.signal, abort: () => { clearTimeout(t); ctrl.abort(); } };
  }

  async function fetchForecast(latitude, longitude) {
    const url = 'https://api.open-meteo.com/v1/forecast?' +
      new URLSearchParams({
        latitude: String(latitude),
        longitude: String(longitude),
        hourly: 'temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,weather_code',
        daily: 'temperature_2m_max,temperature_2m_min',
        forecast_days: '14',
        wind_speed_unit: 'ms',
        timezone: 'auto',
      });
    const { signal } = fetchWithTimeout(10000);
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error('forecast ' + res.status);
    return res.json();
  }

  // ---- render ----------------------------------------------------
  function renderSeasonBanner(el, days) {
    if (!el) return;
    const start = findFirstSeasonEndRun(days);
    if (start == null) { el.hidden = true; el.innerHTML = ''; return; }
    const firstDay = days[start];
    el.innerHTML =
      '<div class="banner-title">🏕️⚠️ Sæsonen ser ud til at være slut — overvej at tage teltet ned ' +
      '<strong>' + longDate(firstDay.date) + '</strong></div>' +
      '<div class="banner-sub">7 nætter i træk uden telt-vejr (regn, kulde eller kraftige vindstød). ' +
      'Vejret kan stadig ændre sig — tjek igen tæt på dagen.</div>';
    el.hidden = false;
  }

  function renderForecast(container, days, data) {
    container.innerHTML = '';
    if (!days.length) {
      container.innerHTML = '<div class="notice error">Ingen vejrdata tilgængelig.</div>';
      container.hidden = false;
      return;
    }

    const units = (data && data.hourly_units) || {};
    const tUnit = units.temperature_2m || '°C';
    const pUnit = units.precipitation || 'mm';
    const wUnit = units.wind_gusts_10m || 'm/s';

    for (const day of days) {
      const card = document.createElement('section');
      card.className = 'day' + (day.glamping ? ' glamping' : '');

      const head = document.createElement('div');
      head.className = 'day-head';

      const dateEl = document.createElement('span');
      dateEl.className = 'date';
      dateEl.textContent = day.label;
      head.appendChild(dateEl);

      // Badge must never contradict the night fields (consistency guarantee):
      // complete glamping night -> 🏕️ (all 8 slots green by construction);
      // complete non-glamping night -> explicit "Ikke glamping-nat" (>=1 red by
      // construction); incomplete night data -> clear warning instead of a
      // misleading "not glamping" badge that would have no red fields.
      const badge = document.createElement('span');
      if (day.nightComplete) {
        badge.className = day.glamping ? 'badge em' : 'badge';
        badge.textContent = day.glamping ? '🏕️ Glamping-nat!' : 'Ikke glamping-nat';
      } else {
        badge.className = 'badge warn';
        badge.textContent = '⚠️ Nat-data ufuldstændig';
      }
      head.appendChild(badge);

      if (day.max != null || day.min != null) {
        const range = document.createElement('span');
        range.className = 'temp-range';
        let html = 'Max/min: ';
        if (day.max != null) html += '<span class="max">' + fmt(day.max) + tUnit + '</span>';
        if (day.min != null) html += '<span class="min">' + fmt(day.min) + tUnit + '</span>';
        range.innerHTML = html;
        head.appendChild(range);
      }

      card.appendChild(head);

      // The whole night (23:00 this day -> 06:00 next day) as ONE unit attached
      // to the day the night starts. Every slot is always green or red (never
      // neutral), so a 🏕️ night is all green and a complete non-glamping night
      // shows at least one red — badge and fields can never contradict.
      if (day.nightSlots.length > 0) {
        const night = document.createElement('div');
        night.className = 'night-section';
        const title = document.createElement('div');
        title.className = 'night-title';
        title.textContent = '🌙 Nat 23:00–07:00' + (day.nightComplete ? '' : ' — data ufuldstændig');
        night.appendChild(title);

        const grid = document.createElement('div');
        grid.className = 'hour-grid';
        for (const slot of day.nightSlots) {
          const div = document.createElement('div');
          // 'good' (green) or 'bad' (red); lightning adds yellow-blinking on top
          // while still counting as 'bad' for night-consistency.
          div.className = 'hour ' + nightSlotClass(slot) + (isLightning(slot.weather_code) ? ' lightning' : '');
          div.innerHTML = hourRows(slot, tUnit, pUnit, wUnit);
          grid.appendChild(div);
        }
        night.appendChild(grid);
        card.appendChild(night);
      }

      // Day hours (07:00–22:00) of this calendar day — neutral, never red.
      if (day.dayHours.length > 0) {
        const grid = document.createElement('div');
        grid.className = 'hour-grid';
        for (const cell of day.dayHours) {
          const div = document.createElement('div');
          // Day hours are never 'bad', but lightning still blinks yellow (info).
          div.className = 'hour' + (isLightning(cell.weather_code) ? ' lightning' : '');
          div.innerHTML = hourRows(cell, tUnit, pUnit, wUnit);
          grid.appendChild(div);
        }
        card.appendChild(grid);
      }

      container.appendChild(card);
    }
  }

  function hourRows(cell, tUnit, pUnit, wUnit) {
    return '<div class="h-t">' + pad2(cell.hour) + ':00</div>' +
      '<div class="row"><span>T</span><span>' + fmt(cell.temperature_2m) + tUnit + '</span></div>' +
      '<div class="row"><span>Nedbør</span><span>' + fmt(cell.precipitation) + pUnit + '</span></div>' +
      '<div class="row"><span>Vind</span><span>' + fmt(cell.wind_speed_10m != null ? cell.wind_speed_10m : '–') + wUnit + '</span></div>' +
      '<div class="row"><span>Stød</span><span>' + fmt(cell.wind_gusts_10m) + wUnit + '</span></div>';
  }

  function fmt(v) {
    if (v == null || isNaN(v)) return '–';
    return Math.round(v * 10) / 10;
  }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function setError(msg) {
    if (msg == null) { errorEl.hidden = true; errorEl.textContent = ''; return; }
    errorEl.textContent = msg;
    errorEl.hidden = false;
  }

  // ---- kick off --------------------------------------------------
  loadDefault();
}
