// Orbit backend – table layout of the "Orbit DB" spreadsheet.
//
// Every tab = readable columns (for looking at / analysing the data in Sheets) followed by five
// machine columns: id | updatedAt | deleted | rev | data. The `data` cell holds the full record as
// JSON and is the source of truth; the readable columns are rewritten from it on every change.
// Edit data in the app, not in the sheet: manual edits to readable cells are overwritten.
// All cells are written with valueInputOption RAW: text that looks like a formula ("=IMPORTXML(…)")
// is stored as plain text and never evaluated.

/**
 * 2 (milestone 9): the Goals tab. The app sends goals only to a backend that reports version 2 or more,
 * because an older one would silently drop them.
 * 3 (milestone 11): the Journal tab (same rule: journal entries only go to version 3 or more).
 * 4 (milestone 12): the Screen time tab, filled by the shortcut on the iPhone (ScreenIn.js).
 * 5 (milestone 14): the To-dos tab, merged field by field and kept in step with Notion (TodosIn.js).
 */
var BACKEND_VERSION = 5;

var META_HEADERS = ['id', 'updatedAt', 'deleted', 'rev', 'data'];

/**
 * Layout version of Orbit DB (Script Property ORBIT_SCHEMA; a missing value means 1).
 * 2: Health got Efficiency, Naps, Breathing and Skin temp columns (milestone 6).
 * 3: Trackers got an Every column (the chores of the Tasks tab, milestone 10).
 * New readable columns are inserted before the machine columns by migrateSchema_ (Store.js), so they
 * can only be added at the end of a tab's readable columns.
 */
var SCHEMA_VERSION = 3;

/**
 * Push order matters: names of areas and trackers are needed for the readable entry and goal columns.
 * A tab missing from an older Orbit DB (Goals, milestone 9; Journal, 11; Screen time, 12; To-dos, 14) is created on
 * the next request (ensureTabs_).
 */
var TABLE_ORDER = ['areas', 'trackers', 'entries', 'health', 'settings', 'goals', 'journal', 'screen', 'todos'];

function fmtGoal_(g) {
  if (!g) return '';
  var unit = g.measure === 'days' ? (g.target === 1 ? 'day' : 'days') : 'total';
  return g.target + ' ' + unit + ' / ' + g.per;
}

function unitOf_(t) {
  if (!t) return '';
  if (t.kind === 'duration') return 'min';
  if (t.kind === 'check') return 'done';
  if (t.kind === 'scale') return '/ ' + (t.scaleMax || 5);
  if (t.format === 'seconds') return 'sec';
  return t.unit || '';
}

/** Local date-time as text (cells are written raw, so this stays text and sorts correctly). */
/** m:ss for a number of seconds */
function clock_(sec) {
  var s = Math.round(sec);
  var m = Math.floor(s / 60);
  var r = s % 60;
  return m + ':' + (r < 10 ? '0' : '') + r;
}

/** A goal's target in the unit of its tracker: hours for time, m:ss for timed records. */
function goalTarget_(r, t) {
  if (typeof r.target !== 'number' || !isFinite(r.target)) return '';
  if (t && t.kind === 'duration') return Math.round((r.target / 60) * 100) / 100 + ' h';
  if (t && t.format === 'seconds') return clock_(r.target);
  var unit = unitOf_(t);
  return r.target + (unit && unit !== 'done' ? ' ' + unit : t && t.kind === 'check' ? ' days' : '');
}

/** "every 3 days", "every week" for a chore of the Tasks tab; blank for habits */
function every_(e) {
  if (!e || typeof e.n !== 'number' || !isFinite(e.n) || ['day', 'week', 'month'].indexOf(e.unit) < 0) return '';
  return 'every ' + (e.n === 1 ? e.unit : e.n + ' ' + e.unit + 's');
}

