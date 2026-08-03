# Lift — Workout Tracker

A local-first, client-side workout tracker built for **progressive overload**:
fast logging, complete per-exercise history, PRs, estimated 1RM (Epley), volume
analytics, calendar, and JSON backup. No backend, no accounts — everything is
stored in your browser (IndexedDB, with localStorage fallback).

## Running it

The app uses ES modules, so it must be served over HTTP (opening `index.html`
directly via `file://` is blocked by browsers).

**Easiest (Windows, nothing to install):** double-click **`Start Lift.bat`** —
it starts a tiny bundled PowerShell server (`tools/serve.ps1`) and opens
`http://localhost:8123/` in your browser.

Any other static server works too:

```bash
# with Node installed
npx serve .

# or with Python installed
python -m http.server 8080
```

Then open `http://localhost:8080` (or whatever port your server prints).
Chart.js loads from a CDN; everything else works fully offline.

> **Tip:** your data lives in this browser's storage for the server origin you
> use. Stick to one address (e.g. always `localhost:8080`) and export a JSON
> backup from **Settings** regularly.

## Getting it on your phone

Lift is a PWA (manifest + service worker): once it's reachable over HTTPS you
can install it to your home screen and it works offline at the gym.

**Recommended — free static hosting:**

1. Put the `Lift` folder on a free static host (no build step needed):
   - **Netlify Drop** — go to <https://app.netlify.com/drop>, sign in, drag the
     whole folder onto the page → you get a `https://….netlify.app` URL.
   - **GitHub Pages** — create a repo, upload the files, enable Pages.
   - **Cloudflare Pages** — same idea, drag-and-drop upload.
2. Open that URL on your phone, then **Add to Home Screen**
   (iPhone: Safari → Share → *Add to Home Screen*;
   Android: Chrome → ⋮ → *Add to Home screen* / *Install app*).
3. It launches fullscreen with its own icon and works with no signal after the
   first load.

**Notes**

- Data is per-device: your phone and PC each keep their own history. Move data
  with **Settings → Export / Import JSON** (that's also your backup — do it
  regularly, especially on iPhone where the browser can evict site data).
- Same-Wi-Fi alternative (no hosting, PC must be on): run the server on all
  interfaces from an **admin** PowerShell and allow it through the firewall,
  then open `http://<your-PC-IP>:8123` on the phone. Note that service
  workers require HTTPS, so offline install mode won't activate this way —
  hosting is the better path.

## Features

- **Program editor** — six editable workout days seeded by default. Add,
  rename, delete, drag-to-reorder exercises; change working-set counts;
  reorder / duplicate / delete days. Nothing is hardcoded.
- **Fast logging** — previous weights/reps autofilled, numeric keypads on
  mobile, Enter jumps between fields, one-tap finish, automatic draft
  autosave, per-exercise and per-workout notes, copy-previous-workout,
  floating rest timer.
- **Progressive overload analytics** — every set is stored (date, workout,
  exercise, set #, weight, reps). PRs, highest weight, Epley e1RM, volume,
  total reps/weight moved, weekly/monthly volume, body-part breakdowns,
  strongest and most-improved lifts, PR timeline.
- **Exercise pages** — weight/e1RM/volume charts, averages, recent sessions,
  complete set-by-set history.
- **Calendar** — workout vs. missed days, click a day to open its workout.
- **History** — search + filter (exercise, body part, day, date range), edit
  or delete old workouts.
- **Backup** — versioned JSON export/import (Settings page).

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Ctrl+S` | Save the open workout |
| `Enter` | Next field while logging |
| `T` | Start rest timer |
| `/` | Focus search (History page) |
| `Esc` | Close dialog |

## Architecture

```
index.html          app shell
styles.css          dark theme, responsive layout
js/
  app.js            router, navigation, shortcuts, boot
  storage.js        IndexedDB + localStorage fallback (same async API)
  workout.js        domain state & logic (templates, sessions, drafts)
  analytics.js      pure math: PRs, e1RM, volume, trends, streaks
  charts.js         Chart.js wrappers with the app theme
  settings.js       settings view + JSON backup/restore
  timer.js          floating rest timer
  ui.js             escaping, formatting, toasts, modals
  seed.js           default program & constants
  views/            one module per page (dashboard, log, templates,
                    progress, exercise, history, calendar)
```

Design notes for extending it:

- **Views never touch storage** — they call `workout.js` (state) and
  `analytics.js` (math). Adding cloud sync means swapping the storage
  backend; nothing above it changes.
- **Exercise identity is the normalized name**, so the same lift logged on
  different days shares one history, and renames can migrate history.
- **Backups are versioned** (`formatVersion`) — future schema changes add a
  migration step in `settings.js` → `migrateSnapshot`.
- New pages = a `views/*.js` module + one line in the `routes` table in
  `app.js`. Future domains (bodyweight, nutrition, cardio…) fit as new
  object stores in `storage.js` + their own modules.
