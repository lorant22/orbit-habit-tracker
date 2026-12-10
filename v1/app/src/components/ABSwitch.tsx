import { flipCompare, stopCompare, useAB, useVariants } from '../lib/design'
import { UI } from './Icon'

/** Floating A|B pill shown on every screen while two design variants are being compared. */
export function ABSwitch() {
  const ab = useAB()
  const variants = useVariants()
  if (!ab.on || !variants) return null
  const a = variants.find((v) => v.id === ab.a)
  const b = variants.find((v) => v.id === ab.b)
  if (!a || !b) return null
  return (
    <div className="ab-switch" role="group" aria-label="Compare design variants">
      <button aria-pressed={ab.showing === 'a'} onClick={() => ab.showing !== 'a' && flipCompare()} title={a.name}>
        A · {a.name}
      </button>
      <button aria-pressed={ab.showing === 'b'} onClick={() => ab.showing !== 'b' && flipCompare()} title={b.name}>
        B · {b.name}
      </button>
      <button className="ab-x" onClick={stopCompare} aria-label="Stop comparing" title="Stop comparing (keeps the one on screen)">
        <UI.X size={15} />
      </button>
    </div>
  )
}
