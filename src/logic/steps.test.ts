import { describe, expect, it } from 'vitest'
import type { NutritionEntry, Session } from '../types'
import { SEED_EXERCISES } from '../seed'
import { buildAiExport } from './ai-export'
import { parseSteps } from './steps'

const TODAY = '2026-12-09'

describe('pasted steps', () => {
  it('reads one total per day and leaves out today', () => {
    expect(parseSteps('2026-12-07 8234\n2026-12-08 10,412.6\n2026-12-09 1200', TODAY)).toEqual([
      { date: '2026-12-07', steps: 8234 },
      { date: '2026-12-08', steps: 10413 },
    ])
  })
  it('copes with the ways an iPhone may write the date', () => {
    for (const line of [
      '2026-12-08T00:00:00-07:00 8234',
      '2026-12-08T00:00:00Z 8234 count',
      'Dec 8, 2026 at 12:00\u202fAM 8,234',
      'December 8, 2026 8234 steps',
      '12/8/26, 12:00 AM 8234',
      '12/8/2026 8234',
      '8234 2026-12-08',
    ])
      expect(parseSteps(line, TODAY), line).toEqual([{ date: '2026-12-08', steps: 8234 }])
  })
  it('drops the oldest day of a long paste, because it may be cut off', () => {
    const days = parseSteps(Array.from({ length: 9 }, (_, i) => `2026-11-${10 + i} ${1000 + i}`).join('\n'), TODAY)
    expect(days).toHaveLength(8)
    expect(days[0]).toEqual({ date: '2026-11-11', steps: 1001 })
  })
  it('says what is wrong instead of saving bad numbers', () => {
    expect(() => parseSteps('2026-12-08 400\n2026-12-08 900', TODAY)).toThrow(/Group by/)
    expect(() => parseSteps('hello there', TODAY)).toThrow(/starts with “hello there”/)
    expect(() => parseSteps('  ', TODAY)).toThrow(/no copied text/)
    expect(() => parseSteps('2026-12-09 900', TODAY)).toThrow(/only today/)
    expect(() => parseSteps('2026-13-40 900', TODAY)).toThrow(/no steps found/)
  })
})

describe('Export for AI', () => {
  const session = (day: number, hour: number): Session => ({
    id: `s${day}`, date: new Date(2026, 11, day, hour).toISOString(), finishedAt: new Date(2026, 11, day, hour + 1).toISOString(),
    templateId: 'upper_a', templateName: 'Upper A', templateKind: 'upper', bodyweight: null, deload: false, notes: 'felt\n good',
    entries: [
      { id: 'e', exerciseId: 'bench', slotId: null, repMin: 4, repMax: 6, notes: '', skipped: false, sets: [{ weight: 205, reps: 5, rir: 2, done: true }] },
      {
        id: 'p', exerciseId: 'pullup', slotId: null, repMin: 4, repMax: 6, notes: 'easy grip', skipped: false,
        sets: [{ weight: 25, reps: 5, rir: null, done: true }, { weight: 0, reps: 6, rir: null, done: true }, { weight: 0, reps: 6, rir: null, done: false }],
      },
      // a 1 second sled time is a mis-tap, so it's left out
      { id: 'q', exerciseId: 'sled', slotId: null, repMin: 0, repMax: 0, notes: '', skipped: false, sets: [], sled: { weight: 180, format: '4 x 25 m', timeSec: 1, startedAt: null, done: true } },
    ],
  })
  const nutrition: NutritionEntry[] = [
    { id: 'a', startDate: '2026-12-02', calories: 2400, protein: 30, carbs: 40, fat: 30 },
    { id: 'b', startDate: '2026-12-08', calories: 2000, protein: 40, carbs: 30, fat: 30 },
  ]
  const out = buildAiExport(
    {
      sessions: [session(3, 21), { ...session(5, 9), bodyweight: 188, entries: [] }, { ...session(9, 9), finishedAt: null }],
      exercises: SEED_EXERCISES,
      weighins: [{ date: '2026-12-01', weight: 190 }, { date: '2026-12-03', weight: 189 }, { date: '2026-12-05', weight: 188 }],
      phases: [{ id: 'p', phase: 'cut', rate: 1, startDate: '2026-12-01' }],
      nutrition,
      steps: [{ date: '2026-11-20', steps: 1 }, { date: '2026-12-02', steps: 8000 }, { date: '2026-12-03', steps: 10001 }],
    },
    new Date(2026, 11, 9, 12),
  )
  const day = (d: string) => out.trim().split('\n\n').find((b) => b.startsWith(d))
  it('puts everything about a day together, from the first thing logged to today', () => {
    expect(day('2026-12-01')).toBe('2026-12-01 Tue: weight 190 lb, no workout')
    expect(day('2026-12-02')).toBe('2026-12-02 Wed: 2400 kcal (protein 180 g, carbs 240 g, fat 80 g), 8000 steps, no workout')
    expect(day('2026-12-03')).toBe( // a 9 pm workout stays on its own day
      [
        '2026-12-03 Thu: weight 189 lb, 2400 kcal (protein 180 g, carbs 240 g, fat 80 g), 10001 steps',
        '  Workout: Upper A',
        '  - Flat bench press: 205 x 5 (RIR 2) (est. 1RM 239.2)',
        '  - Weighted pull-up: +25 x 5, +0 x 6 (est. 1RM 249.7) [note: easy grip]',
        '  - Sled push/pull: 180 lb, 4 x 25 m',
        '  Workout note: felt good',
      ].join('\n'),
    )
    expect(day('2026-12-05')).toBe('2026-12-05 Sat: weight 188 lb (logged at a workout), 2400 kcal (protein 180 g, carbs 240 g, fat 80 g)\n  Workout: Upper A (no sets were ticked as done)\n  Workout note: felt good')
    expect(day('2026-12-09')).toBe('2026-12-09 Wed: 2000 kcal (protein 200 g, carbs 150 g, fat 67 g), no workout') // unfinished workout isn't listed
    expect(day('2026-11-20')).toBeUndefined()
  })
  it('adds weekly averages, goals and the accuracy note', () => {
    expect(out).toContain('2026-11-30,189,3,2400,5,9001,2,2')
    expect(out).toContain('2026-12-01,cut,-1')
    expect(out).toContain('off by about 10%')
  })
  it('still works with an empty app', () => {
    const empty = { sessions: [], exercises: [], weighins: [], phases: [], nutrition: [], steps: [] }
    expect(buildAiExport(empty, new Date(2026, 11, 9))).toContain('None set.')
  })
})
