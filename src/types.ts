// How weight is entered for an exercise:
// barbell = total incl. bar, dumbbell = per hand, weighted_bw = added weight on top of bodyweight,
// machine = whatever number you load (stack number or plates), sled = sled load + timed block.
export type ExerciseKind = 'barbell' | 'dumbbell' | 'weighted_bw' | 'machine' | 'sled'

export interface Exercise {
  id: string
  name: string
  kind: ExerciseKind
  repMin: number // defaults used when adding this exercise to a template / workout
  repMax: number
  increment: number // lb added when every set hits the top of the rep range
  isMain: boolean // main lift: longer rest, listed first
  hidden: boolean
  sledFormat?: string
}

export interface TemplateSlot {
  id: string
  exerciseIds: string[] // first is the default; the rest are one-tap swaps
  sets: number
  repMin: number
  repMax: number
  optional: boolean
}

export type TemplateKind = 'upper' | 'lower' | 'other'

export interface Template {
  id: string
  name: string
  kind: TemplateKind
  order: number // legacy (v1) rotation position; v2 uses the order of Split.templateIds
  inRotation: boolean
  slots: TemplateSlot[]
}

/** A training split: its sessions (templates) in rotation order and its weekly session target. */
export interface Split {
  id: string
  name: string
  weeklyTarget: number
  templateIds: string[] // rotation order; every template belongs to exactly one split
}

/** One morning weigh-in per day. */
export interface WeighIn {
  date: string // 'YYYY-MM-DD' (local day) – the key
  weight: number // lb
}

export type Phase = 'cut' | 'maintain' | 'bulk'

/** Weight goal history: each entry applies from its start date until the next one. */
export interface PhaseEntry {
  id: string
  phase: Phase
  rate: number // lb per week (always positive; cut = losing, bulk = gaining; ignored for maintain)
  startDate: string // 'YYYY-MM-DD'
}

/**
 * Daily calories and macros: each setup applies from its start date until the next one. Macros are whole
 * percentages of the calories and always add up to 100. They're approximate (about ±10% on any day).
 */
export interface NutritionEntry {
  id: string
  startDate: string // 'YYYY-MM-DD', one setup per start date
  calories: number
  protein: number
  carbs: number
  fat: number
}

/** Steps for one finished day, pasted in from an iPhone Shortcut. */
export interface StepDay {
  date: string // 'YYYY-MM-DD' (local day) – the key
  steps: number
}

export interface SetLog {
  weight: number
  reps: number
  rir: number | null // 4 means "4+"
  done: boolean
}

export interface SledLog {
  weight: number
  format: string
  timeSec: number | null
  startedAt: number | null // stopwatch running since (ms epoch)
  done: boolean
}

export interface Entry {
  id: string
  exerciseId: string
  slotId: string | null
  repMin: number
  repMax: number
  notes: string
  skipped: boolean
  sets: SetLog[]
  sled?: SledLog
}

export interface Session {
  id: string
  date: string // ISO start time
  finishedAt: string | null // null = workout in progress
  templateId: string | null
  templateName: string
  templateKind: TemplateKind
  // Legacy (v1): bodyweight typed into the workout. v2 takes bodyweight from the weigh-ins
  // (that day's, else the most recent earlier one) and leaves this null on new sessions.
  bodyweight: number | null
  deload: boolean
  notes: string
  entries: Entry[]
}

export interface Settings {
  key: 'settings'
  restTimerOn: boolean
  restMainSec: number
  restOtherSec: number
  weeklyTarget: number // legacy (v1) – the weekly target now lives on each Split
  stallWeeks: number
  lastBackupAt: string | null
  activeSplitId: string | null
  activeSince: string | null // ISO time the active split was switched to; rotation restarts from here
}

export const DEFAULT_SETTINGS: Settings = {
  key: 'settings',
  restTimerOn: true,
  restMainSec: 180,
  restOtherSec: 120,
  weeklyTarget: 4,
  stallWeeks: 3,
  lastBackupAt: null,
  activeSplitId: null,
  activeSince: null,
}
