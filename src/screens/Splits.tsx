import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getSettings } from '../db'
import { go } from '../router'
import type { Exercise, Split, Template } from '../types'
import {
  activateSplit, activeSplit, addTemplate, copySplit, createSplit, deleteSplit, moveTemplate, splitTemplates,
} from '../logic/splits'
import { BackButton, Header, NumInput, Sheet } from '../ui'

export default function Splits({ id }: { id?: string }) {
  return id ? <SplitPage id={id} /> : <SplitList />
}

function SplitList() {
  const splits = useLiveQuery(() => db.splits.toArray(), [])
  const templates = useLiveQuery(() => db.templates.toArray(), [])
  const settings = useLiveQuery(getSettings, [])
  const [copying, setCopying] = useState(false)
  if (!splits || !templates || !settings) return <div className="page" />
  const active = activeSplit(splits, settings)
  const sorted = [...splits].sort((a, b) => Number(b.id === active?.id) - Number(a.id === active?.id) || a.name.localeCompare(b.name))

  const add = async () => {
    const s = await createSplit()
    go(`/splits/${s.id}`)
  }
  const copy = async (sid: string) => {
    setCopying(false)
    const s = await copySplit(sid)
    if (s) go(`/splits/${s.id}`)
  }

  return (
    <div className="page">
      <Header title="Splits" left={<BackButton onClick={() => go('/plan')} label="Plan" />} />
      <section className="card">
        <ul className="list">
          {sorted.map((s) => (
            <li key={s.id}>
              <button className="row-btn split-row" onClick={() => go(`/splits/${s.id}`)}>
                <span>
                  {s.name}
                  {s.id === active?.id && <span className="active-badge">Active</span>}
                </span>
                <small>
                  {splitTemplates(s, templates)
                    .map((t) => t.name)
                    .join(' · ') || 'no sessions yet'}{' '}
                  · {s.weeklyTarget} per week
                </small>
              </button>
            </li>
          ))}
        </ul>
        <div className="btn-col">
          <button className="btn" onClick={add}>
            + New blank split
          </button>
          <button className="btn" onClick={() => setCopying(true)}>
            Copy a split…
          </button>
        </div>
      </section>
      <p className="muted small pad">
        Your active split drives Home “Next up”, the weekly target and the calendar. Switching restarts the rotation at
        the new split’s first session. Past workouts keep their names.
      </p>
      <Sheet open={copying} onClose={() => setCopying(false)} title="Copy which split?">
        <div className="btn-col">
          {sorted.map((s) => (
            <button key={s.id} className="btn" onClick={() => copy(s.id)}>
              {s.name}
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  )
}

function SplitPage({ id }: { id: string }) {
  const split = useLiveQuery(async () => (await db.splits.get(id)) ?? null, [id])
  const splits = useLiveQuery(() => db.splits.toArray(), [])
  const templates = useLiveQuery(() => db.templates.toArray(), [])
  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  const settings = useLiveQuery(getSettings, [])
  if (split === undefined || !splits || !templates || !exercises || !settings) return <div className="page" />
  if (split === null)
    return (
      <div className="page">
        <Header title="Not found" left={<BackButton onClick={() => go('/splits')} label="Splits" />} />
      </div>
    )
  const isActive = activeSplit(splits, settings)?.id === split.id
  const first = splitTemplates(split, templates).find((t) => t.inRotation)

  const makeActive = async () => {
    if (!confirm(`Make “${split.name}” your active split? The rotation restarts at ${first ? first.name : 'its first session'}.`)) return
    await activateSplit(split.id)
    go('/plan')
  }
  const remove = async () => {
    if (!confirm(`Delete the split “${split.name}” and its sessions? Past workouts are kept.`)) return
    await deleteSplit(split.id)
    go('/splits')
  }

  return (
    <div className="page">
      <Header title="Edit split" left={<BackButton onClick={() => go('/splits')} label="Splits" />} />
      <section className="card split-card">
        {isActive && <p className="active-note">This is your active split.</p>}
        <SplitEditor key={split.id} split={split} templates={templates} exercises={exercises} editableName />
      </section>
      {!isActive && (
        <>
          <button className="btn wide primary big" onClick={makeActive}>
            Make active
          </button>
          <button className="btn wide danger-text" onClick={remove}>
            Delete this split
          </button>
        </>
      )}
    </div>
  )
}

/** Name, weekly target and the sessions in rotation order (tap a session to edit it). */
export function SplitEditor({
  split,
  templates,
  exercises,
  editableName = false,
}: {
  split: Split
  templates: Template[]
  exercises: Exercise[]
  editableName?: boolean
}) {
  const [name, setName] = useState(split.name)
  const list = splitTemplates(split, templates)
  const rotation = list.filter((t) => t.inRotation)
  const add = async () => {
    const t = await addTemplate(split.id)
    go(`/plan/${t.id}`)
  }
  return (
    <>
      {editableName && (
        <label className="field col">
          <span>Split name</span>
          <input
            className="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              void db.splits.update(split.id, { name: e.target.value })
            }}
          />
        </label>
      )}
      <div className="field-row">
        <span>Sessions per week</span>
        <NumInput
          label="Weekly target"
          decimal={false}
          step={1}
          min={1}
          value={split.weeklyTarget}
          onChange={(v) => void db.splits.update(split.id, { weeklyTarget: v })}
        />
      </div>
      <p className="label">Sessions · rotation order</p>
      <ul className="list">
        {list.map((t, i) => (
          <li key={t.id} className="reorder">
            <button className={`row-btn kind-row ${t.kind}`} onClick={() => go(`/plan/${t.id}`)}>
              {t.name}
              <small>
                {t.inRotation ? `#${rotation.indexOf(t) + 1} in rotation` : 'Not in rotation'} ·{' '}
                {t.slots
                  .map((s) => exercises.find((e) => e.id === s.exerciseIds[0])?.name)
                  .filter(Boolean)
                  .join(', ') || 'no exercises'}
              </small>
            </button>
            <div className="updown">
              <button aria-label={`Move ${t.name} up`} disabled={i === 0} onClick={() => moveTemplate(split.id, t.id, -1)}>
                ▲
              </button>
              <button aria-label={`Move ${t.name} down`} disabled={i === list.length - 1} onClick={() => moveTemplate(split.id, t.id, 1)}>
                ▼
              </button>
            </div>
          </li>
        ))}
      </ul>
      {list.length === 0 && <p className="muted small">No sessions yet.</p>}
      <button className="btn wide" onClick={add}>
        + New session
      </button>
    </>
  )
}
