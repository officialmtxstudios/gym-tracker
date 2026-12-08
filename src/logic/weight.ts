// Morning weigh-ins: weekly averages, weight goals (cut / maintain / bulk) and on-track status.
import type { Phase, PhaseEntry, WeighIn } from '../types'
import { dayKey, fmtNum, round1, sortWeighins, weekStart } from './calc'

/** A week only "counts" (gets an average you can compare) with at least this many weigh-ins. */
export const MIN_WEIGHINS = 4
/** On track = weekly change within this many lb of the goal. */
export const ON_TRACK_BAND = 0.25
/** Maintain = weekly change within ± this many lb. */
export const MAINTAIN_BAND = 0.5
const EPS = 1e-6

export const PHASES: { key: Phase; label: string }[] = [
  { key: 'cut', label: 'Cut' },
  { key: 'maintain', label: 'Maintain' },
  { key: 'bulk', label: 'Bulk' },
]

export const RATE_PRESETS: Record<'cut' | 'bulk', { label: string; rate: number }[]> = {
  cut: [
    { label: 'Gentle', rate: 0.25 },
    { label: 'Steady', rate: 0.5 },
    { label: 'Standard', rate: 1 },
    { label: 'Aggressive', rate: 1.5 },
  ],
  bulk: [
    { label: 'Lean', rate: 0.25 },
    { label: 'Steady', rate: 0.5 },
    { label: 'Fast', rate: 0.75 },
    { label: 'Aggressive', rate: 1 },
  ],
}

export type WeightStatus = 'on-track' | 'too-slow' | 'too-fast' | 'gaining' | 'losing'

export const WEIGHT_STATUS_LABEL: Record<WeightStatus, string> = {
  'on-track': 'On track',
  'too-slow': 'Too slow',
  'too-fast': 'Too fast',
  gaining: 'Gaining',
  losing: 'Losing',
}

