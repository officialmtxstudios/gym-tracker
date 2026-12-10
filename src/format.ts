// Labels and formatting shared by the screens (kept out of component files for fast refresh).
import type { ExerciseKind, TemplateKind } from './types'
import type { LiftStatus, StatusInfo } from './logic/calc'
import type { WeightStatus } from './logic/weight'

export const STATUS_LABEL: Record<LiftStatus, string> = {
  new: 'Building history',
  progressing: 'Progressing',
  watch: 'Slowing – no new best in 2 weeks',
  stalled: 'Stalled',
  idle: 'Not trained recently',
}

export const STATUS_SHORT: Record<LiftStatus, string> = {
  new: 'Building history',
  progressing: 'Progressing',
  watch: 'Slowing',
  stalled: 'Stalled',
  idle: 'Not trained lately',
}

/** A lift's state in a few words, e.g. "Up 6 lb" or "Stalled · 4 wks". `delta` = change over 4 weeks. */
export function liftNote({ status, weeksSinceBest }: StatusInfo, delta: number | null): string {
  if (status === 'stalled' || status === 'watch')
    return `${STATUS_SHORT[status]} · ${weeksSinceBest} ${weeksSinceBest === 1 ? 'wk' : 'wks'}`
  const up = Math.round(delta ?? 0)
  return status === 'progressing' && up > 0 ? `Up ${up} lb` : STATUS_SHORT[status]
}

export const KIND_LABEL: Record<ExerciseKind, string> = {
  barbell: 'Barbell (total weight incl. bar)',
  dumbbell: 'Dumbbell (weight per hand)',
  weighted_bw: 'Bodyweight + added weight',
  machine: 'Machine / plates loaded',
  sled: 'Sled (weight + timed block)',
}

export const TEMPLATE_KIND_LABEL: Record<TemplateKind, string> = { upper: 'Upper', lower: 'Lower', other: 'Other' }

/** CSS colour class for a weight status: good / warn / bad. */
export const WEIGHT_STATUS_TONE: Record<WeightStatus, 'good' | 'warn' | 'bad'> = {
  'on-track': 'good',
  'too-slow': 'warn',
  'too-fast': 'bad',
  gaining: 'warn',
  losing: 'warn',
}

export function fmtDate(iso: string | Date, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }) {
  return new Date(iso).toLocaleDateString(undefined, opts)
}

/** 'YYYY-MM-DD' → "Mon, Dec 7" (local, no timezone shift). */
/** 2300 → "2,300". */
export const fmtCal = (n: number) => n.toLocaleString('en-US')

export function fmtDay(key: string, opts?: Intl.DateTimeFormatOptions) {
  const [y, m, d] = key.split('-').map(Number)
  return fmtDate(new Date(y, m - 1, d), opts)
}
