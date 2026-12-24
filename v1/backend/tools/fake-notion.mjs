// A small fake of the Notion API (version 2026-12-01) with a tasks and a projects database. As strict as
// the real one where it matters: unknown properties and options of the wrong type are a validation_error,
// only the shared data sources exist, properties come back only when asked for (filter_properties), dashed
// ids. The names below are made up. Used by notion.test.mjs and the local dev server.
import { randomUUID } from 'node:crypto'

export const NOTION_HOST = 'https://api.notion.com/v1/'
export const FAKE_NOTION_TOKEN = 'fake_notion_token_0123456789abcdef'

const TASKS = '11111111-1111-4111-8111-111111111111'
const PROJECTS = '22222222-2222-4222-8222-222222222222'
const opt = (name, color = 'default') => ({ id: randomUUID().slice(0, 4), name, color, description: null })
const hex = (id) => id.replace(/-/g, '')
const rich = (text) => (text ? [{ type: 'text', text: { content: text, link: null }, plain_text: text, href: null }] : [])

export function newNotion() {
  const done = opt('Done', 'green')
  const prop = (type, def) => ({ id: randomUUID().slice(0, 4), type, [type]: def })
  const sources = {
    [TASKS]: {
      Task: { id: 'title', type: 'title', title: {} },
      Done: prop('checkbox', {}),
      'Deadline': prop('date', {}),
      Area: prop('select', { options: [opt('Study', 'yellow'), opt('Job', 'brown'), opt('Home', 'purple')] }),
      'Time needed': prop('select', { options: [opt('5 min', 'green'), opt('30 min', 'blue'), opt('1-2 h', 'yellow'), opt('Half a day', 'red')] }),
      Who: prop('select', { options: [opt('Me', 'blue'), opt('Claude', 'green'), opt('Drafted by Claude', 'yellow'), opt('Waiting', 'gray')] }),
      Project: prop('relation', { data_source_id: PROJECTS, type: 'single_property', single_property: {}, limit: null }),
      'Sub-tasks': prop('relation', { data_source_id: TASKS, type: 'dual_property', dual_property: { synced_property_name: 'Parent task' }, limit: null }),
      'Parent task': prop('relation', { data_source_id: TASKS, type: 'dual_property', dual_property: { synced_property_name: 'Sub-tasks' }, limit: null }),
      'Claude note': prop('rich_text', {}),
    },
    [PROJECTS]: {
      Name: { id: 'title', type: 'title', title: {} },
      Status: prop('status', { options: [opt('Active'), done], groups: [{ id: 'g1', name: 'In progress', option_ids: [] }, { id: 'g2', name: 'Complete', option_ids: [done.id] }] }),
    },
  }
  const shared = new Set([TASKS, PROJECTS])
  const pages = new Map()
  const calls = []
  const n = {
    TASKS, PROJECTS, sources, shared, pages, calls,
    /** { down: true } → 503; { failNext: [status, …] }; { swallow: true }: a create works but answers 503 */
    net: { down: false, failNext: [], swallow: false },
    now: () => Date.now(),
    /** what the owner does in Notion: adds a task */
    add(values = {}, at = n.now()) {
      const id = randomUUID()
      const p = { id, source: TASKS, created: at, edited: at, trashed: false, props: { Done: { checkbox: false }, ...toProps(values) } }
      pages.set(id, p)
      return p
    },
    addProject(name, status = 'Active') {
      const id = randomUUID()
      const p = { id, source: PROJECTS, created: 1, edited: n.now(), trashed: false, props: { Name: { title: rich(name) }, Status: { status: { name: status } } } }
      pages.set(id, p)
      return p
    },
    /** … or edits one */
    edit(page, values, at = n.now()) {
      Object.assign(page.props, toProps(values))
      page.edited = at
    },
    tasks: () => [...pages.values()].filter((p) => p.source === TASKS && !p.trashed),
    find: (title) => n.tasks().find((p) => read(p).title === title),
    read: (p) => read(p),
    request,
  }

  function toProps(v) {
    const out = {}
    if ('title' in v) out.Task = { title: rich(v.title) }
    if ('done' in v) out.Done = { checkbox: v.done }
    if ('due' in v) out['Deadline'] = { date: v.due ? (typeof v.due === 'string' ? { start: v.due, end: null, time_zone: null } : v.due) : null }
    if ('area' in v) out.Area = { select: v.area ? { name: v.area } : null }
    if ('effort' in v) out['Time needed'] = { select: v.effort ? { name: v.effort } : null }
    if ('who' in v) out.Who = { select: v.who ? { name: v.who } : null }
    if ('project' in v) out.Project = { relation: v.project ? [{ id: v.project.id }] : [] }
    if ('parent' in v) out['Parent task'] = { relation: v.parent ? [{ id: v.parent.id }] : [] }
    if ('note' in v) out['Claude note'] = { rich_text: rich(v.note) }
    return out
  }

  function read(p) {
    const x = p.props
    return {
      title: (x.Task?.title ?? []).map((t) => t.plain_text).join(''),
      done: x.Done?.checkbox ?? false,
      due: x['Deadline']?.date ?? null,
      area: x.Area?.select?.name ?? null,
      effort: x['Time needed']?.select?.name ?? null,
      who: x.Who?.select?.name ?? null,
      project: x.Project?.relation?.[0]?.id ?? null,
      parent: x['Parent task']?.relation?.[0]?.id ?? null,
      note: (x['Claude note']?.rich_text ?? []).map((t) => t.plain_text).join(''),
    }
  }

  const err = (status, code, message, headers = {}) => ({ status, body: { object: 'error', status, code, message }, headers })
  const ok = (body) => ({ status: 200, body, headers: {} })

  function pageJson(p, names) {
    const schema = sources[p.source]
    const properties = {}
    for (const [name, def] of Object.entries(schema)) {
      if (names && !names.includes(name) && !names.includes(def.id)) continue
      const empty = { title: [], rich_text: [], relation: [], checkbox: false }[def.type] ?? null
      properties[name] = { id: def.id, type: def.type, [def.type]: p.props[name]?.[def.type] ?? empty, ...(def.type === 'relation' ? { has_more: false } : {}) }
    }
    return {
      object: 'page', id: p.id, created_time: new Date(p.created).toISOString(), last_edited_time: new Date(p.edited).toISOString(),
      in_trash: p.trashed, is_archived: false, url: `https://www.notion.so/Task-${hex(p.id)}`, parent: { type: 'data_source_id', data_source_id: p.source }, properties,
    }
  }

  const sourceJson = (id) => ({ object: 'data_source', id, in_trash: false, title: rich(id === TASKS ? 'My tasks' : 'My projects'), parent: { type: 'database_id', database_id: id.replace(/^./, 'f') }, properties: Object.fromEntries(Object.entries(sources[id]).map(([name, d]) => [name, { name, ...d }])) })

  function matches(p, f) {
    if (!f) return true
    if (f.or) return f.or.some((x) => matches(p, x))
    if (f.and) return f.and.every((x) => matches(p, x))
    if (f.timestamp === 'last_edited_time') {
      if ('property' in f) throw new Error('timestamp filter with a property')
      return p.edited >= Date.parse(f.last_edited_time.on_or_after)
    }
    if (sources[p.source][f.property]?.type === 'checkbox') return (p.props[f.property]?.checkbox ?? false) === f.checkbox.equals
    throw new Error('filter not in the fake: ' + JSON.stringify(f))
  }

  /** Checks property values against the schema and returns them as stored, or an error text. */
  function checkProps(source, props) {
    const out = {}
    for (const [name, v] of Object.entries(props)) {
      const def = sources[source][name]
      if (!def) return `${name} is not a property that exists.`
      const x = v[def.type]
      if (x === undefined) return `${name} is expected to be ${def.type}.`
      if (def.type === 'title' || def.type === 'rich_text') {
        if (x.some((t) => t.text.content.length > 2000)) return 'text.content.length should be ≤ 2000'
        out[name] = { [def.type]: x.map((t) => ({ ...t, plain_text: t.text.content })) }
      } else if (def.type === 'date' && x) {
        const timed = x.start.includes('T')
        if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?$/.test(x.start)) return 'date.start should be a valid ISO 8601 date string'
        if (timed !== !!x.time_zone) return 'time_zone goes with a time and only with a time'
        if (x.end && x.end <= x.start) return 'date.end must be after start'
        out[name] = { date: { start: timed ? x.start + '.000+00:00' : x.start, end: x.end ? (timed ? x.end + '.000+00:00' : x.end) : null, time_zone: null } }
      } else if (def.type === 'select' && x) {
        // the real API would add a new option here; Orbit must never do that
        if (!def.select.options.some((o) => o.name === x.name)) throw new Error(`a new option "${x.name}" would be created in ${name}`)
        out[name] = { select: { name: x.name } }
      } else out[name] = { [def.type]: x }
    }
    return out
  }

  function request(method, url, headers, payload) {
    const u = new URL(url)
    const path = u.pathname.replace('/v1/', '')
    const body = payload ? JSON.parse(payload) : {}
    calls.push({ method, path, body, query: u.searchParams })
    if (headers['Notion-Version'] !== '2026-12-01') return err(400, 'missing_version', 'Notion-Version')
    if (headers.Authorization !== `Bearer ${FAKE_NOTION_TOKEN}`) return err(401, 'unauthorized', 'API token is invalid.')
    if (n.net.down) return err(503, 'service_unavailable', 'down')
    if (n.net.failNext.length) {
      const s = n.net.failNext.shift()
      if (s) return err(s, { 429: 'rate_limited', 400: 'validation_error', 529: 'service_overload' }[s] ?? 'error', 'try later', { 'Retry-After': '2' })
    }
    let m
    if (method === 'post' && path === 'search') {
      if (body.filter?.value !== 'data_source') return err(400, 'validation_error', 'filter')
      return ok({ object: 'list', results: [...shared].map(sourceJson), has_more: false, next_cursor: null })
    }
    if (method === 'post' && (m = /^data_sources\/([0-9a-f-]{36})\/query$/.exec(path))) {
      if (!shared.has(m[1])) return err(404, 'object_not_found', 'Could not find data source')
      const names = u.searchParams.getAll('filter_properties')
      const bad = names.find((x) => !sources[m[1]][x])
      if (bad) return err(400, 'validation_error', `unknown property ${bad}`)
      const all = [...pages.values()].filter((p) => p.source === m[1] && !p.trashed && matches(p, body.filter))
      const from = body.start_cursor ? Number(body.start_cursor) : 0
      const size = Math.min(100, body.page_size ?? 100)
      const more = all.length > from + size
      return ok({ object: 'list', results: all.slice(from, from + size).map((p) => pageJson(p, names.length ? names : ['title'])), has_more: more, next_cursor: more ? String(from + size) : null })
    }
    if (method === 'post' && path === 'pages') {
      const src = body.parent?.data_source_id
      if (!shared.has(src)) return err(404, 'object_not_found', 'Could not find data source')
      const props = checkProps(src, body.properties)
      if (typeof props === 'string') return err(400, 'validation_error', props)
      const p = { id: randomUUID(), source: src, created: n.now(), edited: n.now(), trashed: false, props }
      pages.set(p.id, p)
      return n.net.swallow ? err(503, 'service_unavailable', 'the page exists all the same') : ok(pageJson(p))
    }
    if ((m = /^pages\/([0-9a-f-]{36})$/.exec(path))) {
      const p = pages.get(m[1])
      if (!p || !shared.has(p.source)) return err(404, 'object_not_found', 'Could not find page')
      if (method === 'get') return ok(pageJson(p))
      if (method === 'patch') {
        if (Object.keys(body).join() !== 'properties') throw new Error('only properties may be sent: ' + Object.keys(body))
        const props = checkProps(p.source, body.properties)
        if (typeof props === 'string') return err(400, 'validation_error', props)
        Object.assign(p.props, props)
        p.edited = n.now()
        return ok(pageJson(p))
      }
    }
    throw new Error(`Not in the fake Notion: ${method} ${path}`)
  }
  return n
}
