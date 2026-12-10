import Dexie, { type EntityTable, type Transaction } from 'dexie'
import { SEED_EXERCISES, SEED_SPLIT, SEED_TEMPLATES } from './seed'
import {
  DEFAULT_SETTINGS, type Exercise, type NutritionEntry, type PhaseEntry, type Session, type Settings, type Split, type StepDay, type Template,
  type WeighIn,
} from './types'
import { migrate } from './logic/migrate'

export class GymDB extends Dexie {
  exercises!: EntityTable<Exercise, 'id'>
  templates!: EntityTable<Template, 'id'>
  sessions!: EntityTable<Session, 'id'>
  settings!: EntityTable<Settings, 'key'>
  weighins!: EntityTable<WeighIn, 'date'>
  splits!: EntityTable<Split, 'id'>
  phases!: EntityTable<PhaseEntry, 'id'>
  nutrition!: EntityTable<NutritionEntry, 'id'>
  steps!: EntityTable<StepDay, 'date'>

  constructor(name = 'gym-tracker') {
    super(name)
    this.version(1).stores({
      exercises: 'id',
      templates: 'id, order',
      sessions: 'id, date',
      settings: 'key',
    })
    // v2: morning weigh-ins, split library, weight-goal history.
    this.version(2)
      .stores({
        weighins: 'date',
        splits: 'id',
        phases: 'id, startDate',
      })
      .upgrade(upgradeToV2)
    // v3: calories and macros. New table only, nothing existing changes.
    this.version(3).stores({ nutrition: 'id, startDate' })
    // v4: daily steps. New table only.
    this.version(4).stores({ steps: 'date' })
    this.on('populate', (tx) => {
      tx.table('exercises').bulkAdd(SEED_EXERCISES)
      tx.table('templates').bulkAdd(SEED_TEMPLATES)
      tx.table('splits').add(SEED_SPLIT)
      tx.table('settings').add({ ...DEFAULT_SETTINGS, activeSplitId: SEED_SPLIT.id })
    })
  }
}

/** Old session bodyweights → weigh-ins; existing templates → active split "Upper/Lower". */
async function upgradeToV2(tx: Transaction) {
  const [templates, sessions, settingsRow, weighins, splits] = await Promise.all([
    tx.table('templates').toArray(),
    tx.table('sessions').toArray(),
    tx.table('settings').get('settings'),
    tx.table('weighins').toArray(),
    tx.table('splits').toArray(),
  ])
  const settings: Settings = { ...DEFAULT_SETTINGS, ...(settingsRow ?? {}), key: 'settings' }
  const r = migrate({ templates, sessions, settings, weighins, splits }, true)
  await tx.table('weighins').bulkAdd(r.newWeighins)
  await tx.table('splits').bulkPut([...r.newSplits, ...r.splitUpdates])
  await tx.table('settings').put(r.settings)
}

export const db = new GymDB()

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...(await db.settings.get('settings')) }
}

export async function updateSettings(patch: Partial<Settings>) {
  const current = await getSettings()
  await db.settings.put({ ...current, ...patch, key: 'settings' })
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return Date.now().toString(36) + Math.random().toString(36).slice(2)
}
