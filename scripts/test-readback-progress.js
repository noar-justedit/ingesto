#!/usr/bin/env node
// Progress, Pause and Cancel INSIDE a file while ingesto reads it back: the
// verification of the destinations, the card re-read (PRO), and Verify.
//
// A camera clip can be tens of GB. Before 2.20.1 the read-back reported only
// once a whole file was read, so the bars and the speed stood still for
// minutes, and Pause or Cancel waited for the end of the file.
//
//   node scripts/test-readback-progress.js
//
const fs   = require('fs');
const path = require('path');
const os   = require('os');
const H    = require('./lib/harness');

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ok   ' + l); } else { fail++; console.log('  FAIL ' + l); } };

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ingesto-readback-'));
const fresh = (n) => { const d = path.join(TMP, n); fs.mkdirSync(d, { recursive: true }); return d; };
const MB = 1024 * 1024;
// A "clip" of several 4 MB read chunks, and a small sidecar.
const mkCard = (dir) => {
  fs.mkdirSync(path.join(dir, 'CLIP'), { recursive: true });
  const big = Buffer.alloc(40 * MB); for (let i = 0; i < big.length; i += 4096) big[i] = (i / 4096) & 255;
  fs.writeFileSync(path.join(dir, 'CLIP', 'C0001.MXF'), big);
  fs.writeFileSync(path.join(dir, 'CLIP', 'C0001M01.XML'), '<xml/>');
};

