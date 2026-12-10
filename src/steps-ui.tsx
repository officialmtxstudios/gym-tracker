// Settings: paste steps from the iPhone Shortcut, and the "Export for AI" file.
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { exportForAI, saveFile, saveSteps } from './logic/data'
import { STEP_WINDOW_DAYS } from './logic/steps'
import { fmtDay } from './format'
import { Sheet } from './ui'
import { TextIcon } from './icons'

const short = (day: string) => fmtDay(day, { month: 'short', day: 'numeric' })

export function AiExportCard({ today }: { today: string }) {
  const steps = useLiveQuery(() => db.steps.orderBy('date').toArray(), [])
  const [msg, setMsg] = useState<string | null>(null)
  const [manual, setManual] = useState(false) // the phone wouldn't hand over the clipboard: paste into a box instead
  const [text, setText] = useState('')
  const [help, setHelp] = useState(false)
  if (!steps) return null

  const save = async (pasted: string) => {
    try {
      const days = await saveSteps(pasted, today)
      setMsg(`Saved ${days.length} ${days.length === 1 ? 'day' : 'days'} of steps, ${short(days[0].date)} to ${short(days[days.length - 1].date)}.`)
      setManual(false)
      setText('')
    } catch (e) {
      setMsg((e as Error).message)
    }
  }
  const paste = async () => {
    setMsg(null)
    let pasted: string
    try {
      pasted = await navigator.clipboard.readText()
    } catch {
      setManual(true)
      return
    }
    await save(pasted)
  }
  const exportFile = async () => {
    await saveFile(`gym-tracker-for-ai-${today}.txt`, await exportForAI(), 'text/plain')
  }

  const last = steps[steps.length - 1]
  return (
    <section className="card" aria-label="Export for AI">
      <h2>
        <TextIcon name="progress" className="accent" />
        Export for AI
      </h2>
      <p className="muted small">
        One file with each day’s weight, calories, macros, steps and lifts together. Run your steps Shortcut, paste, then export.
      </p>
      <div className="btn-col">
        <button className="btn" onClick={paste}>
          Paste steps
        </button>
        <button className="btn primary" onClick={exportFile}>
          Export for AI
        </button>
      </div>
      {manual && (
        <form
          className="steps-manual"
          onSubmit={(e) => {
            e.preventDefault()
            void save(text)
          }}
        >
          <label>
            <span className="muted small">Your phone didn’t share the copied text. Press and hold in the box, then tap Paste.</span>
            <textarea aria-label="Steps text" rows={4} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button className="btn small primary" type="submit" disabled={!text.trim()}>
            Save steps
          </button>
        </form>
      )}
      {msg && <p className="tip">{msg}</p>}
      <p className="muted small">
        {last ? `Steps saved up to ${short(last.date)} (${steps.length} ${steps.length === 1 ? 'day' : 'days'}).` : 'No steps saved yet.'}
      </p>
      <button className="link" onClick={() => setHelp(true)}>
        How to set up the Shortcut ›
      </button>
      <ShortcutHelp open={help} onClose={() => setHelp(false)} />
    </section>
  )
}

function ShortcutHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Steps Shortcut">
      <p className="muted small">You only do this once. Wording can differ a little between iPhone versions.</p>
      <ol className="steps-help">
        <li>
          Open the <b>Shortcuts</b> app, tap <b>+</b>, and name it “Copy steps”. You add each action below with the <b>Search</b> bar at
          the bottom.
        </li>
        <li>
          Add <b>Find Health Samples</b>. Set <b>Type</b> to <b>Steps</b>.
        </li>
        <li>
          Set the <b>Start Date</b> line to <b>is in the last {STEP_WINDOW_DAYS} days</b>. (<b>is after</b> with an early enough date works
          too.)
        </li>
        <li>
          In the same box, set <b>Group by</b> to <b>Day</b> and turn <b>Fill Missing</b> off.
        </li>
        <li>
          Add <b>Repeat with Each</b> (not plain “Repeat”). It should say “Repeat with each item in <b>Health Samples</b>”.
        </li>
        <li>
          Add <b>Text</b>. It must sit between <b>Repeat</b> and <b>End Repeat</b>; press and hold to drag it there.
        </li>
        <li>
          Tap inside the Text box. Don’t type the words: tap <b>Repeat Item</b> in the row above the keyboard, type a space, then tap{' '}
          <b>Repeat Item</b> again. You get two blue bubbles.
        </li>
        <li>
          Tap the first bubble and choose <b>Start Date</b> (date format <b>ISO 8601</b> if you see it). Tap the second and choose{' '}
          <b>Value</b>.
        </li>
        <li>
          Below <b>End Repeat</b>, add <b>Combine Text</b>. It should say “Combine <b>Repeat Results</b> with <b>New Lines</b>”.
        </li>
        <li>
          Last, add <b>Copy to Clipboard</b>. It should say “Copy <b>Combined Text</b> to clipboard”.
        </li>
        <li>
          Tap the play button and allow access to your steps. Then come back here and tap <b>Paste steps</b>.
        </li>
      </ol>
      <p className="muted small">
        What it copies should look like this, one line per day:
        <br />
        <code>2026-12-07 8234</code>
        <br />
        <code>2026-12-08 10412</code>
      </p>
      <p className="muted small">
        If the Shortcut stops with an error about too much data, open the iPhone’s Settings → Apps → Shortcuts → Advanced and turn on{' '}
        <b>Allow Sharing Large Amounts of Data</b>.
      </p>
    </Sheet>
  )
}
