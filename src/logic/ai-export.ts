// "Export for AI": one text file with everything lined up by day, and an explanation the AI reads first.
import type { Exercise, NutritionEntry, PhaseEntry, Session, StepDay, WeighIn } from '../types'
import { csvCell, toCSV } from './backup'
import { dayKey, round1 } from './calc'
import { macroGrams, nutritionOn } from './nutrition'
import { addDays, weekOf } from './weight'

export interface AiExportData {
  sessions: Session[]
  exercises: Exercise[]
  weighins: WeighIn[]
  phases: PhaseEntry[]
  nutrition: NutritionEntry[]
  steps: StepDay[]
}

const NOTES = `HOW TO READ THIS
- Units are lb and calories (kcal). Dates are year-month-day. Weeks start on Monday. Blank means not recorded.
- weight_lb is a morning weigh-in, before eating. Daily weight jumps around with water and food, so judge the weekly averages.
- Calories and macros are the daily target being followed at the time. They are set once and change only now and then; this is not a food log.
- Macros can be off by about 10% on any given day. Do not read anything into small macro differences.
- In the first week after a calorie change, weight change is mostly water.
- Steps are daily totals from the iPhone. Today is left out because the day is not finished.
- In the set list, weight_lb is what was typed: total weight for barbell lifts, per hand for dumbbells, added weight only for weighted pull-ups and dips. load_lb adds bodyweight to pull-ups and dips.
- est_1rm is the estimated one-rep max (Epley formula, sets of 1-10 reps only). rir is reps left in the tank.
- Deload sessions are light on purpose. Leave them out when judging strength.
- Timing alone does not prove a cause: sleep, stress and training changes matter too and are not in this file.`

const table = (header: string[], rows: (string | number | null)[][]) =>
  [header.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n')

const mean = (xs: number[]) => (xs.length ? xs.reduce((n, x) => n + x, 0) / xs.length : null)
const rounded = (n: number | null, f: (n: number) => number) => (n === null ? null : f(n))

export function buildAiExport(data: AiExportData, now: Date): string {
  const { exercises, weighins, phases, nutrition, steps } = data
  const today = dayKey(now)
  const sessions = data.sessions.filter((s) => s.finishedAt)
  const dayOf = (s: Session) => dayKey(new Date(s.date))

  // Starts with the first thing logged in the app; older steps on their own would only pad the file.
  const logged = [...sessions.map(dayOf), ...weighins.map((w) => w.date), ...nutrition.map((n) => n.startDate)].sort()
  const first = logged[0] ?? steps.map((s) => s.date).sort()[0] ?? today

  const weightBy = new Map(weighins.map((w) => [w.date, w.weight]))
  const stepsBy = new Map(steps.map((s) => [s.date, s.steps]))
  const sessionsBy = new Map<string, Session[]>()
  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) sessionsBy.set(dayOf(s), [...(sessionsBy.get(dayOf(s)) ?? []), s])

  const days: { day: string; weight: number | null; calories: number | null; steps: number | null; workouts: number; row: (string | number | null)[] }[] = []
  for (let day = first; day <= today; day = addDays(day, 1)) {
    const n = nutritionOn(day, nutrition)
    const g = n && macroGrams(n.calories, n)
    const done = sessionsBy.get(day) ?? []
    const weight = weightBy.get(day) ?? null
    const st = stepsBy.get(day) ?? null
    const workout = done.map((s) => s.templateName + (s.deload ? ' (deload)' : '')).join(' + ')
    days.push({
      day, weight, calories: n?.calories ?? null, steps: st, workouts: done.length,
      row: [day, weight, n?.calories ?? null, g?.protein ?? null, g?.carbs ?? null, g?.fat ?? null, st, workout],
    })
  }

  const weeks = new Map<string, typeof days>()
  for (const d of days) weeks.set(weekOf(d.day), [...(weeks.get(weekOf(d.day)) ?? []), d])
  const weekRows = [...weeks].map(([week, ds]) => {
    const of = (k: 'weight' | 'calories' | 'steps') => ds.map((d) => d[k]).filter((x): x is number => x !== null)
    return [
      week, rounded(mean(of('weight')), round1), of('weight').length, rounded(mean(of('calories')), Math.round),
      rounded(mean(of('steps')), Math.round), of('steps').length, ds.reduce((n, d) => n + d.workouts, 0),
    ]
  })

  const goals = [...phases]
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map((p) => [p.startDate, p.phase, p.phase === 'maintain' ? 0 : p.phase === 'cut' ? -p.rate : p.rate])

  return [
    `GYM TRACKER EXPORT\nCovers ${first} to ${today}. Training, bodyweight, calories, macros and steps for one person.`,
    NOTES,
    `WEIGHT GOALS (each applies until the next one)\n${goals.length ? table(['start_date', 'goal', 'target_lb_per_week'], goals) : 'None set.'}`,
    `WEEKLY SUMMARY (the first and last week may be partial)\n${table(['week_of', 'avg_weight_lb', 'weigh_ins', 'avg_calories', 'avg_steps', 'days_with_steps', 'workouts'], weekRows)}`,
    `DAILY LOG\n${table(['date', 'weight_lb', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'steps', 'workout'], days.map((d) => d.row))}`,
    `EVERY SET\n${toCSV(sessions, exercises, weighins).trimEnd()}`,
  ].join('\n\n') + '\n'
}
