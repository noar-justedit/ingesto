// Resuming an ingest that was stopped.
//
// ingesto never writes into a card folder that already exists: that is how
// footage gets overwritten. The one exception is a folder ingesto itself was
// filling for THIS card when it was stopped (Cancel, a crash, a power cut).
// To tell that folder from any other, the ingest leaves a marker in it while
// it runs, RESUME_FILE, and takes it away when it ends without being stopped.
//
// The marker holds the fingerprint of the card: the name, size and date of
// every file the ingest takes. A resume is accepted only when
//   - the folder holds the marker, and its fingerprint is the card's now;
//   - every file in the folder is a file of the card, of the same size, or
//     something ingesto itself leaves in a card's folder (see planResume);
//   - nothing else is in it (a symbolic link, a file from somewhere else).
//
// What the resume does with what it finds:
//   - a file of the card, whole (same size): not written again. In SECURE and
//     PRO the card is read and the copy is read back and compared, as for any
//     file, so a resume proves what a full ingest proves. In FAST and SIZE
//     CHECK the copy is accepted on its size, as those modes accept any copy:
//     after a power cut, a file can have its size and not its content;
//   - a file half written, a copy set aside after a failed verification, a
//     sidecar half written: removed, and the file is copied again. Unless one
//     of them is still growing (another computer writing to this drive): the
//     engine watches them before it removes anything (stillBeingWritten);
//   - the note, the checksum lists, the ASC MHL history a stop during the
//     verification left behind: kept, the resume writes its own.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { OS_LITTER_DIRS, RESUME_FILE, cardFolderFileKind } = require('./copy-io');
const { isIngestoSidecar, writeFileAtomic } = require('./manifests');
const { safeUnlink } = require('./source-lock');
const { makeCounterMatcher, structuralLevelPatterns, templateDepth, templateSegments } = require('../shared/folder-names');

const nfc = s => String(s).normalize('NFC');

// The card, as the ingest takes it: one line per file, sorted.
// `files`: [{ destRel, size, mtimeMs }].
function cardFingerprint(files) {
  const lines = files.map(f => `${f.destRel}\t${Number(f.size) || 0}\t${Math.floor((Number(f.mtimeMs) || 0) / 1000)}`).sort();
  return crypto.createHash('sha256').update(lines.join('\n'), 'utf8').digest('hex');
}

function markerPath(cardDir) { return path.join(cardDir, RESUME_FILE); }

function writeMarker(cardDir, cardName, files) {
  try {
    writeFileAtomic(markerPath(cardDir), JSON.stringify({
      v: 1, card: String(cardName || ''), files: files.length, fingerprint: cardFingerprint(files),
      started: new Date().toISOString() }));
    return true;
  } catch (_) { return false; }
}

function readMarker(cardDir) {
  try {
    const p = markerPath(cardDir);
    const st = fs.lstatSync(p);
    if (!st.isFile() || st.size > 64 * 1024) return null;
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    return (j && j.v === 1 && typeof j.fingerprint === 'string') ? j : null;
  } catch (_) { return null; }
}

function removeMarker(cardDir) {
  try { if (fs.existsSync(markerPath(cardDir))) safeUnlink(markerPath(cardDir)); } catch (_) {}
}

// A file of the folder, looked up among the card's: by its exact name, or,
// for a drive that stores accents its own way, by its name once normalised,
// but only when no two files of the card then share that name.
function cardFileIndex(files) {
  const exact = new Map(files.map(f => [f.destRel, Number(f.size) || 0]));
  const byNfc = new Map(), twice = new Set();
  for (const f of files) { const k = nfc(f.destRel); if (byNfc.has(k)) twice.add(k); else byNfc.set(k, f.destRel); }
  return (rel) => {
    if (exact.has(rel)) return { destRel: rel, size: exact.get(rel) };
    const k = nfc(rel);
    return (byNfc.has(k) && !twice.has(k)) ? { destRel: byNfc.get(k), size: exact.get(byNfc.get(k)) } : null;
  };
}

