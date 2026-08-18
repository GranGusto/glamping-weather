# Glamping Weather

Static, client-side 14-day weather page for deciding whether Punger can sleep
out in the glamping tent 🏕️. Plain HTML/CSS/JS, **zero dependencies**, **$0/mo**.

Built by **Codie** from Archie's approved architecture (ADR-0001) against
acceptance criteria R1–R6 + N1–N7 in Archie's `README.md`.

---

## What changed

New static app in this workspace (`glamping-weather/`):

| File | Purpose |
|------|---------|
| `index.html` | Layout: header, location search input, fallback note, forecast container. |
| `style.css` | Responsive styling; glamping nights highlighted (green card + badge). |
| `app.js` | State, geocoding + forecast fetches, render, and the pure `isGlampingNight` logic. |
| `test/isGlampingNight.test.js` | Unit tests for `isGlampingNight` + `buildDays` night-window collection. |
| `test/features.test.js` | Unit tests for Feature A (red hours `isDisqualifyingHour`) + Feature B (season-end `findFirstSeasonEndRun`). |
| `test/smoke.js` | Live-API smoke test (geocoding, 14-day forecast, m/s units, render pipeline). |
| `package.json` | Dev convenience scripts only (`npm test`, `npm run serve`); no dependencies. |

### Requirement coverage

- **R1 / Location** — text autocomplete via Open-Meteo Geocoding (debounced
  ≥300 ms); default = browser geolocation; on deny/unavailable → **Snejbjerg**,
  labelled "fallback".
- **R2 / 14-day, hour-by-hour** — every hourly slot: T (°C), precipitation
  (mm), mean wind (m/s), gusts (m/s), via `forecast_days=14` +
  `wind_speed_unit=ms`.
- **R3 / Daily max/min** — `temperature_2m_max` / `_min` shown per day,
  highlighted (orange max / blue min).
- **R4 / Glamping-night** — `isGlampingNight` checks the 8 night slots
  (23:00→06:59, local `timezone=auto`): precipitation `===0`, temp `>=10`,
  gust `<=10` (inclusive boundaries). Marked 🏕️ when all pass.
- **Feature A / red disqualifying hours** — a night-window hour (23:00 or
  00:00–06:00) that breaks any condition (precip >0, temp <10, or gust >10)
  gets a red background; day hours are never red; missing/NaN night data is
  treated conservatively (red). `isDisqualifyingHour` is a pure function.
- **Night-grouped display (bugfix, per Punger)** — each day card shows the
  ENTIRE night (23:00 that day + 00:00–06:00 next day) as one section
  "🌙 Nat 23:00–07:00" on the day the night starts. No night hour belongs to
  another day's card. Every night slot is ALWAYS green (`good`) or red
  (`bad`) — never neutral — via `nightSlotClass`. Guards the display
  invariant: 🏕️ night ⇒ all green; complete non-glamping night ⇒ ≥1 red.
  Incomplete night data (final day, only the 23:00 slot) shows a clear
  "⚠️ Nat-data ufuldstændig" badge instead of a misleading one.
- **Feature B / season-end banner** — `findFirstSeasonEndRun` finds the first
  run of ≥7 consecutive non-glamping nights (missing/incomplete night data
  counts as bad). If found, a banner at the top suggests taking the tent down
  on the first day of that run; otherwise no banner.
- **Feature C / lightning (torden) — `weather_code` from Open-Meteo (WMO).**
  `isLightning(code)` returns true for codes **95/96/99** (thunderstorm +/
  hail). Lightning is fetched per hour. A lightning hour disqualifies the
  night: `isGlampingNight` fails if any of the 8 night slots has it, and
  `isDisqualifyingHour` marks such a night slot as `bad` (so the badge ⇄ fields
  consistency holds — a non-glamping night always has ≥1 marked field).
  Visually lightning slots **blink yellow** with a red border (CSS `@keyframes`;
  disabled under `prefers-reduced-motion`) to stand apart from plain red
  hours. Day hours (07–22) with lightning also blink (info) but are never
  `bad`/red. A legend row in the UI includes the ⚡ chip.
- **R5 / Local hosting** — runs from `python3 -m http.server`, no build.
- **R6 / Public-ready** — static, relative-pathed assets, no server code; can be
  lifted to GitHub/Cloudflare/Netlify Pages unchanged.
- **N1–N7** — no build tooling, few files, no secrets, debounced + single
  forecast call, readable error state, Danish UI (English identifiers),
  responsive.
- **Revie LOW fixes applied** — `fetchForecast()` and `searchLocations()` now
  use an `AbortController` + ~10 s timeout so a hung request aborts instead of
  leaving the spinner forever; the no-op "mean wind" test was removed.

## Why

Punger needs a quick answer to "can I sleep out tonight?": no rain, ≥10 °C, and
gusts ≤10 m/s across the night. Open-Meteo is keyless, free, CORS-enabled — so
the whole thing runs client-side at $0/mo with nothing to audit.

## Testing

Run in `glamping-weather/` (no deps needed):

```bash
npm test          # unit tests
node test/smoke.js  # live-API smoke test (needs network)
python3 -m http.server 8000   # then open http://localhost:8000
```

