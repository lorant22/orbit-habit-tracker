// Orbit backend – sleep and health data from the Google Health API (Fitbit Air → Google Health app).
//
// Everything runs inside the owner's Google account. The script calls the API with its own OAuth token
// (ScriptApp.getOAuthToken, read-only googlehealth.* scopes listed in appsscript.json): no client secret,
// API key or refresh token is created or stored by Orbit, and the app never sees a Google token.
// UrlFetchApp is used only here, through healthFetch_, which accepts nothing but fixed paths under
// https://health.googleapis.com/v4/users/me/, never follows redirects and never logs response bodies.
//
// One Health row per wake-up date (the day the main sleep ended) plus that day's daily values.
// A time trigger re-reads the last HEALTH_RECHECK_DAYS days every HEALTH_TRIGGER_HOURS hours (the watch
// can sync late and sleep stages are finalised after processing). Only rows whose values changed are
// written, so an unchanged night costs no sync traffic. Run setupHealth() once from the editor.

var HEALTH_BASE = 'https://health.googleapis.com/v4/users/me/';
var HEALTH_BACKFILL_DAYS = 120; // the Fitbit Air is ~3 months old (2026-12); older days would be empty
var HEALTH_RECHECK_DAYS = 4;
var HEALTH_TRIGGER_HOURS = 2;
var HEALTH_MANUAL_GAP_MS = 5 * 60 * 1000;
var HEALTH_PATH = /^(identity|dataTypes\/[a-z-]+\/dataPoints(:dailyRollUp)?)$/;
/** errors that stop a pull: nothing else would work either */
var HEALTH_FATAL = ['health-auth', 'health-not-linked', 'health-api-disabled', 'health-denied'];

/** Every field Orbit stores in a Health row, grouped by the API call that provides it. */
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

/** Daily data types: one value per date. */
var HEALTH_DAILY = [
  { group: 'restingHr', type: 'daily-resting-heart-rate', wrap: 'dailyRestingHeartRate', value: function (d) { return num_(d.beatsPerMinute, 0); } },
  { group: 'hrv', type: 'daily-heart-rate-variability', wrap: 'dailyHeartRateVariability', value: function (d) { return num_(d.averageHeartRateVariabilityMilliseconds, 1); } },
  { group: 'spo2', type: 'daily-oxygen-saturation', wrap: 'dailyOxygenSaturation', value: function (d) { return num_(d.averagePercentage, 1); } },
  { group: 'breathRate', type: 'daily-respiratory-rate', wrap: 'dailyRespiratoryRate', value: function (d) { return num_(d.breathsPerMinute, 1); } },
  {
    group: 'skinTemp',
    type: 'daily-sleep-temperature-derivations',
    wrap: 'dailySleepTemperatureDerivations',
    value: function (d) {
      var a = num_(d.nightlyTemperatureCelsius, 2);
      var b = num_(d.baselineTemperatureCelsius, 2);
      return a === undefined || b === undefined ? undefined : Math.round((a - b) * 100) / 100;
    },
  },
];

// ---------------------------------------------------------------- run from the editor

/**
 * Run once (after the Google Cloud setup in docs/health-setup.md). Checks that the Google account is
 * linked to Google Health, imports the last HEALTH_BACKFILL_DAYS days and schedules the 2-hourly check.
 */
function setupHealth() {
  try {
    healthFetch_('identity');
  } catch (e) {
    console.log(healthHelp_(codeOf_(e)));
    throw e;
  }
  props_().setProperty('ORBIT_HEALTH_ON', '1');
  var s = runHealthPull_(HEALTH_BACKFILL_DAYS, false);
  ensureHealthTrigger_();
  if (s.error) {
    console.log('Health import finished with a problem: ' + s.error + '\n' + healthHelp_(s.error));
  } else {
    console.log(
      'Google Health is connected.\n' +
        'Imported the last ' + HEALTH_BACKFILL_DAYS + ' days: ' + s.written + ' day(s) written' + (s.latest ? ', latest night ' + s.latest : '') + '.\n' +
        'Orbit checks for new data every ' + HEALTH_TRIGGER_HOURS + ' hours; the app also has a "Fetch now" button.',
    );
  }
  return s;
}

/** Stops the automatic import. The Health rows already in Orbit DB stay. */
function disableHealth() {
  props_().deleteProperty('ORBIT_HEALTH_ON');
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'healthPull') ScriptApp.deleteTrigger(t);
  });
  console.log('Google Health import is off. Run setupHealth() to turn it on again.');
}

/** Time trigger: re-reads the last few days. */
function healthPull() {
  if (props_().getProperty('ORBIT_HEALTH_ON') !== '1') return;
  runHealthPull_(HEALTH_RECHECK_DAYS, false);
}

// ---------------------------------------------------------------- web app (op: 'health')

