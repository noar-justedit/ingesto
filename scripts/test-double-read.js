#!/usr/bin/env node
// The PRO double read (a second read of the card after the copies are
// verified), run against the REAL main.js on real folders.
//
// 2.9.1 replaced the lookup of "which destinations wrote this file" (a scan of
// every destination's whole list, for every file: the square of the file
// count) by an index built once. This checks that the index gives the same
// answer: every file read back identical is credited to every destination that
// wrote it, and only to those.
//
//   node scripts/test-double-read.js
//
const fs   = require('fs');
const path = require('path');
const os   = require('os');
const H    = require('./lib/harness');

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ok   ' + l); } else { fail++; console.log('  FAIL ' + l); } };

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ingesto-dblread-'));
const fresh = (n) => { const d = path.join(TMP, n); fs.mkdirSync(d, { recursive: true }); return d; };
const mk = (dir, files) => { for (const [rel, data] of Object.entries(files)) {
  const p = path.join(dir, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); } };
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (_) { return null; } };
const list = (d) => { try { return fs.readdirSync(d).sort(); } catch (_) { return null; } };

// ── Electron stub, then the REAL main.js ────────────────────────────────────
const { call } = H.loadMain({ version: '2.6.2' });
const sentinel = require(path.join(__dirname, '..', 'src', 'main', 'sentinel.js'));

const opts = (x) => ({ mode: 'slow', folderTemplate: '{counter}_{cardname}', writeSentinel: true,
                       writeChecksum: true, cksumList: true, cksumMhl: false, ascMhl: false, ...x });
const ingest = (card, name, dst, o = {}) => call('start-copy', {
  sources: [{ name, path: card, counter: o.counter || '001', cameraman: 'noar', camera: 'FX6', ...(o.src || {}) }],
  destinations: (Array.isArray(dst) ? dst : [dst]).map((p, i) => ({ name: 'D' + (i + 1), path: p })),
  options: opts(o) });
const refused = (r) => r && r.success === false && r.copiedFiles === 0 &&
                       (r.errorList || []).some(e => e.phase === 'setup');

