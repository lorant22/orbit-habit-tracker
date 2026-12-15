// Orbit Health – the one call to the Orbit backend.
//
// The backend URL and the health key come from this script's Script Properties only (never from the
// repository). The URL must be an Apps Script web app; the request carries no Google token (the backend is
// reached like the app reaches it, with the key in the body). Apps Script answers a web app POST with a
// redirect to script.googleusercontent.com; that one redirect is followed by hand after checking its
// host, and no other.

var BACKEND_URL_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+|macros)\/s\/[A-Za-z0-9_-]{20,}\/exec$/;
var BACKEND_REDIRECT_RE = /^https:\/\/script\.googleusercontent\.com\/macros\/echo\?[A-Za-z0-9_\-=&%.]+$/;
var HEALTH_KEY_RE = /^[0-9a-f]{64}$/;

/** { url, key } from the Script Properties, or throws not-configured. */
function config_() {
  var p = props_();
  var url = String(p.getProperty('ORBIT_BACKEND_URL') || '').trim();
  var key = String(p.getProperty('ORBIT_HEALTH_KEY') || '').trim();
  if (!BACKEND_URL_RE.test(url) || !HEALTH_KEY_RE.test(key)) throw new Error('not-configured');
  return { url: url, key: key };
}

/** Sends one report (op 'healthPush') and returns the backend's answer; retries once when it is busy or down. */
function sendToBackend_(msg) {
  var cfg = config_();
  var body = { op: 'healthPush', key: cfg.key };
  Object.keys(msg).forEach(function (k) { body[k] = msg[k]; });
  var payload = JSON.stringify(body);
  for (var attempt = 0; ; attempt++) {
    try {
      return postBackend_(cfg.url, payload);
    } catch (e) {
      var code = String((e && e.message) || e);
      if ((code === 'backend-busy' || code === 'backend-unavailable') && attempt < 1) {
        Utilities.sleep(5000);
        continue;
      }
      throw e;
    }
  }
}

function postBackend_(url, payload) {
  var res = fetchBackend_(url, { method: 'post', contentType: 'text/plain', payload: payload });
  var code = res.getResponseCode();
  if (code === 302 || code === 303) {
    var loc = headerOf_(res, 'location');
    if (!BACKEND_REDIRECT_RE.test(loc)) throw new Error('backend-bad-redirect');
    res = fetchBackend_(loc, { method: 'get' });
    code = res.getResponseCode();
  }
  if (code !== 200) throw new Error('backend-unavailable');
  var json = parse_(res.getContentText());
  if (!json || typeof json !== 'object') throw new Error('backend-bad-response');
  if (json.ok !== true) {
    throw new Error({ unauthorized: 'backend-unauthorized', busy: 'backend-busy', 'not-set-up': 'backend-not-set-up', 'bad-request': 'backend-bad-request' }[json.error] || 'backend-error');
  }
  return json;
}

/** The only network call to the backend: never sends a Google token, never follows redirects by itself. */
function fetchBackend_(url, opts) {
  opts.muteHttpExceptions = true;
  opts.followRedirects = false;
  try {
    return UrlFetchApp.fetch(url, opts);
  } catch (e) {
    throw new Error('backend-unavailable');
  }
}

function headerOf_(res, name) {
  var h = res.getHeaders() || {};
  for (var k in h) if (Object.prototype.hasOwnProperty.call(h, k) && k.toLowerCase() === name) return String(h[k]);
  return '';
}
