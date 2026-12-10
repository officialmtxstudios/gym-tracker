// Morning weigh-in UI: Home card, history sheet, day editor and weight-goal picker.
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { go } from './router'
import type { Phase, PhaseEntry, WeighIn } from './types'
import { dayKey, fmtNum } from './logic/calc'
import { deleteWeighin, saveWeighin, setGoal, setGoalStart } from './logic/data'
import {
  MIN_WEIGHINS, ON_TRACK_BAND, MAINTAIN_BAND, PHASES, RATE_PRESETS, WEIGHT_STATUS_LABEL, addDays, chartWeeks, goalText,
  parseWeight, phaseLabel, signed, weekOf, weightSummary, type WeightSummary,
} from './logic/weight'
import { WEIGHT_STATUS_TONE, fmtDay } from './format'
import { MiniBars } from './charts'
import { NumInput, Sheet } from './ui'
import { Icon, TextIcon } from './icons'

/** Sub-line text for the weight card: week average and change. */
function weekLine(sum: WeightSummary, today: string): string[] {
  const lines: string[] = []
  const w = sum.thisWeek
  if (w) {
    let t = `Week avg ${fmtNum(w.avg)}`
    if (w.counted && w.change !== null) t += ` · ${signed(w.change)} lb vs last week`
    else if (!w.counted) t += ` · ${w.count} of ${MIN_WEIGHINS} weigh-ins`
    lines.push(t)
  }
  const lc = sum.lastCompared
  if (lc && lc !== w && lc.change !== null) {
    const isLastWeek = lc.week === addDays(weekOf(today), -7)
    lines.push(
      isLastWeek
        ? `Last week ${signed(lc.change)} lb`
        : `Week of ${fmtDay(lc.week, { month: 'short', day: 'numeric' })}: ${signed(lc.change)} lb/wk`,
    )
  }
  return lines
}

export function StatusBadge({ sum, onGoal }: { sum: WeightSummary; onGoal?: () => void }) {
  if (!sum.phase)
    return (
      <button
        className="wt-badge"
        onClick={(e) => {
          e.stopPropagation()
          onGoal?.()
        }}
      >
        Set a weight goal ›
      </button>
    )
  if (!sum.status) return <span className="wt-badge">{goalText(sum.phase)} · status after 2 full weeks</span>
  const tone = WEIGHT_STATUS_TONE[sum.status]
  return (
    <span className={`wt-badge tone-${tone}`}>
      {sum.status === 'on-track' ? '✓ ' : ''}
      {WEIGHT_STATUS_LABEL[sum.status]} · {goalText(sum.phase)}
    </span>
  )
}

/** Home: the teal "Morning weigh-in" card. Empty today → number entry + Save. */
export function WeightCard({ weighins, phases, now }: { weighins: WeighIn[]; phases: PhaseEntry[]; now: Date }) {
  const [sheet, setSheet] = useState<null | 'history' | 'goal'>(null)
  const [text, setText] = useState('')
  const today = dayKey(now)
  const sum = weightSummary(weighins, phases, now)
  const value = parseWeight(text)
  const label = `Morning weigh-in${sum.phase ? ` · ${phaseLabel(sum.phase)}` : ''}`
  const save = async () => {
    if (value === null) return
    await saveWeighin(today, value)
    setText('')
  }

  return (
    <>
      {sum.today ? (
        <section
          className="card weight tappable"
          role="button"
          tabIndex={0}
          aria-label="Morning weigh-in details"
          onClick={() => setSheet('history')}
        >
          <p className="label">
            <TextIcon name="scale" size={17} />
            {label}
          </p>
          <div className="wt-row">
            <div>
              <div className="wt-big">
                {fmtNum(sum.today.weight)}
                <small>lb</small>
              </div>
              {weekLine(sum, today).map((l) => (
                <div key={l} className="wt-sub">
                  {l}
                </div>
              ))}
            </div>
            <MiniBars weeks={chartWeeks(sum.weeks, phases, now, 5)} />
          </div>
          <div className="wt-foot">
            <StatusBadge sum={sum} onGoal={() => setSheet('goal')} />
          </div>
        </section>
      ) : (
        <section className="card weight">
          <div className="card-title">
            <p className="label">
              <TextIcon name="scale" size={17} />
              {label}
            </p>
            <button className="wt-link" onClick={() => setSheet('history')}>
              History ›
            </button>
          </div>
          <form
            className="wt-entry"
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <input
              aria-label="Today's weight"
              inputMode="decimal"
              placeholder={sum.latest ? fmtNum(sum.latest.weight) : '0.0'}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <span className="wt-unit">lb</span>
            <button className="btn white" type="submit" disabled={value === null}>
              Save
            </button>
          </form>
          <div className="wt-sub">
            {sum.latest
              ? `Last: ${fmtNum(sum.latest.weight)} lb · ${fmtDay(sum.latest.date, { month: 'short', day: 'numeric' })}`
              : 'Weigh yourself after waking up, before eating.'}
            {sum.thisWeek && ` · Week avg ${fmtNum(sum.thisWeek.avg)} (${sum.thisWeek.count} of ${MIN_WEIGHINS})`}
          </div>
          {!sum.phase && sum.latest && (
            <div className="wt-foot">
              <StatusBadge sum={sum} onGoal={() => setSheet('goal')} />
            </div>
          )}
        </section>
      )}
      <WeighInSheet open={sheet !== null} startWithGoal={sheet === 'goal'} onClose={() => setSheet(null)} now={now} />
    </>
  )
}

