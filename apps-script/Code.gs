/**
 * New Year's Eve photo booth: saves booth photos to one existing Drive folder.
 *
 * Script Properties (Project Settings > Script Properties):
 *   FOLDER_ID  the ID of your existing folder
 *   PASSCODE   the same passcode you type on the phone, at least 8 characters
 *
 * Deploy as a Web app: Execute as "Me", Who has access "Anyone".
 * This script never creates a folder and never changes sharing.
 * Do not type the folder ID or passcode into this file.
 */
var MAX_BYTES = 10 * 1024 * 1024;      // photos must be smaller than this
var MAX_WRONG = 5;                     // wrong passcodes allowed...
var WINDOW_MS = 15 * 60 * 1000;        // ...within this time
var LOCK_MS = 10 * 60 * 1000;          // then everything is refused for this long

function doGet() { return reply_({ ok: true, service: 'photo booth' }); }

function doPost(e) {
  try {
    var body;
    try { body = JSON.parse(e.postData.contents); } catch (err) { return reply_({ ok: false, error: 'bad_request' }); }
    if (!body || typeof body !== 'object') return reply_({ ok: false, error: 'bad_request' });

    var props = PropertiesService.getScriptProperties();
    var passcode = props.getProperty('PASSCODE'), folderId = props.getProperty('FOLDER_ID');
    if (!passcode || passcode.length < 8 || !folderId) return reply_({ ok: false, error: 'not_configured' });

    var denied = checkPasscode_(props, passcode, body.passcode);
    if (denied) return reply_(denied);

    var folder;
    try { folder = DriveApp.getFolderById(folderId); } catch (err) { return reply_({ ok: false, error: 'folder_missing' }); }

    if (body.action === 'folder') return reply_({ ok: true, url: folder.getUrl() });
    if (body.action === 'upload') return reply_(upload_(props, folder, body));
    if (body.action === 'test') return reply_(test_(folder, body));
    return reply_({ ok: false, error: 'bad_request' });
  } catch (err) {
    console.error(err);
    return reply_({ ok: false, error: 'server_error' });
  }
}

function upload_(props, folder, body) {
  if (!/^\d{8}-\d{6}-[0-9a-f]{32}$/.test(String(body.id)) || (body.kind !== 'original' && body.kind !== 'finished')) return { ok: false, error: 'bad_request' };
  var jpeg = readJpeg_(body.data);
  if (jpeg.error) return { ok: false, error: jpeg.error };

  // One at a time, so a retry that overlaps the first try cannot make a second file.
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return { ok: false, error: 'busy' };
  try {
    var name = 'booth-' + body.id + '-' + body.kind + '.jpg', key = 'done-' + body.id + '-' + body.kind;
    var known = props.getProperty(key) || folder.getFilesByName(name).hasNext();
    if (!known) folder.createFile(Utilities.newBlob(jpeg.bytes, 'image/jpeg', name));
    if (!props.getProperty(key)) try { props.setProperty(key, '1'); } catch (err) { console.warn('could not note ' + key); }
    return { ok: true, id: body.id, kind: body.kind, duplicate: !!known };
  } finally { lock.releaseLock(); }
}

function test_(folder, body) {
  var jpeg = readJpeg_(body.data);
  if (jpeg.error) return { ok: false, error: jpeg.error };
  folder.createFile(Utilities.newBlob(jpeg.bytes, 'image/jpeg', 'booth-test.jpg')).setTrashed(true);
  return { ok: true, test: true };
}

function readJpeg_(data) {
  if (typeof data !== 'string' || !data) return { error: 'not_jpeg' };
  if (data.length > Math.ceil(MAX_BYTES / 3) * 4) return { error: 'too_large' };
  var b;
  try { b = Utilities.base64Decode(data); } catch (err) { return { error: 'not_jpeg' }; }
  if (b.length >= MAX_BYTES) return { error: 'too_large' };
  var at = function (i) { return b[i] & 255; }, n = b.length;  // Apps Script bytes are signed
  if (n < 100 || at(0) !== 0xff || at(1) !== 0xd8 || at(2) !== 0xff || at(n - 2) !== 0xff || at(n - 1) !== 0xd9) return { error: 'not_jpeg' };
  return { bytes: b };
}

/** Returns null when the passcode is right, otherwise the refusal to send. */
function checkPasscode_(props, right, given) {
  var lock = LockService.getScriptLock();
  var now = Date.now(), until = Number(props.getProperty('LOCKED_UNTIL')) || 0;
  if (until > now) return { ok: false, error: 'locked', retryAfter: Math.ceil((until - now) / 1000) };
  if (typeof given === 'string' && same_(given, right)) return null;
  if (!lock.tryLock(25000)) return { ok: false, error: 'busy' };
  try {
    var w = JSON.parse(props.getProperty('WRONG') || '{"n":0,"since":0}');
    if (now - w.since > WINDOW_MS) w = { n: 0, since: now };
    w.n++;
    if (w.n >= MAX_WRONG) {
      props.setProperty('LOCKED_UNTIL', String(now + LOCK_MS)); props.deleteProperty('WRONG');
      return { ok: false, error: 'locked', retryAfter: LOCK_MS / 1000 };
    }
    props.setProperty('WRONG', JSON.stringify(w));
    return { ok: false, error: 'wrong_passcode' };
  } finally { lock.releaseLock(); }
}
// Compares fixed-length hashes, so timing gives nothing away.
function same_(a, b) {
  var h = function (s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8); };
  var x = h(a), y = h(b), d = 0;
  for (var i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

function reply_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/** Run this once from the editor. It asks for Drive permission and checks your settings. */
function checkSetup() {
  var p = PropertiesService.getScriptProperties(), pass = p.getProperty('PASSCODE') || '';
  if (!p.getProperty('FOLDER_ID')) throw new Error('Add FOLDER_ID in Script Properties.');
  if (pass.length < 8) throw new Error('Add PASSCODE in Script Properties, at least 8 characters.');
  var folder = DriveApp.getFolderById(p.getProperty('FOLDER_ID'));
  folder.createFile(Utilities.newBlob('ok', 'text/plain', 'booth-check.txt')).setTrashed(true);
  console.log('Ready. Photos will be saved to the folder named "' + folder.getName() + '".');
}

/** Run this from the editor to end a lockout early. */
function unlock() {
  var p = PropertiesService.getScriptProperties();
  p.deleteProperty('LOCKED_UNTIL'); p.deleteProperty('WRONG');
  console.log('Unlocked.');
}
