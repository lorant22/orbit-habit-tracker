// Orbit Notion – keeps the to-dos of Orbit and the owner's Notion task list the same (milestone 14).
//
// Why a separate script: the Notion token would let anyone who holds it read and change the shared
// databases, so it must not sit in the Orbit backend, which answers requests from the internet. This
// script has no web app: nothing outside can call it. It asks Google only for the right to call out and to
// run on a timer; it cannot see Google Drive, Orbit DB or anything else in the account. It calls two
// addresses: api.notion.com (Notion.js) and the Orbit backend (Backend.js), where its key opens the to-dos
// and nothing else.
//
// Setup (docs/notion-setup.md): Project Settings → Script Properties
//   ORBIT_BACKEND_URL     the web app URL of the Orbit backend
//   ORBIT_TODOS_KEY       printed by showTodosKey() in the Orbit backend
//   ORBIT_NOTION_TOKEN    the token of the Notion connection that can see the tasks and projects databases
//   ORBIT_NOTION_TASKS    only when several task lists are shared: the link of the right one
// then run setupNotion() once.
//
// Every NOTION_TRIGGER_MINUTES: what was edited in Notion since the last run, and the to-dos when one of
// them changed in Orbit. Each to-do carries `base`, the values both sides had when they were last the same;
// a field that differs from it was changed on that side. Changed on both sides: the later edit stays. Once
// an hour every open task is compared, which also finds tasks that were moved to the trash in Notion.
//
// Nothing is ever deleted in Notion, the text of a page is never touched, and only the properties of the
// map (Map.js) that changed in Orbit are written.

var NOTION_TRIGGER_MINUTES = 5;
var FULL_EVERY_MS = 60 * 60 * 1000;
/** Notion's clock and ours may differ a little, and its search index lags behind */
var OVERLAP_MS = 3 * 60 * 1000;
/** the most writes in one run; the rest follows in the next one */
var MAX_WRITES = 40;
var MAX_LOOKUPS = 60;
/** Apps Script stops a run after 6 minutes */
var STOP_AFTER_MS = 4 * 60 * 1000;
var PUSH_CHUNK = 100;

function props_() {
  return PropertiesService.getScriptProperties();
}

function parse_(text) {
  if (!text || typeof text !== 'string') return null;
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

// ---------------------------------------------------------------- run from the editor

/** Run once after filling in the Script Properties: finds the databases, does the first sync, starts the timer. */
function setupNotion() {
  var map;
  try {
    config_();
    notionToken_();
    map = buildMap_();
    callBackend_({});
  } catch (e) {
    console.log(help_(codeOf_(e)));
    throw e;
  }
  console.log(describeMap_(map));
  resetState_();
  var r = runSync_();
  if (r.error && r.error !== 'notion-partial') {
    console.log('Setup stopped: ' + r.error + '\n' + help_(r.error));
    throw new Error(r.error);
  }
  props_().setProperty('ORBIT_NOTION_ON', '1');
  ensureTrigger_();
  console.log(
    'Notion is connected to Orbit.\n' +
      'Open tasks read from Notion: ' + r.read + '. New in Orbit: ' + r.added + '. New in Notion: ' + r.created + '.\n' +
      'From now on both are compared every ' + NOTION_TRIGGER_MINUTES + ' minutes.',
  );
  return r;
}

/** Shows which Notion property is used for what. Changes nothing and sends nothing to Orbit. */
function checkNotion() {
  try {
    notionToken_();
    console.log(describeMap_(buildMap_()));
  } catch (e) {
    console.log(help_(codeOf_(e)));
    throw e;
  }
}

/** Stops the sync. The to-dos stay on both sides. The Notion connection itself can be removed in Notion. */
function disableNotion() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'notionSync') ScriptApp.deleteTrigger(t);
  });
  props_().deleteProperty('ORBIT_NOTION_ON');
  resetState_();
  try {
    callBackend_({ off: true });
  } catch (e) {
    console.log('The Orbit backend could not be told (' + codeOf_(e) + '); the app will show the sync as stale.');
  }
  console.log('The Notion sync is off. Nothing was changed in Notion or in Orbit. setupNotion() turns it on again.');
}

/** Called by the timer. */
function notionSync() {
  if (props_().getProperty('ORBIT_NOTION_ON') !== '1') return;
  runSync_();
}

