// Orbit backend – one-time setup, key management and weekly backups.
// Run these from the Apps Script editor (Run ▸ choose the function). Results show in the execution log.

var BACKUPS_TO_KEEP = 8;
var FOLDER_MIME = 'application/vnd.google-apps.folder';
var SHEET_MIME = 'application/vnd.google-apps.spreadsheet';

/**
 * Run once after the first deployment. Creates Drive folder "Orbit" with the "Orbit DB" spreadsheet,
 * generates the secret key and schedules the weekly backup. Safe to run again: nothing is recreated.
 */
function setup() {
  var props = props_();
  var folderId = orbitFolder_();
  var created = false;
  if (!aliveFile_(props.getProperty('ORBIT_SHEET_ID'))) {
    var file = Drive.Files.create({ name: 'Orbit DB', mimeType: SHEET_MIME, parents: [folderId] });
    props.setProperty('ORBIT_SHEET_ID', file.id);
    created = true;
  }
  var db = openDb_();
  var defaultTabs = Object.keys(db.tabs); // "Sheet1", or "Munkalap1" with a Hungarian Google account
  ensureTabs_(db);
  if (created) {
    var ours = TABLE_ORDER.map(function (n) { return TABLES[n].sheet; });
    var drop = defaultTabs.filter(function (title) { return ours.indexOf(title) < 0; });
    if (drop.length) Sheets.Spreadsheets.batchUpdate({ requests: drop.map(function (title) { return { deleteSheet: { sheetId: db.tabs[title].sheetId } }; }) }, db.id);
  }

  if (!props.getProperty('ORBIT_KEY')) props.setProperty('ORBIT_KEY', newKey_());
  if (!props.getProperty('ORBIT_REV')) props.setProperty('ORBIT_REV', '0');
  if (created) props.setProperty('ORBIT_SCHEMA', String(SCHEMA_VERSION));
  ensureBackupTrigger_();

  console.log(
    'Orbit is ready.\n' +
      'Database: ' + db.url + '\n\n' +
      'Your key (paste it into Orbit → More → Data and sync on your first device):\n' + props.getProperty('ORBIT_KEY') + '\n\n' +
      'Keep the key private. Run showKey() to see it again, rotateKey() to replace it.',
  );
}

/** Prints the key and the database link again. */
function showKey() {
  console.log('Key: ' + props_().getProperty('ORBIT_KEY') + '\nDatabase: ' + openDb_().url);
}

/** Replaces the key. Every device then has to be connected again with the new key. */
function rotateKey() {
  props_().setProperty('ORBIT_KEY', newKey_());
  console.log('New key: ' + props_().getProperty('ORBIT_KEY') + '\nReconnect every device in Orbit → More → Data and sync.\n' +
    'If the old key may have leaked, make a new screen time key there too (iPhone screen time → New key).');
}

/** Saves every record as JSON into Drive "Orbit/Backups" and keeps the newest BACKUPS_TO_KEEP files. */
function weeklyBackup() {
  var db = openDb_();
  var out = { app: 'orbit', version: BACKEND_VERSION, exportedAt: new Date().toISOString(), tables: allRecords_(db, openTables_(db).tables) };
  var folderId = backupFolder_();
  var name = 'orbit-backup-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd') + '.json';
  Drive.Files.create({ name: name, mimeType: 'application/json', parents: [folderId] }, Utilities.newBlob(JSON.stringify(out), 'application/json', name));

  var list = Drive.Files.list({
    q: "'" + folderId + "' in parents and trashed = false",
    orderBy: 'createdTime desc',
    fields: 'files(id,name,createdTime)',
    pageSize: 100,
  });
  (list.files || [])
    .filter(function (f) { return /^orbit-backup-.*\.json$/.test(f.name); })
    .slice(BACKUPS_TO_KEEP)
    .forEach(function (f) { Drive.Files.update({ trashed: true }, f.id); });
  console.log('Backup saved: ' + name);
  return name;
}

function newKey_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

/** True if the file exists and is not in the trash (only files this script created are visible). */
function aliveFile_(id) {
  if (!id) return false;
  try {
    return !Drive.Files.get(id, { fields: 'id,trashed' }).trashed;
  } catch (e) {
    return false;
  }
}

function folder_(propKey, name, parentId) {
  var props = props_();
  var id = props.getProperty(propKey);
  if (aliveFile_(id)) return id;
  var res = { name: name, mimeType: FOLDER_MIME };
  if (parentId) res.parents = [parentId];
  id = Drive.Files.create(res).id;
  props.setProperty(propKey, id);
  return id;
}

function orbitFolder_() {
  return folder_('ORBIT_FOLDER_ID', 'Orbit');
}

function backupFolder_() {
  return folder_('ORBIT_BACKUP_FOLDER_ID', 'Backups', orbitFolder_());
}

function ensureBackupTrigger_() {
  var exists = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'weeklyBackup'; });
  if (!exists) ScriptApp.newTrigger('weeklyBackup').timeBased().everyWeeks(1).onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).create();
}
