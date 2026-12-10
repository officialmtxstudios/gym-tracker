import { useEffect } from 'react'
import { go, useRoute } from './router'
import { addRest, stopRest, useRest } from './rest'
import { fmtTime } from './logic/calc'
import { useNow } from './hooks'
import { Icon, type IconName } from './icons'
import Home from './screens/Home'
import Workout from './screens/Workout'
import Calendar from './screens/Calendar'
import Progress from './screens/Progress'
import Plan from './screens/Plan'
import Exercises from './screens/Exercises'
import SettingsScreen from './screens/Settings'
import Splits from './screens/Splits'

const TABS: { path: string; label: string; icon: IconName }[] = [
  { path: '', label: 'Home', icon: 'home' },
  { path: 'calendar', label: 'Calendar', icon: 'calendar' },
  { path: 'progress', label: 'Progress', icon: 'progress' },
  { path: 'plan', label: 'Plan', icon: 'plan' },
  { path: 'settings', label: 'Settings', icon: 'settings' },
]

export default function App() {
  const [section = '', param, sub] = useRoute()
  let screen
  switch (section) {
    case 'workout':
      screen = <Workout key={param} id={param} />
      break
    case 'calendar':
      screen = <Calendar />
      break
    case 'progress':
      screen = <Progress key={param} id={param} from={sub} />
      break
    case 'plan':
      screen = <Plan key={param} id={param} />
      break
    case 'exercises':
      screen = <Exercises key={param} id={param} />
      break
    case 'splits':
      screen = <Splits key={param} id={param} />
      break
    case 'settings':
      screen = <SettingsScreen />
      break
    default:
      screen = <Home />
  }
  const activeTab = section === 'exercises' || section === 'splits' ? 'plan' : section
  return (
    <>
      <main>{screen}</main>
      <RestBar />
      {section !== 'workout' && (
        <nav className="tabbar">
          {TABS.map((t) => (
            <button key={t.label} className={activeTab === t.path ? 'on' : ''} onClick={() => go(`/${t.path}`)}>
              <Icon name={t.icon} />
              {t.label}
            </button>
          ))}
        </nav>
      )}
    </>
  )
}

function RestBar() {
  const { endsAt, total } = useRest()
  const now = useNow(250)
  const left = endsAt ? Math.min(total || Infinity, Math.ceil((endsAt - now) / 1000)) : 0
  // Hide the "rest over" bar automatically after 10 seconds.
  useEffect(() => {
    if (endsAt && left <= -10) stopRest()
  }, [endsAt, left])
  if (!endsAt || left <= -10) return null
  const done = left <= 0
  return (
    <div className={`restbar ${done ? 'done' : ''}`} role="timer">
      <div className="restbar-fill" style={{ width: `${total ? Math.max(0, Math.min(100, (left / total) * 100)) : 0}%` }} />
      <span className="restbar-time">{done ? 'Rest over – go!' : `Rest ${fmtTime(left)}`}</span>
      {!done && (
        <button className="btn small" onClick={() => addRest(30)}>
          +30s
        </button>
      )}
      <button className="btn small" onClick={stopRest}>
        {done ? 'OK' : 'Skip'}
      </button>
    </div>
  )
}
