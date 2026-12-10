import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getSettings } from '../db'
import { go } from '../router'
import type { Template } from '../types'
import { change4w, daysBetween, fmtNum, headline, liftHistory, liftStatus, weekStart, weekSummary } from '../logic/calc'
import { exportBackup, markBackedUp, nextTemplate, saveFile, startSession } from '../logic/data'
import { activeSplit, splitTemplates } from '../logic/splits'
import { TEMPLATE_KIND_LABEL, fmtDate } from '../format'
import { useNow } from '../hooks'
import { Header, Sheet, StatusDot } from '../ui'
import { WeightCard } from '../weight-ui'
import { Icon, TextIcon } from '../icons'

export default function Home() {
  const templates = useLiveQuery(() => db.templates.toArray(), [])
  const sessions = useLiveQuery(() => db.sessions.toArray(), [])
  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  const settings = useLiveQuery(getSettings, [])
  const splits = useLiveQuery(() => db.splits.toArray(), [])
  const weighins = useLiveQuery(() => db.weighins.toArray(), [])
  const phases = useLiveQuery(() => db.phases.toArray(), [])
  const [choose, setChoose] = useState(false)
  const nowMs = useNow(60000)

  if (!templates || !sessions || !exercises || !settings || !splits || !weighins || !phases) return <div className="page" />

  const now = new Date(nowMs)
  const split = activeSplit(splits, settings)
  const planTemplates = splitTemplates(split, templates)
  const active = sessions.find((s) => !s.finishedAt)
  const next = nextTemplate(planTemplates, sessions, settings.activeSince)
  const finishedCount = sessions.filter((s) => s.finishedAt).length
  const week = weekSummary(sessions, exercises, now, split?.weeklyTarget ?? 4, now, weighins)
  const ws = weekStart(now).getTime()
  const weekKinds = sessions
    .filter((s) => s.finishedAt && new Date(s.date).getTime() >= ws)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((s) => s.templateKind)
  const lastBackupDays = settings.lastBackupAt ? daysBetween(new Date(settings.lastBackupAt), now) : null
  const needBackup = finishedCount > 0 && (lastBackupDays === null || lastBackupDays >= 7)

  const lifts = exercises
    .filter((e) => !e.hidden)
    .map((ex) => {
      const pts = liftHistory(sessions, ex, weighins)
      return { ex, pts, status: liftStatus(pts, now, settings.stallWeeks), delta: change4w(pts, now) }
    })
    .filter((l) => l.pts.length > 0)
    .sort((a, b) => Number(b.ex.isMain) - Number(a.ex.isMain) || a.ex.name.localeCompare(b.ex.name))
  const attention = lifts.filter((l) => l.status.status === 'stalled' || l.status.status === 'watch')

  const start = async (t: Template | null) => {
    const s = await startSession(t)
    go(`/workout/${s.id}`)
  }

  const backup = async () => {
    const data = await exportBackup()
    const r = await saveFile(`gym-tracker-backup-${now.toISOString().slice(0, 10)}.json`, JSON.stringify(data), 'application/json')
    if (r !== 'cancelled') await markBackedUp()
  }

  const since = (d: number | null) => (d === null ? '—' : d === 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days`)

  return (
    <div className="page">
      <Header title="Gym Tracker" big right={<span className="muted small">{fmtDate(now)}</span>} />

      <WeightCard weighins={weighins} phases={phases} now={now} />

      {active ? (
        <section className="card hero">
          <p className="label">
            <TextIcon name="dumbbell" size={22} />
            Workout in progress
          </p>
          <h2>{active.templateName}</h2>
          <button className="btn wide white big" onClick={() => go(`/workout/${active.id}`)}>
            Resume
          </button>
        </section>
      ) : (
        <section className="card hero">
          <p className="label">
            <TextIcon name="dumbbell" size={22} />
            Next up{next ? ` · ${TEMPLATE_KIND_LABEL[next.kind]}` : ''}
          </p>
          {next ? (
            <>
              <h2>{next.name}</h2>
              <p className="hero-sub">
                {next.slots
                  .map((sl) => exercises.find((e) => e.id === sl.exerciseIds[0])?.name)
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <button className="btn wide white big" onClick={() => start(next)}>
                Start {next.name}
              </button>
            </>
          ) : (
            <p className="hero-sub">No sessions in your rotation. Add one in the Plan tab.</p>
          )}
          <button className="link center" onClick={() => setChoose(true)}>
            Do a different session
          </button>
        </section>
      )}

      {needBackup && (
        <section className="card banner">
          <Icon name="backup" size={24} className="accent" />
          <span>
            {lastBackupDays === null ? 'Not backed up yet.' : `Last backup ${lastBackupDays} days ago.`}
          </span>
          <button className="btn small" onClick={backup}>
            Back up now
          </button>
        </section>
      )}

      <section className="card" onClick={() => go('/calendar')} role="link">
        <div className="card-title">
          <h2>This week</h2>
          <span className="link">Calendar ›</span>
        </div>
        <div className="week-dots" aria-label={`${week.done} of ${week.target} sessions`}>
          {Array.from({ length: Math.max(week.target, week.done) }, (_, i) => (
            <span key={i} className={i < weekKinds.length ? `on ${weekKinds[i]}` : ''} />
          ))}
          <strong>
            {week.done} / {week.target} sessions
          </strong>
        </div>
        <div className="tiles">
          <div className="tile pr">
            <small>
              <TextIcon name="trophy" size={14} />
              New bests
            </small>
            <strong>{week.prs}</strong>
          </div>
          <div className="tile up">
            <small>Last upper</small>
            <strong>{since(week.daysSince.upper)}</strong>
          </div>
          <div className="tile lo">
            <small>Last lower</small>
            <strong>{since(week.daysSince.lower)}</strong>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-title">
          <h2>Lifts</h2>
          <span className="muted small">est. 1RM · 4 wk</span>
        </div>
        {attention.length > 0 && (
          <div className="attention">
            {attention.map((l) => (
              <button key={l.ex.id} className={`chip ${l.status.status}`} onClick={() => go(`/progress/${l.ex.id}`)}>
                {l.status.status === 'stalled' ? 'Stalled' : 'Slowing'}: {l.ex.name} ({l.status.weeksSinceBest} wks)
              </button>
            ))}
          </div>
        )}
        {lifts.length === 0 ? (
          <p className="muted">Your lifts will appear here after your first workout.</p>
        ) : (
          <ul className="list">
            {lifts.map(({ ex, pts, status, delta }) => {
              const last = pts[pts.length - 1]
              const h = ex.kind === 'sled' ? last.top?.weight : headline(last)
              return (
                <li key={ex.id}>
                  <button className="row-btn lift" onClick={() => go(`/progress/${ex.id}`)}>
                    <StatusDot status={status.status} />
                    <span className="name">{ex.name}</span>
                    <span className="val pill">{h !== null && h !== undefined ? `${fmtNum(Math.round(h))} lb` : '—'}</span>
                    <span className={`delta ${delta === null ? '' : delta > 0 ? 'pos' : delta < 0 ? 'neg' : ''}`}>
                      {delta === null ? '' : `${delta > 0 ? '+' : ''}${fmtNum(Math.round(delta))}`}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <Sheet open={choose} onClose={() => setChoose(false)} title="Start a session">
        <div className="btn-col">
          {planTemplates.map((t) => (
            <button key={t.id} className={`btn kind-btn ${t.kind}`} onClick={() => start(t)}>
              {t.name}
              {!t.inRotation && <small className="muted"> (not in rotation)</small>}
            </button>
          ))}
          <button className="btn ghost" onClick={() => start(null)}>
            Empty workout (add exercises as you go)
          </button>
        </div>
      </Sheet>
    </div>
  )
}
