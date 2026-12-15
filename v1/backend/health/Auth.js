// Orbit Health – its own Google sign-in, for Google Health only.
//
// The Google Health API refuses any access token that also carries a scope from outside Google Health
// (403 DISALLOWED_OAUTH_SCOPES), and the token Apps Script hands out (ScriptApp.getOAuthToken) always
// carries the script's own scopes (external requests, triggers). So Orbit Health signs in separately,
// with an OAuth client of the owner's "Personal" Google Cloud project, asking for exactly HEALTH_SCOPES:
//
// - authorizeHealth() (run from the editor) prints a Google sign-in link. It uses PKCE (S256) and an
//   Apps Script state token (valid 10 minutes, bound to this script and this user), so a sign-in that was
//   not started here cannot be completed here. include_granted_scopes is never sent.
// - authCallback() swaps the one-time code for tokens and refuses them unless the granted scopes are
//   exactly HEALTH_SCOPES (all three, nothing else).
// - The refresh token and the current access token live in this script's User Properties (only the owner's
//   account can read them); the client ID and secret in its Script Properties. None of them is ever logged,
//   sent to the Orbit backend or stored in the repository. disableHealth() revokes and deletes them.

var AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
var TOKEN_URL = 'https://oauth2.googleapis.com/token';
var REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
var HEALTH_SCOPES = [
  'https://www.googleapis.com/auth/googlehealth.sleep.readonly',
  'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly',
  'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly',
];
var CLIENT_ID_RE = /^[0-9]{6,30}-[a-z0-9]{10,64}\.apps\.googleusercontent\.com$/;
var CLIENT_SECRET_RE = /^[A-Za-z0-9_-]{10,100}$/;
var SIGN_IN_MINUTES = 10;

// ---------------------------------------------------------------- run from the editor

