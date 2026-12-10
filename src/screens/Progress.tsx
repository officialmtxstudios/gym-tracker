import { useCallback, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CategoryScale, Chart, Filler, LinearScale, LineElement, PointElement, Tooltip } from 'chart.js'
import { Line } from 'react-chartjs-2'
import { db, getSettings } from '../db'
import { go } from '../router'
import type { Exercise, TemplateKind } from '../types'
import {
  change4w, fmtNum, fmtTime, headline, liftHistory, liftStatus, needsWork, recentPRs, sessionPRs, weeklySeries, weekStart,
  type Metric,
} from '../logic/calc'
import { activeSplit, splitTemplates } from '../logic/splits'
import { chartWeeks, weightSummary } from '../logic/weight'
import { STATUS_LABEL, STATUS_SHORT, fmtDate } from '../format'
import { useNow } from '../hooks'
import { BodyweightChart, Sparkline } from '../charts'
import { BackButton, Header, PRBadge, StatusDot } from '../ui'
import { StatusBadge } from '../weight-ui'
import { NutritionCard } from '../nutrition-ui'
import Bodyweight from './Bodyweight'
import Nutrition from './Nutrition'
import { TextIcon } from '../icons'

Chart.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Filler)

/** `#/progress/needs-work` is the list, already filtered; `from` sends a lift's back button there again. */
const NEEDS_WORK = 'needs-work'

export default function Progress({ id, from }: { id?: string; from?: string }) {
  if (id === 'bodyweight') return <Bodyweight />
  if (id === 'nutrition') return <Nutrition />
  if (id === NEEDS_WORK) return <LiftList needsWorkFirst />
  if (id) return <LiftDetail id={id} backTo={from === NEEDS_WORK ? `/progress/${NEEDS_WORK}` : '/progress'} />
  return <LiftList />
}

type Filter = 'all' | 'upper' | 'lower' | 'split' | 'work'

