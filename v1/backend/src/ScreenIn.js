// Orbit backend – receives the iPhone's screen time from an Apple Shortcut (milestone 12).
//
// iOS gives screen time to no website and no server; only a shortcut on the phone can read it (the action
// "Get App & Website Activity"). A nightly automation sends the last few days with op 'screenPush' and its
// own 256-bit key (Script Property ORBIT_SCREEN_KEY). That key can do nothing else: it cannot read, sync or
// change any other data, so the copy inside the shortcut opens nothing. The app fetches, replaces or removes
// it with op 'screenKey' (app key needed).
//
// The shortcut stays simple and this side stays strict. It sends plain text:
//   # 2026-12-21
//   Instagram (52m)
//   Safari (1h 4m)
//   # 2026-12-20
//   …
// That is how iOS 27 writes the action's list; "Instagram | 52m" and "Instagram 52m" work too.
// Website names are never stored: iOS lists sites next to the apps, and their minutes are kept only as one
// sum (webMin). They are not part of the day's total, because that time already counts for the browser.
// The answer and the stored status hold times and counts only, never app names.

/** iOS keeps about four weeks of detail; nothing older (or in the future) is accepted */
var SCREEN_MAX_AGE_DAYS = 45;
var SCREEN_MAX_TEXT = 200000;
var SCREEN_MAX_LINE = 200;
var SCREEN_MAX_NAME = 60;
/** the longest used apps kept by name per day; the rest still counts in the total */
var SCREEN_MAX_APPS = 80;

var SCREEN_UNITS = {
  h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, 'ó': 3600, 'óra': 3600,
  m: 60, min: 60, mins: 60, minute: 60, minutes: 60, p: 60, perc: 60,
  s: 1, sec: 1, secs: 1, second: 1, seconds: 1, mp: 1, 'másodperc': 1,
};
/** "1h 5m" at the end of a line, when the shortcut sends no separator */
var SCREEN_TAIL = /^(.*?\S)\s+((?:\d+(?:[.,]\d+)?\s*[a-zóá]+\.?[\s,]*)+)$/i;
/** a bare lower-case host name, as iOS lists websites ("en.wikipedia.org"); "Booking.com" is an app */
var SCREEN_SITE = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/;
/** control characters and invisible direction marks (the name of WhatsApp starts with one) */
var SCREEN_INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

// ---------------------------------------------------------------- key

/** For the editor, when no device is at hand: the shortcut's key stops working. The rows stay. */
function removeScreenKey() {
  props_().deleteProperty('ORBIT_SCREEN_KEY');
  console.log('The screen time key is removed. Orbit → More → Data and sync makes a new one.');
}

/** op 'screenKey' (app key): get (made the first time) | new | off */
function handleScreenKey_(body) {
  var p = props_();
  if (body.action === 'off') p.deleteProperty('ORBIT_SCREEN_KEY');
  else if (body.action === 'new' || (body.action === 'get' && !p.getProperty('ORBIT_SCREEN_KEY'))) p.setProperty('ORBIT_SCREEN_KEY', newKey_());
  else if (body.action !== 'get') throw new Error('bad-request');
  return { ok: true, version: BACKEND_VERSION, key: p.getProperty('ORBIT_SCREEN_KEY') || null, screen: screenStatus_() };
}

/** What the app shows: when the phone last reported and how much of it was understood. */
function screenStatus_() {
  var p = props_();
  var s = parse_(p.getProperty('ORBIT_SCREEN_STATUS')) || {};
  var num = function (v) { return typeof v === 'number' ? v : null; };
  return {
    enabled: !!p.getProperty('ORBIT_SCREEN_KEY'),
    lastRun: num(s.lastRun),
    latest: typeof s.latest === 'string' ? s.latest : null,
    days: num(s.days),
    skipped: num(s.skipped),
  };
}

// ---------------------------------------------------------------- reading the text

