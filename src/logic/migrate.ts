// Upgrading v1 data (database or backup file) to v2: weigh-ins and splits.
import { UPPER_LOWER_SPLIT_ID } from '../seed'
import { DEFAULT_SETTINGS, type Session, type Settings, type Split, type Template, type WeighIn } from '../types'
import { dayKey } from './calc'

export interface MigrateInput {
  templates: Template[]
  sessions: Session[]
  settings: Settings
  weighins: WeighIn[]
  splits: Split[]
}

export interface MigrateResult {
  newWeighins: WeighIn[] // to add (never replaces an existing weigh-in)
  newSplits: Split[] // to add
  splitUpdates: Split[] // existing splits that were repaired
  settings: Settings
}

/**
 * - `fromV1`: each old session's typed-in bodyweight becomes the weigh-in for that (local) day,
 *   unless that day already has one (earliest session of the day wins).
 * - No splits yet: all templates go into a new active split "Upper/Lower" in their old rotation order,
 *   with the old weekly target (4 by default).
 * - Templates that belong to no split are added to the active split (keeps data reachable).
 * - The active split is always set to an existing split.
 */
export function migrate(input: MigrateInput, fromV1: boolean): MigrateResult {
  const { templates, sessions, weighins } = input
  const settings: Settings = { ...DEFAULT_SETTINGS, ...input.settings, key: 'settings' }

  const newWeighins: WeighIn[] = []
  if (fromV1) {
    const taken = new Set(weighins.map((w) => w.date))
    for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) {
      if (!s.bodyweight || !(s.bodyweight > 0)) continue
      const day = dayKey(new Date(s.date))
      if (taken.has(day)) continue
      taken.add(day)
      newWeighins.push({ date: day, weight: s.bodyweight })
    }
  }

  const newSplits: Split[] = []
  const splitUpdates: Split[] = []
  let splits = input.splits.map((s) => ({ ...s, templateIds: [...s.templateIds] }))
  if (splits.length === 0) {
    const split: Split = {
      id: UPPER_LOWER_SPLIT_ID,
      name: 'Upper/Lower',
      weeklyTarget: settings.weeklyTarget > 0 ? settings.weeklyTarget : 4,
      templateIds: [...templates].sort((a, b) => a.order - b.order).map((t) => t.id),
    }
    newSplits.push(split)
    splits = [split]
    settings.activeSplitId = split.id
  }

  if (!splits.some((s) => s.id === settings.activeSplitId)) settings.activeSplitId = splits[0].id
  const active = splits.find((s) => s.id === settings.activeSplitId)!

  // Repair: drop ids of deleted templates; put orphaned templates in the active split.
  const templateIds = new Set(templates.map((t) => t.id))
  const owned = new Set<string>()
  for (const s of splits) {
    const kept = s.templateIds.filter((id) => templateIds.has(id) && !owned.has(id))
    kept.forEach((id) => owned.add(id))
    if (kept.length !== s.templateIds.length) {
      s.templateIds = kept
      if (!newSplits.includes(s)) splitUpdates.push(s)
    }
  }
  const orphans = [...templates].sort((a, b) => a.order - b.order).filter((t) => !owned.has(t.id))
  if (orphans.length > 0) {
    active.templateIds.push(...orphans.map((t) => t.id))
    if (!newSplits.includes(active) && !splitUpdates.includes(active)) splitUpdates.push(active)
  }

  return { newWeighins, newSplits, splitUpdates, settings }
}
