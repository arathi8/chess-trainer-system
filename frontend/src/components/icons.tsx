import type { ReactNode } from 'react'

// The interface's line icons (24x24 grid, drawn with the current text colour), in one place instead of a
// copy in every screen that uses them.

function Icon({ size, children }: { size: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      {children}
    </svg>
  )
}

type IconProps = { size?: number }

export const ArrowLeft = ({ size = 15 }: IconProps) => <Icon size={size}><path d="M19 12H5M12 19l-7-7 7-7" /></Icon>
export const ArrowRight = ({ size = 17 }: IconProps) => <Icon size={size}><path d="M5 12h14M12 5l7 7-7 7" /></Icon>
export const Close = ({ size = 19 }: IconProps) => <Icon size={size}><path d="M18 6 6 18M6 6l12 12" /></Icon>
export const ChevronDown = ({ size = 15 }: IconProps) => <Icon size={size}><path d="m6 9 6 6 6-6" /></Icon>
export const Plus = ({ size = 19 }: IconProps) => <Icon size={size}><path d="M12 5v14M5 12h14" /></Icon>
export const Upload = ({ size = 18 }: IconProps) => (
  <Icon size={size}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" /></Icon>
)
export const Book = ({ size = 18 }: IconProps) => (
  <Icon size={size}>
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
  </Icon>
)
export const FileUp = ({ size = 24 }: IconProps) => (
  <Icon size={size}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6M12 18v-6M9 15l3-3 3 3" />
  </Icon>
)
export const Users = ({ size = 16 }: IconProps) => (
  <Icon size={size}>
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
  </Icon>
)
