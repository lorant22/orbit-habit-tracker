import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import { db, mode } from './lib/db'
import { addDemoDays, addDemoDaysOff, addDemoGoals, addDemoJournal, addDemoScreen, addDemoTodos, addDemoUpkeep, generateDemo } from './lib/demo'
import { runMigrations } from './lib/migrations'
import { starterData } from './lib/seed'
import { startSync } from './lib/sync'
import { applyTheme } from './lib/theme'
import './styles.css'

applyTheme()
registerSW({ immediate: true })

async function boot() {
  // never run inside someone else's frame (clickjacking); GitHub Pages cannot send frame-ancestors
  if (import.meta.env.PROD && window.top !== window.self) {
    document.body.textContent = 'Orbit cannot be opened inside another page.'
    return
  }
  if (mode === 'demo' && (await db.trackers.count()) === 0) await generateDemo()
  else if (mode === 'demo') {
    await addDemoGoals()
    await addDemoUpkeep()
    await addDemoJournal()
    await addDemoScreen()
    await addDemoDays()
    await addDemoDaysOff()
    await addDemoTodos()
  }
  if ((mode === 'local' || mode === 'drive') && (await db.trackers.count()) === 0) {
    const { areas, trackers } = starterData()
    await db.areas.bulkPut(areas)
    await db.trackers.bulkPut(trackers)
  }
  await runMigrations()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  startSync()
}

boot()
