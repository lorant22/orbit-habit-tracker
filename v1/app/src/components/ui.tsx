import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { dismiss, useToasts } from '../lib/toast'
import { UI } from './Icon'

export function Sheet({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label} ref={ref} tabIndex={-1}>
        <div className="sheet-grab" />
        {children}
      </div>
    </div>,
    document.body,
  )
}

/** Circular progress ring. pct 0..1 */
export function Ring({ pct, size = 40, stroke = 3.5, color = 'var(--c)', track = true }: { pct: number; size?: number; stroke?: number; color?: string; track?: boolean }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      {track && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity={0.18} strokeWidth={stroke} />}
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.max(0, Math.min(1, pct)))}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset .5s cubic-bezier(.3,1,.4,1)' }}
      />
    </svg>
  )
}

/** Tiny line chart; highlights points listed in `marks`. */
export function Sparkline({
  values,
  marks = [],
  width = 240,
  height = 46,
  color = 'var(--c)',
  invert = false,
}: {
  values: number[]
  marks?: number[]
  width?: number
  height?: number
  color?: string
  invert?: boolean
}) {
  if (values.length < 2) return <div style={{ height }} className="faint" />
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const pad = 4
  const x = (i: number) => pad + (i / (values.length - 1)) * (width - pad * 2)
  const y = (v: number) => {
    const t = (v - min) / span
    return pad + (invert ? t : 1 - t) * (height - pad * 2)
  }
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const area = `${x(0)},${height} ${pts} ${x(values.length - 1)},${height}`
  const gid = `g${Math.round(Math.random() * 1e9)}`
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#${gid})`} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {marks.map((i) => (
        <circle key={i} cx={x(i)} cy={y(values[i])} r="3" fill={color} stroke="var(--surface)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  )
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)} />
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  const box = useRef<HTMLDivElement>(null)
  // on a phone a long row scrolls sideways: keep the chosen one in sight (without moving the page)
  useEffect(() => {
    const el = box.current
    const on = el?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (el && on && el.scrollWidth > el.clientWidth) el.scrollLeft = on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2
  }, [value])
  return (
    <div className="seg" role="group" aria-label={label} ref={box}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Toasts() {
  const items = useToasts()
  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="toast">
          <span>{t.text}</span>
          {t.undo && (
            <button
              onClick={async () => {
                await t.undo?.()
                dismiss(t.id)
              }}
            >
              Undo
            </button>
          )}
          {!t.undo && (
            <button aria-label="Dismiss" onClick={() => dismiss(t.id)} style={{ color: 'inherit', opacity: 0.5 }}>
              <UI.X size={16} />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

/** Long-press (touch & mouse) + normal click on the same element. */
export function useLongPress(onLong: () => void, onClick: () => void, ms = 480) {
  const timer = useRef<number | null>(null)
  const fired = useRef(false)
  const startPos = useRef<{ x: number; y: number } | null>(null)
  const clear = () => {
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = null
  }
  return {
    onPointerDown: (e: React.PointerEvent) => {
      fired.current = false
      startPos.current = { x: e.clientX, y: e.clientY }
      clear()
      timer.current = window.setTimeout(() => {
        fired.current = true
        onLong()
      }, ms)
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s = startPos.current
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) clear()
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault()
      if (!fired.current) {
        clear()
        fired.current = true
        onLong()
      }
    },
    onClick: () => {
      if (fired.current) {
        fired.current = false
        return
      }
      onClick()
    },
  }
}