/** Prints the link where the owner signs in and allows Orbit Health to read Google Health. */
function authorizeHealth() {
  var c;
  try {
    c = oauthClient_();
  } catch (e) {
    console.log(help_(codeOf_(e)));
    throw e;
  }
  var verifier = (Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  userProps_().setProperty('ORBIT_PKCE', JSON.stringify({ v: verifier, at: Date.now() }));
  var state = ScriptApp.newStateToken().withMethod('authCallback').withTimeout(SIGN_IN_MINUTES * 60).createToken();
  var q = {
    client_id: c.id,
    redirect_uri: redirectUri_(),
    response_type: 'code',
    scope: HEALTH_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state: state,
    code_challenge: pkceChallenge_(verifier),
    code_challenge_method: 'S256',
  };
  var url = AUTH_URL + '?' + Object.keys(q).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&');
  console.log(
    'Open this link in the browser where you are signed in to Google (valid for ' + SIGN_IN_MINUTES + ' minutes):\n\n' + url + '\n\n' +
      'Google asks for read access to your Google Health sleep, health measurements and activity: allow all three, nothing else.\n' +
      'Then run setupHealth().',
  );
  return url;
}

/** Google redirects here after the sign-in (Apps Script has already checked the state token). */
function authCallback(request) {
  var p = (request && request.parameter) || {};
  var u = userProps_();
  var pkce = parse_(u.getProperty('ORBIT_PKCE'));
  u.deleteProperty('ORBIT_PKCE');
  var fail = function (why) {
    console.error('Google Health sign-in failed: ' + why);
    return page_('Orbit Health was not connected', 'Reason: ' + why + '. Run authorizeHealth() again from the Apps Script editor.');
  };
  if (typeof p.error === 'string') return fail(/^[a-z_]{1,40}$/.test(p.error) ? p.error : 'error');
  if (typeof p.code !== 'string' || !p.code || p.code.length > 2048) return fail('no code');
  if (!pkce || typeof pkce.v !== 'string' || !(Date.now() - pkce.at < SIGN_IN_MINUTES * 60000)) return fail('the sign-in link expired');
  var c = oauthClient_();
  var tok;
  try {
    tok = tokenRequest_({ grant_type: 'authorization_code', code: p.code, code_verifier: pkce.v, redirect_uri: redirectUri_(), client_id: c.id, client_secret: c.secret });
  } catch (e) {
    return fail(codeOf_(e));
  }
  if (typeof tok.refresh_token !== 'string' || !tok.refresh_token) return fail('Google sent no refresh token');
  var granted = scopesOf_(tok.scope);
  var extra = granted.filter(function (s) { return HEALTH_SCOPES.indexOf(s) < 0; });
  var missing = HEALTH_SCOPES.filter(function (s) { return granted.indexOf(s) < 0; });
  if (extra.length) return fail('Google granted more than Google Health access, so the tokens were thrown away');
  if (missing.length) return fail('not all three Google Health permissions were allowed (allow sleep, health measurements and activity)');
  u.setProperty('ORBIT_HEALTH_REFRESH', tok.refresh_token);
  saveAccess_(tok);
  console.log('Google Health sign-in done. Now run setupHealth().');
  return page_('Orbit Health is connected to Google Health', 'You can close this tab and run setupHealth() in the Apps Script editor.');
}

// ---------------------------------------------------------------- tokens

/** A Google Health access token (cached until a minute before it expires); `fresh` forces a refresh. */
function healthToken_(fresh) {
  var u = userProps_();
  var cached = parse_(u.getProperty('ORBIT_HEALTH_ACCESS'));
  if (!fresh && cached && typeof cached.t === 'string' && cached.exp - 60000 > Date.now()) return cached.t;
  var refresh = u.getProperty('ORBIT_HEALTH_REFRESH');
  if (!refresh) throw new Error('health-not-authorized');
  var c = oauthClient_();
  var tok = tokenRequest_({ grant_type: 'refresh_token', refresh_token: refresh, client_id: c.id, client_secret: c.secret });
  return saveAccess_(tok);
}

/** Checks a token answer, stores the access token and returns it. */
function saveAccess_(tok) {
  if (typeof tok.access_token !== 'string' || !tok.access_token || String(tok.token_type).toLowerCase() !== 'bearer') throw new Error('health-auth');
  if (tok.scope !== undefined) {
    var extra = scopesOf_(tok.scope).filter(function (s) { return HEALTH_SCOPES.indexOf(s) < 0; });
    if (extra.length) throw new Error('health-token-scope');
  }
  var life = Math.min(3600, Math.max(60, Number(tok.expires_in) || 0));
  userProps_().setProperty('ORBIT_HEALTH_ACCESS', JSON.stringify({ t: tok.access_token, exp: Date.now() + life * 1000 }));
  return tok.access_token;
}

/** Revokes the Google Health sign-in at Google and forgets the tokens. */
function forgetHealthLogin_() {
  var u = userProps_();
  var refresh = u.getProperty('ORBIT_HEALTH_REFRESH');
  u.deleteProperty('ORBIT_HEALTH_REFRESH');
  u.deleteProperty('ORBIT_HEALTH_ACCESS');
  u.deleteProperty('ORBIT_PKCE');
  if (!refresh) return;
  try {
    fetchGoogleAuth_(REVOKE_URL, { token: refresh });
  } catch (e) {
    console.log('Google did not confirm the revocation; remove "Orbit Health" under Google Account → Security → Third-party connections.');
  }
}

/** POST to the token endpoint; invalid_grant (revoked or expired sign-in) → health-auth. */
function tokenRequest_(form) {
  var res = fetchGoogleAuth_(TOKEN_URL, form);
  var code = res.getResponseCode();
  var json = parse_(res.getContentText()) || {};
  if (code === 200 && json && typeof json === 'object') return json;
  var err = typeof json.error === 'string' && /^[a-z_]{1,40}$/.test(json.error) ? json.error : '';
  console.error('Google sign-in endpoint: HTTP ' + code + (err ? ' ' + err : ''));
  if (err === 'invalid_grant' || err === 'invalid_client' || err === 'unauthorized_client') throw new Error('health-auth');
  throw new Error(code >= 500 ? 'health-unavailable' : 'health-auth');
}

/** The only call to Google's sign-in endpoints: form POST, no redirects, nothing logged. */
function fetchGoogleAuth_(url, form) {
  if (url !== TOKEN_URL && url !== REVOKE_URL) throw new Error('health-bad-path');
  try {
    return UrlFetchApp.fetch(url, { method: 'post', payload: form, muteHttpExceptions: true, followRedirects: false });
  } catch (e) {
    throw new Error('health-unavailable');
  }
}

// ---------------------------------------------------------------- helpers

/** { id, secret } of the OAuth client from the Script Properties, or throws not-configured. */
function oauthClient_() {
  var p = props_();
  var id = String(p.getProperty('ORBIT_GOOGLE_CLIENT_ID') || '').trim();
  var secret = String(p.getProperty('ORBIT_GOOGLE_CLIENT_SECRET') || '').trim();
  if (!CLIENT_ID_RE.test(id) || !CLIENT_SECRET_RE.test(secret)) throw new Error('not-configured');
  return { id: id, secret: secret };
}

/** The address Google sends the sign-in back to (must be listed in the OAuth client). */
function redirectUri_() {
  return 'https://script.google.com/macros/d/' + ScriptApp.getScriptId() + '/usercallback';
}

function pkceChallenge_(verifier) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, verifier, Utilities.Charset.US_ASCII);
  return Utilities.base64EncodeWebSafe(digest).replace(/=+$/, '');
}

function scopesOf_(s) {
  return String(s || '').split(' ').filter(function (x) { return x; });
}

function userProps_() {
  return PropertiesService.getUserProperties();
}

/** A fixed, plain page for the browser tab after the sign-in. */
function page_(title, text) {
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (ch) { return '&#' + ch.charCodeAt(0) + ';'; }); };
  return HtmlService.createHtmlOutput('<h2 style="font-family:sans-serif">' + esc(title) + '</h2><p style="font-family:sans-serif">' + esc(text) + '</p>');
}
