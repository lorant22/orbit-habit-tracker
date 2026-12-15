// Orbit backend – receives sleep and health data from the separate "Orbit Health" script.
//
// Google does not allow the Google Health scopes and Drive access in one authorization (the consent
// screen fails with invalid_request: "scopes that cannot be requested together"). So the work is split
// between two scripts in the owner's account:
// - Orbit Health (v1/backend/health) holds only read-only Google Health access and reads the data;
// - this backend holds only drive.file and writes the data into the Health tab of Orbit DB.
// Orbit Health sends what it read with op 'healthPush' and its own 256-bit health key (Script Property
// ORBIT_HEALTH_KEY, made by showHealthKey()). That key can do nothing else: it cannot read, sync or change
// any other data, and the app key cannot push health data. Every value must be a number in a plausible
// range, every date must lie in the window the request names; anything else is dropped.
// The status the app sees (times and short error codes, no values) is kept in ORBIT_HEALTH_STATUS.

/** Every field of a Health row, grouped by the Google Health call that provides it (same as in Orbit Health). */
var HEALTH_GROUPS = {
  sleep: ['sleepMin', 'deepMin', 'remMin', 'lightMin', 'awakeMin', 'sleepStart', 'sleepEnd', 'efficiency', 'napMin'],
  restingHr: ['restingHr'],
  hrv: ['hrv'],
  spo2: ['spo2'],
  breathRate: ['breathRate'],
  skinTemp: ['skinTempDelta'],
  steps: ['steps'],
  weight: ['weightKg'],
};

/** Plausible range of every field; a value outside it is dropped. sleepStart/End are epoch ms. */
var HEALTH_RANGE = {
  sleepMin: [0, 1440],
  deepMin: [0, 1440],
  remMin: [0, 1440],
  lightMin: [0, 1440],
  awakeMin: [0, 1440],
  sleepStart: [946684800000, 4102444800000],
  sleepEnd: [946684800000, 4102444800000],
  efficiency: [0, 100],
  napMin: [0, 1440],
  restingHr: [20, 250],
  hrv: [0, 500],
  spo2: [50, 100],
  breathRate: [1, 80],
  skinTempDelta: [-10, 10],
  steps: [0, 300000],
  weightKg: [1, 500],
};

/** the longest window one push may cover (Orbit Health imports 120 days at setup) */
var HEALTH_MAX_DAYS = 130;
var HEALTH_CODE = /^[a-z][a-z-]{0,39}$/;

// ---------------------------------------------------------------- run from the editor

/** Prints the health key for the Orbit Health script, creating it the first time. */
function showHealthKey() {
  var p = props_();
  if (!p.getProperty('ORBIT_HEALTH_KEY')) p.setProperty('ORBIT_HEALTH_KEY', newKey_());
  console.log(
    'Health key (paste it into the Orbit Health script: Project Settings → Script Properties → ORBIT_HEALTH_KEY):\n' +
      p.getProperty('ORBIT_HEALTH_KEY') + '\n\n' +
      'This key can only add sleep and health rows; it cannot read or change anything else.\n' +
      'resetHealthKey() replaces it, removeHealthKey() turns the health import off on this side.',
  );
}

/** Replaces the health key; Orbit Health then needs the new one in its Script Properties. */
function resetHealthKey() {
  props_().setProperty('ORBIT_HEALTH_KEY', newKey_());
  console.log('New health key:\n' + props_().getProperty('ORBIT_HEALTH_KEY') + '\n\nPut it into the Orbit Health script (Script Properties → ORBIT_HEALTH_KEY).');
}

/** For when the Orbit Health script is gone: no push is accepted any more. The Health rows stay. */
function removeHealthKey() {
  var p = props_();
  p.deleteProperty('ORBIT_HEALTH_KEY');
  p.deleteProperty('ORBIT_HEALTH_ON');
  console.log('The health key is removed and the health import is off. showHealthKey() makes a new key.');
}

// ---------------------------------------------------------------- web app (op: 'healthPush', health key)

/**
 * One report from Orbit Health. The script lock is held.
 *   { off: true }                                  the import was switched off
 *   { error: code|null }                           status only (nothing changed, or Google Health failed)
 *   { error, from, to, days: {date: {...}}, ok: [group] }   values of [from, to); groups in `ok` were read
 *                                                  successfully, so a missing value there means "gone"
 */
function handleHealthPush_(body) {
  var p = props_();
  if (body.off === true) {
    p.deleteProperty('ORBIT_HEALTH_ON');
    return { ok: true, written: 0, latest: null };
  }
  var got = cleanHealthPush_(body);
  var prev = parse_(p.getProperty('ORBIT_HEALTH_STATUS')) || {};
  var now = Date.now();
  var error = typeof body.error === 'string' && HEALTH_CODE.test(body.error) ? body.error : null;
  var status = { lastRun: now, lastOk: typeof prev.lastOk === 'number' ? prev.lastOk : null, error: error, latest: typeof prev.latest === 'string' ? prev.latest : null };
  var written = 0;
  if (got) {
    written = storeHealth_(got, got.from, got.to);
    Object.keys(got.data).forEach(function (d) {
      if (got.data[d].sleepMin !== undefined && (!status.latest || d > status.latest)) status.latest = d;
    });
  }
  if (!error || error === 'health-partial') status.lastOk = now;
  p.setProperty('ORBIT_HEALTH_ON', '1');
  p.setProperty('ORBIT_HEALTH_STATUS', JSON.stringify(status));
  return { ok: true, written: written, latest: status.latest };
}

