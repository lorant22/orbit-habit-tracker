// Orbit backend – reading and writing the tabs of the "Orbit DB" spreadsheet.
//
// Least privilege: the script only holds the drive.file scope, so it can open nothing but the files it
// created itself (the Orbit folder, Orbit DB and the backups). That is why it talks to the Sheets and
// Drive REST APIs (advanced services) instead of SpreadsheetApp/DriveApp, which need access to every
// spreadsheet / every Drive file. All writes use valueInputOption RAW: nothing is ever parsed as a formula.
//
// Sync model (single user, several devices):
// - every record has updatedAt (ms, set by the device that changed it) and a deleted flag (soft delete)
// - a push is accepted only if it is newer than the stored copy (last write wins, per record);
//   to-dos are merged field by field instead, because Notion changes them too (TodosIn.js)
// - every accepted write gets a new server revision number (`rev`, one counter for all tabs);
//   a device pulls everything with rev > the last rev it has seen

var DEFAULT_LIMIT = 2000;
var MAX_LIMIT = 5000;
/** above this many rows the whole data column is read in one range instead of cell by cell */
var BULK_READ_THRESHOLD = 20;
/** input limits */
var MAX_ROWS_PER_TABLE = 1000;
var MAX_RECORD_CHARS = 40000;
var KEY_PATTERNS = { id: /^[A-Za-z0-9_-]{1,64}$/, date: /^\d{4}-\d{2}-\d{2}$/ };

function props_() {
  return PropertiesService.getScriptProperties();
}

// ---------------------------------------------------------------- A1 helpers

