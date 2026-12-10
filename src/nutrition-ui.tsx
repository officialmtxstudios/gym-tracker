// Calories and macros UI: the two-knob macro bar, grams, results of a setup, and the Progress card.
import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { go } from './router'
import type { Exercise, NutritionEntry, Session, WeighIn } from './types'
import { dayKey } from './logic/calc'
import {
  MACROS, MIN_PCT, macroGrams, mainLiftHistory, moveKnob, nudge, setupResults, setups, type MacroSplit, type Setup,
  type SetupResults,
} from './logic/nutrition'
import { signed } from './logic/weight'
import { fmtCal } from './format'

const barStyle = (s: MacroSplit) => ({ '--p': `${s.protein}%`, '--c': `${s.protein + s.carbs}%` }) as CSSProperties

/** Plain macro bar (no knobs). Decorative: the grams next to it say the same. */
export function MacroStrip({ split }: { split: MacroSplit }) {
  return <div className="macro-bar thin" style={barStyle(split)} aria-hidden />
}

/** Grams and share of each macro; with `onChange`, − / + under each for exact numbers. */
export function MacroGrams({ calories, split, onChange }: { calories: number; split: MacroSplit; onChange?: (s: MacroSplit) => void }) {
  const grams = macroGrams(calories, split)
  return (
    <div className="macro-grams">
      {MACROS.map((m) => (
        <div key={m.key} role="group" aria-label={m.label}>
          <span className={`macro-name ${m.key}`}>{m.label}</span>
          <strong>{calories > 0 ? `${grams[m.key]} g` : '–'}</strong>
          <small className="muted">{split[m.key]}%</small>
          {onChange && (
            <span className="updown">
              <button type="button" aria-label={`${m.label} minus`} disabled={split[m.key] <= MIN_PCT} onClick={() => onChange(nudge(split, m.key, -1))}>
                −
              </button>
              <button
                type="button"
                aria-label={`${m.label} plus`}
                disabled={split[m.key === 'carbs' ? 'fat' : 'carbs'] <= MIN_PCT}
                onClick={() => onChange(nudge(split, m.key, 1))}
              >
                +
              </button>
            </span>
          )}
        </div>
      ))}
    </div>
  )
}

/** One bar, two knobs, three sections that always add up to 100%. */
export function MacroBar({ split, onChange }: { split: MacroSplit; onChange: (s: MacroSplit) => void }) {
  const bar = useRef<HTMLDivElement>(null)
  const knobs = [
    { label: 'Protein and carbs divider', at: split.protein, min: MIN_PCT, max: split.protein + split.carbs - MIN_PCT },
    { label: 'Carbs and fat divider', at: split.protein + split.carbs, min: split.protein + MIN_PCT, max: 100 - MIN_PCT },
  ] as const
  const drag = (e: PointerEvent<HTMLButtonElement>, knob: 0 | 1) => {
    if (!bar.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const r = bar.current.getBoundingClientRect()
    onChange(moveKnob(split, knob, ((e.clientX - r.left) / r.width) * 100))
  }
  const key = (e: KeyboardEvent, knob: 0 | 1) => {
    const by = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : 0
    if (!by) return
    e.preventDefault()
    onChange(moveKnob(split, knob, knobs[knob].at + by))
  }
  return (
    <div className="macro-bar" ref={bar} style={barStyle(split)}>
      {knobs.map((k, i) => (
        <button
          key={k.label}
          type="button"
          className="macro-knob"
          role="slider"
          aria-label={k.label}
          aria-valuemin={k.min}
          aria-valuemax={k.max}
          aria-valuenow={k.at}
          aria-valuetext={`Protein ${split.protein}%, carbs ${split.carbs}%, fat ${split.fat}%`}
          style={{ left: `${k.at}%` }}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => drag(e, i as 0 | 1)}
          onKeyDown={(e) => key(e, i as 0 | 1)}
        />
      ))}
    </div>
  )
}

const LIFT_WORD = { up: 'up', hold: 'holding', down: 'down' } as const

/** How a setup is going: weight per week, estimated maintenance and the main lifts. */
export function ResultRows({ setup, results, detail = false }: { setup: Setup; results: SetupResults; detail?: boolean }) {
  const { daysLeft, weekly, maintenance, lifts } = results
  if (daysLeft > 0)
    return (
      <p className="muted small">
        {setup.current ? `Results in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}, once there’s enough to compare.` : 'Too short to compare.'}
      </p>
    )
  const gap = maintenance === null ? 0 : setup.entry.calories - maintenance
  const counts = (['up', 'hold', 'down'] as const).map((v) => ({ v, n: lifts.filter((l) => l.verdict === v).length })).filter((c) => c.n > 0)
  return (
    <dl className="results">
      <div>
        <dt>Bodyweight</dt>
        <dd>{weekly === null ? <span className="muted">Not enough weigh-ins</span> : Math.abs(weekly) < 0.1 ? 'Holding steady' : `${signed(weekly)} lb a week`}</dd>
      </div>
      {maintenance !== null && (
        <div>
          <dt>Maintenance calories</dt>
          <dd>
            about {fmtCal(maintenance)}
            <small className="muted">
              {Math.abs(gap) < 100 ? 'same as this setup' : `about ${fmtCal(Math.round(Math.abs(gap) / 50) * 50)} ${gap < 0 ? 'under' : 'over'}`}
            </small>
          </dd>
        </div>
      )}
      <div>
        <dt>Main lifts</dt>
        <dd>
          {counts.length === 0 ? (
            <span className="muted">Not enough sessions</span>
          ) : (
            counts.map((c, i) => (
              <span key={c.v}>
                {i > 0 && ' · '}
                <span className={`lift-${c.v}`}>
                  {c.n} {LIFT_WORD[c.v]}
                </span>
              </span>
            ))
          )}
        </dd>
      </div>
      {detail &&
        lifts.map((l) => (
          <div key={l.id} className="sub">
            <dt>{l.name}</dt>
            <dd className={`lift-${l.verdict}`}>{l.verdict === 'hold' ? 'Holding' : `${signed(l.change, 0)} lb`}</dd>
          </div>
        ))}
    </dl>
  )
}

/** Progress: what you're eating now and how it's going. Opens the Nutrition page. */
export function NutritionCard({
  nutrition, weighins, sessions, exercises, now,
}: { nutrition: NutritionEntry[]; weighins: WeighIn[]; sessions: Session[]; exercises: Exercise[]; now: Date }) {
  const setup = setups(nutrition, dayKey(now))[0]
  return (
    <section
      className="card tappable"
      role="button"
      tabIndex={0}
      aria-label="Nutrition"
      onClick={() => go('/progress/nutrition')}
    >
      <div className="card-title">
        <h2>Nutrition</h2>
        <span className="link">{setup ? 'Details ›' : 'Set up ›'}</span>
      </div>
      {setup ? (
        <>
          <p className="bw-head">
            <strong>{fmtCal(setup.entry.calories)} cal</strong>
            <span className="muted"> a day</span>
          </p>
          <MacroStrip split={setup.entry} />
          <MacroGrams calories={setup.entry.calories} split={setup.entry} />
          <ResultRows setup={setup} results={setupResults(setup, weighins, mainLiftHistory(exercises, sessions, weighins))} />
        </>
      ) : (
        <p className="muted">Enter your calories and macros to see how they affect your weight and strength.</p>
      )}
    </section>
  )
}
