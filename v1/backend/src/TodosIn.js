// Orbit backend – to-dos (milestone 14): merging them field by field, and the door for "Orbit Notion".
//
// The to-dos live in the owner's Notion task list too. Reading Notion needs the right to call out, which
// this backend must not have, so a separate script (v1/backend/notion) holds the Notion token, has no web
// app, and talks to this backend with op 'todosSync' and its own 256-bit key (Script Property
// ORBIT_TODOS_KEY, made by showTodosKey()). That key reads and writes the To-dos tab and the list of areas
// and projects the app offers; it reaches no habit, journal, health or other data, and the app key cannot
// call this op.
//
// Merging: three sides change a to-do (the app on several devices, Notion through the script), so the
// newest record must not simply win: ticking a to-do on an offline phone would undo a new due date from
// Notion. Every group of fields has its own time in `at`, and the later edit of each group is kept.
// What only the script knows (notionId, url, note, base) follows `syncedAt`.
// app/src/lib/todomerge.ts is the same code for the app: change both together.

var TODO_GROUPS = {
  title: ['title'],
  done: ['done', 'doneAt'],
  when: ['due', 'time'],
  area: ['area'],
  effort: ['effort'],
  who: ['who'],
  project: ['projectId'],
  parent: ['parentId'],
  deleted: ['deleted'],
};
var TODO_SCRIPT_FIELDS = ['notionId', 'url', 'note', 'base', 'syncedAt'];

// ---------------------------------------------------------------- merge

function todoAt_(r, g) {
  var v = r.at && r.at[g];
  return typeof v === 'number' && isFinite(v) ? v : 0;
}

/** Same content? Key order, updatedAt and the app's dirty flag do not count. */
function sameTodo_(a, b) {
  var norm = function (v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    var out = {};
    Object.keys(v).sort().forEach(function (k) { if (v[k] !== undefined) out[k] = norm(v[k]); });
    return out;
  };
  var strip = function (r) {
    var o = norm(r);
    delete o.updatedAt;
    delete o.dirty;
    return JSON.stringify(o);
  };
  return strip(a) === strip(b);
}

/** Both copies of one to-do in one: per group of fields the later edit. Never changes its arguments. */
function mergeTodo_(a, b) {
  var n = b.updatedAt > a.updatedAt ? b : a;
  var o = n === a ? b : a;
  var out = {};
  Object.keys(n).forEach(function (k) { out[k] = n[k]; });
  var take = function (from, fields) {
    fields.forEach(function (f) {
      if (from[f] === undefined) delete out[f];
      else out[f] = from[f];
    });
  };
  out.at = {};
  Object.keys(TODO_GROUPS).forEach(function (g) {
    var tn = todoAt_(n, g);
    var to = todoAt_(o, g);
    if (to > tn) take(o, TODO_GROUPS[g]);
    if (tn || to) out.at[g] = Math.max(tn, to);
  });
  if ((Number(o.syncedAt) || 0) > (Number(n.syncedAt) || 0)) take(o, TODO_SCRIPT_FIELDS);
  out.updatedAt = sameTodo_(out, n) ? n.updatedAt : n.updatedAt + 1;
  return out;
}

/**
 * The pushed to-dos merged with the stored ones, ready for applyPush_: { rows, altered: ids whose stored
 * copy will differ from what was sent }.
 */
function mergePushedTodos_(db, tables, rows) {
  var t = tables.todos;
  var recs = rows.slice(0, MAX_ROWS_PER_TABLE).map(function (r) { return clean_(t, r); }).filter(Boolean);
  var idx = [];
  recs.forEach(function (r) {
    var i = t.index[r.id];
    if (i !== undefined && idx.indexOf(i) < 0) idx.push(i);
  });
  var have = {};
  (readRecords_(db, tables, { todos: idx }).todos || []).forEach(function (r) { have[r.id] = r; });
  var altered = [];
  var out = recs.map(function (r) {
    var cur = have[r.id];
    var m = cur ? mergeTodo_(cur, r) : r;
    if (!sameTodo_(m, r) || m.updatedAt !== r.updatedAt) altered.push(r.id);
    have[r.id] = m;
    return m;
  });
  return { rows: out, altered: altered };
}

// ---------------------------------------------------------------- run from the editor

