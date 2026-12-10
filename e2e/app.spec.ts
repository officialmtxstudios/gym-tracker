import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { historyBackup } from './fixture'

const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/shots/${name}.png`, fullPage: true })
const card = (page: Page, name: string) => page.locator('section.entry').filter({ has: page.getByRole('heading', { name, exact: true }) })

test.beforeEach(async ({ page }) => {
  page.on('dialog', (d) => void d.accept())
})

async function importHistory(page: Page) {
  await page.goto('/#/settings')
  await page.locator('input[type=file]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(historyBackup())),
  })
  await expect(page.getByText('Restored 24 workouts')).toBeVisible()
}

test('first workouts from scratch: Upper A then Lower A', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Upper A' })).toBeVisible()
  // Morning weigh-in on Home; the workout reads it (no bodyweight box in the workout any more).
  await page.getByLabel("Today's weight").fill('181')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Morning weigh-in details' })).toContainText('181lb')
  await page.getByRole('button', { name: 'Start Upper A' }).click()
  await expect(page.getByLabel('Bodyweight')).toHaveText('Bodyweight 181 lb (this morning)')

  const weights: Record<string, string> = {
    'Weighted pull-up': '25',
    'Flat bench press': '205',
    'Barbell row': '165',
    'Overhead press': '115',
    'Weighted dip': '45',
  }
  for (const [name, w] of Object.entries(weights)) {
    const c = card(page, name)
    await c.getByLabel('Set 1 weight', { exact: true }).fill(w)
    const ticks = c.getByRole('button', { name: /^Set \d+ done$/ })
    for (let i = 0; i < (await ticks.count()); i++) await ticks.nth(i).click()
  }
  // Weight typed in set 1 carried to the other sets
  await expect(card(page, 'Flat bench press').getByLabel('Set 4 weight', { exact: true })).toHaveValue('205')
  // Rest timer started
  await expect(page.getByRole('timer')).toContainText('Rest')
  // Effort rating cycles · → 0 → 1
  const rir = card(page, 'Flat bench press').getByLabel('Set 1 RIR')
  await rir.click()
  await rir.click()
  await expect(rir).toHaveText('1')
  await shot(page, '01-workout-upper-a')

  await page.getByRole('button', { name: 'Finish workout' }).click()
  await expect(page.getByRole('dialog', { name: 'Workout saved' })).toContainText('16 working sets')
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()

  await expect(page.getByText('1 / 4 sessions')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start Lower A' })).toBeVisible()
  await page.getByRole('button', { name: 'Start Lower A' }).click()

  // Sled first, with stopwatch
  const sledCard = card(page, 'Sled push/pull')
  await sledCard.getByLabel('Sled weight', { exact: true }).fill('90')
  await sledCard.getByRole('button', { name: 'Start' }).click()
  await page.waitForTimeout(1300)
  await sledCard.getByRole('button', { name: 'Stop' }).click()
  await expect(sledCard.getByLabel('Total time')).toHaveValue('') // a second or two is a mis-tap, not a time
  await expect(sledCard.getByRole('switch', { name: 'Done' })).toBeChecked()
  await sledCard.getByLabel('Total time').fill('5:00')
  await sledCard.getByLabel('Total time').blur()
  await expect(sledCard.getByLabel('Total time')).toHaveValue('5:00')

  // Swap standing → seated calf raise from the exercise menu
  await card(page, 'Standing calf raise').getByRole('button', { name: /Standing calf raise/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Seated calf raise' }).click()
  await expect(card(page, 'Seated calf raise')).toBeVisible()

  const squat = card(page, 'Back squat')
  await squat.getByLabel('Set 1 weight', { exact: true }).fill('275')
  for (let i = 1; i <= 4; i++) await squat.getByLabel(`Set ${i} done`).click()
  await shot(page, '02-workout-lower-a')
  await page.getByRole('button', { name: 'Finish workout' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()

  await expect(page.getByText('2 / 4 sessions')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start Upper B' })).toBeVisible()
  await expect(page.locator('.row-btn.lift', { hasText: 'Back squat' })).toContainText('Building history')
  await shot(page, '03-home-after-two')

  // Upper B: swap incline DB → incline barbell
  await page.getByRole('button', { name: 'Start Upper B' }).click()
  await card(page, 'Incline DB press').getByRole('button', { name: /Incline DB press/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Incline barbell press' }).click()
  const incline = card(page, 'Incline barbell press')
  await incline.getByLabel('Set 1 weight', { exact: true }).fill('155')
  await incline.getByLabel('Set 1 done').click()
  await card(page, 'Overhead press').getByLabel('Set 1 weight', { exact: true }).fill('125')
  await card(page, 'Overhead press').getByLabel('Set 1 done').click()
  // 125 × 6 beats Monday's 115 × 6 → gold PR flash
  const flash = page.getByRole('alert', { name: 'New personal record' })
  await expect(flash).toContainText('Overhead press')
  await expect(flash).toContainText('125 × 6')
  await flash.click()
  await expect(flash).toHaveCount(0)
  await expect(card(page, 'Overhead press').locator('.pr-badge')).toBeVisible()
  await page.getByRole('button', { name: 'Finish workout' }).click()
  await expect(page.getByRole('dialog', { name: 'Workout saved' })).toContainText('Overhead press')
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()

  // Lower B: sumo instead of conventional; optional hip thrust starts skipped
  await page.getByRole('button', { name: 'Start Lower B' }).click()
  await expect(page.locator('section.skipped', { hasText: 'Barbell hip thrust' })).toBeVisible()
  await page.locator('section.skipped', { hasText: 'Barbell hip thrust' }).getByRole('button', { name: 'Add to today' }).click()
  await card(page, 'Barbell hip thrust').getByLabel('Set 1 weight', { exact: true }).fill('225')
  await card(page, 'Barbell hip thrust').getByLabel('Set 1 done').click()
  await card(page, 'Deadlift').getByRole('button', { name: /Deadlift/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sumo deadlift' }).click()
  await card(page, 'Sumo deadlift').getByLabel('Set 1 weight', { exact: true }).fill('365')
  await card(page, 'Sumo deadlift').getByLabel('Set 1 done').click()
  await page.getByRole('button', { name: 'Finish workout' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()

  // Full rotation done → back to Upper A, 4 of 4 this week
  await expect(page.getByText('4 / 4 sessions')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start Upper A' })).toBeVisible()
  await page.getByRole('link', { name: /This week/ }).click()
  await expect(page.locator('.cal-day.today .tag')).toHaveCount(4)

  // Edit a past session from the calendar
  await page.getByRole('button', { name: /Lower B/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Lower B' })).toBeVisible()
  await card(page, 'Sumo deadlift').getByLabel('Set 2 done').click()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Calendar' })).toBeVisible()
})

test('with 6 weeks of history: stall flag, suggestions, charts, calendar', async ({ page }) => {
  await importHistory(page)
  await page.goto('/')
  const mainLifts = page.getByRole('region', { name: 'Main lifts' })
  const stalled = mainLifts.getByRole('button', { name: /Flat bench press/ })
  await expect(stalled).toContainText('Stalled · 3 wks')
  await expect(mainLifts.getByRole('button', { name: /Back squat/ })).toContainText(/Up \d+ lb/)
  await expect(mainLifts).not.toContainText('Barbell row') // smaller lifts and the sled stay off Home
  await expect(mainLifts).not.toContainText('Sled')
  await expect(page.getByRole('button', { name: 'Start Upper A' })).toBeVisible()
  await shot(page, '04-home-history')

  await stalled.click()
  await expect(page.getByText('Stalled – no new best in 3 weeks')).toBeVisible()
  await expect(page.locator('.chart canvas')).toBeVisible()
  await shot(page, '05-progress-bench')
  await page.getByRole('button', { name: 'Volume' }).click()
  await expect(page.locator('.chart canvas')).toBeVisible()

  await page.goto('/#/progress/sled')
  await page.getByRole('button', { name: 'Time', exact: true }).click()
  await expect(page.locator('.chart canvas')).toBeVisible()
  await shot(page, '06-progress-sled')

  // Suggestions: bench missed the top last time → same weight, one more rep
  await page.goto('/')
  await page.getByRole('button', { name: 'Start Upper A' }).click()
  const bench = card(page, 'Flat bench press')
  await expect(bench.getByLabel('Set 1 weight', { exact: true })).toHaveValue('200')
  await expect(bench.getByLabel('Set 1 reps', { exact: true })).toHaveValue('6')
  await expect(bench).toContainText('Same weight — aim for one more rep')
  await expect(bench).toContainText('200 × 5, 5, 5, 5')
  // Pull-ups hit 8,8,8 → +5 lb added
  await expect(card(page, 'Weighted pull-up').getByLabel('Set 1 weight', { exact: true })).toHaveValue('50')
  // No weigh-in today → last week's (migrated from the old workout bodyweights)
  await expect(page.getByLabel('Bodyweight')).toContainText(/Bodyweight 18\d lb \(from /)
  // Beat the bench best (200 × 6) → full-screen gold PR flash
  await bench.getByLabel('Set 1 weight', { exact: true }).fill('205')
  await bench.getByLabel('Set 1 done').click()
  const flash = page.getByRole('alert', { name: 'New personal record' })
  await expect(flash).toContainText('Flat bench press')
  await expect(flash).toContainText('205 × 6')
  await expect(flash).toContainText('Previous best 200 × 6')
  await page.waitForTimeout(600) // let the entrance animation finish
  await page.screenshot({ path: 'e2e/shots/17-pr-flash.png' }) // viewport only: it's a fixed overlay
  await flash.click()
  await shot(page, '18-workout-with-history')
  await page.getByRole('button', { name: 'Discard workout' }).click()

  // Squat hit 6s on every set → +10 lb
  await page.getByRole('button', { name: 'Do a different session' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Lower A' }).click()
  await expect(card(page, 'Back squat').getByLabel('Set 1 weight', { exact: true })).toHaveValue('285')
  await expect(card(page, 'Back squat')).toContainText('+10 lb')
  await page.getByRole('button', { name: 'Discard workout' }).click()
  await expect(page.getByRole('button', { name: 'Start Upper A' })).toBeVisible()

  await page.goto('/#/calendar')
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.locator('.tag.upper').first()).toBeVisible()
  await shot(page, '07-calendar')
})

test('everything in the plan can be edited in the app', async ({ page }) => {
  await page.goto('/#/plan')
  await page.getByRole('button', { name: /^Upper B/ }).click()
  await page.getByLabel('Name').fill('Upper B (press)')
  await page.getByRole('button', { name: '+ Add exercise' }).click()
  await page.getByPlaceholder('Search or type a new name').fill('hip')
  await page.getByRole('dialog').getByRole('button', { name: /Barbell hip thrust/ }).click()
  await expect(page.getByRole('heading', { name: '6. Barbell hip thrust' })).toBeVisible()
  // Add a swap to the first exercise and make it the default
  await page.locator('section.slot').first().getByRole('button', { name: '+ Add swap' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Weighted dip/ }).click()
  await page.locator('section.slot').first().getByRole('button', { name: 'Weighted dip', exact: true }).click()
  await expect(page.getByRole('heading', { name: '1. Weighted dip' })).toBeVisible()
  // Reorder, change sets and reps
  await page.locator('section.slot').first().getByLabel('Move down').click()
  await expect(page.getByRole('heading', { name: '2. Weighted dip' })).toBeVisible()
  await page.locator('section.slot').first().getByLabel('Sets plus').click()
  await expect(page.locator('section.slot').first().getByLabel('Sets', { exact: true })).toHaveValue('5')
  await shot(page, '08-edit-session')
  await page.getByRole('button', { name: '‹ Plan' }).click()
  await expect(page.getByRole('button', { name: /^Upper B \(press\)/ })).toBeVisible()

  // New session in the rotation
  await page.getByRole('button', { name: '+ New session' }).click()
  await page.getByLabel('Name').fill('Upper C')
  await page.getByText('Part of the rotation').click()
  await page.getByRole('button', { name: '‹ Plan' }).click()
  await expect(page.getByRole('button', { name: /^Upper C/ })).toContainText('#5 in rotation')
  await shot(page, '09-plan')

  // New exercise in the library
  await page.getByRole('button', { name: /Exercise library/ }).click()
  await page.getByRole('button', { name: '+ New exercise' }).click()
  await page.getByLabel('Name').fill('Farmer carry')
  await page.getByLabel('Weight jump plus').click()
  await page.getByRole('button', { name: '‹ Exercises' }).click()
  await expect(page.getByRole('button', { name: /Farmer carry/ })).toContainText('+7.5 lb')

  // Library search, and creating what it can't find
  await page.getByLabel('Search exercises').fill('squat')
  await expect(page.locator('.list .row-btn:not(.accent)')).toHaveCount(2)
  await page.getByLabel('Search exercises').fill('Zercher carry')
  await shot(page, '23-library-search')
  await page.getByRole('button', { name: /Create “Zercher carry”/ }).click()
  await expect(page.getByLabel('Name')).toHaveValue('Zercher carry')
  await page.getByRole('button', { name: '‹ Exercises' }).click()
  await expect(page.getByRole('button', { name: /Zercher carry/ })).toBeVisible()
  await shot(page, '24-library')

  // Quick-create an exercise mid-workout
  await page.goto('/')
  await page.getByRole('button', { name: 'Do a different session' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Empty workout/ }).click()
  await page.getByRole('button', { name: '+ Add exercise' }).click()
  await page.getByPlaceholder('Search or type a new name').fill('Landmine press')
  await page.getByRole('button', { name: /Create “Landmine press”/ }).click()
  await expect(card(page, 'Landmine press')).toBeVisible()
})

test('backup, spreadsheet export and settings', async ({ page }) => {
  // The automated browser can't use the iPhone share sheet, so test the download path.
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined }))
  await importHistory(page)
  const [csv] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export spreadsheet (CSV)' }).click(),
  ])
  expect(csv.suggestedFilename()).toMatch(/^gym-tracker-sets-.*\.csv$/)
  const text = await (await csv.createReadStream()).toArray().then((c) => Buffer.concat(c).toString())
  expect(text.split('\n')[0]).toContain('date,session,deload,weigh_in,calories,protein_g,carbs_g,fat_g,steps,bodyweight,exercise')
  expect(text).toContain('Flat bench press')

  const [backup] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Back up (full file)' }).click(),
  ])
  expect(backup.suggestedFilename()).toMatch(/\.json$/)
  await expect(page.getByText('Last backup: today')).toBeVisible()

  await page.getByLabel('Main lift rest plus').click()
  await expect(page.getByLabel('Main lift rest', { exact: true })).toHaveValue('195')
  await shot(page, '10-settings')
})

test('morning weigh-in, weight goal and bodyweight chart', async ({ page }) => {
  await importHistory(page) // 6 weeks of old workouts → 24 weigh-ins
  await page.goto('/')
  await page.getByLabel("Today's weight").fill('180.4')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const weightCard = page.getByRole('button', { name: 'Morning weigh-in details' })
  await expect(weightCard).toContainText('180.4lb')
  await expect(weightCard).toContainText('1 of 4 weigh-ins')

  // Sheet: set a goal, fix yesterday, delete a day
  await weightCard.getByRole('button', { name: 'Set a weight goal ›' }).click()
  const sheet = page.getByRole('dialog', { name: 'Weigh-ins' })
  await sheet.getByRole('button', { name: 'Cut', exact: true }).click()
  await sheet.getByRole('button', { name: 'Steady 0.5' }).click()
  await expect(sheet.getByRole('button', { name: 'Steady 0.5' })).toHaveAttribute('aria-pressed', 'true')
  await sheet.getByRole('button', { name: 'Yesterday weigh-in' }).click()
  await sheet.getByLabel('Yesterday weight').fill('181')
  await sheet.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(sheet.getByRole('button', { name: 'Yesterday weigh-in' })).toContainText('181 lb')
  await sheet.getByRole('button', { name: 'Yesterday weigh-in' }).click()
  await sheet.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(sheet.getByRole('button', { name: 'Yesterday weigh-in' })).toContainText('—')
  await shot(page, '12-weighin-sheet')
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect(weightCard).toContainText('Cut')
  await expect(weightCard).toContainText(/goal −0\.5 lb\/wk/)
  await shot(page, '11-home-weighin')

  // Re-entering today's weight replaces it (one per day)
  await weightCard.click()
  await sheet.getByRole('button', { name: 'Today weigh-in' }).click()
  await sheet.getByLabel('Today weight').fill('180.2')
  await sheet.getByRole('button', { name: 'Save', exact: true }).click()
  await sheet.getByRole('button', { name: 'Chart & all weigh-ins ›' }).click()
  await expect(page.getByRole('heading', { name: 'Bodyweight' })).toBeVisible()
  await expect(page.locator('.bw-chart .bar').first()).toBeVisible()
  await expect(page.getByText('180.2', { exact: false }).first()).toBeVisible()
  await expect(page.locator('.week-row').first()).toContainText('1 of 4 needed')
  await shot(page, '13-bodyweight-detail')

  // Tap a past week on the chart → its days open underneath; fix one, and the list below follows
  await page.locator('.bw-chart .hit').nth(-2).click()
  const weekPanel = page.getByRole('region', { name: 'Weigh-ins for the selected week' })
  await expect(weekPanel.locator('li')).toHaveCount(7)
  await weekPanel.locator('.day-row', { hasText: ' lb' }).first().click()
  await weekPanel.locator('.day-edit input').fill('177.7')
  await weekPanel.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(weekPanel).toContainText('177.7 lb')
  await expect(page.locator('.day-row', { hasText: '177.7 lb' })).toHaveCount(2)
  await shot(page, '21-bodyweight-week-edit')
  await weekPanel.getByRole('button', { name: 'Close' }).click()
  await expect(weekPanel).toBeHidden()

  // The workout uses this morning's weigh-in for pull-ups and dips
  await page.goto('/')
  await page.getByRole('button', { name: 'Start Upper A' }).click()
  await expect(page.getByLabel('Bodyweight')).toHaveText('Bodyweight 180.2 lb (this morning)')
  await page.getByRole('button', { name: 'Discard workout' }).click()
  await expect(page.getByRole('button', { name: 'Start Upper A' })).toBeVisible() // back on Home

  // Goal also lives in Settings
  await page.goto('/#/settings')
  await expect(page.getByRole('button', { name: 'Steady 0.5' })).toHaveAttribute('aria-pressed', 'true')
  // Say when the cut really began
  await page.getByLabel('Goal started').fill(daysAgo(30))
  await page.getByLabel('Goal started').blur()
  await expect(page.getByLabel('Goal started')).toHaveValue(daysAgo(30))
  await page.reload()
  await expect(page.getByLabel('Goal started')).toHaveValue(daysAgo(30))
  await page.getByRole('region', { name: 'Weight goal' }).screenshot({ path: 'e2e/shots/31-goal-start.png' })
  await page.getByRole('button', { name: 'Maintain', exact: true }).click()
  await expect(page.getByLabel('Goal started')).toHaveValue(daysAgo(0)) // a new goal starts today
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Morning weigh-in details' })).toContainText('Maintain')
})

test('progress page: bodyweight chart, recent PRs, search and filters', async ({ page }) => {
  await importHistory(page)
  await page.goto('/#/progress')
  await expect(page.locator('.bw-card .bw-chart')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Recent PRs' })).toBeVisible()
  await expect(page.locator('.lift-card', { hasText: 'Flat bench press' })).toContainText('Stalled')
  await expect(page.locator('.lift-card', { hasText: 'Back squat' })).toContainText('Progressing')
  await shot(page, '14-progress-main')

  await page.getByLabel('Search lifts').fill('squat')
  await expect(page.locator('.lift-card')).toHaveCount(2) // back squat, front squat
  await page.getByLabel('Search lifts').fill('')
  await page.getByRole('button', { name: 'Upper', exact: true }).click()
  await expect(page.locator('.lift-card', { hasText: 'Overhead press' })).toBeVisible()
  await expect(page.locator('.lift-card', { hasText: 'Back squat' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Lower', exact: true }).click()
  await expect(page.locator('.lift-card', { hasText: 'Back squat' })).toBeVisible()
  await expect(page.locator('.lift-card', { hasText: 'Overhead press' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Upper/Lower', exact: true }).click()
  await page.locator('.lift-card', { hasText: 'Back squat' }).click()
  await expect(page.getByRole('heading', { name: 'Back squat' })).toBeVisible()
  await page.getByRole('button', { name: '‹ Progress' }).click()
  await page.locator('.bw-card').click()
  await expect(page.getByRole('heading', { name: 'Bodyweight' })).toBeVisible()
})

test('Home "other lifts" line opens Progress on the lifts that need work', async ({ page }) => {
  await importHistory(page)
  await page.goto('/')
  await page.getByRole('button', { name: '1 other lift slowing or stalled' }).click()
  const filter = page.getByRole('button', { name: 'Needs work', exact: true })
  await expect(filter).toHaveAttribute('aria-pressed', 'true')
  await expect(filter).toBeInViewport()
  await expect(page.locator('.lift-card')).toHaveCount(2) // bench, RDL
  await expect(page.locator('.lift-card', { hasText: 'RDL' })).toBeInViewport()
  await shot(page, '22-progress-needs-work')

  // A lift opened from here comes back here; the Progress tab shows everything again.
  await page.locator('.lift-card', { hasText: 'RDL' }).click()
  await expect(page.getByRole('heading', { name: 'RDL' })).toBeVisible()
  await page.getByRole('button', { name: '‹ Progress' }).click()
  await expect(page.locator('.lift-card')).toHaveCount(2)
  await page.locator('.tabbar').getByRole('button', { name: 'Progress' }).click()
  await expect(page.locator('.lift-card', { hasText: 'Back squat' })).toBeVisible()
})

const daysAgo = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

test('paste steps from the Shortcut and export everything for AI', async ({ page }) => {
  // The test browser has no share sheet or real clipboard; stand in for what the Shortcut copies.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined })
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        readText: () => {
          const t = (window as { clip?: string }).clip
          return t === undefined ? Promise.reject(new Error('no')) : Promise.resolve(t)
        },
      },
    })
  })
  await importHistory(page)
  const ai = page.getByRole('region', { name: 'Export for AI' })
  const copy = (t: string) => page.evaluate((x) => void ((window as { clip?: string }).clip = x), t)

  await copy('some other text')
  await ai.getByRole('button', { name: 'Paste steps' }).click()
  await expect(ai).toContainText('Nothing saved: no steps found')
  await copy(Array.from({ length: 30 }, (_, i) => `${daysAgo(29 - i)}T00:00:00-07:00 ${9000 + i}`).join('\n'))
  await ai.getByRole('button', { name: 'Paste steps' }).click()
  await expect(ai).toContainText('Saved 28 days of steps') // not today, not the possibly cut-off first day
  await ai.getByRole('button', { name: 'Paste steps' }).click()
  await expect(ai).toContainText('(28 days)') // pasting again doesn't add duplicates
  await shot(page, '29-ai-export')

  const [file] = await Promise.all([page.waitForEvent('download'), ai.getByRole('button', { name: 'Export for AI' }).click()])
  expect(file.suggestedFilename()).toMatch(/^gym-tracker-for-ai-.*\.txt$/)
  const text = await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c).toString())
  expect(text).toMatch(new RegExp(`^${daysAgo(1)} .*9028 steps`, 'm'))
  writeFileSync('e2e/shots/ai-export.txt', text) // to read through by eye
  expect(text).toContain('Flat bench press')

  await ai.getByRole('button', { name: /How to set up/ }).click()
  await expect(page.getByRole('dialog', { name: 'Steps Shortcut' })).toContainText('two blue bubbles')
  await page.screenshot({ path: 'e2e/shots/30-shortcut-help.png' })
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()

  // When the phone won't share the clipboard, there's a box to paste into.
  await page.evaluate(() => void delete (window as { clip?: string }).clip)
  await ai.getByRole('button', { name: 'Paste steps' }).click()
  await ai.getByLabel('Steps text').fill(`${daysAgo(1)} 12345`)
  await ai.getByRole('button', { name: 'Save steps' }).click()
  await expect(ai).toContainText('Saved 1 day of steps')
})

test('nutrition: set calories and macros with the bar, see results, change and fix setups', async ({ page }) => {
  await importHistory(page)
  await page.goto('/#/progress')
  await page.getByRole('button', { name: 'Nutrition', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled()
  await page.getByLabel('Calories a day').fill('2,400')
  const protein = page.getByRole('group', { name: 'Protein' })
  const carbs = page.getByRole('group', { name: 'Carbs' })
  const fat = page.getByRole('group', { name: 'Fat' })
  await expect(protein).toContainText('180 g')

  // Drag the first knob from 30% to 40%: carbs give way, fat stays.
  const bar = (await page.locator('.macro-bar').boundingBox())!
  const y = bar.y + bar.height / 2
  await page.mouse.move(bar.x + bar.width * 0.3, y)
  await page.mouse.down()
  await page.mouse.move(bar.x + bar.width * 0.35, y)
  await page.mouse.move(bar.x + bar.width * 0.4, y)
  await page.mouse.up()
  await expect(protein).toContainText('40%')
  await expect(carbs).toContainText('30%')
  await expect(fat).toContainText('30%')
  await page.getByRole('button', { name: 'Fat minus' }).click()
  await expect(fat).toContainText('29%')
  await expect(carbs).toContainText('31%')
  await shot(page, '25-nutrition-editor')
  await page.getByLabel('Eating this since').fill(daysAgo(35))
  await page.getByRole('button', { name: 'Save' }).click()

  const now = page.getByRole('region', { name: 'Current setup' })
  await expect(now).toContainText('2,400')
  await expect(now).toContainText('Maintenance calories')
  await expect(now.locator('.sub', { hasText: 'Back squat' })).toContainText(/\+\d+ lb/)
  await shot(page, '26-nutrition')

  // A new setup from today: the old one moves to the history and keeps its results.
  await page.getByRole('button', { name: 'Change', exact: true }).click()
  await page.getByLabel('Calories a day').fill('2800')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(now).toContainText('2,800')
  await expect(now).toContainText('Results in 20 days')
  const earlier = page.getByRole('region', { name: 'Earlier setups' })
  await expect(earlier).toContainText('2,400 cal')
  await expect(earlier).toContainText('35 days')
  await shot(page, '27-nutrition-history')

  // Fix the old one, then check it all survives a reload.
  await earlier.getByRole('button', { name: /Edit setup/ }).click()
  await page.getByLabel('Calories a day').fill('2450')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.reload()
  await expect(earlier).toContainText('2,450 cal')
  await page.getByRole('button', { name: '‹ Progress' }).click()
  await expect(page.getByRole('button', { name: 'Nutrition', exact: true })).toContainText('2,800 cal')
  await shot(page, '28-progress-nutrition')

  // Deleting the current one brings the earlier one back.
  await page.getByRole('button', { name: 'Nutrition', exact: true }).click()
  await page.getByRole('button', { name: 'Fix a mistake' }).click()
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(now).toContainText('2,450')
  await expect(earlier).toHaveCount(0)
})

test('split library: copy, rename, switch, new blank split, delete', async ({ page }) => {
  await importHistory(page)
  await page.goto('/#/plan')
  await expect(page.getByRole('heading', { name: 'Upper/Lower' })).toBeVisible()
  await page.getByRole('button', { name: /^Splits ›/ }).click()
  await page.getByRole('button', { name: 'Copy a split…' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Upper/Lower' }).click()
  await expect(page.getByLabel('Split name')).toHaveValue('Upper/Lower (copy)')
  await page.getByLabel('Split name').fill('Lower first')
  await page.getByLabel('Weekly target plus').click()
  await expect(page.getByLabel('Weekly target', { exact: true })).toHaveValue('5')
  await page.getByRole('button', { name: 'Move Lower A up' }).click()
  await expect(page.locator('.kind-row').first()).toContainText('Lower A')
  await shot(page, '16-split-edit')

  // Switch: rotation restarts at the new split's first session
  await page.getByRole('button', { name: 'Make active' }).click()
  await expect(page.getByRole('heading', { name: 'Lower first' })).toBeVisible()
  await expect(page.getByText('Active split')).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Start Lower A' })).toBeVisible()
  await expect(page.getByText('0 / 5 sessions')).toBeVisible()
  await page.getByRole('button', { name: 'Do a different session' }).click()
  await expect(page.getByRole('dialog').getByRole('button')).toHaveCount(6) // 4 sessions + empty + Close
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()

  // New blank split with one session, then delete it
  await page.goto('/#/splits')
  await page.getByRole('button', { name: '+ New blank split' }).click()
  await page.getByLabel('Split name').fill('Full body')
  await page.getByRole('button', { name: '+ New session' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Full body A') // not the split's own name box
  await page.getByRole('button', { name: '‹ Split' }).click()
  await expect(page.getByRole('button', { name: /^Full body A/ })).toBeVisible()
  await page.getByRole('button', { name: '‹ Splits' }).click()
  await expect(page.locator('.split-row')).toHaveCount(3)
  await shot(page, '15-splits')
  await page.getByRole('button', { name: /^Full body/ }).click()
  await page.getByRole('button', { name: 'Delete this split' }).click()
  await expect(page.locator('.split-row')).toHaveCount(2)

  // Switch back to the original
  await page.getByRole('button', { name: /^Upper\/Lower/ }).click()
  await page.getByRole('button', { name: 'Make active' }).click()
  await expect(page.getByRole('heading', { name: 'Upper/Lower' })).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Start Upper A' })).toBeVisible()
  await expect(page.getByText('0 / 4 sessions')).toBeVisible()
})

test('light mode still renders the coloured cards', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await importHistory(page)
  await page.goto('/')
  await expect(page.locator('.card.hero')).toBeVisible()
  await shot(page, '19-home-light')
  await page.goto('/#/progress')
  await expect(page.locator('.bw-card .bw-chart')).toBeVisible()
  await shot(page, '20-progress-light')
})

// Restores a COPY of the owner's real backup (never the original, never in the repo). Skips when absent (CI).
const REAL_BACKUP = process.env.GYM_BACKUP_COPY ?? ''
test('real backup copy restores and migrates', async ({ page }) => {
  test.skip(!existsSync(REAL_BACKUP), 'No copy of the real backup on this machine')
  const text = readFileSync(REAL_BACKUP, 'utf8')
  const raw = JSON.parse(text) as { version: number; sessions: { date: string; bodyweight: number | null; templateId: string | null; finishedAt: string | null }[]; templates: { id: string; name: string; order: number; inRotation: boolean }[] }
  await page.goto('/#/settings')
  await page.locator('input[type=file]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) })
  await expect(page.getByText(`Restored ${raw.sessions.length} workouts`)).toBeVisible()

  // A string, so the test runner leaves the in-page dynamic import alone.
  const counts = (await page.evaluate(`import('/src/db.ts').then(async ({ db }) => {
    const [weighins, splits, sessions] = await Promise.all([db.weighins.count(), db.splits.toArray(), db.sessions.count()])
    return { weighins, sessions, splits: splits.map((s) => [s.name, s.weeklyTarget, s.templateIds.length]) }
  })`)) as { weighins: number; sessions: number; splits: [string, number, number][] }
  // Expected from the file itself: one weigh-in per local day that had a workout bodyweight.
  const days = new Set(
    raw.sessions.filter((s) => s.bodyweight).map((s) => {
      const d = new Date(s.date)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }),
  )
  if (raw.version === 1) expect(counts.weighins).toBe(days.size)
  expect(counts.sessions).toBe(raw.sessions.length)
  expect(counts.splits).toEqual([['Upper/Lower', 4, raw.templates.length]])
  console.log(`real backup: ${counts.sessions} sessions, ${counts.weighins} weigh-ins, splits ${JSON.stringify(counts.splits)}`)

  // Next up = the template after the last finished one, in the old rotation order.
  const rotation = [...raw.templates].filter((t) => t.inRotation).sort((a, b) => a.order - b.order)
  const last = [...raw.sessions].filter((s) => s.finishedAt && s.templateId).sort((a, b) => b.date.localeCompare(a.date))[0]
  const next = rotation[(rotation.findIndex((t) => t.id === last.templateId) + 1) % rotation.length]
  await page.goto('/')
  await expect(page.getByRole('button', { name: `Start ${next.name}` })).toBeVisible()
  const out = (n: string) => `${dirname(REAL_BACKUP)}/real-${n}.png` // outside the repo
  await page.screenshot({ path: out('home'), fullPage: true })

  await page.goto('/#/progress')
  await expect(page.locator('.bw-card .bw-chart .bar').first()).toBeVisible()
  expect(await page.locator('.lift-card').count()).toBeGreaterThan(5)
  await expect(page.locator('.lift-card svg.spark polyline').first()).toBeVisible()
  await page.screenshot({ path: out('progress'), fullPage: true })
  await page.goto('/#/progress/bodyweight')
  await page.screenshot({ path: out('bodyweight'), fullPage: true })
  await page.goto('/#/progress/bench')
  await expect(page.locator('.chart canvas')).toBeVisible()
  await page.screenshot({ path: out('bench'), fullPage: true })
})
