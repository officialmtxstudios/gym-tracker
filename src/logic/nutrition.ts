// Calories and macros: set once, in effect until the next setup. Compares each setup with the weigh-ins
// and the main lifts.
//
// Accuracy: calories are taken as entered. Macros can be off by about ±10% on any given day (Matt, Dec 2026), so
// nothing here is calculated from them, and results are worded "about".
import type { Exercise, NutritionEntry, Session, WeighIn } from '../types'
import { dayKey, liftHistory, sortWeighins, type LiftPoint } from './calc'
import { addDays, parseDay } from './weight'

/** Results show once a setup has lasted this many days. */
export const READY_DAYS = 21
/** The first week of a setup is left out of the weight trend: it's mostly water. */
export const SETTLE_DAYS = 7
/** Weigh-ins needed after that first week, and how far apart the first and last must be. */
export const MIN_TREND_WEIGHINS = 8
const MIN_TREND_SPAN = 10
/** 1 lb of bodyweight ≈ 3,500 calories. */
const CAL_PER_LB = 3500
/** A lift is "holding" while its estimated max is within this much of where it started. */
export const HOLD_BAND = 0.02
/** Sessions older than this say little about where a lift stood when a setup began. */
const BASE_WEEKS = 4

export interface MacroSplit {
  protein: number // % of calories; the three always add up to 100
  carbs: number
  fat: number
}
export type Macro = keyof MacroSplit

export const MACROS: { key: Macro; label: string; calPerGram: number }[] = [
  { key: 'protein', label: 'Protein', calPerGram: 4 },
  { key: 'carbs', label: 'Carbs', calPerGram: 4 },
  { key: 'fat', label: 'Fat', calPerGram: 9 },
]
export const DEFAULT_SPLIT: MacroSplit = { protein: 30, carbs: 40, fat: 30 }
export const MIN_PCT = 5

export function macroGrams(calories: number, split: MacroSplit): MacroSplit {
  const g = (m: Macro, per: number) => Math.round((calories * split[m]) / 100 / per)
  return { protein: g('protein', 4), carbs: g('carbs', 4), fat: g('fat', 9) }
}

/** Moves one of the bar's two knobs to `pct` (0 = protein | carbs, 1 = carbs | fat). Always sums to 100. */
export function moveKnob(split: MacroSplit, knob: 0 | 1, pct: number): MacroSplit {
  const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)))
  let a = split.protein
  let b = split.protein + split.carbs
  if (knob === 0) a = clamp(pct, MIN_PCT, b - MIN_PCT)
  else b = clamp(pct, a + MIN_PCT, 100 - MIN_PCT)
  return { protein: a, carbs: b - a, fat: 100 - b }
}

/** − / + under a macro. Protein trades with carbs; carbs and fat trade with each other, so protein stays put. */
export function nudge(split: MacroSplit, macro: Macro, by: number): MacroSplit {
  const b = split.protein + split.carbs
  if (macro === 'protein') return moveKnob(split, 0, split.protein + by)
  return moveKnob(split, 1, macro === 'carbs' ? b + by : b - by)
}

/** Accepts "2300" or "2,300"; null unless it's a plausible day of eating. */
export function parseCalories(text: string): number | null {
  const n = Number(text.replace(/[,\s]/g, ''))
  return text.trim() && Number.isInteger(n) && n >= 800 && n <= 10000 ? n : null
}

/** The setup in effect on a day (latest one starting on or before it). */
export function nutritionOn(day: string, entries: NutritionEntry[]): NutritionEntry | null {
  return entries.reduce<NutritionEntry | null>(
    (found, e) => (e.startDate <= day && (!found || e.startDate > found.startDate) ? e : found),
    null,
  )
}

export interface Setup {
  entry: NutritionEntry
  current: boolean
  lastDay: string // last day it was in effect (today for the current one)
  days: number // counting both ends
}

const daysApart = (a: string, b: string) => Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86400000)