/** Prints the to-do key for the Orbit Notion script, creating it the first time. */
function showTodosKey() {
  var p = props_();
  if (!p.getProperty('ORBIT_TODOS_KEY')) p.setProperty('ORBIT_TODOS_KEY', newKey_());
  console.log(
    'To-do key (paste it into the Orbit Notion script: Project Settings → Script Properties → ORBIT_TODOS_KEY):\n' +
      p.getProperty('ORBIT_TODOS_KEY') + '\n\n' +
      'This key reads and writes to-dos only; it cannot reach any other data.\n' +
      'resetTodosKey() replaces it, removeTodosKey() closes the door for the Notion sync.',
  );
}

/** Replaces the to-do key; Orbit Notion then needs the new one in its Script Properties. */
function resetTodosKey() {
  props_().setProperty('ORBIT_TODOS_KEY', newKey_());
  console.log('New to-do key:\n' + props_().getProperty('ORBIT_TODOS_KEY') + '\n\nPut it into the Orbit Notion script (Script Properties → ORBIT_TODOS_KEY).');
}

/** For when the Orbit Notion script is gone: nothing is accepted from it any more. The to-dos stay. */
function removeTodosKey() {
  var p = props_();
  p.deleteProperty('ORBIT_TODOS_KEY');
  p.deleteProperty('ORBIT_TODOS_ON');
  console.log('The to-do key is removed and the Notion sync is off. showTodosKey() makes a new key.');
}

// ---------------------------------------------------------------- input checks

var TODO_EFFORTS = [5, 30, 90, 240];
var TODO_WHO = ['me', 'claude', 'review', 'waiting'];
var TODO_URL = /^https:\/\/(?:www\.|app\.)?notion\.(?:so|com)\/[A-Za-z0-9_\-/?=&%.#]{1,400}$/;
var NOTION_ID = /^[0-9a-f]{32}$/;
var TODO_COLOR = /^[a-z]{1,20}$/;
var TODO_MAX_PUSH = 200;

var TODO_CHECKS = {
  title: function (v) { return typeof v === 'string' && v.length > 0 && v.length <= 2000; },
  done: function (v) { return typeof v === 'boolean'; },
  doneAt: function (v) { return typeof v === 'string' && KEY_PATTERNS.date.test(v); },
  due: function (v) { return typeof v === 'string' && KEY_PATTERNS.date.test(v); },
  time: function (v) { return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v); },
  area: function (v) { return typeof v === 'string' && v.length > 0 && v.length <= 100; },
  effort: function (v) { return TODO_EFFORTS.indexOf(v) >= 0; },
  who: function (v) { return TODO_WHO.indexOf(v) >= 0; },
  projectId: function (v) { return typeof v === 'string' && NOTION_ID.test(v); },
  parentId: function (v) { return typeof v === 'string' && KEY_PATTERNS.id.test(v); },
  note: function (v) { return typeof v === 'string' && v.length <= 4000; },
  notionId: function (v) { return typeof v === 'string' && NOTION_ID.test(v); },
  url: function (v) { return typeof v === 'string' && TODO_URL.test(v); },
  syncedAt: function (v) { return typeof v === 'number' && isFinite(v) && v > 0; },
  createdAt: function (v) { return typeof v === 'number' && isFinite(v) && v > 0; },
};
var TODO_BASE_FIELDS = ['title', 'done', 'due', 'time', 'area', 'effort', 'who', 'projectId', 'parentId'];

/** Checked copy of a to-do from Orbit Notion with known fields only, or null. */
function cleanTodo_(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  if (typeof r.id !== 'string' || !KEY_PATTERNS.id.test(r.id)) return null;
  if (typeof r.updatedAt !== 'number' || !isFinite(r.updatedAt) || r.updatedAt < 0) return null;
  if (!TODO_CHECKS.title(r.title) || !TODO_CHECKS.done(r.done)) return null;
  var out = { id: r.id, updatedAt: r.updatedAt, deleted: r.deleted ? 1 : 0, at: {} };
  var copy = function (from, to, fields) {
    fields.forEach(function (f) { if (from[f] !== undefined && TODO_CHECKS[f](from[f])) to[f] = from[f]; });
  };
  copy(r, out, Object.keys(TODO_CHECKS));
  Object.keys(TODO_GROUPS).forEach(function (g) { if (todoAt_(r, g) > 0) out.at[g] = todoAt_(r, g); });
  if (r.base && typeof r.base === 'object') {
    out.base = {};
    copy(r.base, out.base, TODO_BASE_FIELDS);
  }
  return out;
}

