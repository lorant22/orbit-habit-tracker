import type { ReactNode } from 'react'
import { go } from '../lib/router'
import { UI } from './Icon'

/** Page header for sub-pages (of More, unless `back` names another page), with a back button. */
export function SubHead({ title, eyebrow, action, back = 'more' }: { title: string; eyebrow: string; action?: ReactNode; back?: string }) {
  return (
    <header className="page-head">
      <div className="row" style={{ gap: 4 }}>
        <button className="icon-btn" onClick={() => go(back)} aria-label="Back">
          <UI.ChevronLeft size={22} />
        </button>
        <div>
          <div className="eyebrow">{eyebrow}</div>
          <h1>{title}</h1>
        </div>
      </div>
      {action}
    </header>
  )
}
