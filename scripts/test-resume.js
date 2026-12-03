#!/usr/bin/env node
// Resuming an ingest that was stopped (2.16.0), from the outside: the REAL
// main.js and its REAL ipc handlers, on real folders.
//
// The promise the engine keeps everywhere else, "ingesto never writes into a
// card folder that already exists", has exactly one exception here, and this
// suite is what keeps it from growing:
//   - a stopped ingest is resumed in its own folder, and ends as a full one;
//   - what was already written is not written again, but in SECURE and PRO it
//     is read back and compared with the card like any other file;
//   - anything that is not provably "this card, stopped": refused, and the
//     folder is left exactly as it was.
//
//   node scripts/test-resume.js
//
const fs   = require('fs');
const path = require('path');
const H    = require('./lib/harness');

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ok   ' + l); } else { fail++; console.log('  FAIL ' + l); } };

const L = H.loadMain({ version: '2.16.0' });
const { call } = L;
const MARK = require('../src/main/copy-io').RESUME_FILE;

// Six clips of 1 MB and a few small files, in two folders.
const CARD = {};
for (let i = 1; i <= 6; i++) CARD[`DCIM/100/CLIP000${i}.MP4`] = 1024 * 1024 + i;
Object.assign(CARD, { 'DCIM/100/CLIP0001.XML': 900, 'MISC/INDEX.DAT': 5000, 'MISC/Été.txt': 'accent' });
const FILES = Object.keys(CARD).length;

const opts = (x) => ({ mode: 'slow', folderTemplate: '{counter}_{cardname}', writeSentinel: false,
                       writeChecksum: true, cksumList: true, cksumMhl: false, ascMhl: false, ...x });
const dests = (list) => list.map((p, i) => ({ name: 'D' + (i + 1), path: p }));
const start = (card, dst, o = {}, src = {}) => call('start-copy', {
  sources: [{ name: 'A001', path: card, counter: '001', ...src }], destinations: dests(dst), options: opts(o) });