function resetState_() {
  ['ORBIT_NOTION_CURSOR', 'ORBIT_NOTION_FULL', 'ORBIT_NOTION_REV', 'ORBIT_NOTION_LISTS', 'ORBIT_NOTION_MAP', 'ORBIT_NOTION_PROJECTS', 'ORBIT_NOTION_HEARD'].forEach(function (k) { props_().deleteProperty(k); });
}

// ---------------------------------------------------------------- one run

/** One sync under a lock; every error ends up as a short code in the app. */
function runSync_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return { error: 'notion-busy', read: 0, added: 0, created: 0 };
  try {
    return sync_();
  } catch (e) {
    var code = codeOf_(e);
    console.error('Sync failed: ' + code + (code === 'notion-error' ? ' ' + String((e && e.stack) || e) : ''));
    if (code.indexOf('backend-') !== 0 && code !== 'not-configured') {
      try {
        callBackend_({ error: code });
      } catch (e2) {
        console.error('Orbit backend: ' + codeOf_(e2));
      }
    }
    return { error: code, read: 0, added: 0, created: 0 };
  } finally {
    lock.releaseLock();
  }
}

function sync_() {
  var p = props_();
  var started = Date.now();
  var cursor = Number(p.getProperty('ORBIT_NOTION_CURSOR') || 0);
  var map = parse_(p.getProperty('ORBIT_NOTION_MAP'));
  var full = !map || !cursor || started - Number(p.getProperty('ORBIT_NOTION_FULL') || 0) >= FULL_EVERY_MS;
  var lists = null;
  if (full) {
    map = buildMap_();
    var projects = readProjects_(map);
    lists = { areas: map.areas, projects: projects };
    p.setProperty('ORBIT_NOTION_MAP', JSON.stringify(map));
    // apart from the map: one property holds at most 9 kB
    p.setProperty('ORBIT_NOTION_PROJECTS', projects.map(function (x) { return x.id; }).join(','));
  }
  map.projectIds = String(p.getProperty('ORBIT_NOTION_PROJECTS') || '').split(',').filter(Boolean);

  var open = { property: map.done, checkbox: { equals: false } };
  var edited = { timestamp: 'last_edited_time', last_edited_time: { on_or_after: new Date(cursor - OVERLAP_MS).toISOString() } };
  var pages = queryAll_(map.tasks, propNames_(map), { filter: !cursor ? open : full ? { or: [open, edited] } : edited })
    .filter(function (x) { return x && x.object === 'page' && x.properties && x.in_trash !== true; });

  var since = Number(p.getProperty('ORBIT_NOTION_REV') || 0);
  var got = callBackend_({ since: since, all: full || pages.length > 0 });
  var out = { error: null, read: pages.length, added: 0, created: 0 };
  if (!got.todos) {
    // nothing new on either side: only say so, and not at every run
    if (started - Number(p.getProperty('ORBIT_NOTION_HEARD') || 0) >= 30 * 60 * 1000) {
      callBackend_({ error: null });
      p.setProperty('ORBIT_NOTION_HEARD', String(started));
    }
    p.setProperty('ORBIT_NOTION_CURSOR', String(started));
    return out;
  }

  var w = reconcile_(got.todos, pages, map, full, started);
  out.added = w.added;
  out.created = w.created;
  if (w.failed) out.error = 'notion-partial';

  var listText = lists ? JSON.stringify(lists) : null;
  var sendLists = listText !== null && digest_(listText) !== p.getProperty('ORBIT_NOTION_LISTS');
  for (var i = 0; i === 0 || i < w.push.length; i += PUSH_CHUNK) {
    var msg = { push: w.push.slice(i, i + PUSH_CHUNK), error: out.error };
    if (i === 0 && sendLists) msg.lists = lists;
    callBackend_(msg);
  }
  if (sendLists) p.setProperty('ORBIT_NOTION_LISTS', digest_(listText));
  savePending_(w.pending);
  p.setProperty('ORBIT_NOTION_HEARD', String(started));
  p.setProperty('ORBIT_NOTION_CURSOR', String(started));
  if (full) p.setProperty('ORBIT_NOTION_FULL', String(started));
  // unfinished work: read all to-dos again next time, although nothing new happened in Orbit
  p.setProperty('ORBIT_NOTION_REV', String(w.unfinished ? 0 : got.rev));
  return out;
}

