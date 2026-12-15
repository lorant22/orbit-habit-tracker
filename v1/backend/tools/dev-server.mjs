// Local stand-in for the deployed web app: runs the real backend sources against in-memory fakes.
//   npm run dev   → http://127.0.0.1:8787  (data lives only while the server runs)
// In Orbit (dev build): More → Sync → Backend URL http://127.0.0.1:8787, key = ORBIT_DEV_KEY (default below).
// GET /__dump shows every tab, for debugging. A fake Orbit Health script reads 30 generated nights from a
// fake Google Health API and pushes them in, then again every minute (ORBIT_DEV_HEALTH=0 starts without
// health data, as before setupHealth()).
import { createServer } from 'node:http'
import { seedDemoHealth } from './fake-health.mjs'
import { loadBackend, loadHealthScript } from './fakes.mjs'

const PORT = Number(process.env.PORT || 8787)
const KEY = process.env.ORBIT_DEV_KEY || 'orbit-local-dev-key'

const w = loadBackend()
w.ctx.setup()
w.props.set('ORBIT_KEY', KEY)
if (process.env.ORBIT_DEV_HEALTH !== '0') {
  const h = loadHealthScript(w)
  seedDemoHealth(h.health, new Date().toISOString().slice(0, 10), 30)
  h.ctx.setupHealth()
  setInterval(() => h.ctx.healthPull(), 60000).unref()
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
  console.log(`Orbit dev backend on http://127.0.0.1:${PORT}  (key: ${KEY})`)
})