function colA1_(n) {
  var s = '';
  while (n > 0) {
    var m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** 'Title'!C2:F9, or an open-ended 'Title'!C2:F when r2 is null */
function a1_(title, r1, c1, r2, c2) {
  return "'" + title + "'!" + colA1_(c1) + r1 + ':' + colA1_(c2) + (r2 === null ? '' : r2);
}

function batchGet_(db, ranges) {
  if (!ranges.length) return [];
  var res = Sheets.Spreadsheets.Values.batchGet(db.id, { ranges: ranges, valueRenderOption: 'UNFORMATTED_VALUE' });
  return (res.valueRanges || []).map(function (vr) { return vr.values || []; });
}

function batchWrite_(db, data) {
  if (!data.length) return;
  Sheets.Spreadsheets.Values.batchUpdate({ valueInputOption: 'RAW', data: data }, db.id);
}

// ---------------------------------------------------------------- spreadsheet + tabs

/** Opens Orbit DB: id, URL and the tab properties (sheetId, rowCount) by title. */
function openDb_() {
  var id = props_().getProperty('ORBIT_SHEET_ID');
  if (!id) throw new Error('not-set-up');
  var ss = Sheets.Spreadsheets.get(id, { fields: 'spreadsheetUrl,sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))' });
  var tabs = {};
  (ss.sheets || []).forEach(function (s) { tabs[s.properties.title] = s.properties; });
  return { id: id, url: ss.spreadsheetUrl, tabs: tabs };
}

/** Creates missing tabs with a bold, frozen header row (machine columns in grey). */
function ensureTabs_(db) {
  var missing = TABLE_ORDER.filter(function (n) { return !db.tabs[TABLES[n].sheet]; });
  if (!missing.length) return;
  var res = Sheets.Spreadsheets.batchUpdate(
    {
      requests: missing.map(function (n) {
        return { addSheet: { properties: { title: TABLES[n].sheet, gridProperties: { rowCount: 1000, columnCount: headersOf_(TABLES[n]).length, frozenRowCount: 1 } } } };
      }),
    },
    db.id,
  );
  res.replies.forEach(function (r) { db.tabs[r.addSheet.properties.title] = r.addSheet.properties; });
  var fmt = [];
  missing.forEach(function (n) {
    var def = TABLES[n];
    var sheetId = db.tabs[def.sheet].sheetId;
    var width = headersOf_(def).length;
    fmt.push({ repeatCell: { range: { sheetId: sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: width }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } });
    fmt.push({ repeatCell: { range: { sheetId: sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: def.cols.length, endColumnIndex: width }, cell: { userEnteredFormat: { textFormat: { bold: true, foregroundColor: { red: 0.6, green: 0.62, blue: 0.65 } } } }, fields: 'userEnteredFormat.textFormat' } });
  });
  Sheets.Spreadsheets.batchUpdate({ requests: fmt }, db.id);
  batchWrite_(db, missing.map(function (n) {
    var h = headersOf_(TABLES[n]);
    return { range: a1_(TABLES[n].sheet, 1, 1, 1, h.length), values: [h] };
  }));
}

/** Adds rows to a tab when the next write would run past its grid. */
function ensureRows_(db, t, lastRowNeeded) {
  var p = db.tabs[t.def.sheet];
  var have = p.gridProperties.rowCount;
  if (lastRowNeeded <= have) return;
  var add = lastRowNeeded - have + 1000;
  Sheets.Spreadsheets.batchUpdate({ requests: [{ appendDimension: { sheetId: p.sheetId, dimension: 'ROWS', length: add } }] }, db.id);
  p.gridProperties.rowCount = have + add;
}

/**
 * Older databases have fewer readable columns than TABLES defines: inserts the missing columns in front
 * of the machine columns (their data moves along) and writes the new header. Runs once per version.
 * Returns the tabs whose readable columns must be rewritten.
 */
function migrateSchema_(db) {
  var p = props_();
  if (Number(p.getProperty('ORBIT_SCHEMA') || 1) >= SCHEMA_VERSION) return [];
  var names = TABLE_ORDER.filter(function (n) { return db.tabs[TABLES[n].sheet]; });
  var heads = batchGet_(db, names.map(function (n) {
    return a1_(TABLES[n].sheet, 1, 1, 1, db.tabs[TABLES[n].sheet].gridProperties.columnCount);
  }));
  var grow = [];
  names.forEach(function (n, k) {
    var have = (heads[k][0] || []).indexOf('id');
    var want = TABLES[n].cols.length;
    if (have >= 0 && have < want) grow.push({ name: n, at: have, add: want - have });
  });
  if (grow.length) {
    Sheets.Spreadsheets.batchUpdate(
      {
        requests: grow.map(function (g) {
          var id = db.tabs[TABLES[g.name].sheet].sheetId;
          return { insertDimension: { range: { sheetId: id, dimension: 'COLUMNS', startIndex: g.at, endIndex: g.at + g.add }, inheritFromBefore: true } };
        }),
      },
      db.id,
    );
    grow.forEach(function (g) { db.tabs[TABLES[g.name].sheet].gridProperties.columnCount += g.add; });
    batchWrite_(db, grow.map(function (g) {
      var h = headersOf_(TABLES[g.name]);
      return { range: a1_(TABLES[g.name].sheet, 1, 1, 1, h.length), values: [h] };
    }));
  }
  p.setProperty('ORBIT_SCHEMA', String(SCHEMA_VERSION));
  return grow.map(function (g) { return g.name; });
}

/**
 * Reads the machine columns of every tab (id | updatedAt | deleted | rev) plus the full records of
 * areas and trackers (needed for the readable names) in one API call.
 */
function openTables_(db) {
  ensureTabs_(db);
  var migrated = migrateSchema_(db);
  var ranges = [];
  TABLE_ORDER.forEach(function (name) {
    var def = TABLES[name];
    var mc = def.cols.length + 1;
    ranges.push(a1_(def.sheet, 2, mc, null, mc + 3));
  });
  ['areas', 'trackers'].forEach(function (name) {
    var dc = TABLES[name].cols.length + META_HEADERS.length;
    ranges.push(a1_(TABLES[name].sheet, 2, dc, null, dc));
  });
  var vals = batchGet_(db, ranges);
  var tables = {};
  TABLE_ORDER.forEach(function (name, k) {
    var def = TABLES[name];
    var meta = vals[k];
    var index = {};
    for (var i = 0; i < meta.length; i++) {
      var id = String(meta[i][0] === undefined ? '' : meta[i][0]);
      if (id) index[id] = i;
    }
    tables[name] = { name: name, def: def, n: meta.length, metaCol: def.cols.length + 1, dataCol: def.cols.length + META_HEADERS.length, width: def.cols.length + META_HEADERS.length, meta: meta, index: index };
  });
  var ctx = { areas: {}, trackers: {} };
  ['areas', 'trackers'].forEach(function (name, k) {
    vals[TABLE_ORDER.length + k].forEach(function (row) {
      var r = parse_(row[0]);
      if (r && r.id) ctx[name][r.id] = r;
    });
  });
  migrated.forEach(function (name) { refreshReadable_(db, tables, name, ctx); });
  return { tables: tables, ctx: ctx };
}

function parse_(cell) {
  if (!cell || typeof cell !== 'string') return null;
  try {
    return JSON.parse(cell);
  } catch (e) {
    return null;
  }
}

/** Records of the given rows ({table: [rowIndex]}), in one API call. */
function readRecords_(db, tables, wanted) {
  var ranges = [];
  var plan = [];
  Object.keys(wanted).forEach(function (name) {
    var t = tables[name];
    var idx = wanted[name];
    if (!idx.length) return;
    if (idx.length > BULK_READ_THRESHOLD) {
      plan.push({ name: name, bulk: true, idx: idx, at: ranges.length });
      ranges.push(a1_(t.def.sheet, 2, t.dataCol, null, t.dataCol));
    } else {
      plan.push({ name: name, bulk: false, idx: idx, at: ranges.length });
      idx.forEach(function (i) { ranges.push(a1_(t.def.sheet, i + 2, t.dataCol, i + 2, t.dataCol)); });
    }
  });
  var vals = batchGet_(db, ranges);
  var out = {};
  plan.forEach(function (p) {
    out[p.name] = p.idx
      .map(function (i, j) {
        var cell = p.bulk ? (vals[p.at][i] || [])[0] : (vals[p.at + j][0] || [])[0];
        return parse_(cell);
      })
      .filter(Boolean);
  });
  return out;
}

function allRecords_(db, tables) {
  var wanted = {};
  TABLE_ORDER.forEach(function (name) {
    var idx = [];
    for (var i = 0; i < tables[name].n; i++) idx.push(i);
    wanted[name] = idx;
  });
  var got = readRecords_(db, tables, wanted);
  TABLE_ORDER.forEach(function (name) { got[name] = got[name] || []; });
  return got;
}

// ---------------------------------------------------------------- push

/** Validated, normalised copy of a pushed record, or null if it must be ignored. */
function clean_(t, r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  var key = r[t.def.key];
  if (typeof key !== 'string' || !KEY_PATTERNS[t.def.key].test(key)) return null;
  var out = {};
  for (var k in r) if (k !== 'dirty' && k !== '__proto__' && Object.prototype.hasOwnProperty.call(r, k)) out[k] = r[k];
  out.updatedAt = Number(r.updatedAt);
  if (!isFinite(out.updatedAt) || out.updatedAt < 0) return null;
  out.deleted = r.deleted ? 1 : 0;
  if (JSON.stringify(out).length > MAX_RECORD_CHARS) return null;
  return out;
}

/** A value the Sheets API accepts in a cell: text, a finite number, a boolean, or blank. */
function cell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return isFinite(v) ? v : '';
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.length > 5000 ? v.slice(0, 5000) + '…' : v;
  return '';
}

function readable_(t, rec, ctx) {
  return t.def.cols.map(function (c) {
    try {
      return cell_(c[1](rec, ctx));
    } catch (e) {
      return '';
    }
  });
}

function rowFor_(t, rec, rev, ctx) {
  var row = readable_(t, rec, ctx);
  return row.concat([String(rec[t.def.key]), rec.updatedAt, rec.deleted, rev, JSON.stringify(rec)]);
}

var NAME_FIELDS_ = {
  areas: ['name'],
  trackers: ['name', 'areaId', 'kind', 'unit', 'format', 'scaleMax'],
};

function namesDiffer_(name, a, b) {
  return NAME_FIELDS_[name].some(function (f) { return a[f] !== b[f]; });
}

/**
 * Applies pushed records to one tab in memory and returns the cell writes needed.
 * { writes: [{range, values}], written: {rowIndex: true}, rejected: [rowIndex], accepted, renamed }
 */
function applyPush_(db, t, rows, ctx, nextRev) {
  var appends = [];
  var updates = {};
  var written = {};
  var rejected = {};
  var accepted = 0;
  var renamed = false;
  var n0 = t.n;
  rows.slice(0, MAX_ROWS_PER_TABLE).forEach(function (raw) {
    var rec = clean_(t, raw);
    if (!rec) return;
    var key = rec[t.def.key];
    var i = t.index[key];
    if (i !== undefined && Number(t.meta[i][1]) >= rec.updatedAt) {
      if (!written[i]) rejected[i] = true;
      return;
    }
    if ((t.name === 'areas' || t.name === 'trackers') && ctx[t.name][key] && namesDiffer_(t.name, ctx[t.name][key], rec)) renamed = true;
    if (t.name === 'areas' || t.name === 'trackers') ctx[t.name][key] = rec;
    var rev = nextRev();
    var row = rowFor_(t, rec, rev, ctx);
    if (i === undefined) {
      i = n0 + appends.length;
      appends.push(row);
      t.index[key] = i;
    } else if (i >= n0) {
      appends[i - n0] = row; // same key twice in one push
    } else {
      updates[i] = row;
    }
    t.meta[i] = [key, rec.updatedAt, rec.deleted, rev];
    written[i] = true;
    delete rejected[i];
    accepted++;
  });

  var writes = Object.keys(updates).map(function (k) {
    var i = Number(k);
    return { range: a1_(t.def.sheet, i + 2, 1, i + 2, t.width), values: [updates[i]] };
  });
  if (appends.length) {
    ensureRows_(db, t, n0 + 1 + appends.length);
    writes.push({ range: a1_(t.def.sheet, n0 + 2, 1, n0 + 1 + appends.length, t.width), values: appends });
  }
  t.n = n0 + appends.length;
  return { writes: writes, written: written, rejected: Object.keys(rejected).map(Number), accepted: accepted, renamed: renamed };
}

/** Rewrites the readable columns of a whole tab from its records (after a rename). */
function refreshReadable_(db, tables, name, ctx) {
  var t = tables[name];
  if (!t.n) return;
  var vals = batchGet_(db, [a1_(t.def.sheet, 2, t.dataCol, t.n + 1, t.dataCol)])[0];
  var out = [];
  for (var i = 0; i < t.n; i++) {
    var rec = parse_((vals[i] || [])[0]) || {};
    out.push(readable_(t, rec, ctx));
  }
  batchWrite_(db, [{ range: a1_(t.def.sheet, 2, 1, t.n + 1, t.def.cols.length), values: out }]);
}

// ---------------------------------------------------------------- sync

function handleSync_(db, body) {
  var props = props_();
  var rev = Number(props.getProperty('ORBIT_REV') || 0);
  var startRev = rev;
  var push = body.push && typeof body.push === 'object' ? body.push : {};
  var since = Number(body.since) || 0;
  var limit = Math.min(MAX_LIMIT, Math.max(1, Number(body.limit) || DEFAULT_LIMIT));

  var opened = openTables_(db);
  var tables = opened.tables;
  var ctx = opened.ctx;

  var writes = [];
  var written = {};
  var rejectedIdx = {};
  var accepted = 0;
  var renamed = false;
  var nextRev = function () { return ++rev; };
  TABLE_ORDER.forEach(function (name) {
    var rows = push[name];
    if (!Array.isArray(rows) || !rows.length) return;
    var merged = name === 'todos' ? mergePushedTodos_(db, tables, rows) : null;
    var res = applyPush_(db, tables[name], merged ? merged.rows : rows, ctx, nextRev);
    // a to-do that came out different from what the device sent goes back to it with the changes
    if (merged) merged.altered.forEach(function (id) { delete res.written[tables[name].index[id]]; });
    writes = writes.concat(res.writes);
    written[name] = res.written;
    accepted += res.accepted;
    if (res.renamed) renamed = true;
    if (res.rejected.length) rejectedIdx[name] = res.rejected;
  });
  batchWrite_(db, writes);
  if (rev !== startRev) props.setProperty('ORBIT_REV', String(rev));
  if (renamed) {
    refreshReadable_(db, tables, 'trackers', ctx);
    refreshReadable_(db, tables, 'entries', ctx);
    refreshReadable_(db, tables, 'goals', ctx);
  }

  // everything with rev > since, oldest first, at most `limit` rows across all tabs
  var cand = [];
  TABLE_ORDER.forEach(function (name) {
    var t = tables[name];
    for (var i = 0; i < t.n; i++) {
      var rv = Number(t.meta[i][3]);
      if (rv > since) cand.push({ name: name, i: i, rev: rv });
    }
  });
  cand.sort(function (a, b) { return a.rev - b.rev; });
  var more = cand.length > limit;
  var take = more ? cand.slice(0, limit) : cand;
  var cursor = more ? take[take.length - 1].rev : rev;
  var wantChanges = {};
  take.forEach(function (c) {
    if (written[c.name] && written[c.name][c.i]) return; // the caller just sent it
    (wantChanges[c.name] = wantChanges[c.name] || []).push(c.i);
  });

  var changes = readRecords_(db, tables, wantChanges);
  var rejected = readRecords_(db, tables, rejectedIdx);
  return { ok: true, version: BACKEND_VERSION, accepted: accepted, rejected: rejected, changes: changes, more: more, rev: cursor, health: healthStatus_(), screen: screenStatus_(), todos: todosStatus_() };
}

function handlePing_(db) {
  var vals = batchGet_(db, TABLE_ORDER.map(function (name) {
    var mc = TABLES[name].cols.length + 1;
    return a1_(TABLES[name].sheet, 2, mc, null, mc);
  }));
  var counts = {};
  TABLE_ORDER.forEach(function (name, k) { counts[name] = vals[k] ? vals[k].length : 0; });
  return { ok: true, version: BACKEND_VERSION, rev: Number(props_().getProperty('ORBIT_REV') || 0), sheetUrl: db.url, counts: counts, health: healthStatus_(), screen: screenStatus_(), todos: todosStatus_() };
}
