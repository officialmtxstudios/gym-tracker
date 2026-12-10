// Small hand-drawn SVG charts: lift sparklines and the bodyweight weekly-average chart.
import type { ChartWeek } from './logic/weight'
import { WEIGHT_STATUS_TONE, fmtDay } from './format'
import { fmtNum } from './logic/calc'
import { parseDay } from './logic/weight'

export function Sparkline({ values, tone = 'accent', label }: { values: number[]; tone?: string; label?: string }) {
  const W = 100
  const H = 30
  if (values.length === 0) return <svg className="spark" viewBox={`0 0 ${W} ${H}`} aria-hidden />
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const pts = values.map((v, i) => {
    const x = values.length === 1 ? W / 2 : 3 + (i / (values.length - 1)) * (W - 6)
    const y = H - 4 - ((v - min) / span) * (H - 8)
    return [x, y] as const
  })
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const [lx, ly] = pts[pts.length - 1]
  return (
    <svg className={`spark tone-${tone}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
      {values.length > 1 && <polyline points={`3,${H} ${line} ${W - 3},${H}`} className="spark-fill" />}
      <polyline points={line} className="spark-line" vectorEffect="non-scaling-stroke" />
      <circle cx={lx} cy={ly} r="2.6" className="spark-dot" />
    </svg>
  )
}

/** Tiny weekly-average bars for the Home weight card (white on the teal card). */
export function MiniBars({ weeks }: { weeks: ChartWeek[] }) {
  const vals = weeks.map((w) => w.data?.avg).filter((v): v is number => v !== undefined)
  if (vals.length === 0) return null
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const span = max - min || 1
  return (
    <div className="mini-bars" aria-hidden>
      {weeks.map((w) => (
        <i
          key={w.week}
          className={w.data && !w.data.counted ? 'part' : w.data ? '' : 'gap'}
          style={{ height: w.data ? `${14 + ((w.data.avg - min) / span) * 30}px` : '4px' }}
        />
      ))}
    </div>
  )
}

/**
 * Weekly-average bars (coloured by on-track status, uncounted weeks lighter), daily weigh-ins
 * as faint dots, cut/bulk periods shaded behind. With `onWeek`, tapping anywhere in a week's column picks it.
 */
export function BodyweightChart({
  weeks,
  tall = false,
  selected = null,
  onWeek,
}: {
  weeks: ChartWeek[]
  tall?: boolean
  selected?: string | null
  onWeek?: (week: string) => void
}) {
  const W = 340
  const H = tall ? 220 : 160
  const padL = 30
  const padR = 4
  const padT = 8
  const padB = 20
  const values = weeks.flatMap((w) => (w.data ? [w.data.avg, ...w.data.weighins.map((x) => x.weight)] : []))
  if (values.length === 0) return null
  const lo = Math.floor(Math.min(...values) - 1)
  const hi = Math.ceil(Math.max(...values) + 0.5)
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo || 1)) * (H - padT - padB)
  const slot = (W - padL - padR) / weeks.length
  const barW = Math.min(26, slot * 0.62)
  const step = Math.max(1, Math.ceil((hi - lo) / 4))
  const ticks: number[] = []
  for (let v = lo; v <= hi; v += step) ticks.push(v)
  const labelEvery = Math.max(1, Math.ceil(weeks.length / 5))
  const last = [...weeks].reverse().find((w) => w.data)?.data
  return (
    <svg
      className="bw-chart"
      viewBox={`0 0 ${W} ${H}`}
      role={onWeek ? 'group' : 'img'}
      aria-label={last ? `Weekly average bodyweight, latest ${fmtNum(last.avg)} lb` : 'Weekly average bodyweight'}
    >
      {weeks.map((w, i) =>
        w.phase && w.phase.phase !== 'maintain' ? (
          <rect key={`p${w.week}`} className={`phase-${w.phase.phase}`} x={padL + i * slot} y={padT} width={slot + 0.5} height={H - padT - padB} />
        ) : null,
      )}
      {ticks.map((t) => (
        <g key={t}>
          <line className="grid" x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} />
          <text className="axis" x={padL - 4} y={y(t) + 3.5} textAnchor="end">
            {t}
          </text>
        </g>
      ))}
      {weeks.map((w, i) => {
        if (!w.data) return null
        const cx = padL + i * slot + slot / 2
        const tone = w.data.status ? WEIGHT_STATUS_TONE[w.data.status] : 'teal'
        return (
          <g key={w.week}>
            <rect
              className={`bar tone-${tone}${w.data.counted ? '' : ' part'}`}
              x={cx - barW / 2}
              y={y(w.data.avg)}
              width={barW}
              height={Math.max(1, H - padB - y(w.data.avg))}
              rx="3"
            >
              <title>
                Week of {fmtDay(w.week, { month: 'short', day: 'numeric' })}: {fmtNum(w.data.avg)} lb ({w.data.count} weigh-ins)
              </title>
            </rect>
            {w.data.weighins.map((d) => {
              const dow = (parseDay(d.date).getDay() + 6) % 7
              return <circle key={d.date} className="day-dot" cx={padL + i * slot + ((dow + 0.5) / 7) * slot} cy={y(d.weight)} r="1.8" />
            })}
          </g>
        )
      })}
      {weeks.map((w, i) =>
        (weeks.length - 1 - i) % labelEvery === 0 ? (
          <text key={`l${w.week}`} className="axis" x={padL + i * slot + slot / 2} y={H - 5} textAnchor="middle">
            {fmtDay(w.week, { month: 'short', day: 'numeric' })}
          </text>
        ) : null,
      )}
      {onWeek &&
        weeks.map((w, i) => (
          <rect
            key={`h${w.week}`}
            className={`hit${w.week === selected ? ' on' : ''}`}
            role="button"
            tabIndex={0}
            aria-label={`Week of ${fmtDay(w.week, { month: 'short', day: 'numeric' })}`}
            aria-pressed={w.week === selected}
            x={padL + i * slot}
            y={0}
            width={slot}
            height={H}
            rx="4"
            onClick={() => onWeek(w.week)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              e.preventDefault()
              onWeek(w.week)
            }}
          />
        ))}
    </svg>
  )
}