/** Every setup with the days it covered, newest first. */
export function setups(entries: NutritionEntry[], today: string): Setup[] {
  const sorted = entries.filter((e) => e.startDate <= today).sort((a, b) => a.startDate.localeCompare(b.startDate))
  return sorted
    .map((entry, i) => {
      const next = sorted[i + 1]
      const lastDay = next ? addDays(next.startDate, -1) : today
      return { entry, current: !next, lastDay, days: daysApart(entry.startDate, lastDay) + 1 }
    })
    .reverse()
}

/** Weight change in lb per week (best-fit line through the weigh-ins), or null when there are too few. */
export function weightTrend(weighins: WeighIn[], from: string, to: string): number | null {
  const ws = sortWeighins(weighins).filter((w) => w.date >= from && w.date <= to)
  if (ws.length < MIN_TREND_WEIGHINS || daysApart(ws[0].date, ws[ws.length - 1].date) < MIN_TREND_SPAN) return null
  const xs = ws.map((w) => daysApart(from, w.date))
  const mx = xs.reduce((n, x) => n + x, 0) / xs.length
  const my = ws.reduce((n, w) => n + w.weight, 0) / ws.length
  const top = ws.reduce((n, w, i) => n + (xs[i] - mx) * (w.weight - my), 0)
  const bottom = xs.reduce((n, x) => n + (x - mx) ** 2, 0)
  return (top / bottom) * 7
}

export interface LiftChange {
  id: string
  name: string
  change: number // lb of estimated max
  verdict: 'up' | 'hold' | 'down'
}

/**
 * Where a lift ended up compared with where it stood when the setup began. Both ends use the better of two
 * sessions, so one off day doesn't count. Deloads are ignored. Null with fewer than 2 sessions in the setup.
 */
export function liftChange(points: LiftPoint[], setup: Setup): Pick<LiftChange, 'change' | 'verdict'> | null {
  const pts = points
    .filter((p) => !p.deload && p.e1rm !== null)
    .map((p) => ({ day: dayKey(p.date), max: p.e1rm as number }))
  const start = setup.entry.startDate
  const inside = pts.filter((p) => p.day >= start && p.day <= setup.lastDay)
  if (inside.length < 2) return null
  const before = pts.filter((p) => p.day < start && p.day >= addDays(start, -7 * BASE_WEEKS)).slice(-2)
  const best = (xs: typeof pts) => Math.max(...xs.map((p) => p.max))
  const base = before.length ? best(before) : inside[0].max
  const end = best((before.length ? inside : inside.slice(1)).slice(-2))
  const pct = (end - base) / base
  return { change: end - base, verdict: pct > HOLD_BAND ? 'up' : pct < -HOLD_BAND ? 'down' : 'hold' }
}

/** Main lifts (not the sled) with their history, ready for `setupResults`. */
export function mainLiftHistory(exercises: Exercise[], sessions: Session[], weighins: WeighIn[]) {
  return exercises
    .filter((e) => e.isMain && !e.hidden && e.kind !== 'sled')
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((e) => ({ id: e.id, name: e.name, points: liftHistory(sessions, e, weighins) }))
}

export interface SetupResults {
  daysLeft: number // until results show; 0 = ready
  weekly: number | null // lb per week
  maintenance: number | null // calories that would hold your weight, to the nearest 100
  lifts: LiftChange[]
}

export function setupResults(
  setup: Setup,
  weighins: WeighIn[],
  mainLifts: { id: string; name: string; points: LiftPoint[] }[],
): SetupResults {
  const daysLeft = Math.max(0, READY_DAYS - setup.days)
  if (daysLeft > 0) return { daysLeft, weekly: null, maintenance: null, lifts: [] }
  const weekly = weightTrend(weighins, addDays(setup.entry.startDate, SETTLE_DAYS), setup.lastDay)
  const maintenance = weekly === null ? null : Math.round((setup.entry.calories - (weekly * CAL_PER_LB) / 7) / 100) * 100
  const lifts = mainLifts.flatMap(({ id, name, points }) => {
    const c = liftChange(points, setup)
    return c ? [{ id, name, ...c }] : []
  })
  return { daysLeft, weekly, maintenance, lifts }
}