Results:

- **Unit (`node test/isGlampingNight.test.js`): 12 passed, 0 failed.**
- **Unit (`node test/features.test.js`): 30 passed, 0 failed.** Feature A
  (night-slot red/green, day hours neutral, boundaries, NaN), nightSlotClass
  (always good/bad for night slots), Feature C (`isLightning` 95/96/99,
  lightning disqualifies night, lightning at day not bad, consistency), and the
  display-consistency suite that closes the former blind spot (glamping ⇒ all
  night slots green; complete non-glamping ⇒ ≥1 marked; whole night grouped on
  the starting day's card; incomplete window-end night flagged). Plus Feature B
  run-detection.
- **Smoke (`node test/smoke.js`): PASSED** against live Open-Meteo (now also
  asserts `weather_code` is returned for all 336 hours).
- **Live (Snejbjerg):** current data has no lightning codes (95/96/99), so
  lightning is verified by unit tests; the `weather_code` field is confirmed to
  flow through `buildDays`. Badge ⇄ fields consistency verified on live data.
- **Smoke (`node test/smoke.js`): PASSED** against live Open-Meteo — geocoding
  returns København, forecast returns 336 hrs / 14 days, wind unit `m/s`,
  `buildDays` yields 14 days with max/min and 5 glamping nights flagged.
- **Feature B live (Snejbjerg):** current data shows a real season-end run — 7+
  consecutive non-glamping nights starting **2026-08-18**, so the banner
  renders (correctly).
- **API/CORS:** `access-control-allow-origin: *` confirmed when the browser
  sends an `Origin` header (browser fetch works).
- **Static serving:** `index.html` returns HTTP 200 from `http.server`.

> Note: a full in-browser E2E against `localhost` was blocked by the sandbox
> network policy (browser navigation to localhost disallowed). Equivalent
> coverage was provided by the unit + live-API smoke tests above; the missing
> piece (visual render) is trivial to re-run by opening `http://localhost:8000`
> in any browser. Flagged for Revie.

## Security

- **SAST/lint:** `node --check app.js` passes (no syntax errors); no unused
  vars left; the only console call in prod path is `console.error` in the error
  handler (allowed for user-facing failure states).
- **Dependencies / supply-chain:** **zero** runtime dependencies → nothing to
  audit (deliberate, per N1/N3).
- **Secrets:** none. API is keyless.
- **Data:** only the user's location query + lat/lon go to Open-Meteo;
  coordinates are not logged or persisted.

## Deployment

- **Now:** `python3 -m http.server` from this directory.
- **Later (not done):** lift the same static files to GitHub Pages / Cloudflare
  Pages / Netlify free tier — no changes needed because the stack is static.
- Per mandate: **no merge / no deploy** — that is Revie's + Punger's call.

## Documentation

- `index.html`, `style.css`, `app.js` documented inline (authoritative).
- This README (PR format) added to the Codie workspace.
- Memory log in `memory/` (see below).

## Risks / deviations

- **Deviations from architecture:** none material. Feature A/B are additive to
  the approved R-criteria; both are pure functions (`isDisqualifyingHour`,
  `findFirstSeasonEndRun`) consistent with the existing `isGlampingNight`
  approach. UI labels non-glamping nights for clarity.
- **Known limitations:**
  - Forecast is best-effort model data — UI notes "check again near nightfall".
  - Night is displayed as one unit tied to the day it starts. Consequently the
    00:00–06:00 hours of the **first** forecast day (the tail of the night that
    started before the window) are not shown — there is no preceding day card
    to own them. All nights 1–14 are still evaluated and displayed.
  - If a night's full 8-slot data is missing (end of 14-day window), it scores
    as *not* a glamping night (safe default) and shows "⚠️ nat-data
    ufuldstændig"; it also counts as a "bad" day for season-end detection
    (conservative, per Punger).
  - Season-end is a *suggestion* from model data, not a guarantee; banner says
    to verify closer to the day.
  - Lightning: verified by unit tests only (**no lightning in the current
    Snejbjerg forecast**, so no live observation yet). Covered for both night
    disqualification and day-hour informational blinks.
  - Shared public API: one forecast call per load + debounced geocoding keeps
    usage within fair use; provider is swappable via the thin fetch layer.

## Definition of Done

- ✅ R1–R6 + N1–N7 satisfied
- ✅ Feature A (red hours) + Feature B (season-end banner) implemented
- ✅ Feature C (lightning): weather_code fetched, isLightning 95/96/99,
  disqualifies night nights, yellow-blinking UI, day-hours info blink
- ✅ Night-visning redesignet: hele natten knyttet til sin startdag, altid grøn
  eller rød, ufuldstændig nat tydeligt flaget; badge/fields kan ikke modsige
  hinanden
- ✅ Tests exist and pass (unit 12 + 30 = 42/42, smoke PASS)
- ✅ Static analysis (`node --check`) passes
- ✅ Documentation updated (this README + inline)
- ✅ Works locally (`http.server` serves 200)
- ⏳ Awaiting Revie review + Punger go (no self-approval, per lane contract)