/** The checked data part of a push ({from, to, data, ok}), null when there is none; throws bad-request. */
function cleanHealthPush_(body) {
  if (body.days === undefined) return null;
  var from = body.from;
  var to = body.to;
  var days = body.days;
  if (typeof from !== 'string' || typeof to !== 'string' || !KEY_PATTERNS.date.test(from) || !KEY_PATTERNS.date.test(to)) throw new Error('bad-request');
  var span = Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
  var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  if (!(span >= 1 && span <= HEALTH_MAX_DAYS) || to > addDays_(today, 2)) throw new Error('bad-request');
  if (!days || typeof days !== 'object' || Array.isArray(days) || Object.keys(days).length > HEALTH_MAX_DAYS) throw new Error('bad-request');

  var ok = {};
  (Array.isArray(body.ok) ? body.ok : []).forEach(function (g) {
    if (typeof g === 'string' && Object.prototype.hasOwnProperty.call(HEALTH_GROUPS, g)) ok[g] = true;
  });
  var data = {};
  Object.keys(days).forEach(function (date) {
    var src = days[date];
    if (!KEY_PATTERNS.date.test(date) || date < from || date >= to || !src || typeof src !== 'object') return;
    var rec = {};
    Object.keys(HEALTH_RANGE).forEach(function (f) {
      var v = src[f];
      var r = HEALTH_RANGE[f];
      if (typeof v === 'number' && isFinite(v) && v >= r[0] && v <= r[1]) rec[f] = v;
    });
    data[date] = rec;
  });
  return { from: from, to: to, data: data, ok: ok };
}

/** What the app may see: switches, times and short error codes, never health values. */
function healthStatus_() {
  var p = props_();
  var s = parse_(p.getProperty('ORBIT_HEALTH_STATUS')) || {};
  return {
    enabled: p.getProperty('ORBIT_HEALTH_ON') === '1',
    lastRun: typeof s.lastRun === 'number' ? s.lastRun : null,
    lastOk: typeof s.lastOk === 'number' ? s.lastOk : null,
    error: typeof s.error === 'string' ? s.error : null,
    latest: typeof s.latest === 'string' ? s.latest : null,
  };
}

// ---------------------------------------------------------------- store

/**
 * Writes the rows of [from, to) whose values changed; returns how many. A group that Orbit Health could
 * not read this time keeps its stored values; a date with no values left is marked deleted.
 */
function storeHealth_(got, from, to) {
  var db = openDb_();
  var opened = openTables_(db);
  var t = opened.tables.health;
  var dates = [];
  for (var d = from; d < to; d = addDays_(d, 1)) dates.push(d);
  var idx = dates.map(function (x) { return t.index[x]; }).filter(function (i) { return i !== undefined; });
  var old = {};
  (readRecords_(db, opened.tables, { health: idx }).health || []).forEach(function (r) { old[r.date] = r; });

  var now = Date.now();
  var rows = [];
  dates.forEach(function (date) {
    var fresh = got.data[date] || {};
    var prev = old[date] && !old[date].deleted ? old[date] : null;
    var rec = { date: date, source: 'google-health' };
    Object.keys(HEALTH_GROUPS).forEach(function (g) {
      HEALTH_GROUPS[g].forEach(function (f) {
        var v = got.ok[g] ? fresh[f] : prev ? prev[f] : undefined;
        if (typeof v === 'number' && isFinite(v)) rec[f] = v;
      });
    });
    var hasValues = Object.keys(rec).length > 2;
    if (!prev && !hasValues) return;
    if (prev && sameHealth_(prev, rec)) return;
    rec.updatedAt = Math.max(now, prev ? Number(prev.updatedAt) + 1 : 0);
    rec.deleted = hasValues ? 0 : 1; // the night was removed in Google Health
    rows.push(rec);
  });
  if (!rows.length) return 0;

  var p = props_();
  var rev = Number(p.getProperty('ORBIT_REV') || 0);
  var startRev = rev;
  var res = applyPush_(db, t, rows, opened.ctx, function () { return ++rev; });
  batchWrite_(db, res.writes);
  if (rev !== startRev) p.setProperty('ORBIT_REV', String(rev));
  return res.accepted;
}

function sameHealth_(a, b) {
  if (a.source !== b.source) return false;
  return Object.keys(HEALTH_GROUPS).every(function (g) {
    return HEALTH_GROUPS[g].every(function (f) { return a[f] === b[f]; });
  });
}

function addDays_(s, n) {
  var d = new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)) + n));
  return d.toISOString().slice(0, 10);
}
