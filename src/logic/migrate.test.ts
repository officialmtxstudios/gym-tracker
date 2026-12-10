import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { GymDB } from '../db'
import { SEED_EXERCISES, SEED_TEMPLATES } from '../seed'
import { DEFAULT_SETTINGS, type Session, type Settings } from '../types'
import { parseBackup } from './backup'
import { nextTemplate } from './data'
import { migrate } from './migrate'
import { splitTemplates } from './splits'

// v1 settings had no split fields.
const V1_SETTINGS = {
  key: 'settings', restTimerOn: true, restMainSec: 180, restOtherSec: 120, weeklyTarget: 4, stallWeeks: 3, lastBackupAt: null,
} as unknown as Settings

const s = (id: string, date: string, templateId: string, bodyweight: number | null): Session => {
  const t = SEED_TEMPLATES.find((x) => x.id === templateId)!
  return {
    id, date: new Date(date).toISOString(), finishedAt: new Date(date).toISOString(), templateId,
    templateName: t.name, templateKind: t.kind, bodyweight, deload: false, notes: '', entries: [],
  }
}
// Evening workouts in local time (the day key is the local day, not the UTC one).
const V1_SESSIONS = [
  s('a', '2026-11-03T19:00', 'upper_a', 214),
  s('b', '2026-11-04T19:00', 'lower_a', 214.5),
  s('c', '2026-11-04T21:00', 'upper_b', 216), // second workout that day → first one's weight wins
  s('d', '2026-11-06T19:00', 'lower_b', null),
  s('e', '2026-11-07T19:00', 'upper_a', 213),
]
// Old templates stored in a shuffled array but with the rotation in `order`.
const V1_TEMPLATES = [SEED_TEMPLATES[3], SEED_TEMPLATES[1], SEED_TEMPLATES[0], SEED_TEMPLATES[2]]

