import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { go } from '../router'
import { dayKey, fmtNum } from '../logic/calc'
import { saveWeighin } from '../logic/data'
import {
  MIN_WEIGHINS, WEIGHT_STATUS_LABEL, addDays, chartWeeks, parseWeight, phaseLabel, signed, weightSummary,
} from '../logic/weight'
import { WEIGHT_STATUS_TONE, fmtDay } from '../format'
import { useNow } from '../hooks'
import { BodyweightChart } from '../charts'
import { BackButton, Header } from '../ui'
import { DayRow, GoalEditor, StatusBadge } from '../weight-ui'
import { TextIcon } from '../icons'

/** Bodyweight detail: weekly-average chart, goal, weekly table and every weigh-in (editable). */
export default function Bodyweight() {
  const weighins = useLiveQuery(() => db.weighins.toArray(), [])
  const phases = useLiveQuery(() => db.phases.toArray(), [])
  const nowMs = useNow(60000)
  const [all, setAll] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [week, setWeek] = useState<string | null>(null)
  if (!weighins || !phases) return <div className="page" />
  const now = new Date(nowMs)
  const today = dayKey(now)
  const sum = weightSummary(weighins, phases, now)
  const weeks = chartWeeks(sum.weeks, phases, now, all ? null : 12)
  const newestFirst = [...weighins].sort((a, b) => b.date.localeCompare(a.date))
  const shown = showAll ? newestFirst : newestFirst.slice(0, 30)
  const byDate = new Map(weighins.map((w) => [w.date, w]))
  const weekDays = week && weeks.some((w) => w.week === week) ? Array.from({ length: 7 }, (_, i) => addDays(week, i)).filter((d) => d <= today) : []
  const hasCut = weeks.some((w) => w.phase?.phase === 'cut')
  const hasBulk = weeks.some((w) => w.phase?.phase === 'bulk')

  return (
    <div className="page">
      <Header title="Bodyweight" left={<BackButton onClick={() => go('/progress')} label="Progress" />} />

      <section className="card weight">
        <p className="label">Bodyweight{sum.phase ? ` · ${phaseLabel(sum.phase)}` : ''}</p>
        {sum.latest ? (
          <>
            <div className="wt-big">
              {fmtNum(sum.latest.weight)}
              <small>lb</small>
            </div>
            <div className="wt-sub">
              {sum.latest.date === today ? 'This morning' : fmtDay(sum.latest.date)}
              {sum.thisWeek && ` · week avg ${fmtNum(sum.thisWeek.avg)} (${sum.thisWeek.count} ${sum.thisWeek.count === 1 ? 'weigh-in' : 'weigh-ins'})`}
            </div>
          </>
        ) : (
          <p className="wt-sub">No weigh-ins yet. Log one on Home each morning.</p>
        )}
        <div className="wt-foot">
          <StatusBadge sum={sum} />
        </div>
      </section>

      <section className="card">
        <h2 className="tint-teal">Weekly average</h2>
        {weeks.length === 0 ? (
          <p className="muted">Your chart appears after your first weigh-in.</p>
        ) : (
          <>
            <BodyweightChart weeks={weeks} tall selected={week} onWeek={(w) => setWeek(w === week ? null : w)} />
            {weekDays.length > 0 ? (
              <div className="week-days" role="region" aria-label="Weigh-ins for the selected week">
                <div className="card-title">
                  <h3>Week of {fmtDay(week!, { month: 'short', day: 'numeric' })}</h3>
                  <button className="link" onClick={() => setWeek(null)}>
                    Close
                  </button>
                </div>
                <ul className="list">
                  {weekDays.map((d) => (
                    <DayRow key={d} day={d} entry={byDate.get(d)} today={today} />
                  ))}
                </ul>
              </div>
            ) : (
              <p className="chart-hint">Tap a bar to see or fix that week’s weigh-ins</p>
            )}
          </>
        )}
        <div className="seg small">
          <button className={!all ? 'on' : ''} onClick={() => setAll(false)}>
            12 weeks
          </button>
          <button className={all ? 'on' : ''} onClick={() => setAll(true)}>
            All time
          </button>
        </div>
        <p className="legend muted small">
          <span className="key tone-good" /> on track <span className="key tone-warn" /> too slow{' '}
          <span className="key tone-bad" /> too fast <span className="key tone-teal" /> no goal
          {hasCut && (
            <>
              {' '}
              <span className="key phase-cut" /> cut
            </>
          )}
          {hasBulk && (
            <>
              {' '}
              <span className="key phase-bulk" /> bulk
            </>
          )}
        </p>
        <p className="muted small">
          Bars are Mon–Sun averages; a week counts with {MIN_WEIGHINS}+ weigh-ins (lighter bars don’t yet). Dots are
          single mornings.
        </p>
      </section>

      <section className="card">
        <h2>
          <TextIcon name="target" className="teal" />
          Weight goal
        </h2>
        <GoalEditor current={sum.phase} today={today} startOpen={false} />
      </section>

      {sum.weeks.length > 0 && (
        <section className="card">
          <h2>Weeks</h2>
          <ul className="list">
            {[...sum.weeks].reverse().slice(0, all ? undefined : 12).map((w) => (
              <li key={w.week} className={`week-row ${w.counted ? '' : 'part'}`}>
                <span>
                  Week of {fmtDay(w.week, { month: 'short', day: 'numeric' })}
                  <small>
                    {w.counted ? `${w.count} weigh-ins` : `${w.count} of ${MIN_WEIGHINS} needed`}
                    {w.change !== null && ` · ${signed(w.change)} lb`}
                  </small>
                </span>
                <span className="week-right">
                  <strong>{fmtNum(w.avg)}</strong>
                  {w.status && <span className={`status-pill tone-${WEIGHT_STATUS_TONE[w.status]}`}>{WEIGHT_STATUS_LABEL[w.status]}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>Weigh-ins</h2>
        {newestFirst.length > 0 && <p className="muted small">Tap a day to fix or delete it.</p>}
        <AddWeighin today={today} />
        <ul className="list">
          {shown.map((w) => (
            <DayRow key={w.date} day={w.date} entry={w} today={today} />
          ))}
        </ul>
        {newestFirst.length > shown.length && (
          <button className="link center" onClick={() => setShowAll(true)}>
            Show all {newestFirst.length}
          </button>
        )}
      </section>
    </div>
  )
}

/** Add (or replace) a weigh-in for any past day. */
function AddWeighin({ today }: { today: string }) {
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(today)
  const [text, setText] = useState('')
  const value = parseWeight(text)
  if (!open)
    return (
      <button className="link" onClick={() => setOpen(true)}>
        + Add a weigh-in for another day
      </button>
    )
  return (
    <form
      className="add-weighin"
      onSubmit={(e) => {
        e.preventDefault()
        if (value === null || !date || date > today) return
        void saveWeighin(date, value).then(() => {
          setText('')
          setOpen(false)
        })
      }}
    >
      <input type="date" aria-label="Weigh-in date" value={date} max={today} min={addDays(today, -3650)} onChange={(e) => setDate(e.target.value)} />
      <input aria-label="Weigh-in weight" inputMode="decimal" placeholder="lb" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn small primary" type="submit" disabled={value === null}>
        Save
      </button>
      <button className="btn small ghost" type="button" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </form>
  )
}