/** Sheet: today's weight, the goal, and the last 14 days (edit or delete any day). */
export function WeighInSheet({ open, onClose, now, startWithGoal = false }: { open: boolean; onClose: () => void; now: Date; startWithGoal?: boolean }) {
  const weighins = useLiveQuery(() => db.weighins.toArray(), []) ?? []
  const phases = useLiveQuery(() => db.phases.toArray(), []) ?? []
  const today = dayKey(now)
  const byDay = new Map(weighins.map((w) => [w.date, w]))
  const sum = weightSummary(weighins, phases, now)
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, -i))
  return (
    <Sheet open={open} onClose={onClose} title="Weigh-ins">
      <p className="label">Weight goal</p>
      <GoalEditor current={sum.phase} today={today} startOpen={startWithGoal} />
      <p className="label">Last 14 days</p>
      <ul className="list">
        {days.map((d) => (
          <DayRow key={d} day={d} entry={byDay.get(d)} today={today} />
        ))}
      </ul>
      <button
        className="btn wide"
        onClick={() => {
          onClose()
          go('/progress/bodyweight')
        }}
      >
        Chart & all weigh-ins ›
      </button>
    </Sheet>
  )
}

/** One day's weigh-in: tap to edit, save or delete. */
export function DayRow({ day, entry, today }: { day: string; entry: WeighIn | undefined; today: string }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const value = parseWeight(text)
  const name = day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : fmtDay(day)
  if (!editing)
    return (
      <li>
        <button
          className="row-btn day-row"
          aria-label={`${name} weigh-in`}
          onClick={() => {
            setText(entry ? fmtNum(entry.weight) : '')
            setEditing(true)
          }}
        >
          <span>{name}</span>
          <span className="day-val">
            <strong className={entry ? '' : 'muted'}>{entry ? `${fmtNum(entry.weight)} lb` : '—'}</strong>
            <Icon name="pencil" size={18} className="pencil" />
          </span>
        </button>
      </li>
    )
  return (
    <li className="day-edit">
      <span className="day-edit-name">{name}</span>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (value === null) return
          void saveWeighin(day, value).then(() => setEditing(false))
        }}
      >
        <input aria-label={`${name} weight`} inputMode="decimal" autoFocus value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn small primary" type="submit" disabled={value === null}>
          Save
        </button>
        {entry && (
          <button
            className="btn small danger-text"
            type="button"
            onClick={() => {
              if (confirm(`Delete the weigh-in for ${name}?`)) void deleteWeighin(day).then(() => setEditing(false))
            }}
          >
            Delete
          </button>
        )}
        <button className="btn small ghost" type="button" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </form>
    </li>
  )
}

const DEFAULT_RATE: Record<Phase, number> = { cut: 1, maintain: 0, bulk: 0.5 }

/** Cut / Maintain / Bulk with lb-per-week presets and a custom number. Applies immediately. */
export function GoalEditor({ current, today, startOpen = true }: { current: PhaseEntry | null; today: string; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen || !current)
  if (!open && current)
    return (
      <div className="goal-line">
        <span>
          <strong>{phaseLabel(current)}</strong> · {goalText(current)}
        </span>
        <button className="link" onClick={() => setOpen(true)}>
          Change
        </button>
      </div>
    )
  const phase = current?.phase ?? null
  const rate = current?.rate ?? 0
  const presets = phase === 'cut' || phase === 'bulk' ? RATE_PRESETS[phase] : []
  return (
    <div className="goal-editor">
      <div className="seg" role="group" aria-label="Phase">
        {PHASES.map((p) => (
          <button
            key={p.key}
            className={phase === p.key ? 'on' : ''}
            aria-pressed={phase === p.key}
            onClick={() => setGoal(p.key, p.key === phase ? rate : DEFAULT_RATE[p.key], today)}
          >
            {p.label}
          </button>
        ))}
      </div>
      {presets.length > 0 && (
        <>
          <div className="chips presets">
            {presets.map((x) => (
              <button
                key={x.label}
                className={`chip ${Math.abs(rate - x.rate) < 1e-6 ? 'on' : ''}`}
                aria-pressed={Math.abs(rate - x.rate) < 1e-6}
                onClick={() => setGoal(phase!, x.rate, today)}
              >
                {x.label} {fmtNum(x.rate)}
              </button>
            ))}
          </div>
          <div className="field-row">
            <span>Custom (lb {phase === 'cut' ? 'lost' : 'gained'} per week)</span>
            <NumInput label="Custom rate" step={0.25} min={0.05} value={rate} onChange={(v) => v > 0 && setGoal(phase!, v, today)} />
          </div>
        </>
      )}
      {current && <GoalStart key={current.id} goal={current} today={today} />}
      <p className="muted small">
        {phase === null
          ? 'Pick a phase to see whether your weekly average is on track.'
          : phase === 'maintain'
            ? `On track while your weekly average moves less than ±${fmtNum(MAINTAIN_BAND)} lb a week.`
            : `On track when your weekly average changes within ±${fmtNum(ON_TRACK_BAND)} lb of the goal.`}{' '}
        Weekly averages need {MIN_WEIGHINS}+ weigh-ins.
        {current && ' Changing the goal starts a new one from today.'}
      </p>
      {current && !startOpen && (
        <button className="link" onClick={() => setOpen(false)}>
          Done
        </button>
      )}
    </div>
  )
}

/** When this goal really began, for people who set it in the app later. */
function GoalStart({ goal, today }: { goal: PhaseEntry; today: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const min = addDays(today, -3650)
  return (
    <label className="field-row goal-start">
      <span>{phaseLabel(goal)} started</span>
      <input
        type="date"
        aria-label="Goal started"
        value={draft ?? goal.startDate}
        min={min}
        max={today}
        onChange={(e) => {
          const day = e.target.value
          setDraft(day)
          if (day >= min && day <= today) void setGoalStart(goal.id, day, today) // skips half-typed years
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  )
}
