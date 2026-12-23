// Local stand-in for the deployed web app: runs the real backend sources against in-memory fakes.
//   npm run dev   → http://127.0.0.1:8787  (data lives only while the server runs)
// In Orbit (dev build): More → Sync → Backend URL http://127.0.0.1:8787, key = ORBIT_DEV_KEY (default below).
// GET /__dump shows every tab, for debugging. A fake Orbit Health script reads 30 generated nights from a
// fake Google Health API and pushes them in, then again every minute (ORBIT_DEV_HEALTH=0 starts without
// health data, as before setupHealth()).
// GET /__shortcut?days=28 plays the iPhone shortcut: sends that many generated days of screen time (after
// the app has made the screen time key).
// --old (with --port 8788): behaves like backend 3, before the Screen time tab, to test how the app waits
// for a backend update. GET /__update then turns it into the current backend with the data kept, as a
// redeploy does.
import { createServer } from 'node:http'
import { seedDemoHealth } from './fake-health.mjs'
import { loadBackend, loadHealthScript } from './fakes.mjs'

const arg = (name) => {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : undefined
}
const PORT = Number(arg('--port') || process.env.PORT || 8787)
const KEY = process.env.ORBIT_DEV_KEY || 'orbit-local-dev-key'

const w = loadBackend()
const current = { v: w.ctx.BACKEND_VERSION, order: w.ctx.TABLE_ORDER, screenKey: w.ctx.handleScreenKey_ }
let old = process.argv.includes('--old')
if (old) {
  w.ctx.BACKEND_VERSION = 3
  w.ctx.TABLE_ORDER = current.order.filter((t) => t !== 'screen')
  w.ctx.handleScreenKey_ = () => ({ ok: false, error: 'unknown-op' })
}
w.ctx.setup()
w.props.set('ORBIT_KEY', KEY)
if (process.env.ORBIT_DEV_HEALTH !== '0') {
  const h = loadHealthScript(w)
  seedDemoHealth(h.health, new Date().toISOString().slice(0, 10), 30)
  h.ctx.setupHealth()
  setInterval(() => h.ctx.healthPull(), 60000).unref()
}

/** What the shortcut sends: "# date" lines, each followed by "App (duration)" lines as iOS 27 writes them, a website among them. */
function shortcutText(days) {
  const apps = [['Instagram', 52], ['YouTube', 47], ['\u200eWhatsApp', 28], ['Safari', 24], ['Spotify', 12], ['Notes', 9], ['Maps', 4]]
  const text = (min) => (min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`)
  const out = []
  for (let i = 1; i <= days; i++) {
    out.push('# ' + new Date(Date.now() - i * 86400000).toISOString().slice(0, 10))
    for (const [name, min] of apps) out.push(`${name} (${text(Math.max(1, Math.round(min * (0.6 + Math.random() * 0.9))))})`)
    out.push('en.wikipedia.org (6m)')
  }
  return out.join('\n')
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors).end()
    return
  }
  if (req.method === 'GET' && req.url === '/__dump') {
    const dump = Object.fromEntries(w.tabs().map((t) => [t.title, w.cells(t.title)]))
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }).end(JSON.stringify(dump, null, 1))
    return
  }
  if (req.method === 'GET' && req.url?.startsWith('/__shortcut')) {
    const days = Number(new URL(req.url, 'http://x').searchParams.get('days')) || 3
    const out = w.ctx.doPost({ postData: { contents: JSON.stringify({ op: 'screenPush', key: w.props.get('ORBIT_SCREEN_KEY') ?? '', text: shortcutText(days) }) } })
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }).end(out.getContent())
    return
  }
  if (req.method === 'GET' && req.url === '/__update') {
    if (old) {
      Object.assign(w.ctx, { BACKEND_VERSION: current.v, TABLE_ORDER: current.order, handleScreenKey_: current.screenKey })
      old = false
    }
    res.writeHead(200, { ...cors, 'Content-Type': 'text/plain' }).end(`backend ${w.ctx.BACKEND_VERSION}`)
    return
  }
  if (req.method === 'GET') {
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }).end(w.ctx.doGet().getContent())
    return
  }
  let body = ''
  req.on('data', (c) => (body += c))
  req.on('end', () => {
    const delay = Number(process.env.ORBIT_DEV_DELAY || 300) // the real web app takes 1–3 s
    setTimeout(() => {
      const out = w.ctx.doPost({ postData: { contents: body } }).getContent()
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }).end(out)
    }, delay)
  })
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Orbit dev backend ${w.ctx.BACKEND_VERSION} on http://127.0.0.1:${PORT}  (key: ${KEY})`)
})
