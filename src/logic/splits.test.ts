import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { db, getSettings } from '../db'
import type { Session } from '../types'
import { nextTemplate } from './data'
import {
  activateSplit, activeSplit, addTemplate, copySplit, createSplit, deleteSplit, deleteTemplate, moveTemplate, splitTemplates,
} from './splits'

const done = (id: string, date: string, templateId: string): Session => ({
  id, date, finishedAt: date, templateId, templateName: id, templateKind: 'upper', bodyweight: null, deload: false,
  notes: '', entries: [],
})

async function nextUp() {
  const [splits, templates, sessions, settings] = await Promise.all([
    db.splits.toArray(), db.templates.toArray(), db.sessions.toArray(), getSettings(),
  ])
  return nextTemplate(splitTemplates(activeSplit(splits, settings), templates), sessions, settings.activeSince)?.name
}

describe('split library', () => {
  it('copies a split with its own copies of the sessions', async () => {
    await db.open()
    const copy = (await copySplit('upper_lower'))!
    expect(copy.name).toBe('Upper/Lower (copy)')
    expect(copy.weeklyTarget).toBe(4)
    const templates = splitTemplates(copy, await db.templates.toArray())
    expect(templates.map((t) => t.name)).toEqual(['Upper A', 'Lower A', 'Upper B', 'Lower B'])
    expect(templates.some((t) => ['upper_a', 'lower_a', 'upper_b', 'lower_b'].includes(t.id))).toBe(false)
    // Editing the copy leaves the original alone
    await db.templates.update(templates[0].id, { name: 'Push A' })
    expect((await db.templates.get('upper_a'))?.name).toBe('Upper A')
  })

  it('switching splits restarts the rotation at the new split’s first session; switching back restarts too', async () => {
    await db.sessions.add(done('s1', '2026-11-02T18:00:00.000Z', 'upper_a'))
    expect(await nextUp()).toBe('Lower A')

    const ppl = await createSplit('PPL')
    const push = await addTemplate(ppl.id)
    const pull = await addTemplate(ppl.id)
    await db.templates.update(push.id, { name: 'Push', inRotation: true })
    await db.templates.update(pull.id, { name: 'Pull', inRotation: true })
    await activateSplit(ppl.id, new Date('2026-11-03T08:00:00.000Z'))
    expect(await nextUp()).toBe('Push')
    await db.sessions.add(done('s2', '2026-11-03T18:00:00.000Z', push.id))
    expect(await nextUp()).toBe('Pull')

    await activateSplit('upper_lower', new Date('2026-11-04T08:00:00.000Z'))
    expect(await nextUp()).toBe('Upper A') // not Lower A: the rotation restarted
  })

  it('reorders, removes sessions, and only deletes splits that are not active', async () => {
    await moveTemplate('upper_lower', 'lower_a', -1)
    expect((await db.splits.get('upper_lower'))?.templateIds).toEqual(['lower_a', 'upper_a', 'upper_b', 'lower_b'])
    await deleteTemplate('lower_b')
    expect((await db.splits.get('upper_lower'))?.templateIds).toEqual(['lower_a', 'upper_a', 'upper_b'])

    expect(await deleteSplit('upper_lower')).toBe(false) // active
    const ppl = (await db.splits.toArray()).find((s) => s.name === 'PPL')!
    expect(await deleteSplit(ppl.id)).toBe(true)
    expect(await db.splits.get(ppl.id)).toBeUndefined()
    expect(await db.templates.bulkGet(ppl.templateIds)).toEqual([undefined, undefined])
    expect(await db.sessions.count()).toBe(2) // past workouts kept
  })
})
