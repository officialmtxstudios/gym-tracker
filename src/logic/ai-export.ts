// "Export for AI": one text file with everything about a day in one place, and an explanation the AI reads first.
import type { Entry, Exercise, Session } from '../types'
import { csvCell } from './backup'
import { bodyweights, epley, fmtNum, fmtTime, loadFor, round1, sledTime } from './calc'
import { dayLogs, type DayLog, type ExportData } from './days'
import { parseDay, weekOf } from './weight'

const NOTES = `HOW TO READ THIS
- Units are lb and calories (kcal). Dates are year-month-day. Weeks start on Monday.
- DAY BY DAY has everything for a date together: weight, calories, macros, steps, then the workout if there was one.
- Weight is a morning weigh-in, before eating, unless it says it was logged at a workout (those are rougher). Daily weight jumps around with water and food, so judge the weekly averages.
- Calories and macros are the daily target being followed at the time. They are set once and change only now and then; this is not a food log.
- Macros can be off by about 10% on any given day. Do not read anything into small macro differences.
- In the first week after a calorie change, weight change is mostly water.
- Steps are daily totals from the iPhone. Today is left out because the day is not finished.
- Sets are written as weight x reps. Barbell weight is the total including the bar, dumbbell weight is per hand, and a + means weight added on top of bodyweight (pull-ups and dips).
- RIR is reps left in the tank. Est. 1RM is the estimated one-rep max from the best set (Epley formula, sets of 1-10 reps only); for pull-ups and dips it includes bodyweight.
- Deload sessions are light on purpose. Leave them out when judging strength.
- Only sets ticked as done are listed, so a workout with few or no sets may just not have been fully logged.
- Timing alone does not prove a cause: sleep, stress and training changes matter too and are not in this file.`

const table = (header: string[], rows: (string | number | null)[][]) =>
  [header.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n')

const mean = (xs: number[]) => (xs.length ? xs.reduce((n, x) => n + x, 0) / xs.length : null)
const rounded = (n: number | null, f: (n: number) => number) => (n === null ? null : f(n))
const oneLine = (s: string) => s.trim().replace(/\s+/g, ' ')

function entryLine(e: Entry, ex: Exercise | undefined, bw: number | null): string | null {
  if (e.skipped) return null
  const name = ex?.name ?? e.exerciseId
  const notes = e.notes.trim() ? ` [note: ${oneLine(e.notes)}]` : ''
  if (ex?.kind === 'sled') {
    if (!e.sled?.done) return null
    const time = sledTime(e.sled)
    return `${name}: ${fmtNum(e.sled.weight)} lb, ${e.sled.format}${time ? `, total time ${fmtTime(time)}` : ''}${notes}`
  }
  const kind = ex?.kind ?? 'barbell'
  const done = e.sets.filter((s) => s.done)
  if (done.length === 0) return null
  const sets = done.map((s) => {
    const rir = s.rir === null ? '' : ` (RIR ${s.rir >= 4 ? '4+' : s.rir})`
    return `${kind === 'weighted_bw' ? '+' : ''}${fmtNum(s.weight)} x ${s.reps}${rir}`
  })
  const best = Math.max(...done.map((s) => epley(loadFor(kind, s.weight, bw), s.reps) ?? 0))
  // Without a bodyweight, a pull-up's max would only count the added weight.
  const max = best > 0 && !(kind === 'weighted_bw' && bw === null) ? ` (est. 1RM ${round1(best)})` : ''
  return `${name}: ${sets.join(', ')}${max}${notes}`
}

function dayBlock(d: DayLog, exercises: Exercise[], bws: Map<string, number | null>): string {
  const facts = [
    d.weight !== null && `weight ${fmtNum(d.weight)} lb${d.weightFromWorkout ? ' (logged at a workout)' : ''}`,
    d.food && `${d.food.calories} kcal (protein ${d.food.protein} g, carbs ${d.food.carbs} g, fat ${d.food.fat} g)`,
    d.steps !== null && `${d.steps} steps`,
    d.sessions.length === 0 && 'no workout',
  ].filter(Boolean)
  const lines = [`${d.day} ${parseDay(d.day).toLocaleDateString('en-US', { weekday: 'short' })}: ${facts.join(', ')}`]
  for (const s of d.sessions) {
    const done = s.entries.map((e) => entryLine(e, exercises.find((x) => x.id === e.exerciseId), bws.get(s.id) ?? null)).filter((l) => l !== null)
    lines.push(`  Workout: ${s.templateName}${s.deload ? ' (deload)' : ''}${done.length ? '' : ' (no sets were ticked as done)'}`)
    lines.push(...done.map((l) => `  - ${l}`))
    if (s.notes.trim()) lines.push(`  Workout note: ${oneLine(s.notes)}`)
  }
  return lines.join('\n')
}

export function buildAiExport(data: ExportData, now: Date): string {
  const days = dayLogs(data, now)
  const finished: Session[] = days.flatMap((d) => d.sessions)
  const bws = bodyweights(finished, data.weighins)

  const weeks = new Map<string, DayLog[]>()
  for (const d of days) weeks.set(weekOf(d.day), [...(weeks.get(weekOf(d.day)) ?? []), d])
  const weekRows = [...weeks].map(([week, ds]) => {
    const of = (get: (d: DayLog) => number | null | undefined) => ds.map(get).filter((x): x is number => typeof x === 'number')
    const [weight, calories, steps] = [of((d) => d.weight), of((d) => d.food?.calories), of((d) => d.steps)]
    return [
      week, rounded(mean(weight), round1), weight.length, rounded(mean(calories), Math.round), calories.length,
      rounded(mean(steps), Math.round), steps.length, ds.reduce((n, d) => n + d.sessions.length, 0),
    ]
  })

  const goals = [...data.phases]
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map((p) => [p.startDate, p.phase, p.phase === 'maintain' ? 0 : p.phase === 'cut' ? -p.rate : p.rate])

  return [
    `GYM TRACKER EXPORT\nCovers ${days[0].day} to ${days[days.length - 1].day}. Training, bodyweight, calories, macros and steps for one person.`,
    NOTES,
    `WEIGHT GOALS (each applies until the next one)\n${goals.length ? table(['start_date', 'goal', 'target_lb_per_week'], goals) : 'None set.'}`,
    `WEEKLY SUMMARY (the first and last week may be partial; blank means not recorded)\n${table(['week_of', 'avg_weight_lb', 'weigh_ins', 'avg_calories', 'days_with_calories', 'avg_steps', 'days_with_steps', 'workouts'], weekRows)}`,
    `DAY BY DAY (anything missing from a day was not recorded)\n\n${days.map((d) => dayBlock(d, data.exercises, bws)).join('\n\n')}`,
  ].join('\n\n') + '\n'
}