/** Day key ('YYYY-MM-DD') → local midnight. */
export function parseDay(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(key: string, n: number): string {
  const d = parseDay(key)
  d.setDate(d.getDate() + n)
  return dayKey(d)
}

/** Monday key of the week containing a day key. */
export const weekOf = (key: string) => dayKey(weekStart(parseDay(key)))

/**
 * Status of one week's change (lb/week, negative = lost weight) against the goal.
 * Cut/bulk: on track within ±0.25 lb of the goal rate, else too slow / too fast (direction-aware).
 * Maintain: on track within ±0.5 lb, else gaining / losing.
 */
export function weightStatus(changePerWeek: number, phase: Phase, rate: number): WeightStatus {
  if (phase === 'maintain') {
    if (Math.abs(changePerWeek) <= MAINTAIN_BAND + EPS) return 'on-track'
    return changePerWeek > 0 ? 'gaining' : 'losing'
  }
  const goal = phase === 'cut' ? -rate : rate
  const diff = changePerWeek - goal
  if (Math.abs(diff) <= ON_TRACK_BAND + EPS) return 'on-track'
  // Cut: losing less than the goal (diff > 0) is too slow. Bulk: gaining less (diff < 0) is too slow.
  if (phase === 'cut') return diff > 0 ? 'too-slow' : 'too-fast'
  return diff < 0 ? 'too-slow' : 'too-fast'
}

/** The goal in effect on a day (latest one starting on or before it). */
export function phaseOn(day: string, phases: PhaseEntry[]): PhaseEntry | null {
  let found: PhaseEntry | null = null
  for (const p of [...phases].sort((a, b) => a.startDate.localeCompare(b.startDate))) {
    if (p.startDate <= day) found = p
  }
  return found
}

export function phaseLabel(p: PhaseEntry | null): string {
  return p ? (PHASES.find((x) => x.key === p.phase)?.label ?? '') : ''
}

/** "goal −1 lb/wk", "goal +0.5 lb/wk", "goal ±0.5 lb/wk". */
export function goalText(p: PhaseEntry | null): string {
  if (!p) return 'No goal set'
  if (p.phase === 'maintain') return `goal ±${fmtNum(MAINTAIN_BAND)} lb/wk`
  return `goal ${p.phase === 'cut' ? '−' : '+'}${fmtNum(p.rate)} lb/wk`
}

export const signed = (n: number, digits = 1) => {
  const r = Number(n.toFixed(digits))
  if (r === 0) return '0'
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(digits)}`
}

export interface WeekAvg {
  week: string // Monday 'YYYY-MM-DD'
  avg: number
  count: number
  counted: boolean // at least MIN_WEIGHINS weigh-ins
  current: boolean // the week containing "now"
  weighins: WeighIn[]
  prevWeek: string | null // previous counted week it's compared with
  change: number | null // lb per week vs prevWeek (only for counted weeks)
  phase: PhaseEntry | null // goal in effect at the end of the week (or today, for this week)
  status: WeightStatus | null
}

/**
 * Weekly (Mon–Sun) averages, oldest first, for weeks with at least one weigh-in. Each counted week
 * is compared with the previous counted week; if weeks were skipped in between, the change is
 * divided by the number of weeks apart so it stays "per week".
 */
export function weeklyAverages(weighins: WeighIn[], phases: PhaseEntry[], now: Date): WeekAvg[] {
  const byWeek = new Map<string, WeighIn[]>()
  for (const w of sortWeighins(weighins)) {
    const k = weekOf(w.date)
    byWeek.set(k, [...(byWeek.get(k) ?? []), w])
  }
  const today = dayKey(now)
  const thisWeek = weekOf(today)
  const out: WeekAvg[] = []
  let prev: WeekAvg | null = null
  for (const week of [...byWeek.keys()].sort()) {
    const ws = byWeek.get(week)!
    const avg = round1(ws.reduce((n, w) => n + w.weight, 0) / ws.length)
    const counted = ws.length >= MIN_WEIGHINS
    const sunday = addDays(week, 6)
    const phase = phaseOn(sunday < today ? sunday : today, phases)
    let change: number | null = null
    let status: WeightStatus | null = null
    if (counted && prev) {
      const weeksApart = Math.max(1, Math.round((parseDay(week).getTime() - parseDay(prev.week).getTime()) / (7 * 86400000)))
      // Use unrounded means for the change so rounding doesn't nudge the status.
      const mean = (x: WeighIn[]) => x.reduce((n, w) => n + w.weight, 0) / x.length
      change = round1((mean(ws) - mean(prev.weighins)) / weeksApart)
      if (phase) status = weightStatus(change, phase.phase, phase.rate)
    }
    const row: WeekAvg = {
      week, avg, count: ws.length, counted, current: week === thisWeek, weighins: ws,
      prevWeek: counted && prev ? prev.week : null, change, phase, status,
    }
    out.push(row)
    if (counted) prev = row
  }
  return out
}

export interface WeightSummary {
  today: WeighIn | null
  latest: WeighIn | null
  thisWeek: WeekAvg | null
  lastCompared: WeekAvg | null // most recent counted week that has a change
  phase: PhaseEntry | null
  /** Latest compared week (this week or last) judged against the current goal. */
  status: WeightStatus | null
  weeks: WeekAvg[]
}

export function weightSummary(weighins: WeighIn[], phases: PhaseEntry[], now: Date): WeightSummary {
  const today = dayKey(now)
  const sorted = sortWeighins(weighins)
  const weeks = weeklyAverages(sorted, phases, now)
  const thisWeek = weeks.find((w) => w.current) ?? null
  const lastCompared = [...weeks].reverse().find((w) => w.change !== null) ?? null
  const phase = phaseOn(today, phases)
  const recent = lastCompared && lastCompared.week >= addDays(weekOf(today), -7)
  return {
    today: sorted.find((w) => w.date === today) ?? null,
    latest: sorted[sorted.length - 1] ?? null,
    thisWeek,
    lastCompared,
    phase,
    status: phase && recent && lastCompared.change !== null ? weightStatus(lastCompared.change, phase.phase, phase.rate) : null,
    weeks,
  }
}

export interface ChartWeek {
  week: string
  data: WeekAvg | null
  phase: PhaseEntry | null
}

/** Continuous run of weeks (gaps included) for charts, ending with the current week. */
export function chartWeeks(weeks: WeekAvg[], phases: PhaseEntry[], now: Date, maxWeeks: number | null): ChartWeek[] {
  if (weeks.length === 0) return []
  const today = dayKey(now)
  const last = weekOf(today)
  let first = weeks[0].week
  if (maxWeeks !== null) {
    const earliest = addDays(last, -7 * (maxWeeks - 1))
    if (first < earliest) first = earliest
  }
  const byWeek = new Map(weeks.map((w) => [w.week, w]))
  const out: ChartWeek[] = []
  for (let k = first; k <= last; k = addDays(k, 7)) {
    const sunday = addDays(k, 6)
    out.push({ week: k, data: byWeek.get(k) ?? null, phase: phaseOn(sunday < today ? sunday : today, phases) })
  }
  return out
}

/** Accepts "198.4" or "198,4"; returns null unless it's a plausible bodyweight. */
export function parseWeight(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'))
  if (!text.trim() || !Number.isFinite(n) || n < 50 || n > 800) return null
  return round1(n)
}