(async () => {
  console.log('\nPRO with double read, three destinations');
  {
    const card = fresh('card'), d1 = fresh('d1'), d2 = fresh('d2'), d3 = fresh('d3');
    const files = {};
    for (let i = 1; i <= 40; i++) files[`CLIP/C${String(i).padStart(4, '0')}.MXF`] = 'frame data ' + i + ' '.repeat(i);
    mk(card, files);
    const R = await ingest(card, 'A001', [d1, d2, d3], { mode: 'pro', proAlgo: 'xxh64', proDoubleRead: true });
    ok(Array.isArray(R) && R.length === 3, 'three results');
    ok(R.every(r => r.success === true && (r.unstableFiles || []).length === 0), 'every destination succeeds, nothing unstable');
    for (const [i, r] of R.entries()) {
      const lists = (list(r.destPath) || []).filter(n => /\.xxh$/.test(n));
      const body = lists.length ? read(path.join(r.destPath, lists[0])) || '' : '';
      const lines = body.split('\n').filter(l => /C\d{4}\.MXF/.test(l));
      ok(lines.length === 40, `destination ${i + 1}: its checksum list holds all 40 files (${lines.length})`);
    }
  }

  console.log('\nwhat the window is told while verifying and re-reading the card');
  {
    // The figures the window prints during the two verification passes: every
    // one a real number, moving forward, and each pass starting from zero.
    const card = fresh('pcard'), d1 = fresh('pd1'), d2 = fresh('pd2');
    const files = {};
    for (let i = 1; i <= 30; i++) files[`CLIP/C${String(i).padStart(4, '0')}.MXF`] = Buffer.alloc(40000 + i * 997, i);
    mk(card, files);
    // The engine is called the way main.js calls it, with the callback that
    // feeds the window.
    const { performCopyMulti } = require(path.join(__dirname, '..', 'src', 'main', 'engine.js'));
    const all = [];
    const R = await performCopyMulti({ name: 'P001', path: card, counter: '001', cameraman: 'noar', camera: 'FX6' },
      [{ name: 'D1', path: d1 }, { name: 'D2', path: d2 }],
      opts({ mode: 'pro', proAlgo: 'xxh64', proDoubleRead: true, writeSentinel: false }), e => all.push(e));
    ok(R.every(r => r.success === true), 'the ingest succeeds');
    const ev = all.filter(e => e.phase === 'verify');
    const dest = ev.filter(e => e.pass === 'dest'), src = ev.filter(e => e.pass === 'source');
    ok(dest.length > 0 && src.length > 0, `both passes report (${dest.length} for the destinations, ${src.length} for the card)`);
    const NUM = ['copiedFiles', 'totalFiles', 'remainingFiles', 'copiedBytes', 'totalBytes', 'progress', 'passProgress', 'speed', 'eta'];
    const bad = ev.flatMap(e => NUM.filter(k => typeof e[k] !== 'number' || !Number.isFinite(e[k])).map(k => k + '=' + e[k]));
    ok(bad.length === 0, 'every figure is a real number' + (bad.length ? ' : ' + [...new Set(bad)].slice(0, 6).join(', ') : ''));
    ok(ev.every(e => e.pass === 'dest' || e.pass === 'source'), 'each one says which pass it is');
    const cp = all.filter(e => e.phase === 'copy');
    const badCp = cp.flatMap(e => ['copiedFiles', 'totalFiles', 'remainingFiles', 'copiedBytes', 'totalBytes', 'progress', 'speed', 'eta']
      .filter(k => typeof e[k] !== 'number' || !Number.isFinite(e[k])).map(k => k + '=' + e[k]));
    ok(cp.length > 0 && badCp.length === 0, 'the copy figures too' + (badCp.length ? ' : ' + [...new Set(badCp)].slice(0, 6).join(', ') : ''));
    const total = 30 * 2 + 30;
    ok(ev.every(e => e.totalFiles === total), `the checks: one per file per destination, plus the card (${total})`);
    ok(ev.every((e, i) => i === 0 || (e.copiedFiles >= ev[i - 1].copiedFiles && e.copiedBytes >= ev[i - 1].copiedBytes)),
       'the counts only go forward');
    const last = ev[ev.length - 1];
    ok(last.remainingFiles === 0 && last.copiedBytes === last.totalBytes && last.progress === 1, 'and end at nothing left');
    ok(ev.every(e => e.remainingFiles === e.totalFiles - e.copiedFiles && e.progress >= 0 && e.progress <= 1), 'remaining = total - done, progress between 0 and 1');
    ok(src[0].passProgress < 0.2 && src[src.length - 1].passProgress === 1,
       `the card re-read starts near zero, not finished (${src[0].passProgress.toFixed(2)}), and ends at 1`);
    ok(dest[dest.length - 1].copiedFiles <= 60 && src[0].copiedFiles >= 60, 'the card pass comes after the destinations');
  }

  console.log('\ntwo destinations, two files: no file credited twice');
  {
    const card = fresh('card2'), d1 = fresh('e1'), d2 = fresh('e2');
    mk(card, { 'A.MXF': 'aaa', 'B.MXF': 'bbbb' });
    const R = await ingest(card, 'A002', [d1, d2], { mode: 'pro', proAlgo: 'xxh64', proDoubleRead: true, counter: '002' });
    ok(R.every(r => r.success === true), 'both destinations succeed');
    const counts = R.map(r => { const l = (list(r.destPath) || []).find(n => /\.xxh$/.test(n));
      return l ? (read(path.join(r.destPath, l)) || '').split('\n').filter(x => /\.MXF/.test(x)).length : -1; });
    ok(counts.every(c => c === 2), 'each checksum list holds exactly its two files (' + counts.join(', ') + ')');
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
