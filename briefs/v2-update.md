# Brief – Gym Tracker v2 (weight tracker, split library, Progress redesign, colour refresh)

Agreed with Matt on 2026-12-07. One build run, after he picks a Home mockup (design/mockups/).
Read NOTES.md first for how the app works. Keep all existing data working: old backups must still restore.

## 1. Morning weigh-in tracker
- New store `weighins` {date: 'YYYY-MM-DD' (key), weight lb}. One per day; re-entering replaces it.
- Home: "Morning weigh-in" card near the top. Empty today → number entry + Save (big, obvious).
  Logged → today's weight, this week's average, change vs last week, status badge, phase/goal label.
  Tap → sheet to edit today / see the last 14 days / edit or delete any day.
- Weekly average = mean of that Mon–Sun week's weigh-ins; a week "counts" with ≥4 weigh-ins (show
  partial weeks lighter / "3 of 4 needed"). Compare each counted week with the previous counted week.
- Phase + goal (Settings, and from the weight card): Cut / Maintain / Bulk with lb-per-week presets
  plus a custom number:
  - Cut: Gentle 0.25 · Steady 0.5 · Standard 1 · Aggressive 1.5 (lb lost per week)
  - Bulk: Lean 0.25 · Steady 0.5 · Fast 0.75 · Aggressive 1 (lb gained per week)
  - Maintain: weekly change within ±0.5 lb
  - Status: On track = within ±0.25 lb of goal; else "Too slow" / "Too fast" (direction-aware).
  - Keep phase history (start date per phase) so charts can shade cut/bulk periods.
- Workouts: drop the bodyweight input. Session bodyweight = that day's weigh-in, else the most recent
  earlier one (else earliest known). Show a small read-only line "Bodyweight 198.4 lb (this morning)".
  Pull-up/dip loads use it. Migration: old session bodyweights become weigh-ins for those dates
  (unless one exists). Keep `Session.bodyweight` readable so old backups still work.

## 2. Split library
- New `splits` {id, name, weeklyTarget, templateIds/order}; templates belong to a split. Settings gets
  `activeSplitId`. Migration: existing 4 templates → split "Upper/Lower" (weeklyTarget 4), active.
- Plan tab: shows the active split expanded (as now) with its name + weekly target. Rows below:
  Exercise library, then **Splits** (list, add blank / copy existing, rename, edit, delete non-active,
  "Make active"). Switching restarts the rotation at the new split's first session.
- Rotation, Home "Next up", "Do a different session", week target, calendar week review all follow
  the active split. Past sessions keep their names. Suggestions: same-template history first, then
  any session of that lift (already the fallback).
- Remove `weeklyTarget` from Settings UI (it lives on the split now).

## 3. Progress page (main list)
- Top: Bodyweight card – bar chart of weekly averages (teal), bars coloured by on-track status,
  current partial week lighter, phase periods shaded; daily weigh-ins as faint dots. Tap → detail.
- Search box + filter chips (All / Upper / Lower / current split). Current split's lifts first.
- Lift cards: sparkline, est. 1RM, 4-week change, status colour (progressing/slowing/stalled).
- "Recent PRs" strip (last 14 days).
- Exercise detail pages stay as they are (Matt likes them), restyled to the new colours.

## 4. Colour refresh (dark stays default; light mode must still work)
Orange stays the main action colour. Add: teal = bodyweight, blue = upper, purple = lower,
gold = PRs, green/amber/red = progressing/slowing/stalled.
**Matt picked option B "Bold blocks"** in design/mockups/home-options.html – copy its colours,
gradients and card styles: orange→pink gradient "Next up" card with white button, teal gradient
bodyweight card, solid gold/blue/purple gradient stat tiles, value pills on lift rows. Carry the same
language to every screen (Progress, Plan, Calendar, Workout, Settings) without making it noisy –
gradients for hero/feature cards only, plain dark cards elsewhere.
Design touches (starting points): glowing orange edge on "Next up"; bigger bold numbers; coloured
stat tiles; tinted card headers per kind; session chips coloured upper/lower on the calendar;
gold PR badges in the workout and history. **Big moment:** full-screen gold PR flash when a set
beats the lift's best.

## Done means
- `npm test` + `npm run e2e` pass, with new tests: weekly averages, on-track status, bodyweight
  lookup for workouts, migration, split switching/rotation.
- Restore a temporary COPY of ~/Desktop/Gym Backup.json into the dev build and check it migrates
  correctly (never write to the original; never put it in the repo – the GitHub repo is public).
- NOTES.md updated; commit; push (deploys to GitHub Pages).
