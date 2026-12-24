// Orbit Notion – the calls to the Notion API.
//
// Every request goes to https://api.notion.com/v1/ and nowhere else, with the token from the Script
// Property ORBIT_NOTION_TOKEN. The token belongs to a Notion connection that can see only the databases
// the owner shared with it (tasks and projects). This script reads, creates and updates tasks; it has no
// code that deletes, archives or trashes anything, or that touches the text inside a page.
//
// Errors become short codes (notion-auth, notion-busy, …). Notion's own message goes to this script's
// execution log only, never to the backend or the app.

var NOTION_API = 'https://api.notion.com/v1/';
var NOTION_VERSION = '2026-12-01';
var NOTION_TOKEN_RE = /^[A-Za-z0-9_-]{20,200}$/;
/** the limit is about 3 requests a second */
var NOTION_GAP_MS = 350;
var NOTION_MAX_WAIT_S = 30;
var NOTION_MAX_PAGES = 20;

var lastCall_ = 0;

function notionToken_() {
  var t = String(props_().getProperty('ORBIT_NOTION_TOKEN') || '').trim();
  if (!NOTION_TOKEN_RE.test(t)) throw new Error('not-configured');
  return t;
}

/** One API call → parsed answer. `path` is relative; ids in it are checked by the callers (pathId_). */
function notion_(method, path, body) {
  for (var attempt = 0; ; attempt++) {
    var gap = lastCall_ + NOTION_GAP_MS - Date.now();
    if (gap > 0) Utilities.sleep(gap);
    lastCall_ = Date.now();
    var res;
    try {
      res = UrlFetchApp.fetch(NOTION_API + path, {
        method: method,
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + notionToken_(), 'Notion-Version': NOTION_VERSION },
        payload: body === undefined ? undefined : JSON.stringify(body),
        muteHttpExceptions: true,
        followRedirects: false,
      });
    } catch (e) {
      if (String((e && e.message) || e) === 'not-configured') throw e;
      throw new Error('notion-unavailable');
    }
    var code = res.getResponseCode();
    var json = parse_(res.getContentText());
    if (code === 200 && json && typeof json === 'object') return json;
    if ((code === 429 || code === 529) && attempt < 1) {
      var wait = Number(headerOf_(res, 'retry-after')) || 5;
      if (wait <= NOTION_MAX_WAIT_S) {
        Utilities.sleep(wait * 1000);
        continue;
      }
    }
    console.error('Notion ' + method + ' ' + path.replace(/[0-9a-f-]{32,36}/g, '…') + ': HTTP ' + code + ' ' + String((json && json.code) || '') + ' ' + String((json && json.message) || '').slice(0, 300));
    throw new Error({ 400: 'notion-bad-request', 401: 'notion-auth', 403: 'notion-denied', 404: 'notion-not-found', 409: 'notion-busy', 429: 'notion-busy', 529: 'notion-busy' }[code] || 'notion-unavailable');
  }
}

/** '0123abcd-…' or 32 hex → 32 hex, '' for anything else */
function hexId_(id) {
  var s = String(id || '').replace(/-/g, '').toLowerCase();
  return /^[0-9a-f]{32}$/.test(s) ? s : '';
}

/** A checked id in the dashed form the API documents. */
function pathId_(id) {
  var s = hexId_(id);
  if (!s) throw new Error('notion-bad-id');
  return [s.slice(0, 8), s.slice(8, 12), s.slice(12, 16), s.slice(16, 20), s.slice(20)].join('-');
}

/** Every result of a query of one data source; `props` are the names of the properties to read. */
function queryAll_(dataSource, props, body) {
  var path = 'data_sources/' + pathId_(dataSource) + '/query?' + props.map(function (n) { return 'filter_properties=' + encodeURIComponent(n); }).join('&');
  var out = [];
  var cursor = null;
  for (var i = 0; i < NOTION_MAX_PAGES; i++) {
    var b = { page_size: 100, result_type: 'page' };
    Object.keys(body).forEach(function (k) { b[k] = body[k]; });
    if (cursor) b.start_cursor = cursor;
    var res = notion_('post', path, b);
    out = out.concat(Array.isArray(res.results) ? res.results : []);
    if (!res.has_more || !res.next_cursor) return out;
    cursor = res.next_cursor;
  }
  throw new Error('notion-too-many');
}

/** A page, or null when it is in the trash or no longer shared with the connection. */
function getPage_(id) {
  var p;
  try {
    p = notion_('get', 'pages/' + pathId_(id));
  } catch (e) {
    if (codeOf_(e) === 'notion-not-found') return null;
    throw e;
  }
  return p.in_trash === true || p.is_archived === true ? null : p;
}

function createPage_(dataSource, properties) {
  return notion_('post', 'pages', { parent: { data_source_id: pathId_(dataSource) }, properties: properties });
}

function updatePage_(id, properties) {
  return notion_('patch', 'pages/' + pathId_(id), { properties: properties });
}
