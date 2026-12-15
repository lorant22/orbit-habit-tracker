// Orbit Health – reads sleep and health data from Google Health and hands it to the Orbit backend.
//
// Why a second script: Google does not let one authorization combine the Google Health scopes with Drive
// access (the consent fails with "scopes that cannot be requested together"), and Google Health refuses a
// token that carries any other scope. So this script asks Apps Script only for the right to call out and
// to run on a timer, and signs in to Google Health separately, read-only (Auth.js). It cannot see Google
// Drive, Orbit DB or any other Orbit data, and it has no web app: nothing outside can call it. The Orbit
// backend (Drive access only) stores what this script sends, using a health key that is good for nothing
// else (Backend.js).
//
// Setup (docs/health-setup.md): Project Settings → Script Properties
//   ORBIT_BACKEND_URL           the web app URL of the Orbit backend (https://script.google.com/macros/s/…/exec)
//   ORBIT_HEALTH_KEY            printed by showHealthKey() in the Orbit backend
//   ORBIT_GOOGLE_CLIENT_ID      the "Orbit Health" OAuth client of the Personal Cloud project
//   ORBIT_GOOGLE_CLIENT_SECRET  its secret
// then authorizeHealth() once (Google sign-in) and setupHealth(). Every HEALTH_TRIGGER_MINUTES the last
// HEALTH_RECHECK_DAYS days are read again (the watch can sync late and sleep stages are finalised after processing); unchanged data is not
// sent again, only a short "still alive" status.

var HEALTH_BACKFILL_DAYS = 120; // the Fitbit Air is ~3 months old (2026-12); older days would be empty
var HEALTH_RECHECK_DAYS = 4;
var HEALTH_TRIGGER_MINUTES = 15;
/** the last data sent, so an unchanged re-check sends only a status (a Script Property holds ≤ 9 kB) */
var SENT_MAX_CHARS = 8000;

// ---------------------------------------------------------------- run from the editor

/**
 * Run once after filling in the Script Properties. Checks the link to Google Health and to the Orbit
 * backend, imports the last HEALTH_BACKFILL_DAYS days and schedules the regular check.
 */
function setupHealth() {
  try {
    config_();
    oauthClient_();
    healthToken_(false);
    healthFetch_('identity');
  } catch (e) {
    console.log(help_(codeOf_(e)));
    throw e;
  }
  props_().deleteProperty('ORBIT_SENT');
  var r = runPull_(HEALTH_BACKFILL_DAYS);
  if (r.error && r.error !== 'health-partial') {
    console.log('Setup stopped: ' + r.error + '\n' + help_(r.error));
    throw new Error(r.error);
  }
  props_().setProperty('ORBIT_HEALTH_ON', '1');
  ensureTrigger_();
  console.log(
    'Google Health is connected to Orbit.\n' +
      'Imported the last ' + HEALTH_BACKFILL_DAYS + ' days: ' + r.written + ' day(s) written' + (r.latest ? ', latest night ' + r.latest : '') + '.\n' +
      (r.counts ? 'Days with a value: ' + r.counts + '.\n' : '') +
      (r.error ? 'Some values could not be read this time; the next check retries them.\n' : '') +
      'From now on this script checks for new data every ' + HEALTH_TRIGGER_MINUTES + ' minutes.',
  );
  return r;
}

/**
 * Stops the import, revokes the Google Health sign-in and tells the Orbit backend. The Health rows already
 * in Orbit DB stay. To turn it on again: authorizeHealth(), then setupHealth().
 */
function disableHealth() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'healthPull') ScriptApp.deleteTrigger(t);
  });
  props_().deleteProperty('ORBIT_HEALTH_ON');
  props_().deleteProperty('ORBIT_SENT');
  forgetHealthLogin_();
  try {
    sendToBackend_({ off: true });
  } catch (e) {
    console.log('The Orbit backend could not be told (' + codeOf_(e) + '); the app will show the import as stale.');
  }
  console.log('Google Health import is off and the Google Health sign-in is revoked. Run authorizeHealth(), then setupHealth() to turn it on again.');
}

/**
 * Run from the editor when values are missing in Orbit. Shows what Google Health returns for the last 7
 * days: per data type the number of data points and the field names of one (never the values, never a
 * token), then how many days Orbit reads a value from. Nothing is sent to the backend and nothing is stored.
 */
function checkHealth() {
  try {
    healthToken_(false);
  } catch (e) {
    console.log(help_(codeOf_(e)));
    throw e;
  }
  var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var from = addDays_(today, -6);
  var to = addDays_(today, 1);
  var lines = ['Google Health, ' + from + ' to ' + today + ' (data points; fields of one, no values):'];
  var probe = function (label, list) {
    try {
      var pts = list();
      lines.push('- ' + label + ': ' + pts.length + (pts.length ? '; ' + shapeOf_(pts[0], 0) : ''));
    } catch (e) {
      lines.push('- ' + label + ': failed (' + codeOf_(e) + ')');
    }
  };
  probe('sleep', function () { return listSleep_(from, to); });
  HEALTH_DAILY.forEach(function (t) {
    probe(t.type, function () { return listDaily_(t, from, to); });
  });
  probe('steps (daily totals)', function () {
    var r = stepsRollUp_(from, to, '');
    return Array.isArray(r.rollupDataPoints) ? r.rollupDataPoints : [];
  });
  probe('weight', function () { return listWeight_(from, to); });
  var got = fetchHealth_(from, to);
  lines.push('Orbit reads, days with a value: ' + countsOf_(got.data) + '.');
  if (got.failed.length) lines.push('Failed: ' + got.failed.join(', '));
  console.log(lines.join('\n'));
  return lines.join('\n');
}