/** Status for the app, optionally after a fresh pull (at most every HEALTH_MANUAL_GAP_MS). Lock is held. */
function handleHealth_(body) {
  var s = healthStatus_();
  if (body && body.run === true && s.enabled && !(s.lastRun && Date.now() - s.lastRun < HEALTH_MANUAL_GAP_MS)) {
    runHealthPull_(HEALTH_RECHECK_DAYS, true);
  }
  return { ok: true, version: BACKEND_VERSION, health: healthStatus_() };
}

/** What the app may see: switches, times and short error codes, never health values or API messages. */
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

// ---------------------------------------------------------------- pull

/**
 * Fetches [today - days + 1, today] and writes changed rows. Errors end up in the status (and the
 * owner's execution log as code + reason only); returns { error, written, latest }.
 */
function runHealthPull_(days, haveLock) {
  var p = props_();
  var prev = parse_(p.getProperty('ORBIT_HEALTH_STATUS')) || {};
  var status = { lastRun: Date.now(), lastOk: prev.lastOk || null, error: null, latest: prev.latest || null };
  var written = 0;
  var lock = null;
  try {
    var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    var from = addDays_(today, 1 - days);
    var to = addDays_(today, 1);
    var got = fetchHealth_(from, to);
    if (!haveLock) {
      lock = LockService.getScriptLock();
      if (!lock.tryLock(25000)) {
        lock = null;
        throw new Error('busy');
      }
    }
    written = storeHealth_(got, from, to);
    status.lastOk = Date.now();
    status.error = got.failed.length ? 'health-partial' : null;
    if (got.failed.length) console.error('Google Health: some data types failed: ' + got.failed.join(', '));
    Object.keys(got.data).forEach(function (d) {
      if (got.data[d].sleepMin !== undefined && (!status.latest || d > status.latest)) status.latest = d;
    });
  } catch (e) {
    status.error = codeOf_(e);
    console.error('Google Health pull failed: ' + status.error);
  } finally {
    if (lock) lock.releaseLock();
    p.setProperty('ORBIT_HEALTH_STATUS', JSON.stringify(status));
  }
  return { error: status.error, written: written, latest: status.latest };
}

/** Calls every data type for [from, to) and merges the answers per date: { data: {date: {...}}, ok: {group: true}, failed: [] } */
function fetchHealth_(from, to) {
  var data = {};
  var ok = {};
  var failed = [];
  var put = function (date, field, v) {
    if (v === undefined || v === null || typeof v !== 'number' || !isFinite(v)) return;
    if (date < from || date >= to) return;
    (data[date] = data[date] || {})[field] = v;
  };
  var step = function (group, fn) {
    try {
      fn();
      ok[group] = true;
    } catch (e) {
      var code = codeOf_(e);
      if (HEALTH_FATAL.indexOf(code) >= 0) throw e;
      failed.push(group + ':' + code);
    }
  };

  step('sleep', function () {
    var nights = sleepByDate_(from, to);
    Object.keys(nights).forEach(function (d) {
      Object.keys(nights[d]).forEach(function (f) { put(d, f, nights[d][f]); });
    });
  });
  HEALTH_DAILY.forEach(function (t) {
    step(t.group, function () {
      var name = t.type.replace(/-/g, '_');
      var pts = healthList_(t.type, name + '.date >= "' + from + '" AND ' + name + '.date < "' + to + '"', 1000);
      pts.forEach(function (pt) {
        var d = pt && pt[t.wrap];
        if (!d || typeof d !== 'object') return;
        put(ymd_(d.date), HEALTH_GROUPS[t.group][0], t.value(d));
      });
    });
  });
  step('steps', function () {
    var steps = stepsByDate_(from, to);
    Object.keys(steps).forEach(function (d) { put(d, 'steps', steps[d]); });
  });
  step('weight', function () {
    var pts = healthList_('weight', 'weight.sample_time.civil_time >= "' + from + 'T00:00:00" AND weight.sample_time.civil_time < "' + to + 'T00:00:00"', 1000);
    var newest = {};
    pts.forEach(function (pt) {
      var w = pt && pt.weight;
      if (!w || !w.sampleTime) return;
      var d = ymd_(w.sampleTime.civilTime && w.sampleTime.civilTime.date);
      var at = Date.parse(w.sampleTime.physicalTime) || 0;
      var kg = num_(w.weightGrams, 0);
      if (!d || kg === undefined || kg <= 0) return;
      if (!newest[d] || at >= newest[d].at) newest[d] = { at: at, kg: Math.round(kg / 100) / 10 };
    });
    Object.keys(newest).forEach(function (d) { put(d, 'weightKg', newest[d].kg); });
  });
  return { data: data, ok: ok, failed: failed };
}

