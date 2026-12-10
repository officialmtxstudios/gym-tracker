// Daily step counts pasted in from an iPhone Shortcut (web apps can't read Apple Health themselves).
import type { StepDay } from '../types'
import { dayKey } from './calc'

/** How many days the Shortcut copies. */
export const STEP_WINDOW_DAYS = 90
/** From this many days up, the paste is the Shortcut's rolling window, so its first day may be cut off. */
const WINDOW_MIN_DAYS = 8

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const CLOCK = String.raw`(?:,?\s*(?:at\s*)?\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?)?`
// What the Shortcut is told to write (2026-12-08, with or without a time), then the two ways an iPhone writes a date
// when the format was left alone (Dec 8, 2026 at 12:00 AM; 12/8/26, 12:00 AM).
const ISO = /(\d{4})-(\d{1,2})-(\d{1,2})(?:T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?/
const WORDS = new RegExp(String.raw`([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})${CLOCK}`, 'i')
const SLASHES = new RegExp(String.raw`(\d{1,2})/(\d{1,2})/(\d{4}|\d{2})${CLOCK}`, 'i')

function findDate(line: string): { day: string; rest: string } | null {
  let m: RegExpExecArray | null
  let y: number, mo: number, d: number
  if ((m = ISO.exec(line))) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  else if ((m = WORDS.exec(line)) && MONTHS.includes(m[1].toLowerCase()))
    [y, mo, d] = [Number(m[3]), MONTHS.indexOf(m[1].toLowerCase()) + 1, Number(m[2])]
  else if ((m = SLASHES.exec(line))) [y, mo, d] = [Number(m[3]) + (m[3].length === 2 ? 2000 : 0), Number(m[1]), Number(m[2])]
  else return null
  const date = new Date(y, mo - 1, d)
  if (date.getMonth() !== mo - 1 || date.getDate() !== d) return null
  return { day: dayKey(date), rest: line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length) }
}

/**
 * Reads "2026-12-08 8234" lines. Leaves out today (not finished) and the oldest day of a long paste (the 90-day
 * window can start mid-day). Throws a readable error when the text isn't one total per day: adding up several
 * lines for a day isn't safe, because an iPhone and an Apple Watch both record the same walk.
 */
export function parseSteps(text: string, today: string): StepDay[] {
  const days = new Map<string, number>()
  for (const raw of text.split(/[\r\n]+/)) {
    const found = findDate(raw.replace(/[  ]/g, ' ')) // iPhones put special spaces before AM/PM
    const n = found && /\d[\d,]*(?:\.\d+)?/.exec(found.rest)
    if (!found || !n) continue
    const steps = Number(n[0].replace(/,/g, ''))
    if (days.has(found.day)) throw new Error('Nothing saved: some days appear more than once. In the Shortcut, set “Group by” to Day, run it again, then paste.')
    days.set(found.day, steps)
  }
  if (days.size === 0) {
    const start = text.trim().replace(/\s+/g, ' ').slice(0, 60)
    throw new Error(
      start
        ? `Nothing saved: no steps found. The copied text starts with “${start}”. Run the Shortcut again, then paste.`
        : 'Nothing saved: there’s no copied text. Run the Shortcut first, then paste.',
    )
  }
  const out = [...days]
    .map(([date, steps]) => ({ date, steps: Math.round(steps) }))
    .filter((d) => d.date < today && d.steps <= 200_000)
    .sort((a, b) => a.date.localeCompare(b.date))
  if (out.length === 0) throw new Error('Nothing saved: only today’s steps were copied, and today isn’t finished yet.')
  return out.length >= WINDOW_MIN_DAYS ? out.slice(1) : out
}
