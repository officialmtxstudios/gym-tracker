import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { db } from '../db'
import type { NutritionEntry, WeighIn } from '../types'
import type { LiftPoint } from './calc'
import { saveNutrition } from './data'
import { liftChange, macroGrams, moveKnob, nudge, parseCalories, setupResults, setups, weightTrend } from './nutrition'
import { addDays, parseDay } from './weight'

const entry = (startDate: string, calories = 2300): NutritionEntry => ({ id: startDate, startDate, calories, protein: 30, carbs: 40, fat: 30 })
const daily = (from: string, days: number, weight: (i: number) => number): WeighIn[] =>
  Array.from({ length: days }, (_, i) => ({ date: addDays(from, i), weight: weight(i) }))
const points = (...xs: [string, number, boolean?][]) =>
  xs.map(([day, e1rm, deload = false]) => ({ date: parseDay(day), e1rm, deload }) as LiftPoint)

describe('macro bar', () => {
  const s = { protein: 30, carbs: 40, fat: 30 }
  it('always adds up to 100 and never squeezes a macro below 5%', () => {
    expect(moveKnob(s, 0, 41.6)).toEqual({ protein: 42, carbs: 28, fat: 30 })
    expect(moveKnob(s, 1, 80)).toEqual({ protein: 30, carbs: 50, fat: 20 })
    expect(moveKnob(s, 0, 99)).toEqual({ protein: 65, carbs: 5, fat: 30 })
    expect(moveKnob(s, 1, -20)).toEqual({ protein: 30, carbs: 5, fat: 65 })
    expect(moveKnob(s, 0, -5)).toEqual({ protein: 5, carbs: 65, fat: 30 })
  })
  it('− / + leaves protein alone when changing carbs or fat', () => {
    expect(nudge(s, 'protein', 1)).toEqual({ protein: 31, carbs: 39, fat: 30 })
    expect(nudge(s, 'carbs', 1)).toEqual({ protein: 30, carbs: 41, fat: 29 })
    expect(nudge(s, 'fat', 1)).toEqual({ protein: 30, carbs: 39, fat: 31 })
  })
  it('turns percentages into grams', () => {
    expect(macroGrams(2400, s)).toEqual({ protein: 180, carbs: 240, fat: 80 })
  })
  it('reads calories', () => {
    expect(parseCalories('2,300')).toBe(2300)
    expect(parseCalories('')).toBeNull()
    expect(parseCalories('23')).toBeNull()
    expect(parseCalories('abc')).toBeNull()
  })
})

describe('setups', () => {
  it('each one runs until the day before the next', () => {
    const list = setups([entry('2026-11-20'), entry('2026-11-01')], '2026-12-09')
    expect(list.map((s) => [s.entry.startDate, s.lastDay, s.days, s.current])).toEqual([
      ['2026-11-20', '2026-12-09', 20, true],
      ['2026-11-01', '2026-11-19', 19, false],
    ])
  })
  it('saving on a day that already has one replaces it; fixing keeps the id', async () => {
    const at = (startDate: string, calories: number) => ({ startDate, calories, protein: 30, carbs: 40, fat: 30 })
    await saveNutrition(at('2026-11-01', 2000), null)
    await saveNutrition(at('2026-11-01', 2300), null)
    const [only] = await db.nutrition.toArray()
    expect(await db.nutrition.count()).toBe(1)
    await saveNutrition(at('2026-11-05', 2300), only.id)
    expect(await db.nutrition.toArray()).toEqual([{ id: only.id, ...at('2026-11-05', 2300) }])
  })
})

describe('results', () => {
  it('waits 3 weeks', () => {
    const [s] = setups([entry('2026-11-20')], '2026-12-09')
    expect(setupResults(s, [], [])).toEqual({ daysLeft: 1, weekly: null, maintenance: null, lifts: [] })
  })
  it('works out the weekly change without the first week, and the calories that hold your weight', () => {
    const [s] = setups([entry('2026-11-01')], '2026-11-28')
    // Drops 4 lb of water in week one, then 1 lb a week.
    const ws = daily('2026-11-01', 28, (i) => (i < 7 ? 200 - i * 0.6 : 196 - (i - 7) / 7))
    const r = setupResults(s, ws, [])
    expect(r.weekly).toBeCloseTo(-1, 5)
    expect(r.maintenance).toBe(2800)
  })
  it('gives no trend with too few weigh-ins, or ones bunched together', () => {
    expect(weightTrend(daily('2026-11-08', 7, () => 200), '2026-11-08', '2026-11-28')).toBeNull()
    expect(weightTrend(daily('2026-11-08', 9, () => 200), '2026-11-08', '2026-11-28')).toBeNull()
    expect(weightTrend(daily('2026-11-08', 11, () => 200), '2026-11-08', '2026-11-28')).toBeCloseTo(0)
  })
  it('judges a lift against where it stood before the setup', () => {
    const [s] = setups([entry('2026-11-01')], '2026-11-28')
    const before: [string, number][] = [['2026-10-20', 250], ['2026-10-27', 245]]
    expect(liftChange(points(...before, ['2026-11-10', 255], ['2026-11-20', 260]), s)).toEqual({ change: 10, verdict: 'up' })
    expect(liftChange(points(...before, ['2026-11-10', 240], ['2026-11-20', 235]), s)).toEqual({ change: -10, verdict: 'down' })
    expect(liftChange(points(...before, ['2026-11-10', 251], ['2026-11-20', 230]), s)?.verdict).toBe('hold') // one off day
    expect(liftChange(points(...before, ['2026-11-10', 251], ['2026-11-20', 230, true]), s)).toBeNull() // deload doesn't count
    // No earlier sessions: the first one in the setup is the starting point.
    expect(liftChange(points(['2026-11-03', 250], ['2026-11-20', 240]), s)).toEqual({ change: -10, verdict: 'down' })
  })
})
