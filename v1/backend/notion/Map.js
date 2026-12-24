// Orbit Notion – which Notion property is which Orbit field, and the conversion both ways.
//
// Nothing about the owner's databases is written in the code: buildMap_() looks at the databases shared
// with the connection and recognises the properties by type and, where that is not enough, by common
// names. setupNotion() prints what it found. The map is kept in the Script Property ORBIT_NOTION_MAP and
// refreshed with every full check, so a renamed property or a new area is picked up by itself.

var TODO_FIELDS = ['title', 'done', 'due', 'time', 'area', 'effort', 'who', 'projectId', 'parentId'];
/** groups that change together; the names are the keys of `at` (TodosIn.js in the backend) */
var GROUPS = { title: ['title'], done: ['done'], when: ['due', 'time'], area: ['area'], effort: ['effort'], who: ['who'], project: ['projectId'], parent: ['parentId'] };

// ---------------------------------------------------------------- recognising the databases

/** The data sources shared with the connection. */
function sharedSources_() {
  var out = [];
  var cursor = null;
  for (var i = 0; i < 5; i++) {
    var body = { filter: { property: 'object', value: 'data_source' }, page_size: 100 };
    if (cursor) body.start_cursor = cursor;
    var res = notion_('post', 'search', body);
    (res.results || []).forEach(function (d) { if (d && d.object === 'data_source' && d.in_trash !== true && hexId_(d.id)) out.push(d); });
    if (!res.has_more || !res.next_cursor) break;
    cursor = res.next_cursor;
  }
  return out;
}

function propsOf_(ds) {
  var p = ds.properties || {};
  return Object.keys(p).map(function (name) {
    var x = p[name];
    return { name: name, type: x.type, def: x[x.type] || {} };
  });
}

/** The property of a type whose name matches, else the first one of that type. */
function pick_(list, type, re) {
  var some = list.filter(function (x) { return x.type === type; });
  return some.filter(function (x) { return re.test(x.name); })[0] || some[0] || null;
}

/** A task list has a checkbox, a date and a relation to itself, or at least a checkbox and a date. */
function isTaskList_(ds) {
  var list = propsOf_(ds);
  var has = function (t) { return list.some(function (x) { return x.type === t; }); };
  return has('checkbox') && has('date');
}

function hasSelfRelation_(ds) {
  return propsOf_(ds).some(function (x) { return x.type === 'relation' && hexId_(x.def.data_source_id) === hexId_(ds.id); });
}

function findTasks_(sources) {
  var wanted = hexId_((/[0-9a-f]{32}/i.exec(String(props_().getProperty('ORBIT_NOTION_TASKS') || '').replace(/-/g, '')) || [])[0]);
  if (wanted) {
    var hit = sources.filter(function (d) { return hexId_(d.id) === wanted || hexId_((d.parent || {}).database_id) === wanted; })[0];
    if (!hit) throw new Error('notion-no-tasks');
    return hit;
  }
  var some = sources.filter(isTaskList_);
  if (some.length > 1) {
    var self = some.filter(hasSelfRelation_);
    if (self.length) some = self;
  }
  if (!some.length) throw new Error('notion-no-tasks');
  if (some.length > 1) throw new Error('notion-many-tasks');
  return some[0];
}

// ---------------------------------------------------------------- options

/** "5 min", "1–2 hours", "Half a day" → one of 5, 30, 90, 240 (minutes); null when it is not a length of time */
function effortOf_(name) {
  var s = String(name).toLowerCase();
  if (/half|f[ée]l/.test(s) && /day|nap/.test(s)) return 240;
  var m = /(\d+(?:[.,]\d+)?)(?:\s*[-–—]\s*(\d+(?:[.,]\d+)?))?\s*([a-zóáéí]+)/.exec(s);
  if (!m) return null;
  var a = Number(m[1].replace(',', '.'));
  var b = m[2] ? Number(m[2].replace(',', '.')) : a;
  var unit = /^(m|p)/.test(m[3]) ? 1 : /^(h|ó|o)/.test(m[3]) ? 60 : /^(d|nap)/.test(m[3]) ? 480 : 0;
  if (!unit) return null;
  var min = ((a + b) / 2) * unit;
  return min <= 10 ? 5 : min <= 45 ? 30 : min <= 150 ? 90 : 240;
}

/** who a task is with: Claude, prepared by Claude for the owner to check, someone else, or the owner */
function whoOf_(name) {
  var s = String(name).trim().toLowerCase();
  if (/claude/.test(s)) return s === 'claude' ? 'claude' : 'review';
  if (/wait|v[áa]r/.test(s)) return 'waiting';
  return 'me';
}

