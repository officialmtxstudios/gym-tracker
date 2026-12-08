import { describe, expect, it } from 'vitest'
import { SEED_EXERCISES } from '../seed'
import type { PhaseEntry, Session, WeighIn } from '../types'
import { bodyweightOn, bodyweights, liftHistory, sortWeighins } from './calc'
import { chartWeeks, parseWeight, weeklyAverages, weightStatus, weightSummary } from './weight'

const w = (date: string, weight: number): WeighIn => ({ date, weight })
/** Weigh-ins on the given days of a Mon-based week (0 = Monday). */
const week = (monday: string, weights: number[]): WeighIn[] =>
  weights.map((x, i) => {
    const d = new Date(`${monday}T12:00`)
    d.setDate(d.getDate() + i)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    return w(key, x)
  })
const cut = (rate: number, startDate = '2026-01-01'): PhaseEntry => ({ id: `c${rate}`, phase: 'cut', rate, startDate })
const NOW = new Date('2026-11-25T09:00') // Wednesday; this week starts Mon Nov 23

describe('weekly averages', () => {
  it('averages Mon–Sun and only counts weeks with 4+ weigh-ins', () => {
    const ws = [...week('2026-11-09', [200, 201, 199, 200]), ...week('2026-11-16', [199, 199, 198])]
    const [a, b] = weeklyAverages(ws, [], NOW)
    expect(a).toMatchObject({ week: '2026-11-09', avg: 200, count: 4, counted: true, change: null })
    expect(b).toMatchObject({ week: '2026-11-16', avg: 198.7, count: 3, counted: false, change: null })
  })
  it('compares each counted week with the previous counted week', () => {
    const ws = [
      ...week('2026-11-02', [201, 201, 201, 201]),
      ...week('2026-11-09', [200, 200, 200, 200, 200]),
      ...week('2026-11-16', [150, 150]), // partial: skipped for comparisons
      ...week('2026-11-23', [199, 199.5, 198.5, 199]),
    ]
    const rows = weeklyAverages(ws, [cut(1)], NOW)
    expect(rows.map((r) => r.change)).toEqual([null, -1, null, -0.5]) // 199 vs 200, 2 weeks apart → −0.5/wk
    expect(rows[3].prevWeek).toBe('2026-11-09')
    expect(rows[3].current).toBe(true)
    expect(rows.map((r) => r.status)).toEqual([null, 'on-track', null, 'too-slow'])
  })
  it('judges each week by the goal in effect at the end of that week', () => {
    const ws = [...week('2026-11-02', [201, 201, 201, 201]), ...week('2026-11-09', [200, 200, 200, 200])]
    const phases = [cut(0.25, '2026-01-01'), { ...cut(1, '2026-11-15'), id: 'later' }]
    expect(weeklyAverages(ws, phases, NOW)[1].status).toBe('on-track') // −1 vs cut 1 (from Sun Nov 15)
    expect(weeklyAverages(ws, [cut(0.25)], NOW)[1].status).toBe('too-fast')
    expect(weeklyAverages(ws, [], NOW)[1].status).toBeNull()
  })
})