/** Main sleep of each wake-up date (+ naps), from sleep sessions that ended in [from, to). */
function sleepByDate_(from, to) {
  var pts = healthList_('sleep', 'sleep.interval.civil_end_time >= "' + from + 'T00:00:00" AND sleep.interval.civil_end_time < "' + to + 'T00:00:00"', 25);
  var byDate = {};
  pts.forEach(function (pt) {
    var s = pt && pt.sleep;
    if (!s || !s.interval) return;
    var date = ymd_(s.interval.civilEndTime && s.interval.civilEndTime.date);
    var start = Date.parse(s.interval.startTime);
    var end = Date.parse(s.interval.endTime);
    if (!date || !isFinite(start) || !isFinite(end) || end <= start) return;
    var sum = s.summary || {};
    var md = s.metadata || {};
    var asleep = num_(sum.minutesAsleep, 0);
    if (asleep === undefined) asleep = Math.round((end - start) / 60000);
    (byDate[date] = byDate[date] || []).push({
      start: start,
      end: end,
      asleep: asleep,
      inPeriod: num_(sum.minutesInSleepPeriod, 0),
      main: md.mainSleep === true || md.main === true,
      nap: md.nap === true,
      stages: Array.isArray(sum.stagesSummary) ? sum.stagesSummary : [],
    });
  });

  var out = {};
  Object.keys(byDate).forEach(function (date) {
    var list = byDate[date];
    var main = list.filter(function (x) { return x.main; })[0];
    if (!main) main = list.filter(function (x) { return !x.nap; }).sort(function (a, b) { return b.asleep - a.asleep; })[0];
    var rec = {};
    if (main) {
      rec.sleepStart = main.start;
      rec.sleepEnd = main.end;
      rec.sleepMin = main.asleep;
      main.stages.forEach(function (st) {
        var f = { DEEP: 'deepMin', REM: 'remMin', LIGHT: 'lightMin', AWAKE: 'awakeMin' }[st && st.type];
        var m = num_(st && st.minutes, 0);
        if (f && m !== undefined) rec[f] = m;
      });
      if (main.inPeriod) rec.efficiency = Math.min(100, Math.round((main.asleep / main.inPeriod) * 100));
    }
    // naps: separate sessions that do not overlap the main sleep or each other (several sources may report the same nap)
    var taken = main ? [main] : [];
    var napMin = 0;
    list
      .filter(function (x) { return x !== main && x.nap; })
      .sort(function (a, b) { return a.start - b.start; })
      .forEach(function (x) {
        if (taken.some(function (t) { return x.start < t.end && t.start < x.end; })) return;
        taken.push(x);
        napMin += x.asleep;
      });
    if (napMin) rec.napMin = napMin;
    out[date] = rec;
  });
  return out;
}

/** Daily step totals for [from, to), in windows of at most 90 days (the API limit). */
function stepsByDate_(from, to) {
  var out = {};
  for (var s = from; s < to; s = addDays_(s, 90)) {
    var e = addDays_(s, 90) < to ? addDays_(s, 90) : to;
    var token = '';
    var pages = 0;
    do {
      var res = healthFetch_('dataTypes/steps/dataPoints:dailyRollUp', null, {
        range: { start: civil_(s), end: civil_(e) },
        windowSizeDays: 1,
        pageSize: 90,
        pageToken: token || undefined,
      });
      (Array.isArray(res.rollupDataPoints) ? res.rollupDataPoints : []).forEach(function (r) {
        var d = ymd_(r && r.civilStartTime && r.civilStartTime.date);
        var n = num_(r && r.steps && r.steps.countSum, 0);
        if (d && n !== undefined) out[d] = n;
      });
      token = typeof res.nextPageToken === 'string' ? res.nextPageToken : '';
    } while (token && ++pages < 20);
  }
  return out;
}

/** All data points of a list call, following nextPageToken. */
function healthList_(type, filter, pageSize) {
  var out = [];
  var token = '';
  var pages = 0;
  do {
    var res = healthFetch_('dataTypes/' + type + '/dataPoints', { filter: filter, pageSize: pageSize, pageToken: token });
    (Array.isArray(res.dataPoints) ? res.dataPoints : []).forEach(function (pt) { out.push(pt); });
    token = typeof res.nextPageToken === 'string' ? res.nextPageToken : '';
  } while (token && ++pages < 100);
  return out;
}

// ---------------------------------------------------------------- store

/** Writes the rows of [from, to) whose values changed; returns how many. The script lock is held. */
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
        // a group whose call failed this time keeps its stored values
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

// ---------------------------------------------------------------- transport

