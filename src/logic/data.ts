// Database-level actions shared by the screens.
import { db, getSettings, newId, updateSettings } from '../db'
import type { Entry, Exercise, NutritionEntry, Phase, Session, StepDay, Template, TemplateSlot, WeighIn } from '../types'
import { buildAiExport } from './ai-export'
import { buildBackup, parseBackup, toCSV, type BackupData, type ParsedBackup } from './backup'
import { liftHistory, suggest } from './calc'
import { parseSteps } from './steps'
import { addDays } from './weight'

export async function activeSession(): Promise<Session | undefined> {
  const all = await db.sessions.toArray()
  return all.find((s) => !s.finishedAt)
}

/**
 * Next template in the rotation after the most recent finished session. `templates` must be in
 * rotation order (the active split's order). Sessions before `since` (when the split was made
 * active) are ignored, so switching splits restarts the rotation at the first session.
 */
export function nextTemplate(templates: Template[], sessions: Session[], since: string | null = null): Template | undefined {
  const rotation = templates.filter((t) => t.inRotation)
  if (rotation.length === 0) return undefined
  const sinceMs = since ? new Date(since).getTime() : -Infinity
  const last = sessions
    .filter((s) => s.finishedAt && s.templateId && new Date(s.date).getTime() >= sinceMs)
    .sort((a, b) => b.date.localeCompare(a.date))
    .find((s) => rotation.some((t) => t.id === s.templateId))
  if (!last) return rotation[0]
  const idx = rotation.findIndex((t) => t.id === last.templateId)
  return rotation[(idx + 1) % rotation.length]
}

export function buildEntry(
  exercise: Exercise,
  target: { sets: number; repMin: number; repMax: number },
  slot: TemplateSlot | null,
  templateId: string | null,
  sessions: Session[],
  weighins: WeighIn[] = [],
): Entry {
  const s = suggest(exercise, target, templateId, liftHistory(sessions, exercise, weighins))
  return {
    id: newId(),
    exerciseId: exercise.id,
    slotId: slot?.id ?? null,
    repMin: target.repMin,
    repMax: target.repMax,
    notes: '',
    skipped: slot?.optional ?? false,
    sets: s.sets,
    sled: s.sled,
  }
}

export async function startSession(template: Template | null): Promise<Session> {
  const [exercises, sessions, weighins] = await Promise.all([
    db.exercises.toArray(),
    db.sessions.toArray(),
    db.weighins.toArray(),
  ])
  const entries: Entry[] = []
  for (const slot of template?.slots ?? []) {
    const ex = exercises.find((e) => e.id === slot.exerciseIds[0])
    if (ex) entries.push(buildEntry(ex, slot, slot, template?.id ?? null, sessions, weighins))
  }
  const session: Session = {
    id: newId(),
    date: new Date().toISOString(),
    finishedAt: null,
    templateId: template?.id ?? null,
    templateName: template?.name ?? 'Free workout',
    templateKind: template?.kind ?? 'other',
    bodyweight: null, // v2: comes from the morning weigh-ins
    deload: false,
    notes: '',
    entries,
  }
  await db.sessions.add(session)
  return session
}

export async function exportBackup(): Promise<BackupData> {
  const [exercises, templates, sessions, settings, weighins, splits, phases, nutrition, steps] = await Promise.all([
    db.exercises.toArray(),
    db.templates.toArray(),
    db.sessions.toArray(),
    getSettings(),
    db.weighins.toArray(),
    db.splits.toArray(),
    db.phases.toArray(),
    db.nutrition.toArray(),
    db.steps.toArray(),
  ])
  return buildBackup({ exercises, templates, sessions, settings, weighins, splits, phases, nutrition, steps })
}

export async function exportCSV(now = new Date()): Promise<string> {
  return toCSV(await exportBackup(), now)
}

/** The "Export for AI" text file. */
export async function exportForAI(now = new Date()): Promise<string> {
  return buildAiExport(await exportBackup(), now)
}