const { call, sent } = H.loadMain({ version: '2.20.1' });
const { hashPro, newProHasher } = require(path.join(__dirname, '..', 'src', 'main', 'hashing.js'));
const { performCopyMulti } = require(path.join(__dirname, '..', 'src', 'main', 'engine.js'));
const { ctl } = require(path.join(__dirname, '..', 'src', 'main', 'run-control.js'));
const opts = (x) => ({ mode: 'pro', proAlgo: 'xxh64', folderTemplate: '{counter}_{cardname}', writeSentinel: false,
                       writeChecksum: true, cksumList: true, cksumMhl: false, ascMhl: false, ...x });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const card = fresh('card'); mkCard(card);
  const clip = path.join(card, 'CLIP', 'C0001.MXF');
  // The clip alone, for Pause and Cancel: whatever moves is inside the clip.
  const solo = fresh('solo'); fs.mkdirSync(path.join(solo, 'CLIP')); fs.copyFileSync(clip, path.join(solo, 'CLIP', 'C0001.MXF'));

  console.log('\nreading a file: chunk by chunk, held, abandoned');
  {
    const h = await newProHasher('xxh64');
    const plain = await hashPro(clip, h);
    let bytes = 0, calls = 0;
    const counted = await hashPro(clip, h, { onBytes: n => { bytes += n; calls++; } });
    ok(counted === plain, 'counting the bytes does not change the fingerprint');
    ok(bytes === 40 * MB && calls >= 10, `every byte is reported, in several chunks (${calls})`);

    let held = 0, during = -1;
    const hold = { pending: () => held === 0, wait: async () => { held++; const b = bytes2; await sleep(300); during = bytes2 - b; return false; } };
    let bytes2 = 0;
    const t0 = Date.now();
    const d2 = await hashPro(clip, h, { onBytes: n => { bytes2 += n; }, hold });
    ok(held === 1 && during === 0, 'held after the first chunk: nothing is read while held');
    ok(d2 === plain && Date.now() - t0 >= 300, 'then the read carries on, and the fingerprint is the same');

    let bytes3 = 0, err = null;
    try { await hashPro(clip, h, { onBytes: n => { bytes3 += n; }, hold: { pending: () => true, wait: async () => true } }); }
    catch (e) { err = e; }
    ok(err && err.cancelled === true && bytes3 < 40 * MB, 'abandoned: the read stops at once and says it was cancelled, not failed');
  }

  console.log('\nan ingest: the bars move inside the clip');
  {
    const d1 = fresh('a1'), d2 = fresh('a2'), all = [];
    const R = await performCopyMulti({ name: 'A001', path: card, counter: '001', cameraman: 'noar', camera: 'FX6' },
      [{ name: 'D1', path: d1 }, { name: 'D2', path: d2 }], opts({ proDoubleRead: true }), e => all.push(e));
    ok(R.every(r => r.success === true), 'the ingest succeeds');
    const v = all.filter(e => e.phase === 'verify');
    const inDest = v.filter(e => e.pass === 'dest' && e.copiedFiles === 0 && e.destProgress > 0 && e.destProgress < 1);
    ok(inDest.length > 0, 'destinations: a bar moves before the first file is fully read back');
    const inSrc = v.filter(e => e.pass === 'source' && e.passProgress > 0 && e.passProgress < 1 && e.copiedFiles === 4);
    ok(inSrc.length > 0, 'card re-read: the bar moves before the clip is fully re-read');
    ok(v.every((e, i) => i === 0 || e.copiedBytes >= v[i - 1].copiedBytes), 'the bytes only go forward');
    const last = v[v.length - 1];
    ok(last.copiedBytes === last.totalBytes && last.progress === 1 && last.remainingFiles === 0, 'and end exactly at the total, never counted twice');
  }

  console.log('\nPause during the verification takes effect inside the clip');
  {
    const d1 = fresh('p1'), held = [];
    const prevSend = ctl.send; ctl.send = (ch) => held.push({ ch, t: Date.now() });
    let pausedAt = 0, releaseAt = 0;
    const all = [];
    const R = await performCopyMulti({ name: 'A002', path: solo, counter: '002', cameraman: 'noar', camera: 'FX6' },
      [{ name: 'D1', path: d1 }], opts({ proDoubleRead: false }), e => {
        all.push({ e, t: Date.now() });
        if (!pausedAt && e.phase === 'verify' && e.pass === 'dest' && e.destProgress > 0 && e.destProgress < 1) {
          pausedAt = Date.now(); ctl.pauseCopy = true;
          setTimeout(() => { releaseAt = Date.now(); ctl.pauseCopy = false; }, 800);
        }
      });
    ctl.send = prevSend;
    ok(R[0].success === true, 'the ingest succeeds after the pause');
    const heldAt = (held.find(x => x.ch === 'pause-held') || {}).t || 0;
    ok(heldAt && heldAt - pausedAt < 300, `"Paused" is shown at once, not at the end of the clip (${heldAt - pausedAt} ms)`);
    const doneEarly = all.some(x => x.e.phase === 'verify' && x.e.copiedFiles > 0 && x.t < releaseAt);
    ok(releaseAt > 0 && !doneEarly, 'and the clip is not finished while paused');
  }

  console.log('\nCancel during the verification stops inside the clip');
  {
    const d1 = fresh('c1');
    let at = 0;
    const R = await performCopyMulti({ name: 'A003', path: solo, counter: '003', cameraman: 'noar', camera: 'FX6' },
      [{ name: 'D1', path: d1 }], opts({ proDoubleRead: false }), e => {
        if (!at && e.phase === 'verify' && e.pass === 'dest' && e.destProgress > 0 && e.destProgress < 1) { at = Date.now(); ctl.cancelCopy = true; }
      });
    ctl.cancelCopy = false;
    ok(at > 0 && R[0].success !== true, 'the ingest is cancelled, not reported as a success');
    ok(!(R[0].errorList || []).some(e => e.phase === 'verify'), 'the clip cut short is not reported as a failed check');
  }

  console.log('\nVerify: progress in bytes, moving inside the clip');
  {
    const d1 = fresh('v1');
    const R = await performCopyMulti({ name: 'A004', path: card, counter: '004', cameraman: 'noar', camera: 'FX6' },
      [{ name: 'D1', path: d1 }], opts({ proDoubleRead: false }), () => {});
    sent.length = 0;
    const v = await call('verify-folder', R[0].destPath);
    ok(v && v.ok && v.matched === 2 && v.corrupted.length === 0, 'the folder verifies');
    const pr = sent.filter(x => x.ch === 'verify-progress').map(x => x.payload);
    ok(pr.length && pr.every(p => typeof p.bytes === 'number' && p.totalBytes === 40 * MB + 6), 'every message gives the bytes and the total');
    ok(pr.some(p => p.bytes > 0 && p.bytes < 40 * MB), 'the figure moves while the clip is read');
    ok(pr.every((p, i) => i === 0 || p.bytes >= pr[i - 1].bytes) && pr[pr.length - 1].bytes === pr[pr.length - 1].totalBytes, 'forward only, ending at the total');

    // Cancel while the clip is being read: it stops there.
    sent.length = 0;
    const p = call('verify-folder', R[0].destPath);
    const inClip = () => sent.some(x => x.ch === 'verify-progress' && x.payload.bytes > 0 && x.payload.bytes < 40 * MB);
    for (let k = 0; k < 2000 && !inClip(); k++) await new Promise(r => setImmediate(r));
    await call('cancel-verify');
    const vc = await p;
    const lastP = sent.filter(x => x.ch === 'verify-progress').pop().payload;
    ok(inClip() && vc && vc.canceled === true && vc.corrupted.length === 0 && lastP.bytes < 40 * MB,
       'Cancel while the clip is read: it stops there, and nothing is called corrupted');
  }

  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {}
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH', e && e.stack || e); process.exit(1); });
