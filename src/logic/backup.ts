import type { Exercise, NutritionEntry, PhaseEntry, Session, Settings, Split, StepDay, Template, WeighIn } from '../types'
import { DEFAULT_SETTINGS } from '../types'
import { bodyweights, epley, fmtTime, loadFor, round1, sledTime } from './calc'
import { dayLogs, type ExportData } from './days'
import { migrate } from './migrate'

export const BACKUP_VERSION = 4

/**
 * Backup file. v1 (Nov 2026) had exercises, templates, sessions, settings. v2 adds weigh-ins,
 * splits and the weight-goal history. v3 adds calories and macros, v4 adds
 * steps. Older files still restore: v1 is upgraded on the way in, v2 and v3 simply lack the newer parts.
 */
export interface BackupData {
  app: 'gym-tracker'
  version: 4
  exportedAt: string
  exercises: Exercise[]
  templates: Template[]
  sessions: Session[]
  settings: Settings
  weighins: WeighIn[]
  splits: Split[]
  phases: PhaseEntry[]
  nutrition: NutritionEntry[]
  steps: StepDay[]
}

export function buildBackup(
  data: Omit<BackupData, 'app' | 'version' | 'exportedAt'>,
  now = new Date(),
): BackupData {
  return { app: 'gym-tracker', version: BACKUP_VERSION, exportedAt: now.toISOString(), ...data }
}

export interface ParsedBackup extends BackupData {
  fromVersion: number
  migratedWeighins: number // weigh-ins created from old workout bodyweights (v1 files)
}

const isDay = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** Parses, sanity-checks and (for old files) upgrades a backup. Throws a readable error if it isn't one. */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error("That file isn't a Gym Tracker backup (not valid JSON).")
  }
  const d = raw as Partial<Omit<BackupData, 'version'>> & { version?: unknown }
  if (!d || d.app !== 'gym-tracker') throw new Error("That file isn't a Gym Tracker backup.")
  if (d.version !== 1 && d.version !== 2 && d.version !== 3 && d.version !== 4) {
    throw new Error(
      typeof d.version === 'number' && d.version > BACKUP_VERSION
        ? 'This backup was made by a newer version of the app. Reload the app to update it, then try again.'
        : `Unsupported backup version: ${String(d.version)}`,
    )
  }
  if (!Array.isArray(d.exercises) || !Array.isArray(d.templates) || !Array.isArray(d.sessions)) {
    throw new Error('Backup is missing exercises, templates or sessions.')
  }
  const fromV1 = d.version === 1
  const weighins = (Array.isArray(d.weighins) ? d.weighins : []).filter(
    (w) => w && isDay(w.date) && typeof w.weight === 'number' && w.weight > 0,
  )
  const splits = (Array.isArray(d.splits) ? d.splits : []).filter((s) => s && s.id && Array.isArray(s.templateIds))
  const phases = (Array.isArray(d.phases) ? d.phases : []).filter((p) => p && p.id && isDay(p.startDate))
  const nutrition = (Array.isArray(d.nutrition) ? d.nutrition : []).filter(
    (n) => n && n.id && isDay(n.startDate) && n.calories > 0 && n.protein + n.carbs + n.fat === 100,
  )
  const steps = (Array.isArray(d.steps) ? d.steps : []).filter((s) => s && isDay(s.date) && typeof s.steps === 'number' && s.steps >= 0)
  const settings: Settings = { ...DEFAULT_SETTINGS, ...(d.settings ?? {}), key: 'settings' }
  const r = migrate({ templates: d.templates, sessions: d.sessions, settings, weighins, splits }, fromV1)
  const updated = new Map(r.splitUpdates.map((s) => [s.id, s]))
  return {
    app: 'gym-tracker',
    version: BACKUP_VERSION,
    exportedAt: typeof d.exportedAt === 'string' ? d.exportedAt : new Date().toISOString(),
    exercises: d.exercises,
    templates: d.templates,
    sessions: d.sessions,
    settings: r.settings,
    weighins: [...weighins, ...r.newWeighins],
    splits: [...splits.map((s) => updated.get(s.id) ?? s), ...r.newSplits],
    phases,
    nutrition,
    steps,
    fromVersion: d.version,
    migratedWeighins: r.newWeighins.length,
  }
}

export const csvCell = (v: string | number | null | undefined) => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/**
 * One row per set (sled: one row per block), with that day's weigh-in, calories, macros and steps on every row.
 * Days without any sets get one row, so steps and calories on rest days aren't lost. Opens in Numbers/Excel.
 */
export function toCSV(data: ExportData, now: Date): string {
  const header = [
    'date', 'session', 'deload', 'weigh_in', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'steps', 'bodyweight', 'exercise', 'set',
    'weight_lb', 'reps', 'rir', 'load_lb', 'est_1rm', 'sled_format', 'sled_time', 'exercise_notes', 'session_notes',
  ]
  const rows: (string | number)[][] = []
  const days = dayLogs(data, now)
  const bws = bodyweights(days.flatMap((d) => d.sessions), data.weighins)
  for (const d of days) {
    const start = rows.length
    const facts = [d.weight ?? '', d.food?.calories ?? '', d.food?.protein ?? '', d.food?.carbs ?? '', d.food?.fat ?? '', d.steps ?? '']
    const blank = Array<string>(9).fill('')
    for (const s of d.sessions) {
      const before = rows.length
      const bw = bws.get(s.id) ?? null
      const common = [d.day, s.templateName, s.deload ? 'yes' : '', ...facts, bw ?? '']
      for (const e of s.entries) {
        if (e.skipped) continue
        const ex = data.exercises.find((x) => x.id === e.exerciseId)
        const name = ex?.name ?? e.exerciseId
        if (ex?.kind === 'sled') {
          if (!e.sled?.done) continue
          const time = sledTime(e.sled)
          rows.push([...common, name, 1, e.sled.weight, '', '', e.sled.weight, '', e.sled.format, time ? fmtTime(time) : '', e.notes, s.notes])
          continue
        }
        e.sets.forEach((set, i) => {
          if (!set.done) return
          const load = loadFor(ex?.kind ?? 'barbell', set.weight, bw)
          const est = epley(load, set.reps)
          rows.push([...common, name, i + 1, set.weight, set.reps, set.rir ?? '', round1(load), est ? round1(est) : '', '', '', e.notes, s.notes])
        })
      }
      if (rows.length === before) rows.push([...common, '', ...blank, s.notes]) // nothing ticked in this workout
    }
    if (rows.length === start && facts.some((f) => f !== '')) rows.push([d.day, '', '', ...facts, '', '', ...blank, ''])
  }
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n'
}