// May this folder be resumed with this card?
//   { exists:false }                     the folder is not there: an ordinary copy
//   { exists:true, ok:true, have, clear } yes. `have`: the files already whole
//                                        (destRel, as the card names them);
//                                        `clear`: what the resume removes first
//   { exists:true, ok:false, why, file } no, and why: 'not-a-folder', 'no-marker',
//                                        'other-card', 'foreign', 'size', 'unreadable'
// Whether what `clear` names is still being written is not asked here: it
// takes time to see (engine.js, resumeVerdict).
function planResume(cardDir, files) {
  let lst = null;
  try { lst = fs.lstatSync(cardDir); } catch (_) { return { exists: false }; }
  if (lst.isSymbolicLink() || !lst.isDirectory()) return { exists: true, ok: false, why: 'not-a-folder' };
  const marker = readMarker(cardDir);
  if (!marker) return { exists: true, ok: false, why: 'no-marker' };
  if (marker.fingerprint !== cardFingerprint(files)) return { exists: true, ok: false, why: 'other-card' };
  const cardFile = cardFileIndex(files);
  const base = path.basename(cardDir);
  const have = new Set(), clear = [];
  let bad = null;
  (function walk(dir, rel) {
    if (bad) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
    catch (_) { bad = { why: 'unreadable', file: rel || '.' }; return; }
    for (const e of entries) {
      if (bad) return;
      const r = rel ? rel + '/' + e.name : e.name, abs = path.join(dir, e.name);
      if (e.isDirectory()) {
        // The ASC MHL history of the folder: ours, never walked into.
        if (OS_LITTER_DIRS.has(e.name) || (!rel && e.name === 'ascmhl')) continue;
        walk(abs, r); continue;
      }
      if (!e.isFile()) { bad = { why: 'foreign', file: r }; return; }
      // The card's own files first: a card may hold a file named like residue.
      const f = cardFile(r);
      if (f) {
        let st = null; try { st = fs.statSync(abs); } catch (_) {}
        if (!st || st.size !== f.size) { bad = { why: 'size', file: r }; return; }
        have.add(f.destRel); continue;
      }
      const kind = cardFolderFileKind(e.name, !rel);
      if (kind === 'litter' || kind === 'marker') continue;
      if (kind === 'part' || kind === 'failed' || kind === 'temp') { clear.push(abs); continue; }
      if (isIngestoSidecar(r, base, abs)) continue;
      bad = { why: 'foreign', file: r }; return;
    }
  })(cardDir, '');
  if (bad) return { exists: true, ok: false, why: bad.why, file: bad.file };
  return { exists: true, ok: true, have, clear };
}

// The ingests that were stopped on a destination: every card folder, at the
// depth the template gives cards, that carries the marker.
//   [{ relFolder, card, started, counter }]   counter: the number the template
//                                             reads in the folder's name, or null
// Found by the marker, never by the name of the card: whether one of them can
// be resumed with a given card is planResume's answer.
// The walk goes only where the template can have put a card: a level made of
// the clock and fixed text ("2026-12", "Ingesto") is entered by its name, a
// level the operator fills in ({operator}) can be any folder.
function findStopped(destPath, template) {
  const segs = templateSegments(template), depth = templateDepth(template);
  const levels = segs.slice(0, depth - 1).map(seg => structuralLevelPatterns(seg + '/x')[0] || null);
  const matcher = makeCounterMatcher(template);
  const out = [];
  (function walk(dir, level, rel) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'ascmhl') continue;
      const r = rel ? rel + '/' + e.name : e.name, abs = path.join(dir, e.name);
      if (level < depth - 1) {
        if (!levels[level] || levels[level].test(nfc(e.name))) walk(abs, level + 1, r);
        continue;
      }
      const m = readMarker(abs);
      if (m) out.push({ relFolder: r, card: String(m.card || ''), started: String(m.started || ''), counter: matcher.extract(nfc(e.name)) });
    }
  })(destPath, 0, '');
  return out;
}

module.exports = { RESUME_FILE, cardFingerprint, cardFileIndex, writeMarker, readMarker, removeMarker, planResume, findStopped };