/** The areas and projects the app offers: { areas: [{name, color}], projects: [{id, name, active}] }, or null. */
function cleanTodoLists_(l) {
  if (!l || typeof l !== 'object') return null;
  var list = function (v, max) { return Array.isArray(v) ? v.slice(0, max).filter(function (x) { return x && typeof x === 'object' && typeof x.name === 'string' && x.name; }) : []; };
  return {
    areas: list(l.areas, 100).map(function (a) {
      return { name: a.name.slice(0, 100), color: typeof a.color === 'string' && TODO_COLOR.test(a.color) ? a.color : 'default' };
    }),
    projects: list(l.projects, 200)
      .filter(function (p) { return TODO_CHECKS.projectId(p.id); })
      .map(function (p) { return { id: p.id, name: p.name.slice(0, 200), active: p.active !== false }; }),
  };
}

// ---------------------------------------------------------------- web app (op: 'todosSync', to-do key)

/**
 * One call of Orbit Notion. The script lock is held.
 *   { off: true }              the Notion sync was switched off
 *   { error: code|null }       the status the app shows (a short code, no content)
 *   { push: [to-do], lists }   what changed in Notion; merged like a push of the app
 *   { since, all }             answers `todos`: every to-do, when one of them changed after revision
 *                              `since` (or `all` is true), else null
 */
function handleTodosSync_(body) {
  var p = props_();
  if (body.off === true) {
    p.deleteProperty('ORBIT_TODOS_ON');
    return { ok: true, rev: 0, todos: null };
  }
  var db = openDb_();
  var opened = openTables_(db);
  var t = opened.tables.todos;
  var written = 0;

  var rows = (Array.isArray(body.push) ? body.push.slice(0, TODO_MAX_PUSH) : []).map(cleanTodo_).filter(Boolean);
  var lists = body.lists === undefined ? null : cleanTodoLists_(body.lists);
  if (rows.length || lists) {
    var rev = Number(p.getProperty('ORBIT_REV') || 0);
    var startRev = rev;
    var nextRev = function () { return ++rev; };
    var writes = [];
    if (rows.length) {
      var res = applyPush_(db, t, mergePushedTodos_(db, opened.tables, rows).rows, opened.ctx, nextRev);
      writes = res.writes;
      written = res.accepted;
    }
    if (lists) writes = writes.concat(storeTodoLists_(db, opened, lists, nextRev));
    batchWrite_(db, writes);
    if (rev !== startRev) p.setProperty('ORBIT_REV', String(rev));
  }

  var prev = parse_(p.getProperty('ORBIT_TODOS_STATUS')) || {};
  var now = Date.now();
  if (body.error !== undefined) {
    var error = typeof body.error === 'string' && HEALTH_CODE.test(body.error) ? body.error : null;
    p.setProperty('ORBIT_TODOS_ON', '1');
    p.setProperty('ORBIT_TODOS_STATUS', JSON.stringify({
      lastRun: now,
      lastOk: !error || error === 'notion-partial' ? now : typeof prev.lastOk === 'number' ? prev.lastOk : null,
      error: error,
    }));
  }

  var since = Number(body.since) || 0;
  var changed = body.all === true || t.meta.some(function (m) { return Number(m[3]) > since; });
  var wanted = [];
  if (typeof body.since === 'number' && changed) for (var i = 0; i < t.n; i++) wanted.push(i);
  return {
    ok: true,
    written: written,
    rev: Number(p.getProperty('ORBIT_REV') || 0),
    todos: typeof body.since === 'number' && changed ? readRecords_(db, opened.tables, { todos: wanted }).todos || [] : null,
  };
}

/** The lists go into the Settings tab (record 'todo-lists'), so they reach the devices like any setting. */
function storeTodoLists_(db, opened, lists, nextRev) {
  var t = opened.tables.settings;
  var i = t.index['todo-lists'];
  var prev = i === undefined ? null : (readRecords_(db, opened.tables, { settings: [i] }).settings || [])[0];
  if (prev && !prev.deleted && JSON.stringify(prev.value) === JSON.stringify(lists)) return [];
  var rec = { id: 'todo-lists', type: 'todo-lists', value: lists, updatedAt: Math.max(Date.now(), prev ? Number(prev.updatedAt) + 1 : 0), deleted: 0 };
  return applyPush_(db, t, [rec], opened.ctx, nextRev).writes;
}

/** What the app may see: a switch, times and a short error code. */
function todosStatus_() {
  var p = props_();
  var s = parse_(p.getProperty('ORBIT_TODOS_STATUS')) || {};
  return {
    enabled: p.getProperty('ORBIT_TODOS_ON') === '1',
    lastRun: typeof s.lastRun === 'number' ? s.lastRun : null,
    lastOk: typeof s.lastOk === 'number' ? s.lastOk : null,
    error: typeof s.error === 'string' ? s.error : null,
  };
}
