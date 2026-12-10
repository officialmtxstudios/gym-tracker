import { useEffect } from 'react'
import { fmtNum } from './logic/calc'
import { Icon } from './icons'

export interface PRInfo {
  key: number // changes for every new PR so the animation replays
  name: string
  set: { weight: number; reps: number }
  prefix: string // '+' for weighted pull-ups/dips
  e1rm: number | null
  prev: { weight: number; reps: number } | null
}

/** The big moment: full-screen gold flash when a set beats the lift's best. Tap or wait to dismiss. */
export function PRFlash({ pr, onDone }: { pr: PRInfo | null; onDone: () => void }) {
  useEffect(() => {
    if (!pr) return
    const id = setTimeout(onDone, 2600)
    return () => clearTimeout(id)
  }, [pr, onDone])
  if (!pr) return null
  return (
    <div key={pr.key} className="pr-flash" role="alert" aria-label="New personal record" onClick={onDone}>
      <div className="pr-flash-burst" aria-hidden />
      <div className="pr-flash-body">
        <Icon name="trophy" size={96} className="pr-flash-trophy" />
        <p className="pr-flash-kicker">New PR</p>
        <p className="pr-flash-name">{pr.name}</p>
        <p className="pr-flash-set">
          {pr.prefix}
          {fmtNum(pr.set.weight)} × {pr.set.reps}
        </p>
        {pr.e1rm !== null && <p className="pr-flash-sub">est. 1RM {fmtNum(Math.round(pr.e1rm))} lb</p>}
        {pr.prev && (
          <p className="pr-flash-sub">
            Previous best {pr.prefix}
            {fmtNum(pr.prev.weight)} × {pr.prev.reps}
          </p>
        )}
        <p className="pr-flash-tap">Tap to keep going</p>
      </div>
    </div>
  )
}