/** Time trigger: re-reads the last few days. */
function healthPull() {
  if (props_().getProperty('ORBIT_HEALTH_ON') !== '1') return;
  runPull_(HEALTH_RECHECK_DAYS);
}

// ---------------------------------------------------------------- one run

/**
 * Reads [today - days + 1, today] from Google Health and reports to the backend: the values when they
 * changed since the last report, otherwise only the status. Returns { error, written, latest }.
 */
function runPull_(days) {
  var p = props_();
  var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var from = addDays_(today, 1 - days);
  var to = addDays_(today, 1);
  var msg = { error: null };
  var text = null;
  var counts = null;
  try {
    healthToken_(false); // a missing or revoked sign-in stops the whole read
    var got = fetchHealth_(from, to);
    if (got.failed.length) {
      msg.error = 'health-partial';
      console.error('Google Health: some data types failed: ' + got.failed.join(', '));
    }
    counts = countsOf_(got.data);
    text = JSON.stringify({ from: from, to: to, days: got.data, ok: Object.keys(got.ok) });
    if (text !== p.getProperty('ORBIT_SENT')) {
      msg.from = from;
      msg.to = to;
      msg.days = got.data;
      msg.ok = Object.keys(got.ok);
    }
  } catch (e) {
    msg.error = codeOf_(e);
    console.error('Google Health read failed: ' + msg.error);
  }

  var res;
  try {
    res = sendToBackend_(msg);
  } catch (e) {
    var code = codeOf_(e);
    console.error('Orbit backend: ' + code);
    return { error: code, written: 0, latest: null, counts: counts };
  }
  if (msg.days) {
    if (text.length <= SENT_MAX_CHARS) p.setProperty('ORBIT_SENT', text);
    else p.deleteProperty('ORBIT_SENT');
  }
  return { error: msg.error, written: res.written || 0, latest: res.latest || null, counts: counts };
}

// ---------------------------------------------------------------- helpers

/** For each Orbit field, on how many days it has a value: "sleepMin 30, deepMin 28, …" (no values). */
function countsOf_(data) {
  var n = {};
  Object.keys(data).forEach(function (d) {
    Object.keys(data[d]).forEach(function (f) { n[f] = (n[f] || 0) + 1; });
  });
  var out = [];
  Object.keys(HEALTH_GROUPS).forEach(function (g) {
    HEALTH_GROUPS[g].forEach(function (f) { out.push(f + ' ' + (n[f] || 0)); });
  });
  return out.join(', ');
}

/** The structure of an API answer without its values: {sleep:{interval:{endTime:s …} …}}; s/n/b = text/number/yes-no. */
function shapeOf_(v, depth) {
  if (Array.isArray(v)) return v.length ? '[' + shapeOf_(v[0], depth + 1) + ']' : '[]';
  if (v && typeof v === 'object') {
    if (depth >= 6) return '{…}';
    return '{' + Object.keys(v).map(function (k) {
      return (/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(k) ? k : '?') + ':' + shapeOf_(v[k], depth + 1);
    }).join(' ') + '}';
  }
  return typeof v === 'string' ? 's' : typeof v === 'number' ? 'n' : typeof v === 'boolean' ? 'b' : '-';
}

/** A short error code from any thrown error (unknown messages are not passed on). */
function codeOf_(e) {
  var m = String((e && e.message) || e);
  return /^(health-[a-z-]+|backend-[a-z-]+|not-configured)$/.test(m) ? m : 'health-error';
}

function help_(code) {
  return (
    {
      'not-configured':
        'Fill in the Script Properties first (Project Settings → Script Properties): ORBIT_BACKEND_URL = the web app URL of the Orbit backend, ORBIT_HEALTH_KEY = the key printed by showHealthKey() in the Orbit backend, ORBIT_GOOGLE_CLIENT_ID and ORBIT_GOOGLE_CLIENT_SECRET = the "Orbit Health" OAuth client (docs/health-setup.md).',
      'health-not-authorized': 'Orbit Health is not signed in to Google Health yet. Run authorizeHealth(), open the link it prints and allow the three Google Health permissions, then run setupHealth().',
      'health-token-scope': 'Google Health refused the token because it carries other permissions too. Run authorizeHealth() again and allow only the Google Health permissions.',
      'health-not-linked': 'Your Google account is not linked to Google Health yet. Open the Google Health app on your phone, sign in with this Google account, then run setupHealth() again.',
      'health-api-disabled': 'The Google Health API is not enabled in the Google Cloud project of this script. See docs/health-setup.md.',
      'health-auth': 'The Google Health sign-in was revoked or has expired. Run authorizeHealth() again, then setupHealth().',
      'health-denied': 'Google refused the request. Check that this script uses your own Google Cloud project (docs/health-setup.md).',
      'backend-unauthorized': 'The Orbit backend did not accept the health key. Run showHealthKey() in the Orbit backend and copy the key into ORBIT_HEALTH_KEY again.',
      'backend-unavailable': 'The Orbit backend did not answer. Check ORBIT_BACKEND_URL (it must end in /exec) and try again.',
      'backend-bad-redirect': 'ORBIT_BACKEND_URL does not point to an Apps Script web app. Copy the URL of the Orbit backend deployment again.',
    }[code] || 'See the execution log and docs/health-setup.md (Troubleshooting).'
  );
}

function ensureTrigger_() {
  var exists = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'healthPull'; });
  if (!exists) ScriptApp.newTrigger('healthPull').timeBased().everyMinutes(HEALTH_TRIGGER_MINUTES).create();
}
