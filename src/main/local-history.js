// The ingest history kept on this computer.
//
// The history the window shows first is read back from the reports written on
// the destination drives. On a shoot whose drives are erased as it goes, that
// history goes with them. This one stays: every ingest is also recorded here,
// in the application's own data folder, whatever becomes of the drives.
//
// One file, ingesto-history.json:
//   { v: 1, entries: [ { ts, rec, dests } ] }
//   ts     when the ingest ended (ms)
//   rec    the record of the card, exactly as the report holds it
//   dests  [{ name, path }]: where the card was written
// Entries are kept oldest first. Nothing is ever removed from it except by
// the person (Delete history), by the purge they switched on, and the entry
// of a stopped ingest when that ingest is resumed: the resume replaces it.
'use strict';
const fs   = require('fs');
const path = require('path');
const { writeFileAtomic } = require('./manifests');
const { safeRename } = require('./source-lock');
const { isStoppedRecordOf } = require('../shared/records');

const FILE_NAME = 'ingesto-history.json';
// A history file is read whole. Past this size it is not one this version
// wrote in normal use, and reading it would freeze the window.
const MAX_BYTES = 256 * 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;
const PURGE_DAYS_MIN = 1, PURGE_DAYS_MAX = 3650, PURGE_DAYS_DEFAULT = 30;

function historyPath(userData) { return path.join(userData, FILE_NAME); }

function cleanEntry(e) {
  if (!e || typeof e !== 'object' || !e.rec || typeof e.rec !== 'object') return null;
  const ts = Number(e.ts);
  if (!Number.isFinite(ts) || ts <= 0) return null;
  const dests = (Array.isArray(e.dests) ? e.dests : [])
    .filter(d => d && typeof d.path === 'string')
    .map(d => ({ name: typeof d.name === 'string' ? d.name : '', path: d.path }));
  return { ts, rec: e.rec, dests };
}

// The entries on disk. A file that exists but cannot be read is set aside
// under another name and never overwritten: it may be the only trace of a
// shoot, and it can still be opened by hand.
function readEntries(userData) {
  const p = historyPath(userData);
  let raw;
  try {
    const st = fs.statSync(p);
    if (!st.isFile()) return [];
    if (st.size > MAX_BYTES) throw new Error('too large');
    raw = fs.readFileSync(p, 'utf8');
  } catch (e) {
    if (e && e.code === 'ENOENT') return [];
    setAside(p); return [];
  }
  try {
    const j = JSON.parse(raw);
    if (!j || !Array.isArray(j.entries)) throw new Error('not a history file');
    return j.entries.map(cleanEntry).filter(Boolean);
  } catch (_) { setAside(p); return []; }
}
function setAside(p) {
  try {
    let bak = p.replace(/\.json$/, '.unreadable.json');
    for (let i = 2; fs.existsSync(bak) && i < 100; i++) bak = p.replace(/\.json$/, `.unreadable-${i}.json`);
    safeRename(p, bak);
  } catch (_) {}
}
function writeEntries(userData, entries) {
  try { writeFileAtomic(historyPath(userData), JSON.stringify({ v: 1, entries })); return true; }
  catch (_) { return false; }
}

function append(userData, incoming) {
  const add = (Array.isArray(incoming) ? incoming : []).map(cleanEntry).filter(Boolean);
  if (!add.length) return true;
  // A resumed ingest takes the place of the stop it resumes (shared/records.js),
  // on a drive they share: the same card name and folder stopped on other
  // drives, another day, is another ingest, and its line stays.
  const shares = (a, b) => a.dests.some(d => b.dests.some(x => x.path === d.path));
  const kept = readEntries(userData).filter(old => !add.some(e => isStoppedRecordOf(old.rec, e.rec) && shares(old, e)));
  return writeEntries(userData, kept.concat(add));
}
function clear(userData) { return writeEntries(userData, []); }

function purgeDays(days) {
  const n = Math.floor(Number(days));
  return (Number.isFinite(n) && n >= PURGE_DAYS_MIN && n <= PURGE_DAYS_MAX) ? n : PURGE_DAYS_DEFAULT;
}
// Removes the entries older than `days`. Returns how many went.
function purge(userData, days, now) {
  const limit = (Number.isFinite(now) ? now : Date.now()) - purgeDays(days) * DAY_MS;
  const all = readEntries(userData);
  const kept = all.filter(e => e.ts >= limit);
  if (kept.length === all.length) return 0;
  return writeEntries(userData, kept) ? all.length - kept.length : 0;
}

module.exports = { FILE_NAME, PURGE_DAYS_DEFAULT, historyPath, readEntries, append, clear, purge, purgeDays };