function optionsOf_(prop) {
  return ((prop && prop.def.options) || []).map(function (o) { return { name: String(o.name), color: String(o.color || 'default') }; });
}

/** first option per value: { value: option name } */
function firstPer_(options, valueOf) {
  var out = {};
  options.forEach(function (o) {
    var v = valueOf(o.name);
    if (v !== null && out[v] === undefined) out[v] = o.name;
  });
  return out;
}

// ---------------------------------------------------------------- the map

function plain_(rich) {
  return (Array.isArray(rich) ? rich : []).map(function (t) { return (t && t.plain_text) || ''; }).join('').replace(/\s+/g, ' ').trim();
}

function buildMap_() {
  var sources = sharedSources_();
  var ds = findTasks_(sources);
  var list = propsOf_(ds);
  var name = function (p) { return p ? p.name : null; };
  var selects = list.filter(function (x) { return x.type === 'select'; });
  var who = selects.filter(function (x) { return optionsOf_(x).some(function (o) { return /claude/i.test(o.name); }); })[0] || null;
  var effort = selects.filter(function (x) {
    var o = optionsOf_(x);
    return x !== who && o.length > 0 && o.every(function (y) { return effortOf_(y.name) !== null; });
  })[0] || null;
  var others = selects.filter(function (x) { return x !== who && x !== effort; });
  var area = others.filter(function (x) { return /area|ter[üu]let/i.test(x.name); })[0] || (others.length === 1 ? others[0] : null);
  var self = hexId_(ds.id);
  var relations = list.filter(function (x) { return x.type === 'relation'; });
  var parent = relations.filter(function (x) { return hexId_(x.def.data_source_id) === self && /parent|sz[üu]l/i.test(x.name); })[0] || null;
  var project = relations.filter(function (x) { return hexId_(x.def.data_source_id) !== self && /proje[ck]t/i.test(x.name); })[0] || null;
  var texts = list.filter(function (x) { return x.type === 'rich_text'; });
  var note = texts.filter(function (x) { return /claude/i.test(x.name); })[0] || texts.filter(function (x) { return /note|jegyzet/i.test(x.name); })[0] || null;

  var map = {
    at: Date.now(),
    tasks: self,
    title: name(pick_(list, 'title', /./)),
    done: name(pick_(list, 'checkbox', /done|k[ée]sz/i)),
    due: name(pick_(list, 'date', /due|deadline|hat[áa]r/i)),
    area: name(area),
    effort: name(effort),
    who: name(who),
    parent: name(parent),
    project: name(project),
    note: name(note),
    areas: area ? optionsOf_(area).slice(0, 100) : [],
    efforts: effort ? firstPer_(optionsOf_(effort), effortOf_) : {},
    whos: who ? firstPer_(optionsOf_(who), whoOf_) : {},
    projectsSource: null,
    projectTitle: null,
    projectStatus: null,
    projectClosed: [],
  };
  if (!map.title || !map.done || !map.due) throw new Error('notion-no-tasks');

  var target = project ? hexId_(project.def.data_source_id) : '';
  var hub = sources.filter(function (d) { return hexId_(d.id) === target; })[0];
  if (hub) {
    var hp = propsOf_(hub);
    var status = pick_(hp, 'status', /status|[áa]llapot/i);
    map.projectsSource = target;
    map.projectTitle = name(pick_(hp, 'title', /./));
    if (status) {
      map.projectStatus = status.name;
      var ids = {};
      (status.def.groups || []).forEach(function (g) { if (/complete|k[ée]sz/i.test(g.name)) (g.option_ids || []).forEach(function (i) { ids[i] = true; }); });
      map.projectClosed = (status.def.options || []).filter(function (o) { return ids[o.id]; }).map(function (o) { return o.name; });
    }
  } else {
    map.project = null; // without its database the relation reads as empty, so it is left alone
  }
  return map;
}

/** Projects for the app's list: { id, name, active }. */
function readProjects_(map) {
  if (!map.projectsSource) return [];
  var names = [map.projectTitle].concat(map.projectStatus ? [map.projectStatus] : []);
  return queryAll_(map.projectsSource, names, { sorts: [{ timestamp: 'last_edited_time', direction: 'descending' }] })
    .map(function (p) {
      var x = p.properties || {};
      var st = map.projectStatus && x[map.projectStatus] && x[map.projectStatus].status;
      return { id: hexId_(p.id), name: plain_((x[map.projectTitle] || {}).title), active: !(st && map.projectClosed.indexOf(st.name) >= 0) };
    })
    .filter(function (p) { return p.id && p.name; })
    .slice(0, 200);
}

function propNames_(map) {
  return ['title', 'done', 'due', 'area', 'effort', 'who', 'parent', 'project', 'note'].map(function (k) { return map[k]; }).filter(Boolean);
}