// ---------------------------------------------------------------- comparing the two sides

function clone_(o) {
  return JSON.parse(JSON.stringify(o));
}

function sameGroup_(g, a, b) {
  return GROUPS[g].every(function (f) { return a[f] === b[f]; });
}

function copyGroup_(g, from, to) {
  GROUPS[g].forEach(function (f) {
    if (from[f] === undefined) delete to[f];
    else to[f] = from[f];
  });
}

function dayOf_(ms) {
  return Utilities.formatDate(new Date(ms), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

/**
 * Compares the to-dos with the task pages, writes Orbit's changes to Notion and returns the to-dos that
 * changed for Orbit: { push, pending, added, created, failed, unfinished }.
 */
function reconcile_(todos, pages, map, full, started) {
  var byId = {};
  var byNotion = {};
  todos.forEach(function (r) {
    byId[r.id] = r;
    if (r.notionId) byNotion[r.notionId] = r;
  });
  var out = { push: [], pending: loadPending_(), added: 0, created: 0, failed: 0, unfinished: false };
  var writes = 0;
  var lookups = 0;
  var mayWrite = function () {
    if (writes < MAX_WRITES && Date.now() - started < STOP_AFTER_MS) return true;
    out.unfinished = true;
    return false;
  };

  // a page created in an earlier run whose to-do never got its Notion id (the answer or the push was lost)
  var adopted = [];
  Object.keys(out.pending).forEach(function (id) {
    var w = out.pending[id];
    var r = byId[id];
    if (!r || r.notionId || r.deleted) {
      delete out.pending[id];
      return;
    }
    var hit = w.page || '';
    if (!hit) {
      var same = pages.filter(function (x) {
        return !byNotion[hexId_(x.id)] && Date.parse(x.created_time) >= w.at - OVERLAP_MS && plain_(((x.properties || {})[map.title] || {}).title) === w.title;
      })[0];
      hit = same ? hexId_(same.id) : '';
    }
    delete out.pending[id];
    if (hit) {
      byNotion[hit] = r;
      adopted.push(hit);
    }
  });

  // which Notion pages will have a to-do (parents are looked up here before they are stored)
  var titleOf = function (x) { return plain_(((x.properties || {})[map.title] || {}).title); };
  var isDone = function (x) { return ((x.properties || {})[map.done] || {}).checkbox === true; };
  var coming = {};
  pages.forEach(function (x) {
    var id = hexId_(x.id);
    if (!byNotion[id] && !isDone(x) && titleOf(x)) coming[id] = 'n' + id;
  });
  var orbitId = function (nid) { return byNotion[nid] ? byNotion[nid].id : coming[nid]; };
  var notionId = function (id) { return (byId[id] && byId[id].notionId) || ''; };

  var seen = {};
  var handle = function (page) {
    var nid = hexId_(page.id);
    if (seen[nid]) return;
    seen[nid] = true;
    var cur = byNotion[nid];
    if (!cur && !coming[nid]) return; // done before Orbit ever saw it, or still without a title
    var editedAt = Date.parse(page.last_edited_time) || started;
    var v = valuesOf_(page, map, orbitId);
    var r = cur ? clone_(cur) : { id: coming[nid], createdAt: Date.parse(page.created_time) || editedAt, deleted: 0, updatedAt: 0, at: {} };
    if (cur && cur.deleted) {
      if (v.done || !v.title) return;
      r.deleted = 0; // it is still open in Notion
      r.at = r.at || {};
      r.at.deleted = Math.max(editedAt, (r.at.deleted || 0) + 1);
      delete r.base;
    }
    if (!r.at) r.at = {};
    var base = r.base || {};
    var hasBase = !!r.base;
    var toNotion = [];
    Object.keys(GROUPS).forEach(function (g) {
      if (!map[{ when: 'due' }[g] || g]) return; // Notion has no such property: Orbit keeps its own
      if (g === 'title' && !v.title) v.title = r.title;
      if (sameGroup_(g, v, r)) return;
      var local = hasBase ? !sameGroup_(g, r, base) : !!cur && GROUPS[g].some(function (f) { return r[f] !== undefined; });
      var remote = hasBase ? !sameGroup_(g, v, base) : !cur || GROUPS[g].some(function (f) { return v[f] !== undefined; });
      var keep = local && canWrite_(g, r, map, notionId) && (!remote || (r.at[g] || 0) > editedAt);
      if (keep) toNotion.push(g);
      else {
        copyGroup_(g, v, r);
        r.at[g] = Math.max(editedAt, (r.at[g] || 0) + 1);
        if (g === 'done') {
          if (r.done) r.doneAt = dayOf_(editedAt);
          else delete r.doneAt;
        }
      }
    });
    var next = {};
    TODO_FIELDS.forEach(function (f) { if (v[f] !== undefined) next[f] = v[f]; });
    if (toNotion.length) {
      var ok = false;
      if (mayWrite()) {
        writes++;
        try {
          updatePage_(nid, propertiesOf_(toNotion, r, page, map, notionId));
          ok = true;
        } catch (e) {
          if (codeOf_(e) !== 'notion-bad-request' && codeOf_(e) !== 'notion-not-found') throw e;
          out.failed++;
        }
      }
      // until Notion has the change, `base` keeps the difference, so it is tried again
      if (ok) toNotion.forEach(function (g) { copyGroup_(g, r, next); });
      else out.unfinished = true;
    }
    r.notionId = nid;
    if (typeof page.url === 'string') r.url = page.url;
    var note = noteOf_(page, map);
    if (note) r.note = note;
    else delete r.note;
    r.base = next;
    done(r, cur);
  };

  /** Queues a to-do for Orbit when it changed. */
  var done = function (r, cur) {
    if (cur && sameJson_(r, cur)) return;
    if (!cur) out.added++;
    r.syncedAt = Math.max(started, (Number(cur && cur.syncedAt) || 0) + 1);
    r.updatedAt = cur ? Number(cur.updatedAt) + 1 : started;
    byId[r.id] = r;
    byNotion[r.notionId] = r;
    out.push.push(r);
  };

  pages.forEach(handle);
  adopted.forEach(function (nid) {
    var page = seen[nid] ? null : getPage_(nid);
    if (page) handle(page);
  });

  // to-dos changed in Orbit whose page was not among the edited ones; once an hour every open one
  var gone = [];
  var live = todos.filter(function (r) { return r.notionId && !r.deleted; });
  live.forEach(function (r) {
    if (seen[r.notionId]) return;
    var changed = !r.base || Object.keys(GROUPS).some(function (g) {
      return map[{ when: 'due' }[g] || g] && !sameGroup_(g, r, r.base);
    });
    if (!changed && !(full && !r.done)) return;
    if (lookups >= MAX_LOOKUPS || Date.now() - started >= STOP_AFTER_MS) {
      out.unfinished = true;
      return;
    }
    lookups++;
    var page = getPage_(r.notionId);
    if (page && hexId_((page.parent || {}).data_source_id) === map.tasks) handle(page);
    else gone.push(r);
  });
  // a real clean-up touches a few tasks; losing most of them at once means that something is wrong
  if (gone.length > 10 && gone.length > live.length / 2) throw new Error('notion-many-gone');
  gone.forEach(function (r) {
    var x = clone_(r);
    x.deleted = 1;
    x.at = x.at || {};
    x.at.deleted = Math.max(started, (x.at.deleted || 0) + 1);
    done(x, r);
  });

  // new in Orbit: parents first, so that a step can point to its task
  var fresh = todos.filter(function (r) { return !r.notionId && !r.deleted && r.title && !(byId[r.id] && byId[r.id].notionId); });
  fresh.sort(function (a, b) { return (a.parentId ? 1 : 0) - (b.parentId ? 1 : 0) || a.createdAt - b.createdAt; });
  fresh.forEach(function (r) {
    if (!mayWrite()) return;
    var groups = Object.keys(GROUPS).filter(function (g) {
      return map[{ when: 'due' }[g] || g] && GROUPS[g].some(function (f) { return r[f] !== undefined; }) && canWrite_(g, r, map, notionId);
    });
    writes++;
    out.pending[r.id] = { title: r.title.replace(/\s+/g, ' ').trim(), at: Date.now() };
    savePending_(out.pending);
    var page;
    try {
      page = createPage_(map.tasks, propertiesOf_(groups, r, null, map, notionId));
    } catch (e) {
      if (codeOf_(e) !== 'notion-bad-request') throw e; // it may exist: the next run looks for it by its title
      delete out.pending[r.id];
      out.failed++;
      out.unfinished = true;
      return;
    }
    var nid = hexId_(page.id);
    out.pending[r.id] = { page: nid, at: Date.now() };
    savePending_(out.pending);
    var x = clone_(r);
    x.notionId = nid;
    if (typeof page.url === 'string') x.url = page.url;
    x.base = {};
    // what could not be written (an area Notion does not have) is not kept in Orbit either
    Object.keys(GROUPS).forEach(function (g) {
      if (groups.indexOf(g) >= 0) copyGroup_(g, x, x.base);
      else if (map[{ when: 'due' }[g] || g]) GROUPS[g].forEach(function (f) { delete x[f]; });
    });
    x.at = x.at || {};
    out.created++;
    done(x, r);
  });

  return out;
}

function sameJson_(a, b) {
  var norm = function (v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    var o = {};
    Object.keys(v).sort().forEach(function (k) { if (v[k] !== undefined && k !== 'updatedAt' && k !== 'syncedAt') o[k] = norm(v[k]); });
    return o;
  };
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/** Pages created in Notion whose id Orbit may not have yet: { to-do id: {page} or {title, at} }. */
function loadPending_() {
  return parse_(props_().getProperty('ORBIT_NOTION_PENDING')) || {};
}

function savePending_(pending) {
  var keys = Object.keys(pending);
  if (keys.length) props_().setProperty('ORBIT_NOTION_PENDING', JSON.stringify(pending));
  else props_().deleteProperty('ORBIT_NOTION_PENDING');
}

function digest_(text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
}

// ---------------------------------------------------------------- helpers

function codeOf_(e) {
  var m = String((e && e.message) || e);
  return /^(notion-[a-z-]+|backend-[a-z-]+|not-configured)$/.test(m) ? m : 'notion-error';
}

function describeMap_(map) {
  var line = function (what, name) { return '- ' + what + ': ' + (name || 'not found (stays in Orbit only)'); };
  return [
    'Your Notion task list was found. Orbit uses these properties:',
    line('task', map.title), line('done', map.done), line('due date', map.due), line('area', map.area),
    line('time needed', map.effort), line('who', map.who), line('parent task', map.parent),
    line('project', map.project), line('note (read only)', map.note),
  ].join('\n');
}

function help_(code) {
  return (
    {
      'not-configured':
        'Fill in the Script Properties first (Project Settings → Script Properties): ORBIT_BACKEND_URL = the web app URL of the Orbit backend, ORBIT_TODOS_KEY = the key printed by showTodosKey() in the Orbit backend, ORBIT_NOTION_TOKEN = the token of your Notion connection (docs/notion-setup.md).',
      'notion-auth': 'Notion did not accept the token. Copy it again from the connection\'s Configuration tab into ORBIT_NOTION_TOKEN.',
      'notion-denied': 'The Notion connection lacks a capability. It needs Read, Update and Insert content (Configuration tab).',
      'notion-no-tasks': 'No task list was found. Share your tasks database with the connection (Content access). It needs a checkbox and a date property.',
      'notion-many-tasks': 'Several shared databases look like a task list. Put the link of the right one into the Script Property ORBIT_NOTION_TASKS.',
      'notion-not-found': 'A database is no longer shared with the Notion connection (Content access).',
      'notion-many-gone': 'More than half of the tasks seem to have disappeared from Notion, so nothing was changed. Check that the database is still shared and in its place.',
      'backend-unauthorized': 'The Orbit backend did not accept the to-do key. Run showTodosKey() in the Orbit backend and copy the key into ORBIT_TODOS_KEY again. The backend must be version 5 or newer.',
      'backend-unavailable': 'The Orbit backend did not answer. Check ORBIT_BACKEND_URL (it must end in /exec) and try again.',
      'backend-bad-redirect': 'ORBIT_BACKEND_URL does not point to an Apps Script web app. Copy the URL of the Orbit backend deployment again.',
    }[code] || 'See the execution log and docs/notion-setup.md (Hibaelhárítás).'
  );
}

function ensureTrigger_() {
  var exists = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'notionSync'; });
  if (!exists) ScriptApp.newTrigger('notionSync').timeBased().everyMinutes(NOTION_TRIGGER_MINUTES).create();
}