/** The only network call in the backend. `path` must be one of the fixed Google Health API paths. */
function healthFetch_(path, query, body) {
  if (!HEALTH_PATH.test(path)) throw new Error('health-bad-path');
  var qs = Object.keys(query || {})
    .filter(function (k) { return query[k] !== undefined && query[k] !== null && query[k] !== ''; })
    .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(String(query[k])); })
    .join('&');
  var url = HEALTH_BASE + path + (qs ? '?' + qs : '');
  var opts = {
    method: body ? 'post' : 'get',
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), Accept: 'application/json' },
    muteHttpExceptions: true,
    followRedirects: false,
  };
  if (body) {
    opts.contentType = 'application/json';
    opts.payload = JSON.stringify(body);
  }
  for (var attempt = 0; ; attempt++) {
    var res;
    try {
      res = UrlFetchApp.fetch(url, opts);
    } catch (e) {
      throw new Error('health-unavailable');
    }
    var code = res.getResponseCode();
    if (code === 200) {
      var json = parse_(res.getContentText());
      if (!json || typeof json !== 'object') throw new Error('health-bad-response');
      return json;
    }
    if ((code === 429 || code >= 500) && attempt < 3) {
      Utilities.sleep(1000 * Math.pow(2, attempt) + Math.floor(Math.random() * 500));
      continue;
    }
    var reason = healthReason_(res.getContentText());
    console.error('Google Health API ' + path + ': HTTP ' + code + (reason ? ' ' + reason : ''));
    throw new Error(healthErrorCode_(code, reason));
  }
}

/** The machine-readable reason of a Google error body (e.g. ACCOUNT_NOT_LINKED), or ''. */
function healthReason_(text) {
  var e = (parse_(text) || {}).error;
  if (!e || typeof e !== 'object') return '';
  var details = Array.isArray(e.details) ? e.details : [];
  for (var i = 0; i < details.length; i++) {
    var r = details[i] && details[i].reason;
    if (typeof r === 'string' && /^[A-Z_]{1,64}$/.test(r)) return r;
  }
  return typeof e.status === 'string' && /^[A-Z_]{1,64}$/.test(e.status) ? e.status : '';
}

function healthErrorCode_(code, reason) {
  if (reason === 'ACCOUNT_NOT_LINKED') return 'health-not-linked';
  if (reason === 'SERVICE_DISABLED' || reason === 'API_DISABLED') return 'health-api-disabled';
  if (code === 401 || reason === 'MISSING_OAUTH_SCOPE' || reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' || reason === 'UNAUTHENTICATED') return 'health-auth';
  if (code === 403) return 'health-denied';
  if (code === 429) return 'health-rate-limit';
  if (code === 400 || code === 404) return 'health-bad-request';
  return 'health-unavailable';
}

/** A short error code from any thrown error (unknown messages are not passed on). */
function codeOf_(e) {
  var m = String((e && e.message) || e);
  return /^(health-[a-z-]+|busy|not-set-up)$/.test(m) ? m : 'health-error';
}

function healthHelp_(code) {
  return (
    {
      'health-not-linked': 'Your Google account is not linked to Google Health yet. Open the Google Health app on your phone, sign in with this Google account, then run setupHealth() again.',
      'health-api-disabled': 'The Google Health API is not enabled in the Google Cloud project of this script. See docs/health-setup.md, step 2.',
      'health-auth': 'The script is missing the Google Health permission. Run setupHealth() from the editor and allow the requested access.',
      'health-denied': 'Google refused the request. Check that this script uses your own Google Cloud project (docs/health-setup.md, step 3).',
    }[code] || 'See the execution log and docs/health-setup.md (Troubleshooting).'
  );
}

function ensureHealthTrigger_() {
  var exists = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'healthPull'; });
  if (!exists) ScriptApp.newTrigger('healthPull').timeBased().everyHours(HEALTH_TRIGGER_HOURS).create();
}

// ---------------------------------------------------------------- small helpers

/** A finite number rounded to `decimals`, or undefined (the API sends int64 values as strings). */
function num_(v, decimals) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return undefined;
  var n = Number(v);
  if (!isFinite(n)) return undefined;
  var f = Math.pow(10, decimals || 0);
  return Math.round(n * f) / f;
}

/** {year, month, day} (or 'YYYY-MM-DD') → 'YYYY-MM-DD', or '' */
function ymd_(d) {
  if (typeof d === 'string') return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
  if (!d || typeof d !== 'object') return '';
  var y = Number(d.year);
  var m = Number(d.month);
  var day = Number(d.day);
  if (!(y >= 1970 && y <= 9999 && m >= 1 && m <= 12 && day >= 1 && day <= 31)) return '';
  return y + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
}

function addDays_(s, n) {
  var d = new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)) + n));
  return d.toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD' → CivilDateTime at midnight */
function civil_(s) {
  return { date: { year: Number(s.slice(0, 4)), month: Number(s.slice(5, 7)), day: Number(s.slice(8, 10)) }, time: { hours: 0, minutes: 0, seconds: 0, nanos: 0 } };
}
