// Orbit Health – reading sleep and health data from the Google Health API (Fitbit Air → Google Health app).
//
// The API is called with a Google Health-only access token from Orbit Health's own sign-in (Auth.js;
// the Apps Script token is refused by Google Health because it carries the script's other scopes).
// healthFetch_ accepts nothing but fixed paths under https://health.googleapis.com/v4/users/me/, never
// follows redirects and never logs response bodies.
//
// One record per wake-up date (the day the main sleep ended) plus that day's daily values.

var HEALTH_BASE = 'https://health.googleapis.com/v4/users/me/';
var HEALTH_PATH = /^(identity|dataTypes\/[a-z-]+\/dataPoints(:dailyRollUp)?)$/;
/** errors that stop a pull: nothing else would work either */
var HEALTH_FATAL = ['health-auth', 'health-not-linked', 'health-api-disabled', 'health-denied', 'health-not-authorized', 'health-token-scope'];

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

// ---------------------------------------------------------------- read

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
      listDaily_(t, from, to).forEach(function (pt) {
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
    var newest = {};
    listWeight_(from, to).forEach(function (pt) {
      var w = pt && pt.weight;
      if (!w || !w.sampleTime) return;
      var d = localDate_(w.sampleTime.civilTime, w.sampleTime.physicalTime, w.sampleTime.utcOffset);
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
  var byDate = {};
  listSleep_(from, to).forEach(function (pt) {
    var s = pt && pt.sleep;
    if (!s || !s.interval) return;
    // the wake-up date in the user's own time zone (Google Health sends the UTC time and its offset)
    var date = localDate_(s.interval.civilEndTime, s.interval.endTime, s.interval.endUtcOffset);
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
      var res = stepsRollUp_(s, e, token);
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

// The calls themselves (checkHealth() in Main.js makes the same ones).

/** Sleep sessions that ended in [from, to) (local time; Google Health filters sleep on its end). */
function listSleep_(from, to) {
  return healthList_('sleep', 'sleep.interval.civil_end_time >= "' + from + 'T00:00:00" AND sleep.interval.civil_end_time < "' + to + 'T00:00:00"', 25);
}

/** The data points of one HEALTH_DAILY type for the dates [from, to). */
function listDaily_(t, from, to) {
  var name = t.type.replace(/-/g, '_');
  return healthList_(t.type, name + '.date >= "' + from + '" AND ' + name + '.date < "' + to + '"', 1000);
}

function listWeight_(from, to) {
  return healthList_('weight', 'weight.sample_time.civil_time >= "' + from + 'T00:00:00" AND weight.sample_time.civil_time < "' + to + 'T00:00:00"', 1000);
}

/** One page of daily step totals for [from, to) (at most 90 days). */
function stepsRollUp_(from, to, token) {
  return healthFetch_('dataTypes/steps/dataPoints:dailyRollUp', null, {
    range: { start: civil_(from), end: civil_(to) },
    windowSizeDays: 1,
    pageSize: 90,
    pageToken: token || undefined,
  });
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

// ---------------------------------------------------------------- transport

/** The only call to Google Health. `path` must be one of the fixed Google Health API paths. */
function healthFetch_(path, query, body) {
  if (!HEALTH_PATH.test(path)) throw new Error('health-bad-path');
  var qs = Object.keys(query || {})
    .filter(function (k) { return query[k] !== undefined && query[k] !== null && query[k] !== ''; })
    .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(String(query[k])); })
    .join('&');
  var url = HEALTH_BASE + path + (qs ? '?' + qs : '');
  var opts = {
    method: body ? 'post' : 'get',
    headers: { Authorization: 'Bearer ' + healthToken_(false), Accept: 'application/json' },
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
    if (code === 401 && attempt === 0) {
      // the cached access token may have run out early: one retry with a fresh one
      opts.headers.Authorization = 'Bearer ' + healthToken_(true);
      continue;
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
  if (reason === 'DISALLOWED_OAUTH_SCOPES') return 'health-token-scope';
  if (code === 401 || reason === 'MISSING_OAUTH_SCOPE' || reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' || reason === 'UNAUTHENTICATED') return 'health-auth';
  if (code === 403) return 'health-denied';
  if (code === 429) return 'health-rate-limit';
  if (code === 400 || code === 404) return 'health-bad-request';
  return 'health-unavailable';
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

/**
 * The local date of a moment: from its civil form when the API sends one, otherwise from the UTC time and
 * its offset ("3600s"), otherwise in the script's time zone. '' if the time is unusable.
 */
function localDate_(civil, time, offset) {
  var d = ymd_(civil && civil.date);
  if (d) return d;
  var ms = Date.parse(time);
  if (typeof time !== 'string' || !isFinite(ms)) return '';
  var m = /^(-?\d{1,5})(\.\d+)?s$/.exec(typeof offset === 'string' ? offset : '');
  if (m && Math.abs(Number(m[1])) <= 18 * 3600) return new Date(ms + Number(m[1]) * 1000).toISOString().slice(0, 10);
  return Utilities.formatDate(new Date(ms), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function addDays_(s, n) {
  var d = new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)) + n));
  return d.toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD' → CivilDateTime at midnight */
function civil_(s) {
  return { date: { year: Number(s.slice(0, 4)), month: Number(s.slice(5, 7)), day: Number(s.slice(8, 10)) }, time: { hours: 0, minutes: 0, seconds: 0, nanos: 0 } };
}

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