/** Seconds in "1h 5m", "1 hr, 5 min", "2 óra 3 perc", "0:26:10" or "PT1H5M"; null for anything unclear. */
function screenSeconds_(text) {
  var t = String(text).toLowerCase().replace(/\s(?:and|és)\s/g, ' ').trim();
  var m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(t);
  if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  m = /^pt(?=\d)(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?$/.exec(t);
  if (m) return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
  var sum = 0;
  var found = false;
  var odd = false;
  var rest = t.replace(/(\d+(?:[.,]\d+)?)\s*([a-zóá]+)\.?/g, function (all, n, unit) {
    if (!Object.prototype.hasOwnProperty.call(SCREEN_UNITS, unit)) odd = true;
    else sum += Number(n.replace(',', '.')) * SCREEN_UNITS[unit];
    found = true;
    return '';
  });
  return found && !odd && !/[^\s,]/.test(rest) ? sum : null;
}

/** { name, sec } of one line ("Name (1h 5m)" as iOS writes it, "Name | 1h 5m", a tab, or "Name 1h 5m"), or null */
function screenLine_(line) {
  if (line.length > SCREEN_MAX_LINE) return null;
  var name = '';
  var sec = null;
  var open = line.charAt(line.length - 1) === ')' ? line.lastIndexOf('(') : -1;
  if (open > 0) {
    name = line.slice(0, open);
    sec = screenSeconds_(line.slice(open + 1, -1));
  }
  if (sec === null) {
    var at = Math.max(line.lastIndexOf('|'), line.lastIndexOf('\t'));
    var m = at < 0 ? SCREEN_TAIL.exec(line) : null;
    name = at < 0 ? (m ? m[1] : '') : line.slice(0, at);
    sec = screenSeconds_(at < 0 ? (m ? m[2] : '') : line.slice(at + 1));
  }
  name = name.replace(SCREEN_INVISIBLE, '').replace(/\s+/g, ' ').trim().slice(0, SCREEN_MAX_NAME);
  return name && sec !== null ? { name: name, sec: sec } : null;
}

/** { days: {date: {totalMin, webMin, apps: [{name, min}]}}, skipped } of the whole text */
function parseScreen_(text, from, to) {
  var raw = {};
  var skipped = 0;
  var cur = null;
  text.replace(/[\u00a0\u2007\u2009\u202f]/g, ' ').split(/\r\n|\r|\n/).forEach(function (l) {
    var line = l.trim();
    if (!line) return;
    if (line.charAt(0) === '#') {
      var date = line.slice(1).trim();
      var ok = KEY_PATTERNS.date.test(date) && date >= from && date <= to && addDays_(date, 0) === date;
      if (!ok) skipped++;
      cur = ok ? (raw[date] = { apps: Object.create(null), web: 0 }) : null; // the same day again starts over
      return;
    }
    var got = cur && screenLine_(line);
    if (!got) {
      skipped++;
      return;
    }
    if (SCREEN_SITE.test(got.name)) cur.web += got.sec;
    else cur.apps[got.name] = (cur.apps[got.name] || 0) + got.sec;
  });

  var days = {};
  Object.keys(raw).forEach(function (date) {
    var names = Object.keys(raw[date].apps);
    var total = names.reduce(function (n, k) { return n + raw[date].apps[k]; }, 0);
    if (!total) return; // an empty day never overwrites what is stored
    if (total > 86400) {
      skipped += names.length; // more than a day has: misread, or several devices added up
      return;
    }
    days[date] = {
      totalMin: Math.round(total / 60),
      webMin: Math.round(raw[date].web / 60),
      apps: names
        .map(function (k) { return { name: k, min: Math.round(raw[date].apps[k] / 60) }; })
        .filter(function (a) { return a.min > 0; })
        .sort(function (a, b) { return b.min - a.min || (a.name < b.name ? -1 : 1); })
        .slice(0, SCREEN_MAX_APPS),
    };
  });
  return { days: days, skipped: skipped };
}

// ---------------------------------------------------------------- web app (op: 'screenPush', screen key)

/** { text } from the shortcut. The script lock is held. */
function handleScreenPush_(body) {
  if (typeof body.text !== 'string' || body.text.length > SCREEN_MAX_TEXT) throw new Error('bad-request');
  var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var got = parseScreen_(body.text, addDays_(today, -SCREEN_MAX_AGE_DAYS), addDays_(today, 1));
  var dates = Object.keys(got.days).sort();
  var written = dates.length ? storeScreen_(got.days, dates) : 0;
  var p = props_();
  var prev = parse_(p.getProperty('ORBIT_SCREEN_STATUS')) || {};
  var latest = typeof prev.latest === 'string' ? prev.latest : null;
  if (dates.length && (!latest || dates[dates.length - 1] > latest)) latest = dates[dates.length - 1];
  p.setProperty('ORBIT_SCREEN_STATUS', JSON.stringify({ lastRun: Date.now(), latest: latest, days: dates.length, skipped: got.skipped }));
  return { ok: true, days: dates.length, written: written, skipped: got.skipped };
}

/** Writes the days that changed; returns how many. */
function storeScreen_(days, dates) {
  var db = openDb_();
  var opened = openTables_(db);
  var t = opened.tables.screen;
  var idx = dates.map(function (d) { return t.index[d]; }).filter(function (i) { return i !== undefined; });
  var old = {};
  (readRecords_(db, opened.tables, { screen: idx }).screen || []).forEach(function (r) { old[r.date] = r; });
  var now = Date.now();
  var rows = [];
  dates.forEach(function (date) {
    var d = days[date];
    var prev = old[date];
    var rec = { date: date, totalMin: d.totalMin, webMin: d.webMin, apps: d.apps, source: 'iphone' };
    if (prev && !prev.deleted && ['totalMin', 'webMin', 'apps'].every(function (f) { return JSON.stringify(prev[f]) === JSON.stringify(rec[f]); })) return;
    rec.updatedAt = Math.max(now, prev ? Number(prev.updatedAt) + 1 : 0);
    rec.deleted = 0;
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
