// Everything recorded, lined up by local day. Both exports (spreadsheet and AI file) are built from this.
import type { Exercise, NutritionEntry, PhaseEntry, Session, StepDay, WeighIn } from '../types'
import { dayKey } from './calc'
import { macroGrams, nutritionOn } from './nutrition'
import { addDays } from './weight'

export interface ExportData {
  sessions: Session[]
  exercises: Exercise[]
  weighins: WeighIn[]
  phases: PhaseEntry[]
  nutrition: NutritionEntry[]
  steps: StepDay[]
}

export interface DayLog {
  day: string // 'YYYY-MM-DD', local: session dates are stored in UTC, so an evening workout would land on tomorrow
  weight: number | null // only a weigh-in from that very day
  weightFromWorkout: boolean // typed into a workout (old versions of the app), so not a proper morning weigh-in
  food: { calories: number; protein: number; carbs: number; fat: number } | null // the target that day, macros in grams
  steps: number | null
  sessions: Session[] // finished ones, in order
}

/** One entry per day from the first thing logged in the app to today. Older steps on their own would only pad the file. */
export function dayLogs(data: ExportData, now: Date): DayLog[] {
  const { weighins, nutrition, steps } = data
  const today = dayKey(now)
  const sessions = data.sessions.filter((s) => s.finishedAt).sort((a, b) => a.date.localeCompare(b.date))
  const sessionsBy = new Map<string, Session[]>()
  for (const s of sessions) {
    const day = dayKey(new Date(s.date))
    sessionsBy.set(day, [...(sessionsBy.get(day) ?? []), s])
  }
  const weightBy = new Map(weighins.map((w) => [w.date, w.weight]))
  const stepsBy = new Map(steps.map((s) => [s.date, s.steps]))
  const logged = [...sessionsBy.keys(), ...weightBy.keys(), ...nutrition.map((n) => n.startDate)].sort()

  // Normally today; later only if a workout was given a later date, which must not drop out of the export.
  const last = [today, ...sessionsBy.keys()].sort().pop()!

  const out: DayLog[] = []
  for (let day = logged[0] ?? [...stepsBy.keys()].sort()[0] ?? today; day <= last; day = addDays(day, 1)) {
    const n = nutritionOn(day, nutrition)
    const weight = weightBy.get(day) ?? null
    const done = sessionsBy.get(day) ?? []
    out.push({
      day,
      weight,
      weightFromWorkout: weight !== null && done.some((s) => s.bodyweight === weight),
      food: n && { calories: n.calories, ...macroGrams(n.calories, n) },
      steps: stepsBy.get(day) ?? null,
      sessions: done,
    })
  }
  return out
}
