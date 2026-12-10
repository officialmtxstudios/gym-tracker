import { ICON_SHAPES } from './icon-shapes'

export type IconName = keyof typeof ICON_SHAPES

/** One-colour icon that takes the colour of the text around it. Always decorative: the label next to it says it all. */
export function Icon({ name, size = 24, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={`icon ${className}`} viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <path fillRule="evenodd" d={ICON_SHAPES[name]} />
    </svg>
  )
}

/** Icon inside a line of text: centred on the capital letters, and it never makes the line taller. */
export function TextIcon({ name, size = 20, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={`icon text-icon ${className}`}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      style={{ marginBlock: -size / 4, verticalAlign: `calc(0.36em - ${size / 4}px)` }}
      aria-hidden
    >
      <path fillRule="evenodd" d={ICON_SHAPES[name]} />
    </svg>
  )
}