function LiftList({ needsWorkFirst = false }: { needsWorkFirst?: boolean }) {
  const sessions = useLiveQuery(() => db.sessions.toArray(), [])
  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  const templates = useLiveQuery(() => db.templates.toArray(), [])
  const splits = useLiveQuery(() => db.splits.toArray(), [])
  const settings = useLiveQuery(getSettings, [])
  const weighins = useLiveQuery(() => db.weighins.toArray(), [])
  const phases = useLiveQuery(() => db.phases.toArray(), [])
  const nutrition = useLiveQuery(() => db.nutrition.toArray(), [])
  const nowMs = useNow(60000)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>(needsWorkFirst ? 'work' : 'all')
  // Arriving from Home's "other lifts" line: skip past the bodyweight chart, straight to the lifts.
  const jumpHere = useCallback((el: HTMLElement | null) => {
    if (el && needsWorkFirst) el.scrollIntoView()
  }, [needsWorkFirst])
  if (!sessions || !exercises || !templates || !splits || !settings || !weighins || !phases || !nutrition) return <div className="page" />
  const now = new Date(nowMs)

  // Which kinds of session (upper/lower) each lift shows up in – plan and history.
  const kinds = new Map<string, Set<TemplateKind>>()
  const mark = (id: string, k: TemplateKind) => kinds.set(id, (kinds.get(id) ?? new Set()).add(k))
  for (const t of templates) for (const sl of t.slots) sl.exerciseIds.forEach((id) => mark(id, t.kind))
  for (const s of sessions) for (const e of s.entries) mark(e.exerciseId, s.templateKind)
  const split = activeSplit(splits, settings)
  const inSplit = new Set(splitTemplates(split, templates).flatMap((t) => t.slots.flatMap((sl) => sl.exerciseIds)))

  const query = q.trim().toLowerCase()
  const rows = exercises
    .filter((e) => !e.hidden)
    .filter((e) => !query || e.name.toLowerCase().includes(query))
    .filter((e) =>
      filter === 'all' || filter === 'work' ? true : filter === 'split' ? inSplit.has(e.id) : (kinds.get(e.id)?.has(filter) ?? false),
    )
    .map((ex) => {
      const pts = liftHistory(sessions, ex, weighins)
      return { ex, pts, st: liftStatus(pts, now, settings.stallWeeks) }
    })
    .filter((r) => filter !== 'work' || needsWork(r.ex, r.st))
    .sort(
      (a, b) =>
        (filter === 'work' ? Number(b.st.status === 'stalled') - Number(a.st.status === 'stalled') : 0) ||
        Number(inSplit.has(b.ex.id)) - Number(inSplit.has(a.ex.id)) ||
        Number(b.ex.isMain) - Number(a.ex.isMain) ||
        a.ex.name.localeCompare(b.ex.name),
    )
  const withData = rows.filter((r) => r.pts.length > 0)
  const without = rows.filter((r) => r.pts.length === 0)
  const prs = recentPRs(sessions, exercises, now, weighins, 14)
  const sum = weightSummary(weighins, phases, now)
  const bwWeeks = chartWeeks(sum.weeks, phases, now, 12)
  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'work', label: 'Needs work' },
    { key: 'upper', label: 'Upper' },
    { key: 'lower', label: 'Lower' },
    ...(split ? [{ key: 'split' as const, label: split.name }] : []),
  ]

  return (
    <div className="page">
      <Header title="Progress" big />

      <section
        className="card bw-card tappable"
        role="button"
        tabIndex={0}
        aria-label="Bodyweight chart"
        onClick={() => go('/progress/bodyweight')}
      >
        <div className="card-title">
          <h2 className="tint-teal">Bodyweight</h2>
          <span className="link">Details ›</span>
        </div>
        {sum.latest ? (
          <>
            <p className="bw-head">
              <strong>{fmtNum(sum.latest.weight)} lb</strong>
              {sum.thisWeek && <span className="muted"> · week avg {fmtNum(sum.thisWeek.avg)}</span>}
            </p>
            <BodyweightChart weeks={bwWeeks} />
            <div className="bw-foot">
              <StatusBadge sum={sum} onGoal={() => go('/progress/bodyweight')} />
            </div>
          </>
        ) : (
          <p className="muted">Log a morning weigh-in on Home to start your chart.</p>
        )}
      </section>

      <NutritionCard nutrition={nutrition} weighins={weighins} sessions={sessions} exercises={exercises} now={now} />

      {prs.length > 0 && (
        <section className="pr-strip-wrap" aria-label="Recent PRs">
          <p className="label gold">
            <TextIcon name="trophy" size={18} />
            Recent PRs · last 14 days
          </p>
          <div className="pr-strip">
            {prs.map((p) => {
              const ex = exercises.find((e) => e.id === p.exerciseId)
              return (
                <button key={`${p.exerciseId}-${p.sessionId}`} className="pr-chip" onClick={() => go(`/progress/${p.exerciseId}`)}>
                  <span className="pr-chip-name">{ex?.name}</span>
                  <strong>
                    {p.set ? `${ex?.kind === 'weighted_bw' ? '+' : ''}${fmtNum(p.set.weight)} × ${p.set.reps}` : ''}
                  </strong>
                  <small>{fmtDate(p.date, { month: 'short', day: 'numeric' })}</small>
                </button>
              )
            })}
          </div>
        </section>
      )}

      <input className="search" type="search" aria-label="Search lifts" placeholder="Search lifts" value={q} onChange={(e) => setQ(e.target.value)} />
      <div ref={jumpHere} className="chips filters" role="group" aria-label="Filter lifts">
        {filters.map((f) => (
          <button key={f.key} className={`chip ${filter === f.key ? 'on' : ''}`} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
            {f.label}
          </button>
        ))}
      </div>

      <div className="lift-grid">
        {withData.map(({ ex, pts, st }) => {
          const last = pts[pts.length - 1]
          const isSled = ex.kind === 'sled'
          const h = isSled ? last.top?.weight : headline(last)
          const delta = isSled ? null : change4w(pts, now)
          const cutoff = weekStart(new Date(nowMs - 11 * 7 * 86400000)).getTime()
          const series = weeklySeries(pts, isSled ? 'top' : pts.some((p) => p.e1rm !== null) ? 'e1rm' : 'top').filter(
            (w) => w.week.getTime() >= cutoff,
          )
          const status = isSled ? 'sled' : st.status
          return (
            <button key={ex.id} className={`lift-card st-${status}`} onClick={() => go(`/progress/${ex.id}${filter === 'work' ? `/${NEEDS_WORK}` : ''}`)}>
              <span className="lc-name">{ex.name}</span>
              <span className="lc-status">{isSled ? 'Sled' : STATUS_SHORT[st.status]}</span>
              <Sparkline values={series.map((w) => w.value)} tone={status} label={`${ex.name} trend`} />
              <span className="lc-foot">
                <span className="pill">{h ? `${fmtNum(Math.round(h))} lb` : '—'}</span>
                {delta !== null && (
                  <span className={`delta ${delta > 0 ? 'pos' : delta < 0 ? 'neg' : ''}`}>
                    {delta > 0 ? '+' : ''}
                    {fmtNum(Math.round(delta))}
                  </span>
                )}
              </span>
            </button>
          )
        })}
      </div>
      {withData.length === 0 && (
        <p className="muted pad">{filter === 'work' && !query ? 'Nothing is slowing or stalled right now.' : query || filter !== 'all' ? 'No lifts match.' : 'Charts appear once you’ve logged a workout.'}</p>
      )}
      {without.length > 0 && (
        <section className="card">
          <p className="label">No data yet</p>
          <p className="muted small">{without.map((r) => r.ex.name).join(' · ')}</p>
        </section>
      )}
      <p className="muted small pad">Est. 1RM · change over 4 weeks · sparkline = last 12 weeks.</p>
    </div>
  )
}