const ALL_TABLES = () => [db.exercises, db.templates, db.sessions, db.settings, db.weighins, db.splits, db.phases, db.nutrition, db.steps]

/** Replaces everything in the app with the backup's contents (old v1 files are upgraded first). */
export async function importBackup(text: string): Promise<ParsedBackup> {
  const data = parseBackup(text)
  await db.transaction('rw', ALL_TABLES(), async () => {
    await Promise.all(ALL_TABLES().map((t) => t.clear()))
    await db.exercises.bulkAdd(data.exercises)
    await db.templates.bulkAdd(data.templates)
    await db.sessions.bulkAdd(data.sessions)
    await db.settings.put(data.settings)
    await db.weighins.bulkPut(data.weighins)
    await db.splits.bulkPut(data.splits)
    await db.phases.bulkPut(data.phases)
    await db.nutrition.bulkPut(data.nutrition)
    await db.steps.bulkPut(data.steps)
  })
  return data
}

// ---------- Exercises ----------

/** Adds an exercise with sensible defaults (barbell, 6–10 reps, +5 lb). */
export async function addExercise(name: string): Promise<Exercise> {
  const ex: Exercise = { id: newId(), name, kind: 'barbell', repMin: 6, repMax: 10, increment: 5, isMain: false, hidden: false }
  await db.exercises.add(ex)
  return ex
}

// ---------- Weigh-ins & weight goal ----------

/** One weigh-in per day; saving again replaces it. */
export async function saveWeighin(date: string, weight: number) {
  await db.weighins.put({ date, weight })
}

export async function deleteWeighin(date: string) {
  await db.weighins.delete(date)
}

/** Sets the weight goal from `today`. Changing it again on the same day replaces that day's entry. */
export async function setGoal(phase: Phase, rate: number, today: string) {
  // One transaction so quick taps (phase, then preset) can't both add an entry for today.
  await db.transaction('rw', db.phases, async () => {
    const all = await db.phases.orderBy('startDate').toArray()
    const latest = all[all.length - 1]
    if (latest && latest.startDate >= today) await db.phases.update(latest.id, { phase, rate, startDate: latest.startDate })
    else await db.phases.add({ id: newId(), phase, rate, startDate: today })
  })
}

/** Moves a goal's start day. Stays after the goal before it and never goes past today. */
export async function setGoalStart(id: string, startDate: string, today: string) {
  await db.transaction('rw', db.phases, async () => {
    const all = await db.phases.orderBy('startDate').toArray()
    const i = all.findIndex((p) => p.id === id)
    if (i < 0) return
    const earliest = i > 0 ? addDays(all[i - 1].startDate, 1) : startDate
    const clamped = startDate < earliest ? earliest : startDate > today ? today : startDate
    await db.phases.update(id, { startDate: clamped })
  })
}

// ---------- Calories & macros ----------

/** Adds a setup, or changes one when `id` is given. A setup already starting that day is replaced. */
export async function saveNutrition(entry: Omit<NutritionEntry, 'id'>, id: string | null) {
  await db.transaction('rw', db.nutrition, async () => {
    await db.nutrition.where('startDate').equals(entry.startDate).delete()
    await db.nutrition.put({ ...entry, id: id ?? newId() })
  })
}

export async function deleteNutrition(id: string) {
  await db.nutrition.delete(id)
}

// ---------- Steps ----------

/** Saves the steps found in pasted text. Days already saved are updated, never duplicated. */
export async function saveSteps(text: string, today: string): Promise<StepDay[]> {
  const days = parseSteps(text, today)
  await db.steps.bulkPut(days)
  return days
}

/** Saves a file: iPhone share sheet (→ Save to Files / iCloud Drive) when available, else a download. */
export async function saveFile(name: string, text: string, type: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([text], name, { type })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  // Phones get the share sheet (→ Save to Files); computers get a normal download.
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  if (touch && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: name })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'downloaded'
}

export async function markBackedUp() {
  await updateSettings({ lastBackupAt: new Date().toISOString() })
}
