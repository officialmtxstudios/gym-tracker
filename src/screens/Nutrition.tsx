import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { go } from '../router'
import type { NutritionEntry } from '../types'
import { dayKey } from '../logic/calc'
import { deleteNutrition, saveNutrition } from '../logic/data'
import { DEFAULT_SPLIT, READY_DAYS, macroGrams, mainLiftHistory, parseCalories, setupResults, setups, type MacroSplit } from '../logic/nutrition'
import { addDays } from '../logic/weight'
import { fmtCal, fmtDay } from '../format'
import { useNow } from '../hooks'
import { Icon } from '../icons'
import { BackButton, Header } from '../ui'
import { MacroBar, MacroGrams, MacroStrip, ResultRows } from '../nutrition-ui'

const short = (day: string) => fmtDay(day, { month: 'short', day: 'numeric' })

/** Calories and macros: the current setup, how it's going, and earlier setups to compare with. */
export default function Nutrition() {
  const nutrition = useLiveQuery(() => db.nutrition.toArray(), [])
  const weighins = useLiveQuery(() => db.weighins.toArray(), [])
  const sessions = useLiveQuery(() => db.sessions.toArray(), [])
  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  const now = new Date(useNow(60000))
  // 'new' = a new setup; an entry = fixing that one.
  const [editing, setEditing] = useState<'new' | NutritionEntry | null>(null)
  if (!nutrition || !weighins || !sessions || !exercises) return <div className="page" />
  const today = dayKey(now)
  const [current, ...earlier] = setups(nutrition, today)
  const lifts = mainLiftHistory(exercises, sessions, weighins)
  const results = (s: typeof current) => setupResults(s, weighins, lifts)
  const edit = (e: 'new' | NutritionEntry) => {
    setEditing(e)
    window.scrollTo(0, 0)
  }

  return (
    <div className="page">
      <Header title="Nutrition" left={<BackButton onClick={() => go('/progress')} label="Progress" />} />

      {editing || !current ? (
        <Editor
          key={editing && editing !== 'new' ? editing.id : 'new'}
          entry={editing && editing !== 'new' ? editing : null}
          start={current?.entry ?? null}
          all={nutrition}
          today={today}
          onDone={current ? () => setEditing(null) : undefined}
        />
      ) : (
        <section className="card" aria-label="Current setup">
          <p className="label">
            Now · since {short(current.entry.startDate)}
          </p>
          <p className="cal-big">
            {fmtCal(current.entry.calories)}
            <small>cal a day</small>
          </p>
          <MacroStrip split={current.entry} />
          <MacroGrams calories={current.entry.calories} split={current.entry} />
          <ResultRows setup={current} results={results(current)} detail />
          <div className="btn-row">
            <button className="btn primary" onClick={() => edit('new')}>
              Change
            </button>
            <button className="btn" onClick={() => edit(current.entry)}>
              Fix a mistake
            </button>
          </div>
        </section>
      )}

      {earlier.length > 0 && (
        <section className="card" aria-label="Earlier setups">
          <h2>Earlier setups</h2>
          <ul className="list">
            {earlier.map((s) => {
              const g = macroGrams(s.entry.calories, s.entry)
              return (
                <li key={s.entry.id} className="setup-row">
                  <button className="row-btn day-row" aria-label={`Edit setup from ${short(s.entry.startDate)}`} onClick={() => edit(s.entry)}>
                    <span>
                      {fmtCal(s.entry.calories)} cal
                      <small>
                        {g.protein} g protein · {g.carbs} g carbs · {g.fat} g fat
                      </small>
                      <small>
                        {short(s.entry.startDate)} – {short(s.lastDay)} · {s.days} {s.days === 1 ? 'day' : 'days'}
                      </small>
                    </span>
                    <Icon name="pencil" size={18} className="pencil" />
                  </button>
                  <ResultRows setup={s} results={results(s)} />
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <p className="muted small pad">
        Results need {READY_DAYS} days on a setup. The first week doesn’t count towards the weight trend, because it’s mostly water.
        They show what happened on a setup, not proof of the cause. Macros are approximate, give or take 10%.
      </p>
    </div>
  )
}

function Editor({
  entry, start, all, today, onDone,
}: {
  entry: NutritionEntry | null // the setup being fixed; null = a new one
  start: NutritionEntry | null // what a new setup starts from
  all: NutritionEntry[]
  today: string
  onDone?: () => void
}) {
  const from = entry ?? start
  const [text, setText] = useState(from ? String(from.calories) : '')
  const [split, setSplit] = useState<MacroSplit>(from ? { protein: from.protein, carbs: from.carbs, fat: from.fat } : DEFAULT_SPLIT)
  const [date, setDate] = useState(entry?.startDate ?? today)
  const calories = parseCalories(text)
  const dateOk = date !== '' && date <= today
  const others = all.filter((e) => e.id !== entry?.id)
  const replaces = others.find((e) => e.startDate === date)
  const next = others.filter((e) => e.startDate > date).sort((a, b) => a.startDate.localeCompare(b.startDate))[0]
  return (
    <form
      className="card nutrition-form"
      aria-label={entry ? 'Fix setup' : 'New setup'}
      onSubmit={(e) => {
        e.preventDefault()
        if (calories === null || !dateOk) return
        void saveNutrition({ startDate: date, calories, ...split }, entry?.id ?? null).then(() => onDone?.())
      }}
    >
      <h2>{entry ? 'Fix this setup' : start ? 'New calories and macros' : 'Calories and macros'}</h2>
      <label className="cal-entry">
        <input inputMode="numeric" aria-label="Calories a day" placeholder="2300" value={text} onChange={(e) => setText(e.target.value)} />
        <span className="muted">calories a day</span>
      </label>
      {text.trim() !== '' && calories === null && <p className="field-hint">Enter a whole number from 800 to 10,000.</p>}
      <MacroBar split={split} onChange={setSplit} />
      <MacroGrams calories={calories ?? 0} split={split} onChange={setSplit} />
      <label className="field-row">
        <span>Eating this since</span>
        <input type="date" aria-label="Eating this since" value={date} max={today} min={addDays(today, -3650)} onChange={(e) => setDate(e.target.value)} />
      </label>
      <p className="muted small">
        {!dateOk
          ? 'Pick today or an earlier day.'
          : replaces
            ? `This replaces the setup that already starts on ${short(date)}.`
            : next
              ? `Counts up to ${short(addDays(next.startDate, -1))}, when your next setup takes over.`
              : 'Counts every day until you change it.'}
      </p>
      <div className="btn-row">
        <button className="btn primary" type="submit" disabled={calories === null || !dateOk}>
          Save
        </button>
        {onDone && (
          <button className="btn ghost" type="button" onClick={onDone}>
            Cancel
          </button>
        )}
        {entry && (
          <button
            className="btn danger-text"
            type="button"
            onClick={() => {
              if (confirm(`Delete the ${fmtCal(entry.calories)} cal setup from ${short(entry.startDate)}?`)) void deleteNutrition(entry.id).then(() => onDone?.())
            }}
          >
            Delete
          </button>
        )}
      </div>
    </form>
  )
}
