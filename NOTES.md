# Gym Tracker – project notes

## Current status (2026-12-09)
- **v2 is live** (pushed 2026-12-07, live site checked). Spec: `briefs/v2-update.md`; look: option B
  "Bold blocks" in `design/mockups/home-options.html`.
  - Morning weigh-in tracker with cut / maintain / bulk goals and on-track status.
  - Split library (Plan → Splits); the old 4 sessions became the active split "Upper/Lower" (4 per week).
  - Progress main page redesigned (bodyweight weekly-average chart, recent PRs, search + filters, lift cards).
  - Colour refresh across all screens + full-screen gold PR flash in the workout.
- Database is now version 4 (v3 and v4 only add the empty `nutrition` and `steps` tables); v1 databases and v1 backup files upgrade automatically (see "Data shapes").
- Restoring a copy of Matt's real backup (16 workouts) gave 16 weigh-ins, the Upper/Lower split, correct
  "Next up", and populated charts (e2e test `real backup copy restores and migrates`).
- 2026-12-09: past weigh-ins made easy to edit (Matt couldn't find it): pencil on every day row, and tapping a
  week on the Bodyweight chart opens its 7 days to fix, add or delete. Pull-up/dip loads follow the fix.
- 2026-12-09: solid icon set added (Matt picked solid over outline): tabs, weigh-in pencil and scale, Next up,
  New bests, Recent PRs, PR flash, backup reminder, Settings headings, Plan links, swap hint. Kept off individual
  lifts, the Last upper/lower tiles and basic + − ✓ controls on purpose (no "random pictures everywhere").
- 2026-12-09: Home's "Lifts" section (Matt: "ugly") replaced by a small "Main lifts" card: only lifts marked main in the
  Exercise library, one row each with a dot and a few words ("Up 6 lb" = est. 1RM over 4 weeks, "Stalled · 4 wks"). One quiet line
  for the smaller lifts opens Progress on the new "Needs work" filter (`#/progress/needs-work`). The sled is no longer flagged.
- 2026-12-09: Nutrition added (Progress → Nutrition card → `#/progress/nutrition`): calories typed in, macros set with one bar
  and two knobs, set once and in effect until changed. See "Nutrition" below. Exercise library got a search box and
  "+ New exercise" at the top, and offers to create what a search can't find.
- 2026-12-09: Settings → "Export for AI" card: "Paste steps" + one text file for an AI. See "Steps and the AI export" below.
  Confirmed working on Matt's iPhone the same day; the in-app instructions were rewritten from what he saw. No Steps card on
  purpose: he has another steps app and only wants steps in the export.
- 2026-12-09 (later): both exports now hold everything. AI file = one block per day (weight, calories, macros, steps, then that
  day's workout). Spreadsheet = those same columns on every set row, plus a row for rest days. Weight goals have an editable start
  date (Matt's cut began Nov 9, he has to set that himself). Sled times under 10 seconds are ignored.
- Later idea (Matt, not started): a real food tracker to replace MyFitnessPal. He eats only ~20–30 foods, so a personal food list
  with tap-to-log amounts is enough; barcodes and restaurant meals are the hard parts. Try the simple version for a few weeks first.
- Next step: Matt closes/reopens the app on his iPhone (maybe twice), sets his cut's start date, ticks the sets missing on Nov 3, Nov 4 and Dec 5 if he did them, enters his calories and macros with the real start date, checks his history and the
  Upper/Lower split came through, sets a weight goal, starts daily weigh-ins, and takes a fresh backup.
- The real-backup e2e test only runs when `GYM_BACKUP_COPY` points at a COPY of a backup (skips otherwise).
- Live at https://officialmtxstudios.github.io/gym-tracker/
  (repo: https://github.com/officialmtxstudios/gym-tracker, public; GitHub Pages deploys from the
  Actions workflow on every push to `main`).

## What the app is
A web app saved to the iPhone home screen (a "PWA"). It works offline and stores all data on the
phone (IndexedDB in the browser). There's no server and no account. Backups are a JSON file saved via the iPhone
share sheet to iCloud Drive. The Mac can view the data by opening the same link and restoring a backup.
Chosen over a native iPhone app because that needs the $99/yr Apple Developer Program.

## Training setup (Matt's decisions)
- Goal: strength + size, prefers ~4–8 reps. Straight sets. Compound + weighted bodyweight only – no
  isolation work (don't suggest adding it).
- Rotation (not tied to weekdays, ~4 sessions/week): Upper A → Lower A → Upper B → Lower B (split "Upper/Lower").
  - Upper A: weighted pull-up 3×5–8, flat bench 4×4–6, barbell row 3×6–10, OHP 3×6–8, weighted dip 3×6–10
  - Upper B: weighted pull-up 3×5–8, OHP 4×4–6, barbell row 3×6–10, incline DB press 3×6–10 (swap: incline barbell), weighted dip 3×6–10
  - Lower A: sled (warm-up), back squat 4×4–6, RDL 3×6–8, calf raise 3×8–12 (standing, swap seated), tib raise 2×12–20
  - Lower B: sled, deadlift 3×4–6 (swap sumo), front squat 3×6–8, hip thrust 3×6–10 (optional), calf raise, tib raise
- Units lb. Weight jumps: +10 squat/deadlift/sumo/RDL/hip thrust, +5 everything else (per hand for DBs).
- Week starts Monday. Warm-up sets are not logged. Sled = sled weight + format + total time (stopwatch).
- All of the above is editable in the app (Plan tab → sessions; Plan → Splits; Plan → Exercise library; Settings).
- Bodyweight: morning weigh-in on Home (no longer typed into workouts). Weight goal in Settings or the weight card.

## Data shapes (v4, `src/types.ts`; Dexie schema version 4 in `src/db.ts`)
- `weighins` {date 'YYYY-MM-DD' (local day, the key), weight lb} – one per day, saving again replaces it.
- `phases` {id, phase 'cut'|'maintain'|'bulk', rate lb/week (positive), startDate} – goal history; a goal applies
  from its start date until the next one. Changing the goal twice on one day edits that day's entry.
- `splits` {id, name, weeklyTarget, templateIds} – `templateIds` is the rotation order; each template belongs
  to one split. Template `order` is legacy (kept in step when reordering).
- `nutrition` {id, startDate, calories, protein, carbs, fat} – macros are whole % of calories adding up to 100; one setup
  per start date, in effect until the next one.
- `steps` {date, steps} – finished days only, keyed by local day.
- Settings gained `activeSplitId` and `activeSince` (time the split was made active; rotation restarts there).
  `Settings.weeklyTarget` is legacy (the target lives on the split).
- `Session.bodyweight` is legacy: new sessions store null. Kept so old backups still read.
- Upgrade (`src/logic/migrate.ts`, used by the Dexie v2 upgrade and by Restore of v1 files): each old session
  bodyweight becomes the weigh-in for that local day unless one exists (earliest workout that day wins); all
  templates go into split "Upper/Lower" (old weekly target, 4) in old rotation order, made active with
  `activeSince` null so "Next up" continues from history. Orphan templates are added to the active split.
- Backup file `version: 2` added `weighins`, `splits`, `phases`; `version: 3` adds `nutrition`, `version: 4` adds `steps`. Older files still restore
  (v1 is upgraded on the way in); files from a newer version get a clear "update the app" message. CSV export unchanged; its
  bodyweight column now comes from the weigh-ins.

## Weight goals and status (`src/logic/weight.ts`)
- Weekly average = mean of that Mon–Sun week's weigh-ins. A week "counts" with ≥4 weigh-ins; fewer shows
  lighter / "3 of 4 needed". Each counted week is compared with the previous counted week; if weeks were
  skipped, the difference is divided by the weeks apart (stays "per week").
- Presets: Cut Gentle 0.25 · Steady 0.5 · Standard 1 · Aggressive 1.5; Bulk Lean 0.25 · Steady 0.5 · Fast 0.75 ·
  Aggressive 1; plus a custom number. Defaults when picking a phase: cut 1, bulk 0.5.
- Status: cut/bulk on track within ±0.25 lb/week of the goal, else "Too slow"/"Too fast" (direction-aware;
  gaining on a cut = too slow). Maintain: on track within ±0.5 lb/week, else "Gaining"/"Losing".
- Chart bars use the goal in effect at the end of each week. The Home badge judges the latest compared week
  (this or last week only) against the *current* goal, so a newly set goal shows a status right away.
- Workouts: bodyweight = that day's weigh-in, else the most recent earlier one, else the earliest; shown
  read-only in the workout. With no weigh-ins at all, old typed-in session bodyweights are used.

## Nutrition (`src/logic/nutrition.ts`)
- Matt's decisions: no daily logging (MyFitnessPal does that), no body fat tracking. He cares that the scale moves slowly and
  strength doesn't fade too fast.
- **Accuracy: calories are taken as entered; macros may be off by about ±10% on any day.** Nothing is calculated from the macros.
- Results need 21 days on a setup. Weight trend = best-fit line through the weigh-ins, first 7 days left out (water), at
  least 8 weigh-ins over 10+ days. Maintenance = calories − weekly change × 500, to the nearest 100.
- Main lifts: best est. 1RM of the last 2 sessions in the setup vs. the best of the 2 before it began (within 4 weeks; else the
  first session in it). Up / holding / down, holding = within 2%. Deloads ignored, sled never counted.
- "Change" = a new setup (keeps the old one in the history). "Fix a mistake" / the pencil = edit that setup in place.
- − / + under a macro: protein trades with carbs; carbs and fat trade with each other.

## Steps and the AI export (`src/logic/steps.ts`, `src/logic/ai-export.ts`, `src/steps-ui.tsx`)
- Web apps can't read Apple Health, and a Shortcut opening a link would land in Safari, whose data is separate from the
  home-screen app. So: an iPhone Shortcut copies 90 days of daily totals, and "Paste steps" reads the clipboard (a text box
  appears if the phone refuses). Pasting again updates days, never duplicates.
- Expected text: `2026-12-08 8234` per line; other iPhone date styles are read too. Left out: today, and the oldest day of a
  long paste (the window can start mid-day). A day appearing twice is refused ("Group by" isn't Day), never added up: iPhone and
  Apple Watch would double count.
- `src/logic/days.ts` lines everything up by local day; both exports are built from it, so they can't disagree.
- The AI file: reading notes (incl. macros ±10%, calories are a target not a food log), goals, weekly summary, then day by day.
  Weigh-ins that came from old workouts are marked "logged at a workout". Only ticked sets are listed.
- Spreadsheet: `weigh_in` is that day's weigh-in; `bodyweight` is the one used for pull-ups and dips (may be from an earlier day).
- `sledTime` (calc.ts) drops sled times under 10 seconds everywhere (mis-taps); the stored value is left alone.
- `setGoalStart` (data.ts): a goal's start can't go past today or before the previous goal.
- CSV and AI file dates are the local day (until 2026-12-09 the CSV used UTC, so evening workouts showed as the next day).

## Split model (`src/logic/splits.ts`)
- Active split drives Home "Next up", "Do a different session", the weekly target and the calendar week review
  / log-a-past-day list. Plan tab shows the active split (target + sessions); Plan → Splits lists all: new blank,
  copy (copies the sessions too, so edits don't leak), rename, edit, delete (not the active one; deletes its
  sessions; past workouts keep names), "Make active" (sets `activeSince` → rotation restarts at its first session).
- Suggestions: same-template history first, then any session of that lift – so a copied split starts from the
  lift's latest numbers.

## PRs
- PR = a set's progress score beats every earlier session of that lift (needs earlier history). In a live
  workout, ticking such a set fires the full-screen gold flash (tap or 2.6 s to dismiss) and the set / exercise
  get gold "PR" badges. Calendar rows and the exercise history list show gold PR badges too.

## How the numbers work (src/logic/calc.ts)
- Est. 1RM = Epley, only from sets of 1–10 reps. Pull-ups/dips use bodyweight + added weight
  (bodyweight from the weigh-ins – see "Weight goals and status").
- "Progress score" = same formula without the 10-rep cap; used for PRs and stall detection.
- Suggested weight: last non-deload session of that lift, **same template first** (so Upper A and
  Upper B OHP progress separately). All planned sets done at the top of the range → + weight jump,
  reps reset to bottom of range; otherwise same weight, +1 rep per set (capped at top).
- Stall: no new best for `stallWeeks` (default 3) weeks, deload sessions ignored. "Slowing" one week
  earlier. Needs stallWeeks+1 weeks of history ("Building history" before that); "Not trained
  recently" if not done within the window. `needsWork` (calc.ts) = slowing or stalled, sled never counted; `liftNote` (format.ts) = the Home wording.

## Code map
- `src/types.ts` data shapes · `src/seed.ts` starting exercises, templates & the Upper/Lower split ·
  `src/db.ts` database (Dexie, v2 upgrade)
- `src/logic/calc.ts` lift calculations, PR helpers, bodyweight lookup · `src/logic/weight.ts` weigh-ins, weekly
  averages, goals & status · `src/logic/splits.ts` split library actions · `src/logic/migrate.ts` v1 → v2
- `src/logic/data.ts` start session, rotation, backup/restore, weigh-in & goal saves, file save
- `src/logic/backup.ts` backup format (v4, reads v1–v3) + CSV export
- `src/screens/` Home, Workout (also used to view/edit past sessions), Calendar (month + week review),
  Progress (main list + lift detail), Bodyweight (detail), Nutrition (detail + editor), Plan (active split + session editor),
  Splits (library + split editor), Exercises (library), Settings
- `src/steps-ui.tsx` Export for AI card and Shortcut instructions
- `src/nutrition-ui.tsx` macro bar, grams, result rows, Progress card
- `src/weight-ui.tsx` weight card, weigh-ins sheet, day editor, goal picker · `src/charts.tsx` SVG bodyweight
  chart, mini bars, sparklines · `src/PRFlash.tsx` the gold PR flash · `src/ui.tsx` shared components ·
  `src/format.ts` labels/date formatting · `src/hooks.ts` `useNow`
- `src/index.css` colours: variables at the top (dark default, light via prefers-color-scheme); v2 styles at the end
- `src/rest.ts` rest timer (stores end time, so it survives closing the app; beeps only while open)
- `src/router.ts` hash routes like `#/progress/bench`, `#/progress/bodyweight`, `#/splits/<id>`
- `src/icons.tsx` `Icon` (stand-alone) and `TextIcon` (inside a line of text); both take the text colour.
  `src/icon-shapes.ts` holds the shapes and is generated – don't edit it.
- `design/icon-set/` the icon sheets (Higgsfield, GPT Image 2.6, medium, 2k, 1.75 credits each; black on white, 4 × 4
  grid, app icon as style reference), `trace.py` (sheet → shapes) and preview pictures. To change an icon: make a
  new sheet in the same layout, run `python3 design/icon-set/trace.py`.
- `design/icon-1024.png` chosen app icon (Higgsfield, option 2 of 4 in `design/icon-options/`)
- `.github/workflows/deploy.yml` tests + builds + publishes on every push to `main`. Two jobs (build, then
  deploy) since 2026-12-09: the deploy waits until GitHub lists the upload, because deploying too early failed twice
  that day ("No artifacts named …"). Uploads are named per attempt, so re-running a failed run is safe.

## Testing
- `npm test` – 79 logic tests (Vitest): calculations, weekly averages / status, bodyweight lookup, the v1→v2
  migration (pure, backup file and a real Dexie upgrade), split copy/switch/rotation restart, backup round trip.
- `npm run e2e` – 12 click-through tests in WebKit at iPhone 15 size, dark mode (Playwright): week from scratch
  (weigh-in, PR flash), 6 weeks of history, plan editing, backup/CSV/settings, weigh-in + goal + bodyweight
  page, Progress search/filters, Home → Needs work, steps + AI export, nutrition, split library, light mode, and a real-backup test. Screenshots land in
  `e2e/shots/` (git-ignored).
- Real-backup test: restores a COPY of Matt's backup from `GYM_BACKUP_COPY` (env var; defaults to a scratchpad
  path) and skips itself when the file is missing (CI). Its screenshots go next to the copy, never into the
  repo. Never put the real backup in the repo – it's public.
- `npm run lint` (oxlint) clean; `npm run build` succeeds.
- Not verifiable here: real iPhone home-screen install, share sheet → iCloud Drive, behaviour at the gym.

## Known limits / ideas for later
- Rest timer can't buzz a locked phone (web app limitation); it beeps if the app is open.
- No automatic Mac sync – Mac views data via Restore from backup.
- If Safari's website data is cleared, data is lost – the app nags for a backup every 7 days.
- GitHub Actions warns that checkout/setup-node/pages actions v4 run on deprecated Node 20; bump
  them to newer major versions at some point (works fine today).
