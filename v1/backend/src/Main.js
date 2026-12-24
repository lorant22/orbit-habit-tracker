// Orbit backend – web app entry points.
//
// Deployed as a web app that runs as the owner and is reachable without a Google login (a browser app
// cannot send Google cookies cross-origin); every request must carry the secret 256-bit key that setup()
// generated (stored in Script Properties only, never in the repository; compared in constant time).
// The app sends JSON as text/plain so the browser needs no CORS preflight. Unauthenticated callers learn
// nothing: doGet returns no data and every failed key check gets the same 'unauthorized' answer.
// A second key, the health key (showHealthKey(), HealthIn.js), is accepted for one op only: 'healthPush',
// sent by the separate Orbit Health script. A third one, the screen time key (ScreenIn.js), only for
// 'screenPush', sent by the shortcut on the iPhone. A fourth one, the to-do key (TodosIn.js), only for
// 'todosSync', sent by the separate Orbit Notion script. No key works for another key's ops.

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Ops with a key of their own; every other op needs the app key. */
var OP_KEYS = { healthPush: 'ORBIT_HEALTH_KEY', screenPush: 'ORBIT_SCREEN_KEY', todosSync: 'ORBIT_TODOS_KEY' };

/** Constant-time string comparison for the key check. */
function safeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Health check, no data. */
function doGet() {
  return json_({
    ok: true,
    app: 'orbit-backend',
    version: BACKEND_VERSION,
    ready: !!props_().getProperty('ORBIT_SHEET_ID'),
  });
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'bad-request' });
  }
  var own = !!body && typeof body.op === 'string' && Object.prototype.hasOwnProperty.call(OP_KEYS, body.op);
  var key = props_().getProperty(own ? OP_KEYS[body.op] : 'ORBIT_KEY');
  if (!key || !body || typeof body.key !== 'string' || !safeEqual_(body.key, key)) return json_({ ok: false, error: 'unauthorized' });

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return json_({ ok: false, error: 'busy' });
  try {
    if (body.op === 'healthPush') return json_(handleHealthPush_(body));
    if (body.op === 'screenPush') return json_(handleScreenPush_(body));
    if (body.op === 'todosSync') return json_(handleTodosSync_(body));
    if (body.op === 'screenKey') return json_(handleScreenKey_(body));
    var db = openDb_();
    if (body.op === 'ping') return json_(handlePing_(db));
    if (body.op === 'sync') return json_(handleSync_(db, body));
    return json_({ ok: false, error: 'unknown-op' });
  } catch (err) {
    console.error(err);
    var msg = String((err && err.message) || err);
    // only the known, harmless codes go back verbatim; details stay in the owner's execution log
    return json_({ ok: false, error: msg === 'not-set-up' || msg === 'bad-request' ? msg : 'server-error' });
  } finally {
    lock.releaseLock();
  }
}
