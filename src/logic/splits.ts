// Split library: each split owns its sessions (templates) in rotation order.
import { db, getSettings, newId, updateSettings } from '../db'
import type { Settings, Split, Template } from '../types'

/** A split's templates in rotation order (missing ids skipped). */
export function splitTemplates(split: Split | undefined, templates: Template[]): Template[] {
  if (!split) return []
  return split.templateIds.map((id) => templates.find((t) => t.id === id)).filter((t): t is Template => !!t)
}

/** The active split (falls back to the first one if the setting points nowhere). */
export function activeSplit(splits: Split[], settings: Settings): Split | undefined {
  return splits.find((s) => s.id === settings.activeSplitId) ?? splits[0]
}

/** Which split a template belongs to. */
export function splitOf(templateId: string, splits: Split[]): Split | undefined {
  return splits.find((s) => s.templateIds.includes(templateId))
}

export async function createSplit(name = 'New split'): Promise<Split> {
  const split: Split = { id: newId(), name, weeklyTarget: 4, templateIds: [] }
  await db.splits.add(split)
  return split
}

/** Copies a split and its sessions (new copies, so editing one doesn't change the other). */
export async function copySplit(id: string): Promise<Split | undefined> {
  return db.transaction('rw', db.splits, db.templates, async () => {
    const src = await db.splits.get(id)
    if (!src) return undefined
    const templates = (await db.templates.bulkGet(src.templateIds)).filter((t): t is Template => !!t)
    const copies = templates.map((t) => ({
      ...structuredClone(t),
      id: newId(),
      slots: t.slots.map((sl) => ({ ...structuredClone(sl), id: newId() })),
    }))
    await db.templates.bulkAdd(copies)
    const split: Split = {
      id: newId(),
      name: `${src.name} (copy)`,
      weeklyTarget: src.weeklyTarget,
      templateIds: copies.map((t) => t.id),
    }
    await db.splits.add(split)
    return split
  })
}

/** Deletes a split that isn't active, with its sessions. Past workouts keep their names. */
export async function deleteSplit(id: string): Promise<boolean> {
  const settings = await getSettings()
  if (settings.activeSplitId === id) return false
  await db.transaction('rw', db.splits, db.templates, async () => {
    const split = await db.splits.get(id)
    if (!split) return
    await db.templates.bulkDelete(split.templateIds)
    await db.splits.delete(id)
  })
  return true
}

/** Makes a split active and restarts the rotation at its first session. */
export async function activateSplit(id: string, now = new Date()) {
  await updateSettings({ activeSplitId: id, activeSince: now.toISOString() })
}

/** Adds a blank session to a split and returns it. */
export async function addTemplate(splitId: string): Promise<Template> {
  return db.transaction('rw', db.splits, db.templates, async () => {
    const split = await db.splits.get(splitId)
    const t: Template = {
      id: newId(),
      name: 'New session',
      kind: 'other',
      order: split?.templateIds.length ?? 0,
      inRotation: false,
      slots: [],
    }
    await db.templates.add(t)
    if (split) await db.splits.update(splitId, { templateIds: [...split.templateIds, t.id] })
    return t
  })
}

export async function deleteTemplate(id: string) {
  await db.transaction('rw', db.splits, db.templates, async () => {
    await db.templates.delete(id)
    const owners = (await db.splits.toArray()).filter((s) => s.templateIds.includes(id))
    for (const s of owners) await db.splits.update(s.id, { templateIds: s.templateIds.filter((x) => x !== id) })
  })
}

/** Moves a session up/down within its split's rotation order. */
export async function moveTemplate(splitId: string, templateId: string, dir: -1 | 1) {
  await db.transaction('rw', db.splits, db.templates, async () => {
    const split = await db.splits.get(splitId)
    if (!split) return
    const ids = [...split.templateIds]
    const idx = ids.indexOf(templateId)
    const j = idx + dir
    if (idx < 0) return
    if (j < 0 || j >= ids.length) return
    ;[ids[idx], ids[j]] = [ids[j], ids[idx]]
    await db.splits.update(splitId, { templateIds: ids })
    // Keep the legacy `order` field in step for anything still reading it.
    await Promise.all(ids.map((tid, i) => db.templates.update(tid, { order: i })))
  })
}