function useColors() {
  const css = getComputedStyle(document.documentElement)
  const v = (n: string) => css.getPropertyValue(n).trim()
  return { accent: v('--accent'), muted: v('--muted'), grid: v('--line'), text: v('--text') }
}

function LineChart({ labels, values, dim, unit, fmt }: { labels: string[]; values: number[]; dim: boolean[]; unit: string; fmt?: (n: number) => string }) {
  const c = useColors()
  return (
    <div className="chart">
      <Line
        data={{
          labels,
          datasets: [
            {
              data: values,
              borderColor: c.accent,
              backgroundColor: c.accent + '22',
              fill: true,
              cubicInterpolationMode: 'monotone',
              pointRadius: 4,
              pointBackgroundColor: dim.map((d) => (d ? c.muted : c.accent)),
              pointBorderColor: dim.map((d) => (d ? c.muted : c.accent)),
            },
          ],
        }}
        options={{
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          plugins: {
            tooltip: {
              callbacks: {
                label: (ctx) => `${fmt ? fmt(ctx.parsed.y ?? 0) : fmtNum(Math.round(ctx.parsed.y ?? 0))} ${unit}${dim[ctx.dataIndex] ? ' (deload)' : ''}`,
              },
            },
          },
          scales: {
            x: { ticks: { color: c.muted, maxRotation: 0, autoSkip: true, maxTicksLimit: 6 }, grid: { display: false } },
            y: {
              ticks: { color: c.muted, callback: (v) => (fmt ? fmt(Number(v)) : fmtNum(Number(v))) },
              grid: { color: c.grid },
            },
          },
        }}
      />
    </div>
  )
}

const METRICS: Record<'lift' | 'sled', { key: Metric; label: string }[]> = {
  lift: [
    { key: 'e1rm', label: 'Est. 1RM' },
    { key: 'top', label: 'Top set' },
    { key: 'volume', label: 'Volume' },
  ],
  sled: [
    { key: 'top', label: 'Weight' },
    { key: 'time', label: 'Time' },
  ],
}