describe('migration from v1', () => {
  it('turns old workout bodyweights into weigh-ins and the templates into the active Upper/Lower split', () => {
    const r = migrate(
      { templates: V1_TEMPLATES, sessions: V1_SESSIONS, settings: V1_SETTINGS, weighins: [{ date: '2026-11-07', weight: 212 }], splits: [] },
      true,
    )
    expect(r.newWeighins).toEqual([
      { date: '2026-11-03', weight: 214 },
      { date: '2026-11-04', weight: 214.5 },
      // Nov 7 already had a weigh-in → kept, not replaced
    ])
    expect(r.newSplits).toEqual([
      { id: 'upper_lower', name: 'Upper/Lower', weeklyTarget: 4, templateIds: ['upper_a', 'lower_a', 'upper_b', 'lower_b'] },
    ])
    expect(r.settings.activeSplitId).toBe('upper_lower')
    expect(r.settings.activeSince).toBeNull() // rotation carries on from history
  })

  it('does nothing more when run again on already-migrated data', () => {
    const first = migrate({ templates: V1_TEMPLATES, sessions: V1_SESSIONS, settings: V1_SETTINGS, weighins: [], splits: [] }, true)
    const again = migrate(
      { templates: V1_TEMPLATES, sessions: V1_SESSIONS, settings: first.settings, weighins: first.newWeighins, splits: first.newSplits },
      false,
    )
    expect(again.newWeighins).toEqual([])
    expect(again.newSplits).toEqual([])
    expect(again.splitUpdates).toEqual([])
  })

  it('upgrades an old v1 backup file on restore', () => {
    const file = JSON.stringify({
      app: 'gym-tracker', version: 1, exportedAt: '2026-11-08T00:00:00.000Z',
      exercises: SEED_EXERCISES, templates: V1_TEMPLATES, sessions: V1_SESSIONS, settings: { ...V1_SETTINGS, weeklyTarget: 3 },
    })
    const d = parseBackup(file)
    expect(d.version).toBe(4)
    expect(d.fromVersion).toBe(1)
    expect(d.migratedWeighins).toBe(3)
    expect(d.weighins.map((w) => w.date)).toEqual(['2026-11-03', '2026-11-04', '2026-11-07'])
    expect(d.splits[0]).toMatchObject({ name: 'Upper/Lower', weeklyTarget: 3 }) // keeps the old weekly target
    expect(d.phases).toEqual([])
    expect(d.sessions).toEqual(V1_SESSIONS) // sessions untouched, old bodyweights still readable
    const plan = splitTemplates(d.splits[0], d.templates)
    expect(nextTemplate(plan, d.sessions, d.settings.activeSince)?.id).toBe('lower_a') // after Upper A on Nov 7
  })

  it('rejects backups from a newer app version with a clear message', () => {
    expect(() => parseBackup('{"app":"gym-tracker","version":5,"exercises":[],"templates":[],"sessions":[]}')).toThrow(/newer version/)
  })

  it('upgrades an existing v1 database in place', async () => {
    const name = 'gym-v1-upgrade-test'
    const old = new Dexie(name)
    old.version(1).stores({ exercises: 'id', templates: 'id, order', sessions: 'id, date', settings: 'key' })
    await old.open()
    await old.table('exercises').bulkAdd(SEED_EXERCISES)
    await old.table('templates').bulkAdd(V1_TEMPLATES)
    await old.table('sessions').bulkAdd(V1_SESSIONS)
    await old.table('settings').add(V1_SETTINGS)
    old.close()

    const db = new GymDB(name)
    await db.open()
    expect(db.verno).toBe(4)
    expect((await db.weighins.toArray()).map((w) => [w.date, w.weight])).toEqual([
      ['2026-11-03', 214],
      ['2026-11-04', 214.5],
      ['2026-11-07', 213],
    ])
    const splits = await db.splits.toArray()
    expect(splits.map((x) => [x.name, x.weeklyTarget, x.templateIds])).toEqual([
      ['Upper/Lower', 4, ['upper_a', 'lower_a', 'upper_b', 'lower_b']],
    ])
    const settings = (await db.settings.get('settings'))!
    expect(settings.activeSplitId).toBe('upper_lower')
    expect(settings.restMainSec).toBe(DEFAULT_SETTINGS.restMainSec) // other settings kept
    expect(await db.sessions.count()).toBe(V1_SESSIONS.length)
    expect(await db.templates.count()).toBe(4)
    db.close()
  })

  it('adds nutrition and steps to an existing v2 database without touching anything else', async () => {
    const name = 'gym-v2-upgrade-test'
    const old = new Dexie(name)
    old.version(2).stores({
      exercises: 'id', templates: 'id, order', sessions: 'id, date', settings: 'key',
      weighins: 'date', splits: 'id', phases: 'id, startDate',
    })
    await old.open()
    const split = { id: 'mine', name: 'My split', weeklyTarget: 5, templateIds: V1_TEMPLATES.map((t) => t.id) }
    await old.table('templates').bulkAdd(V1_TEMPLATES)
    await old.table('sessions').bulkAdd(V1_SESSIONS)
    await old.table('splits').add(split)
    await old.table('weighins').add({ date: '2026-12-01', weight: 190.2 })
    await old.table('phases').add({ id: 'p', phase: 'cut', rate: 1, startDate: '2026-12-01' })
    old.close()

    const db = new GymDB(name)
    await db.open()
    expect(db.verno).toBe(4)
    expect(await db.nutrition.count()).toBe(0)
    expect(await db.steps.count()).toBe(0)
    expect(await db.sessions.count()).toBe(V1_SESSIONS.length)
    expect(await db.splits.toArray()).toEqual([split]) // the v1 → v2 step didn't run again
    expect(await db.weighins.toArray()).toEqual([{ date: '2026-12-01', weight: 190.2 }])
    expect(await db.phases.count()).toBe(1)
    db.close()
  })

  it('a brand-new database starts with the Upper/Lower split active', async () => {
    const db = new GymDB('gym-fresh-test')
    await db.open()
    expect((await db.splits.toArray()).map((x) => x.name)).toEqual(['Upper/Lower'])
    expect((await db.settings.get('settings'))?.activeSplitId).toBe('upper_lower')
    expect(await db.weighins.count()).toBe(0)
    db.close()
  })
})