/** words in the text fields of a journal entry */
function words_(r) {
  return ['text', 'thoughts', 'feelings', 'plans'].reduce(function (n, f) {
    return typeof r[f] === 'string' ? n + r[f].split(/\s+/).filter(function (w) { return w; }).length : n;
  }, 0);
}

/** "Instagram 52, YouTube 47, …": the ten longest used apps of a day */
function topApps_(apps) {
  if (!Array.isArray(apps)) return '';
  return apps.slice(0, 10).map(function (a) { return a.name + ' ' + a.min; }).join(', ');
}

function dateOrBlank_(ms) {
  return typeof ms === 'number' && ms > 0 ? Utilities.formatDate(new Date(ms), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm') : '';
}

function hours_(min) {
  return typeof min === 'number' ? Math.round((min / 60) * 100) / 100 : '';
}

function val_(v) {
  return v === undefined || v === null ? '' : v;
}

var TABLES = {
  areas: {
    sheet: 'Areas',
    key: 'id',
    cols: [
      ['Name', function (r) { return val_(r.name); }],
      ['Colour', function (r) { return val_(r.color); }],
      ['Icon', function (r) { return val_(r.icon); }],
      ['Order', function (r) { return val_(r.order); }],
    ],
  },
  trackers: {
    sheet: 'Trackers',
    key: 'id',
    cols: [
      ['Name', function (r) { return val_(r.name); }],
      ['Area', function (r, ctx) { var a = ctx.areas[r.areaId]; return a ? a.name : val_(r.areaId); }],
      ['Kind', function (r) { return val_(r.kind); }],
      ['Goal', function (r) { return fmtGoal_(r.goal); }],
      ['Unit', function (r) { return unitOf_(r); }],
      ['Bad habit', function (r) { return r.polarity === 'bad' ? 'yes' : ''; }],
      ['Archived', function (r) { return r.archived ? 'yes' : ''; }],
      ['Every', function (r) { return every_(r.every); }],
    ],
  },
  entries: {
    sheet: 'Entries',
    key: 'id',
    cols: [
      ['Date', function (r) { return val_(r.date); }],
      ['Tracker', function (r, ctx) { var t = ctx.trackers[r.trackerId]; return t ? t.name : val_(r.trackerId); }],
      ['Area', function (r, ctx) {
        var t = ctx.trackers[r.trackerId];
        var a = t ? ctx.areas[t.areaId] : null;
        return a ? a.name : '';
      }],
      ['Value', function (r) { return val_(r.value); }],
      ['Unit', function (r, ctx) { return unitOf_(ctx.trackers[r.trackerId]); }],
      ['Start', function (r) { return dateOrBlank_(r.start); }],
      ['End', function (r) { return dateOrBlank_(r.end); }],
      ['Note', function (r) { return val_(r.note); }],
      ['Source', function (r) { return val_(r.source); }],
    ],
  },
  health: {
    sheet: 'Health',
    key: 'date',
    cols: [
      ['Date', function (r) { return val_(r.date); }],
      ['Sleep (h)', function (r) { return hours_(r.sleepMin); }],
      ['Deep (min)', function (r) { return val_(r.deepMin); }],
      ['REM (min)', function (r) { return val_(r.remMin); }],
      ['Light (min)', function (r) { return val_(r.lightMin); }],
      ['Awake (min)', function (r) { return val_(r.awakeMin); }],
      ['Fell asleep', function (r) { return dateOrBlank_(r.sleepStart); }],
      ['Woke up', function (r) { return dateOrBlank_(r.sleepEnd); }],
      ['Resting HR', function (r) { return val_(r.restingHr); }],
      ['HRV', function (r) { return val_(r.hrv); }],
      ['Steps', function (r) { return val_(r.steps); }],
      ['SpO2', function (r) { return val_(r.spo2); }],
      ['Weight (kg)', function (r) { return val_(r.weightKg); }],
      ['Efficiency (%)', function (r) { return val_(r.efficiency); }],
      ['Naps (min)', function (r) { return val_(r.napMin); }],
      ['Breathing (/min)', function (r) { return val_(r.breathRate); }],
      ['Skin temp Δ (°C)', function (r) { return val_(r.skinTempDelta); }],
      ['Source', function (r) { return val_(r.source); }],
    ],
  },
  settings: {
    sheet: 'Settings',
    key: 'id',
    cols: [
      ['Type', function (r) { return val_(r.type); }],
      ['Name', function (r) { return r.value && r.value.name ? r.value.name : ''; }],
    ],
  },
  goals: {
    sheet: 'Goals',
    key: 'id',
    cols: [
      ['Title', function (r) { return val_(r.title); }],
      ['Type', function (r) { return { value: 'record', amount: 'total', milestone: 'steps' }[r.kind] || val_(r.kind); }],
      ['Tracker', function (r, ctx) { var t = ctx.trackers[r.trackerId]; return t ? t.name : val_(r.trackerId); }],
      ['Target', function (r, ctx) { return goalTarget_(r, ctx.trackers[r.trackerId]); }],
      ['Counting from', function (r) { return val_(r.startDate); }],
      ['Deadline', function (r) { return val_(r.deadline); }],
      ['Steps', function (r) {
        if (!Array.isArray(r.steps) || !r.steps.length) return '';
        return r.steps.filter(function (s) { return s && s.doneAt; }).length + ' / ' + r.steps.length;
      }],
      ['Linked habits', function (r, ctx) {
        if (!Array.isArray(r.linked)) return '';
        return r.linked.map(function (id) { var t = ctx.trackers[id]; return t ? t.name : String(id); }).join(', ');
      }],
      ['Status', function (r) { return r.doneAt ? 'done' : r.archivedAt ? 'archived' : 'active'; }],
      ['Done on', function (r) { return val_(r.doneAt); }],
      ['Note', function (r) { return val_(r.note); }],
    ],
  },
  journal: {
    sheet: 'Journal',
    key: 'id',
    cols: [
      ['Date', function (r) { return val_(r.date); }],
      ['Words', function (r) { return words_(r); }],
      ['Text', function (r) { return val_(r.text); }],
      ['Thoughts', function (r) { return val_(r.thoughts); }],
      ['Feelings', function (r) { return val_(r.feelings); }],
      ['Plans', function (r) { return val_(r.plans); }],
    ],
  },
  screen: {
    sheet: 'Screen time',
    key: 'date',
    cols: [
      ['Date', function (r) { return val_(r.date); }],
      ['Total (h)', function (r) { return hours_(r.totalMin); }],
      ['Apps', function (r) { return Array.isArray(r.apps) ? r.apps.length : ''; }],
      ['Top apps (min)', function (r) { return topApps_(r.apps); }],
      ['Websites (min)', function (r) { return val_(r.webMin); }],
      ['Source', function (r) { return val_(r.source); }],
    ],
  },
  todos: {
    sheet: 'To-dos',
    key: 'id',
    cols: [
      ['Task', function (r) { return val_(r.title); }],
      ['Due', function (r) { return r.due ? r.due + (r.time ? ' ' + r.time : '') : ''; }],
      ['Done', function (r) { return r.done ? 'yes' : ''; }],
      ['Done on', function (r) { return val_(r.doneAt); }],
      ['Area', function (r) { return val_(r.area); }],
      ['Time needed (min)', function (r) { return val_(r.effort); }],
      ['Who', function (r) { return { me: 'me', claude: 'Claude', review: 'Claude prepared it', waiting: 'waiting for someone' }[r.who] || ''; }],
      ['Note', function (r) { return val_(r.note); }],
      ['In Notion', function (r) { return r.notionId ? 'yes' : ''; }],
    ],
  },
};

function headersOf_(def) {
  return def.cols.map(function (c) { return c[0]; }).concat(META_HEADERS);
}