// ---------------------------------------------------------------- Notion → Orbit

/** { d: 'YYYY-MM-DD', t: 'HH:mm' | undefined } of a Notion date text, in the script's time zone */
function dateParts_(s) {
  if (typeof s !== 'string') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { d: s };
  var ms = Date.parse(s);
  if (!isFinite(ms)) return null;
  var x = Utilities.formatDate(new Date(ms), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm').split(' ');
  return { d: x[0], t: x[1] };
}

function firstRelation_(prop) {
  var r = prop && prop.relation;
  return Array.isArray(r) && r[0] ? hexId_(r[0].id) : '';
}

/** The Orbit fields of a task page; `orbitId` turns a Notion page id into an Orbit id (or undefined). */
function valuesOf_(page, map, orbitId) {
  var x = page.properties || {};
  var get = function (k) { return map[k] ? x[map[k]] || {} : {}; };
  var v = { title: plain_(get('title').title).slice(0, 2000), done: get('done').checkbox === true };
  var date = get('due').date;
  var start = date ? dateParts_(date.start) : null;
  if (start) {
    v.due = start.d;
    if (start.t) v.time = start.t;
  }
  if (get('area').select) v.area = String(get('area').select.name).slice(0, 100);
  if (get('effort').select) v.effort = effortOf_(get('effort').select.name) || undefined;
  if (get('who').select) v.who = whoOf_(get('who').select.name);
  v.projectId = firstRelation_(get('project')) || undefined;
  var parent = firstRelation_(get('parent'));
  v.parentId = (parent && orbitId(parent)) || undefined;
  return v;
}

function noteOf_(page, map) {
  return map.note ? plain_(((page.properties || {})[map.note] || {}).rich_text).slice(0, 4000) || undefined : undefined;
}

// ---------------------------------------------------------------- Orbit → Notion

/** Can this group of the to-do be written to Notion as it is? (An unknown area must not create an option.) */
function canWrite_(g, r, map, notionId) {
  switch (g) {
    case 'title': return !!r.title;
    case 'done':
    case 'when': return true;
    case 'area': return !!map.area && (r.area === undefined || map.areas.some(function (a) { return a.name === r.area; }));
    case 'effort': return !!map.effort && (r.effort === undefined || map.efforts[r.effort] !== undefined);
    case 'who': return !!map.who && (r.who === undefined || map.whos[r.who] !== undefined);
    case 'project': return !!map.project && (r.projectId === undefined || (map.projectIds || []).indexOf(r.projectId) >= 0);
    case 'parent': return !!map.parent && (r.parentId === undefined || !!notionId(r.parentId));
  }
  return false;
}

/** 'YYYY-MM-DD' moved by n days */
function shift_(d, n) {
  return new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)) + n)).toISOString().slice(0, 10);
}

/** The Notion date value; a range keeps its length when the task moves. */
function dateValue_(r, page, map) {
  if (!r.due) return null;
  var out = { start: r.due + (r.time ? 'T' + r.time + ':00' : '') };
  var old = page && ((page.properties || {})[map.due] || {}).date;
  var from = old && dateParts_(old.start);
  var to = old && old.end ? dateParts_(old.end) : null;
  if (from && to && !!to.t === !!r.time) {
    var end = shift_(to.d, Math.round((Date.parse(r.due) - Date.parse(from.d)) / 86400000));
    out.end = end + (to.t ? 'T' + to.t + ':00' : '');
    if (out.end <= out.start) delete out.end;
  }
  if (r.time) out.time_zone = Session.getScriptTimeZone();
  return out;
}

/** The property values of the given groups, ready for the API. */
function propertiesOf_(groups, r, page, map, notionId) {
  var out = {};
  var select = function (name) { return { select: name === undefined ? null : { name: name } }; };
  var relation = function (id) { return { relation: id ? [{ id: pathId_(id) }] : [] }; };
  groups.forEach(function (g) {
    if (g === 'title') out[map.title] = { title: [{ type: 'text', text: { content: r.title.slice(0, 2000) } }] };
    if (g === 'done') out[map.done] = { checkbox: r.done === true };
    if (g === 'when') out[map.due] = { date: dateValue_(r, page, map) };
    if (g === 'area') out[map.area] = select(r.area);
    if (g === 'effort') out[map.effort] = select(r.effort === undefined ? undefined : map.efforts[r.effort]);
    if (g === 'who') out[map.who] = select(r.who === undefined ? undefined : map.whos[r.who]);
    if (g === 'project') out[map.project] = relation(r.projectId);
    if (g === 'parent') out[map.parent] = relation(r.parentId ? notionId(r.parentId) : '');
  });
  return out;
}
