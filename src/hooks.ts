import { useEffect, useState } from 'react'

/** Current time in ms, refreshed every `ms`. Use `new Date(useNow())` instead of `new Date()` in render. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}