// Starts an ingest and presses Cancel when the card's `file` is opened to be
// copied (the harness has no window to send progress to, so the test watches
// the read of the card itself).
async function startAndStopAt(card, dst, file, o) {
  const open = fs.createReadStream;
  const target = path.join(card, file);
  let done = false;
  fs.createReadStream = function (p) {
    if (!done && p === target) { done = true; call('cancel-copy'); }
    return open.apply(this, arguments);
  };
  try { return await start(card, dst, o); } finally { fs.createReadStream = open; }
}
const media = (dir) => { const t = H.snapshotTree(dir); for (const k of Object.keys(t)) if (!/^(DCIM|MISC)\//.test(k)) delete t[k]; return t; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// The lines of the checksum list of a card's folder, sorted.
const cksum = (dir) => { const n = fs.readdirSync(dir).find(x => x.endsWith('.xxh'));
  return n ? fs.readFileSync(path.join(dir, n), 'utf8').split('\n').filter(l => / \*/.test(l)).sort() : []; };
const RESUME = require('../src/main/resume');
const nocache = require('../src/main/nocache');
const tree = (dir) => JSON.stringify(H.snapshotTree(dir));
const setup = (name) => ({ card: H.card(H.fresh(name + '-card'), CARD), d1: H.fresh(name + '-d1'), d2: H.fresh(name + '-d2') });
const refusal = (R, code) => R.length > 0 && R.every(r => r.refused === true && r.refusalCode === code && r.copiedFiles === 0);

(async () => {
  // What a full, uninterrupted ingest leaves: the reference.
  const ref = setup('ref');
  const RR = await start(ref.card, [ref.d1]);
  const REF = media(RR[0].destPath);
  const REFCK = cksum(RR[0].destPath);
  console.log('\nan ingest that runs to its end');
  ok(RR[0].success === true && Object.keys(REF).length === FILES, 'copies the ' + FILES + ' files');
  ok(!fs.existsSync(path.join(RR[0].destPath, MARK)), 'and leaves no marker in the folder');
  ok(RR[0].resumable === false && RR[0].resumed === false, 'it is neither resumable nor a resume');

  console.log('\nSECURE, two destinations: stopped in the middle, then resumed');
  {
    const s = setup('sec');
    const R1 = await startAndStopAt(s.card, [s.d1, s.d2], 'DCIM/100/CLIP0004.MP4');
    const f1 = R1[0].destPath, f2 = R1[1].destPath;
    ok(R1.every(r => r.canceled === true && r.success === false), 'the stopped ingest says it was stopped');
    ok(R1.every(r => r.resumable === true) && fs.existsSync(path.join(f1, MARK)) && fs.existsSync(path.join(f2, MARK)),
       'it is resumable: both folders carry the marker');
    const before = media(f1);
    const nBefore = Object.keys(before).filter(k => !k.endsWith('/')).length;
    ok(nBefore > 0 && nBefore < FILES, `part of the card is there (${nBefore} of ${FILES} files)`);
    ok(!fs.readdirSync(path.join(f1, 'DCIM/100')).some(n => n.endsWith('.ingesto-part')), 'and no half-written file under any name');
    const kept = 'DCIM/100/CLIP0001.MP4';
    const ino = fs.statSync(path.join(f1, kept)).ino;
    // A new start, without asking to resume, is still refused: the exception
    // is never taken by accident.
    const again = await start(s.card, [s.d1, s.d2]);
    ok(refusal(again, 'PF-E9'), 'started again as a new ingest, it is refused like any folder that exists');
    ok(same(media(f1), before), 'and nothing moved in the folder');

    const R2 = await start(s.card, [s.d1, s.d2], {}, { resume: { relFolder: R1[0].relFolder } });
    ok(R2.length === 2 && R2.every(r => r.success === true && r.canceled === false && r.errors === 0), 'the resume ends as a clean ingest on both destinations');
    ok(R2.every(r => r.resumed === true && r.resumedFiles === nBefore), `it says so, and how many files it did not write again (${R2[0].resumedFiles})`);
    ok(R2.every(r => r.totalFiles === FILES && r.copiedFiles === FILES), 'the whole card is accounted for');
    ok(same(media(f1), REF) && same(media(f2), REF), 'both folders hold exactly what an uninterrupted ingest leaves');
    ok(fs.statSync(path.join(f1, kept)).ino === ino, 'a file that was already whole was not written again');
    ok(!fs.existsSync(path.join(f1, MARK)) && !fs.existsSync(path.join(f2, MARK)), 'the marker is gone: the folder is a finished ingest');
    ok(cksum(f1).length === FILES && same(cksum(f1), REFCK) && same(cksum(f2), REFCK),
       'the checksum list is the one of an uninterrupted ingest, line for line (' + cksum(f1).length + ')');
    ok(R2[0].relFolder === R1[0].relFolder && R2[0].destPath === f1, 'in the folder of the stopped ingest, not a new one');
    const third = await start(s.card, [s.d1, s.d2], {}, { resume: { relFolder: R1[0].relFolder } });
    ok(refusal(third, 'PF-E12') && third[0].refusalData.why === 'no-marker', 'a finished folder cannot be "resumed" a second time');
  }

  console.log('\na copy that went bad while it waited is caught by the resume (SECURE)');
  {
    const s = setup('rot');
    const R1 = await startAndStopAt(s.card, [s.d1], 'DCIM/100/CLIP0005.MP4');
    const bad = path.join(R1[0].destPath, 'DCIM/100/CLIP0002.MP4');
    const buf = fs.readFileSync(bad); buf[1000] ^= 0xff;
    const st = fs.statSync(bad);
    fs.writeFileSync(bad, buf); fs.utimesSync(bad, st.atime, st.mtime);   // same size, same date
    const R2 = await start(s.card, [s.d1], {}, { resume: { relFolder: R1[0].relFolder } });
    ok(R2[0].success === false && R2[0].failedFiles.includes('DCIM/100/CLIP0002.MP4'), 'the file already there is read back and found different from the card');
    ok(!fs.existsSync(bad) && R2[0].quarantinedPaths.length === 1, 'and it is set aside: no bad copy keeps its real name');
  }

  console.log('\nwhat is not provably "this card, stopped" is refused, and nothing is touched');
  {
    const cases = [
      ['a folder that carries no marker', (f) => fs.unlinkSync(path.join(f, MARK)), 'no-marker'],
      ['a folder holding a file that is not on the card', (f) => fs.writeFileSync(path.join(f, 'DCIM/100/OTHER.MP4'), 'x'), 'foreign'],
      ['a folder holding a file of another size than the card\'s', (f) => fs.appendFileSync(path.join(f, 'DCIM/100/CLIP0001.MP4'), 'x'), 'size'],
      ['a card whose files have changed since', (f, card) => fs.writeFileSync(path.join(card, 'DCIM/100/NEW.MP4'), 'shot since'), 'other-card'],
      ['another card of the same name', (f, card) => { fs.rmSync(path.join(card, 'MISC'), { recursive: true }); }, 'other-card'],
    ];
    let i = 0;
    for (const [label, spoil, why] of cases) {
      const s = setup('no' + (i++));
      const R1 = await startAndStopAt(s.card, [s.d1], 'DCIM/100/CLIP0004.MP4');
      spoil(R1[0].destPath, s.card);
      const snap = tree(s.d1);
      const R2 = await start(s.card, [s.d1], {}, { resume: { relFolder: R1[0].relFolder } });
      ok(refusal(R2, 'PF-E12') && R2[0].refusalData.why === why, `${label}: refused (${R2[0].refusalData && R2[0].refusalData.why})`);
      ok(tree(s.d1) === snap, '  and the destination is exactly as it was');
    }
    const s = setup('trav');
    const R = await start(s.card, [s.d1], {}, { resume: { relFolder: '../outside' } });
    ok(refusal(R, 'PF-E3') && !fs.existsSync(path.join(path.dirname(s.d1), 'outside')), 'a folder name that leaves the destination is refused');
  }

  console.log('\nresidue and corner cases');
  {
    // A crash leaves the file in flight under its temporary name.
    const s = setup('part');
    const R1 = await startAndStopAt(s.card, [s.d1], 'DCIM/100/CLIP0003.MP4');
    const part = path.join(R1[0].destPath, 'DCIM/100/CLIP0006.MP4.ingesto-part');
    fs.writeFileSync(part, 'half');
    const old = new Date(Date.now() - 10 * 60 * 1000); fs.utimesSync(part, old, old);
    const R2 = await start(s.card, [s.d1], {}, { resume: { relFolder: R1[0].relFolder } });
    ok(R2[0].success === true && !fs.existsSync(part) && same(media(R1[0].destPath), REF), 'a half-written file is removed and copied again');

    // Stopped before its first file: the folder holds the marker and nothing else.
    const e = setup('first');
    const empty = path.join(e.d1, '001_A001');
    fs.mkdirSync(empty);
    require('../src/main/resume').writeMarker(empty, 'A001', []);
    const E2 = await start(e.card, [e.d1]);
    ok(E2[0].success === true && E2[0].resumed === false && E2[0].destPath === empty && same(media(empty), REF),
       'a folder holding only the marker is not a card: a new ingest may use it');
    fs.mkdirSync(path.join(e.d2, '001_A001', 'SUB'), { recursive: true });
    fs.writeFileSync(path.join(e.d2, '001_A001', 'SUB', MARK), '{}');
    ok(refusal(await start(e.card, [e.d2]), 'PF-E9'), 'but a file of that name deeper in the folder is a file like any other: refused');

    // A destination added for the resume gets the whole card.
    const n = setup('newdst');
    const N1 = await startAndStopAt(n.card, [n.d1], 'DCIM/100/CLIP0004.MP4');
    const N2 = await start(n.card, [n.d1, n.d2], {}, { resume: { relFolder: N1[0].relFolder } });
    ok(N2.every(r => r.success === true) && N2[1].resumedFiles === 0 && same(media(N2[1].destPath), REF), 'a destination added for the resume receives the whole card');
    ok(N2[0].resumedFiles > 0 && same(media(N2[0].destPath), REF), 'while the first one is completed');
  }

  console.log('\nthe other modes');
  for (const [mode, extra, label] of [['fast', {}, 'FAST'], ['normal', {}, 'SIZE CHECK'], ['pro', { proAlgo: 'xxh64', proDoubleRead: true }, 'PRO + card re-read']]) {
    const s = setup('m-' + mode);
    const R1 = await startAndStopAt(s.card, [s.d1], 'DCIM/100/CLIP0004.MP4', { mode, ...extra });
    const R2 = await start(s.card, [s.d1], { mode, ...extra }, { resume: { relFolder: R1[0].relFolder } });
    ok(R1[0].resumable === true && R2[0].success === true && R2[0].resumed === true && R2[0].resumedFiles > 0 && same(media(R2[0].destPath), REF),
       `${label}: resumed, and the folder is the one a full ingest leaves`);
    if (mode === 'pro') ok(same(cksum(R2[0].destPath), REFCK), '  with the checksum list of a full ingest');
  }
  {
    // PRO reads back what was already there, like SECURE.
    const s = setup('pro-rot');
    const o = { mode: 'pro', proAlgo: 'xxh64' };
    const R1 = await startAndStopAt(s.card, [s.d1], 'DCIM/100/CLIP0005.MP4', o);
    const kept = Object.keys(media(R1[0].destPath)).filter(k => /\.MP4$/.test(k))[0];
    const bad = path.join(R1[0].destPath, kept);
    const buf = fs.readFileSync(bad); buf[2000] ^= 0xff; const st = fs.statSync(bad);
    fs.writeFileSync(bad, buf); fs.utimesSync(bad, st.atime, st.mtime);
    const R2 = await start(s.card, [s.d1], o, { resume: { relFolder: R1[0].relFolder } });
    ok(R2[0].success === false && R2[0].failedFiles.includes(kept) && !fs.existsSync(bad), 'PRO: a copy that went bad while it waited is caught and set aside (' + kept + ')');
  }

  console.log('\nfound by a review of 2.16.0 before it was published');
  {
    // 1. A card holding a file named like residue. PF-E10 only refuses the
    // card that holds BOTH "X" and "X.ingesto-part".
    const card = H.card(H.fresh('rev1-card'), { 'A/1.MP4.ingesto-part': 300000, 'A/2.MP4': 300000, 'B/3.MP4': 300000, 'B/4.MP4': 300000 });
    const d = H.fresh('rev1-d');
    for (const mode of ['fast', 'slow']) {
      const dd = H.fresh('rev1-d-' + mode);
      const R1 = await startAndStopAt(card, [dd], 'B/3.MP4', { mode });
      const f = path.join(R1[0].destPath, 'A/1.MP4.ingesto-part');
      const there = fs.existsSync(f);
      const R2 = await start(card, [dd], { mode }, { resume: { relFolder: R1[0].relFolder } });
      ok(there && fs.existsSync(f) && R2[0].success === true && R2[0].copiedFiles === 4,
         `${mode === 'fast' ? 'FAST' : 'SECURE'}: a file of the card named "*.ingesto-part" is a file like any other: the resume keeps it`);
    }
    void d;
  }
  {
    // 2. A drive added for the resume fails while the card is being read: the
    // drive that already held the file must still have it checked.
    const BIG = { 'C/1.MP4': 40 * 1024 * 1024 + 1, 'C/2.MP4': 40 * 1024 * 1024 + 2, 'C/3.MP4': 40 * 1024 * 1024 + 3 };
    const card = H.card(H.fresh('rev2-card'), BIG), d1 = H.fresh('rev2-d1'), d2 = H.fresh('rev2-d2');
    const R1 = await startAndStopAt(card, [d1], 'C/3.MP4');
    const stream = require('stream');
    const real = nocache.createWriteStream;
    nocache.createWriteStream = (p, o) => String(p).startsWith(d2)
      ? new stream.Writable({ write(c, e, cb) { cb(Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' })); } })
      : real(p, o);
    let R2;
    try { R2 = await start(card, [d1, d2], {}, { resume: { relFolder: R1[0].relFolder } }); } finally { nocache.createWriteStream = real; }
    ok(R2[1].success === false && R2[1].errors > 0, 'the drive that failed says so');
    ok(R2[0].copiedFiles === 3 && R2[0].resumedFiles === 2 && R2[0].success === true && R2[0].errors === 0,
       `the other drive is whole and every file of it was checked (${R2[0].copiedFiles} of 3, ${R2[0].resumedFiles} already there)`);
    ok(cksum(R2[0].destPath).length === 3, 'and its checksum list vouches for the three files');
    // The invariant behind it: no file leaves a run without a copy or an error.
    const eng = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'engine.js'), 'utf8');
    ok(/&& r\.copiedFiles === run\.totalFiles,/.test(eng), 'a destination is a success only when every file of the run is on it');
  }
  {
    // 3. Stopped during the verification: the note is already in the folder.
    const s = setup('rev3');
    const real = nocache.createReadStream;
    let stopped = false;
    nocache.createReadStream = function (p) { if (!stopped && String(p).startsWith(s.d1)) { stopped = true; call('cancel-copy'); } return real.apply(this, arguments); };
    let R1;
    try { R1 = await start(s.card, [s.d1], {}, { note: 'Interview, room B' }); } finally { nocache.createReadStream = real; }
    const note = fs.readdirSync(R1[0].destPath).find(n => /_note\.md$/.test(n));
    ok(R1[0].canceled === true && !!note && R1[0].resumable === true, 'stopped while verifying: the note is there, and the ingest is resumable');
    const R2 = await start(s.card, [s.d1], {}, { note: 'Interview, room B', resume: { relFolder: R1[0].relFolder } });
    ok(R2[0].success === true && R2[0].resumedFiles === FILES && same(media(R2[0].destPath), REF) && same(cksum(R2[0].destPath), REFCK),
       'the resume writes nothing again, checks everything, and ends as a full ingest');
    // A copy set aside by the stopped run, and the temp of a sidecar.
    const q = setup('rev3q');
    const Q1 = await startAndStopAt(q.card, [q.d1], 'DCIM/100/CLIP0005.MP4');
    const one = path.join(Q1[0].destPath, 'DCIM/100/CLIP0001.MP4');
    fs.renameSync(one, one + '.ingesto-failed');
    fs.writeFileSync(path.join(Q1[0].destPath, '001_A001.xxh.ingesto-tmp'), 'half');
    const Q2 = await start(q.card, [q.d1], {}, { resume: { relFolder: Q1[0].relFolder } });
    ok(Q2[0].success === true && !fs.existsSync(one + '.ingesto-failed') && fs.existsSync(one) && same(media(Q2[0].destPath), REF),
       'a copy set aside after a failed check is cleared, and the file is copied again');
    ok(!fs.readdirSync(Q2[0].destPath).some(n => n.endsWith('.ingesto-tmp')), 'so is a sidecar half written');
    // What the window is told and what the engine does are the same test.
    const w = setup('rev3w');
    const W1 = await startAndStopAt(w.card, [w.d1], 'DCIM/100/CLIP0004.MP4');
    fs.writeFileSync(path.join(W1[0].destPath, 'stranger.txt'), 'x');
    const probe = await call('resume-probe', { source: { name: 'A001', path: w.card, counter: '001' }, destinations: dests([w.d1]), options: opts({}), relFolder: W1[0].relFolder });
    const W2 = await start(w.card, [w.d1], {}, { resume: { relFolder: W1[0].relFolder } });
    ok(probe.ok === false && probe.why === 'foreign' && refusal(W2, 'PF-E12') && W2[0].refusalData.why === 'foreign', 'asked first, the engine gives the answer it gives when it resumes');
  }
  {
    // 5. Two files of the card whose names differ only by how an accent is stored.
    const card = H.fresh('rev5-card');
    fs.writeFileSync(path.join(card, 'caf\u00e9.MP4'), Buffer.alloc(200000, 1));
    fs.writeFileSync(path.join(card, 'cafe\u0301.MP4'), Buffer.alloc(200000, 2));
    fs.writeFileSync(path.join(card, 'z.MP4'), Buffer.alloc(200000, 3));
    if (fs.readdirSync(card).length === 3) {
      const d = H.fresh('rev5-d');
      const order = fs.readdirSync(card);
      const R1 = await startAndStopAt(card, [d], order.filter(n => n !== 'z.MP4')[1], { mode: 'fast' });
      const R2 = await start(card, [d], { mode: 'fast' }, { resume: { relFolder: R1[0].relFolder } });
      const out = fs.readdirSync(R2[0].destPath).filter(n => n.endsWith('.MP4'));
      ok(R2[0].success === true && out.length === 3, 'both are on the drive after a resume, neither taken for the other (' + out.length + ' files)');
    } else ok(true, 'this file system stores both names as one: case not applicable here');
  }
  {
    // The same rule, on a drive that stores accents its own way: a name is
    // matched once normalised only when it then names ONE file of the card.
    const nfcName = 'A/\u00e9\u00e9.MP4', nfdName = 'A/e\u0301e\u0301.MP4', mixed = 'A/\u00e9e\u0301.MP4';
    const one = RESUME.cardFileIndex([{ destRel: nfcName, size: 5 }]);
    ok(one(nfdName) && one(nfdName).destRel === nfcName && one(mixed).destRel === nfcName, 'a drive that rewrote the accents: the file is still recognised as the card\'s');
    const two = RESUME.cardFileIndex([{ destRel: nfcName, size: 5 }, { destRel: nfdName, size: 6 }]);
    ok(two(nfcName).size === 5 && two(nfdName).size === 6 && two(mixed) === null, 'two files of the card with the same name once normalised: each by its exact name, never one for the other');
  }
  {
    // What the stopped ingest says of itself is what a resume would find.
    const s = setup('rev-say');
    const open = fs.createReadStream; let done = false;
    fs.createReadStream = function (p) {
      if (!done && p === path.join(s.card, 'DCIM/100/CLIP0004.MP4')) { done = true;
        fs.writeFileSync(path.join(s.d1, '001_A001', 'dropped-by-someone.txt'), 'x'); call('cancel-copy'); }
      return open.apply(this, arguments);
    };
    let R1; try { R1 = await start(s.card, [s.d1]); } finally { fs.createReadStream = open; }
    ok(R1[0].canceled === true && R1[0].resumable === false, 'a stopped folder that could not be resumed is not announced as resumable');
  }
  {
    // 7. Nothing to go back into.
    const s = setup('rev7');
    const R = await start(s.card, [s.d1], {}, { resume: { relFolder: '001_NOWHERE' } });
    ok(refusal(R, 'PF-E12') && R[0].refusalData.why === 'nothing' && fs.readdirSync(s.d1).length === 0, 'a resume of a folder no destination holds is refused, and creates nothing');
    // A half-written file that someone is writing right now (another computer
    // sharing the drive): it grows while the resume looks at it.
    const b = setup('busy');
    const B1 = await startAndStopAt(b.card, [b.d1], 'DCIM/100/CLIP0003.MP4');
    const growing = path.join(B1[0].destPath, 'DCIM/100/CLIP0006.MP4.ingesto-part');
    fs.writeFileSync(growing, 'now');
    const writer = setInterval(() => fs.appendFileSync(growing, 'more'), 200);
    let B2, P2;
    try {
      P2 = await call('resume-probe', { source: { name: 'A001', path: b.card, counter: '001' }, destinations: dests([b.d1]), options: opts({}), relFolder: B1[0].relFolder });
      B2 = await start(b.card, [b.d1], {}, { resume: { relFolder: B1[0].relFolder } });
    } finally { clearInterval(writer); }
    ok(refusal(B2, 'PF-E12') && B2[0].refusalData.why === 'busy' && B2[0].refusalData.file === 'DCIM/100/CLIP0006.MP4.ingesto-part' && fs.existsSync(growing),
       'a half-written file still growing: the resume is refused, names it, and leaves it alone');
    ok(P2.ok === false && P2.why === 'busy' && P2.absPath === B1[0].destPath, 'and the probe at Start says so, with the folder to reveal');
    // The same file, just written and no longer growing: what a crash leaves.
    const b2 = setup('fresh');
    const F1 = await startAndStopAt(b2.card, [b2.d1], 'DCIM/100/CLIP0003.MP4');
    const fresh = path.join(F1[0].destPath, 'DCIM/100/CLIP0006.MP4.ingesto-part');
    fs.writeFileSync(fresh, 'half');
    const F2 = await start(b2.card, [b2.d1], {}, { resume: { relFolder: F1[0].relFolder } });
    ok(F2[0].success === true && F2[0].resumed === true && !fs.existsSync(fresh) && same(media(F1[0].destPath), media(b2.card)),
       'a half-written file that no longer moves, however recent: cleared and copied again');
  }
  {
    // 8. The card's log does not take the marker for a file of the card.
    const s = setup('rev8');
    const R1 = await startAndStopAt(s.card, [s.d1], 'DCIM/100/CLIP0004.MP4');
    const listed = require('../src/main/sentinel').listAllFiles(R1[0].destPath).map(f => f.p);
    ok(listed.length > 0 && !listed.includes(MARK), 'a stopped folder read as a card: the marker is not one of its files');
  }

  console.log('\nfinding the ingests that were stopped on a drive');
  {
    const s = setup('find');
    const R1 = await startAndStopAt(s.card, [s.d1], 'DCIM/100/CLIP0004.MP4');
    await start(H.card(H.fresh('find-other'), { 'X.MP4': 1000 }), [s.d1], {}, { name: 'B002', counter: '002' });
    const f = RESUME.findStopped(s.d1, '{counter}_{cardname}');
    ok(f.length === 1 && f[0].relFolder === R1[0].relFolder && f[0].card === 'A001' && f[0].counter === 1, 'the stopped folder is found, with its card and its counter; the finished one is not');
    const viaIpc = await call('resume-find', [s.d1, s.d2], '{counter}_{cardname}');
    ok(viaIpc.length === 1 && viaIpc[0].destPath === s.d1, 'and the window is told which drive it is on');
    // A template with a fixed level and no counter (the one of the report).
    const t = setup('find2');
    const T1 = await startAndStopAt(t.card, [t.d1], 'DCIM/100/CLIP0004.MP4', { folderTemplate: 'Ingesto/{cardname}' });
    fs.mkdirSync(path.join(t.d1, 'Other', 'A001'), { recursive: true });
    fs.copyFileSync(path.join(T1[0].destPath, MARK), path.join(t.d1, 'Other', 'A001', MARK));
    const g = RESUME.findStopped(t.d1, 'Ingesto/{cardname}');
    ok(g.length === 1 && g[0].relFolder === 'Ingesto/A001' && g[0].counter === null, 'found under the fixed level of the template, and nowhere the template does not go');
    const p = await call('resume-probe', { source: { name: 'A001', path: t.card, counter: '001' }, destinations: dests([t.d1]), options: opts({ folderTemplate: 'Ingesto/{cardname}' }), relFolder: 'Ingesto/A001' });
    ok(p.ok === true && same(media(T1[0].destPath), media(path.join(t.d1, 'Ingesto', 'A001'))), 'asking whether it can be resumed answers yes, and writes nothing');
  }

  console.log('\na folder left by a stopped ingest, ingested as a card');
  {
    const s = setup('ascard');
    const R1 = await startAndStopAt(s.card, [s.d1], 'DCIM/100/CLIP0004.MP4');
    const R2 = await start(R1[0].destPath, [s.d2]);
    ok(R2[0].success === true && !fs.existsSync(path.join(R2[0].destPath, MARK)) && !(R2[0].fileList || []).some(f => f.path === MARK),
       'its marker is bookkeeping, not footage: it is not copied');
  }

  console.log('\nwhat the window is told while a resume copies');
  {
    // Reported on 2.16.0: a resume started again from 0 %, and nothing said
    // it was a resume. The bar is right (in SECURE the files already there
    // are read again from the card, for the check); the window is now told.
    const { performCopyMulti } = require('../src/main/engine');
    const s = setup('events');
    const R1 = await startAndStopAt(s.card, [s.d1], 'DCIM/100/CLIP0004.MP4');
    const there = Object.keys(CARD).filter(rel => fs.existsSync(path.join(R1[0].destPath, rel)));
    const ev = [];
    // What start-copy does before it hands a card to the engine.
    const { ctl } = require('../src/main/run-control');
    ctl.cancelCopy = false;
    const R2 = await performCopyMulti({ name: 'A001', path: s.card, counter: '001', resume: { relFolder: R1[0].relFolder } },
      dests([s.d1]), opts({}), (e) => ev.push(e));
    const copy = ev.filter(e => e.phase === 'copy');
    ok(R2[0].success === true && copy.length > 0 && copy.every(e => e.resumed === true && e.resumedFiles === there.length) && there.length > 0,
       `every copy event says it is a resume, and how many files are already there (${there.length} of ${FILES})`);
    const said = new Map(); for (const e of copy) said.set(e.currentFile, e.alreadyCopied);
    ok([...said].every(([rel, a]) => a === there.includes(rel)) && [...said.values()].some(a => a) && [...said.values()].some(a => !a),
       'a file already there is said to be only read; a file still to write is not');
    const ev0 = [];
    const t = setup('events-plain');
    ctl.cancelCopy = false;
    await performCopyMulti({ name: 'A001', path: t.card, counter: '001' }, dests([t.d1]), opts({}), (e) => ev0.push(e));
    ok(ev0.filter(e => e.phase === 'copy').every(e => e.resumed === false && e.resumedFiles === 0 && e.alreadyCopied === false),
       'an ordinary ingest says nothing of the kind');
  }

  console.log('\ningesto killed in the middle of a file, started again at once');
  {
    // A real process, really killed: what a crash, a forced quit or a power
    // cut leaves. It copies the card and kills itself while the big clip is
    // half written; the resume is asked for right after, without waiting.
    const big = { ...CARD, 'DCIM/100/CLIP0007.MP4': 40 * 1024 * 1024 };
    const k = { card: H.card(H.fresh('kill-card'), big), d1: H.fresh('kill-d1') };
    const child = `
      const H = require(${JSON.stringify(path.join(__dirname, 'lib', 'harness'))});
      const fs = require('fs'); const { call } = H.loadMain({ version: '2.16.0' });
      const target = ${JSON.stringify(path.join(k.card, 'DCIM/100/CLIP0007.MP4'))};
      const open = fs.createReadStream;
      fs.createReadStream = function (p) {
        const rs = open.apply(this, arguments);
        if (p === target) { let n = 0; rs.on('data', () => { if (++n === 3) process.kill(process.pid, 'SIGKILL'); }); }
        return rs;
      };
      call('start-copy', ${JSON.stringify({ sources: [{ name: 'A001', path: k.card, counter: '001' }], destinations: dests([k.d1]), options: opts({}) })});`;
    const r = require('child_process').spawnSync(process.execPath, ['-e', child], { timeout: 60000 });
    const folder = path.join(k.d1, '001_A001');
    const part = path.join(folder, 'DCIM/100/CLIP0007.MP4.ingesto-part');
    const partSize = fs.existsSync(part) ? fs.statSync(part).size : -1;
    ok(r.signal === 'SIGKILL' && partSize >= 0 && partSize < big['DCIM/100/CLIP0007.MP4'] && fs.existsSync(path.join(folder, MARK)),
       'killed: a half-written clip and the marker are left on the drive (' + partSize + ' bytes)');
    const P = await call('resume-probe', { source: { name: 'A001', path: k.card, counter: '001' }, destinations: dests([k.d1]), options: opts({}), relFolder: '001_A001' });
    ok(P.ok === true, 'started again at once: the stopped ingest can be resumed (' + JSON.stringify(P) + ')');
    const R = await start(k.card, [k.d1], {}, { resume: { relFolder: '001_A001' } });
    ok(R[0].success === true && R[0].resumed === true && !fs.existsSync(part) && !fs.existsSync(path.join(folder, MARK)) && same(media(folder), media(k.card)),
       'and the resume ends with the card whole and checked, nothing left behind');
  }

  H.cleanup();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