function LiftDetail({ id, backTo }: { id: string; backTo: string }) {
  const ex = useLiveQuery(() => db.exercises.get(id), [id])
  const sessions = useLiveQuery(() => db.sessions.toArray(), [])
  const settings = useLiveQuery(getSettings, [])
  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  const weighins = useLiveQuery(() => db.weighins.toArray(), [])
  const nowMs = useNow(60000)
  const [metric, setMetric] = useState<Metric | null>(null)
  const [all, setAll] = useState(false)
  if (!sessions || !settings || !exercises || !weighins) return <div className="page" />
  if (!ex)
    return (
      <div className="page">
        <Header title="Progress" left={<BackButton onClick={() => go('/progress')} />} />
      </div>
    )

  const pts = liftHistory(sessions, ex, weighins)
  const isSled = ex.kind === 'sled'
  const metrics = METRICS[isSled ? 'sled' : 'lift']
  const hasE1rm = pts.some((p) => p.e1rm !== null)
  const m = metric ?? (isSled ? 'top' : hasE1rm ? 'e1rm' : 'top')
  const cutoff = weekStart(new Date(nowMs - 11 * 7 * 86400000)).getTime()
  const series = weeklySeries(pts, m).filter((w) => all || w.week.getTime() >= cutoff)
  const st = liftStatus(pts, new Date(nowMs), settings.stallWeeks)
  // Sessions where this lift set a new best (gold badge in the list).
  const prSessions = new Set(
    isSled ? [] : sessions.filter((s) => sessionPRs(s, sessions, exercises, weighins).includes(ex.id)).map((s) => s.id),
  )
  const best = pts.reduce<{ v: number; date: Date } | null>((b, p) => {
    const v = headline(p)
    return v !== null && (!b || v > b.v) ? { v, date: p.date } : b
  }, null)

  return (
    <div className="page">
      <Header title={ex.name} left={<BackButton onClick={() => go(backTo)} label="Progress" />} />
      <section className="card">
        {!isSled && (
          <p className={`status-line ${st.status}`}>
            <StatusDot status={st.status} /> {STATUS_LABEL[st.status]}
            {st.status === 'stalled' && ` – no new best in ${st.weeksSinceBest} weeks`}
          </p>
        )}
        <div className="seg">
          {metrics.map((x) => (
            <button key={x.key} className={m === x.key ? 'on' : ''} onClick={() => setMetric(x.key)}>
              {x.label}
            </button>
          ))}
        </div>
        {series.length === 0 ? (
          <p className="muted pad">No data for this chart yet.</p>
        ) : (
          <LineChart
            labels={series.map((w) => fmtDate(w.week, { month: 'short', day: 'numeric' }))}
            values={series.map((w) => w.value)}
            dim={series.map((w) => w.deload)}
            unit={m === 'time' ? '' : 'lb'}
            fmt={m === 'time' ? fmtTime : undefined}
          />
        )}
        <div className="seg small">
          <button className={!all ? 'on' : ''} onClick={() => setAll(false)}>
            12 weeks
          </button>
          <button className={all ? 'on' : ''} onClick={() => setAll(true)}>
            All time
          </button>
        </div>
        <p className="muted small">
          One point per week (Mon–Sun). Grey points are deload weeks.
          {m === 'e1rm' && ' Estimated from sets of 1–10 reps.'}
          {ex.kind === 'weighted_bw' && ' Includes your bodyweight.'}
          {ex.kind === 'dumbbell' && ' Per-hand weight.'}
        </p>
        {best && !isSled && (
          <p className="best-line">
            <PRBadge label="Best" /> <strong>{fmtNum(Math.round(best.v))} lb</strong> on {fmtDate(best.date)}
          </p>
        )}
      </section>

      <section className="card">
        <h2>Sessions</h2>
        <ul className="list">
          {[...pts].reverse().map((p) => (
            <li key={p.sessionId}>
              <button className="row-btn" onClick={() => go(`/workout/${p.sessionId}`)}>
                {fmtDate(p.date)}
                {p.deload ? ' · deload' : ''}
                {prSessions.has(p.sessionId) && <PRBadge />}
                <small>
                  {p.sled
                    ? `${p.sled.weight} lb · ${p.sled.format}${p.sled.timeSec ? ` · ${fmtTime(p.sled.timeSec)}` : ''}`
                    : `${setsText(p.sets, ex)}${p.e1rm ? ` · est. 1RM ${fmtNum(Math.round(p.e1rm))}` : ''}`}
                </small>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function setsText(sets: { weight: number; reps: number }[], ex: Exercise) {
  const weights = [...new Set(sets.map((s) => s.weight))]
  const prefix = ex.kind === 'weighted_bw' ? '+' : ''
  if (weights.length === 1) return `${prefix}${fmtNum(weights[0])} × ${sets.map((s) => s.reps).join(', ')}`
  return sets.map((s) => `${prefix}${fmtNum(s.weight)}×${s.reps}`).join(', ')
}