describe('on-track status', () => {
  it('cut: within ±0.25 lb of the goal, else too slow / too fast', () => {
    expect(weightStatus(-1, 'cut', 1)).toBe('on-track')
    expect(weightStatus(-0.75, 'cut', 1)).toBe('on-track')
    expect(weightStatus(-1.25, 'cut', 1)).toBe('on-track')
    expect(weightStatus(-0.7, 'cut', 1)).toBe('too-slow')
    expect(weightStatus(0.3, 'cut', 0.5)).toBe('too-slow') // gaining on a cut
    expect(weightStatus(-1.3, 'cut', 1)).toBe('too-fast')
  })
  it('bulk: direction-aware', () => {
    expect(weightStatus(0.5, 'bulk', 0.5)).toBe('on-track')
    expect(weightStatus(0.2, 'bulk', 0.5)).toBe('too-slow')
    expect(weightStatus(-0.1, 'bulk', 0.25)).toBe('too-slow')
    expect(weightStatus(0.8, 'bulk', 0.5)).toBe('too-fast')
  })
  it('maintain: within ±0.5 lb a week, else gaining / losing', () => {
    expect(weightStatus(0.5, 'maintain', 0)).toBe('on-track')
    expect(weightStatus(-0.4, 'maintain', 0)).toBe('on-track')
    expect(weightStatus(0.6, 'maintain', 0)).toBe('gaining')
    expect(weightStatus(-0.6, 'maintain', 0)).toBe('losing')
  })
  it('Home status uses the latest compared week (this or last week) against the current goal', () => {
    const ws = [...week('2026-11-09', [201, 201, 201, 201]), ...week('2026-11-16', [200, 200, 200, 200]), w('2026-11-25', 199)]
    const phases = [{ ...cut(1, '2026-11-25'), id: 'today' }] // goal set today
    const sum = weightSummary(ws, phases, NOW)
    expect(sum.today?.weight).toBe(199)
    expect(sum.thisWeek).toMatchObject({ count: 1, counted: false })
    expect(sum.lastCompared?.week).toBe('2026-11-16')
    expect(sum.status).toBe('on-track')
    // A month later with no new full weeks there's no current status.
    expect(weightSummary(ws, phases, new Date('2026-12-28T09:00')).status).toBeNull()
  })
  it('chart weeks include empty weeks and end with the current week', () => {
    const ws = [...week('2026-11-02', [201, 201, 201, 201])]
    const cw = chartWeeks(weeklyAverages(ws, [], NOW), [cut(1)], NOW, 12)
    expect(cw.map((c) => c.week)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'])
    expect(cw.map((c) => !!c.data)).toEqual([true, false, false, false])
    expect(cw[0].phase?.phase).toBe('cut')
  })
  it('parses typed weights', () => {
    expect(parseWeight('198,4')).toBe(198.4)
    expect(parseWeight(' 201 ')).toBe(201)
    expect(parseWeight('')).toBeNull()
    expect(parseWeight('12')).toBeNull()
    expect(parseWeight('abc')).toBeNull()
  })
})

describe('workout bodyweight lookup', () => {
  const ws = sortWeighins([w('2026-11-10', 200), w('2026-11-03', 202), w('2026-11-12', 199)])
  it("uses that day's weigh-in, else the most recent earlier one, else the earliest", () => {
    expect(bodyweightOn('2026-11-10', ws)?.weight).toBe(200)
    expect(bodyweightOn('2026-11-11', ws)).toEqual({ date: '2026-11-10', weight: 200 })
    expect(bodyweightOn('2026-12-01', ws)?.weight).toBe(199)
    expect(bodyweightOn('2026-10-01', ws)?.weight).toBe(202) // before any weigh-in → earliest known
    expect(bodyweightOn('2026-11-10', [])).toBeNull()
  })

  const pullups = (id: string, date: string, bodyweight: number | null = null): Session => ({
    id, date: new Date(date).toISOString(), finishedAt: new Date(date).toISOString(), templateId: 'upper_a',
    templateName: 'Upper A', templateKind: 'upper', bodyweight, deload: false, notes: '',
    entries: [{ id: `${id}e`, exerciseId: 'pullup', slotId: null, repMin: 5, repMax: 8, notes: '', skipped: false,
      sets: [{ weight: 25, reps: 5, rir: null, done: true }] }],
  })
  it('pull-up loads use the weigh-ins (evening workout, same local day)', () => {
    const s1 = pullups('a', '2026-11-10T19:00')
    const s2 = pullups('b', '2026-11-11T19:00', 250) // old typed-in value is ignored once weigh-ins exist
    expect([...bodyweights([s1, s2], ws).values()]).toEqual([200, 200])
    const pts = liftHistory([s1, s2], SEED_EXERCISES.find((e) => e.id === 'pullup')!, ws)
    expect(pts.map((p) => p.volume)).toEqual([225 * 5, 225 * 5])
  })
  it('falls back to bodyweights typed into old workouts when there are no weigh-ins', () => {
    const s1 = pullups('a', '2026-11-10T19:00', 180)
    const s2 = pullups('b', '2026-11-11T19:00')
    expect([...bodyweights([s1, s2]).values()]).toEqual([180, 180])
  })
})
