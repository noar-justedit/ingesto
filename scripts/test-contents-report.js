#!/usr/bin/env node
// The report of a folder's contents, made without an ingest (2.17.0).
//
// Right-click on a volume or a loaded card: ingesto lists what the folder
// holds and saves it as a PDF with its HTML page, where the operator says.
// What must hold:
//   - the folder is only listed: nothing on it is written, moved or removed;
//   - the report is never saved inside the folder it describes;
//   - the page says first that nothing was copied or verified, says which
//     part could not be read, and treats every name as text;
//   - no report is made while an ingest runs.
//
//   node scripts/test-contents-report.js
//
const fs   = require('fs');
const path = require('path');
const vm   = require('vm');
const H    = require('./lib/harness');
const { RENDERER: REND, extractFn } = require('./lib/source');

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ok   ' + l); } else { fail++; console.log('  FAIL ' + l); } };

// The printing needs a window; here it is replaced by one that returns bytes,
// so that what is tested is what the main process decides, not Chromium.
const PDF = path.join(__dirname, '..', 'src', 'main', 'pdf.js');
let printed = [];
require.cache[require.resolve(PDF)] = { id: PDF, filename: PDF, loaded: true,
  exports: { htmlToPdf: async (html, o) => { printed.push({ html, o }); return Buffer.from('%PDF-1.4 test'); } } };
let saveAs = null;
const { call } = H.loadMain({ version: '2.17.0', dialog: { showSaveDialog: async () => saveAs } });

(async () => {
  console.log('\nthe folder is listed, never touched');
  {
    const card = H.card(H.fresh('cr-card'), H.CARD_CLASSIC);
    const before = JSON.stringify(H.snapshotTree(card));
    const d = await call('contents-scan', card);
    ok(d && d.files.length === 9 && d.unreadable.length === 0 && d.bytes === d.files.reduce((a, f) => a + f.s, 0),
       `its files, without the system litter (${d && d.files.length})`);
    ok(d.files.some(f => f.p === 'DCIM/100MSDCF/Été_01.JPG') && !d.files.some(f => /DS_Store|\/\._/.test(f.p)), 'names as they are, litter left out');
    ok(JSON.stringify(H.snapshotTree(card)) === before, 'nothing on the folder changed');
    ok(await call('contents-scan', path.join(card, 'nowhere')) === null, 'a folder that is not there: no report');
    // A folder that cannot be listed is said, not skipped in silence.
    const rd = fs.readdirSync, bad = path.join(card, 'AUDIO');
    fs.readdirSync = function (p) { if (p === bad) { const e = new Error('EACCES'); e.code = 'EACCES'; throw e; } return rd.apply(this, arguments); };
    let d2; try { d2 = await call('contents-scan', card); } finally { fs.readdirSync = rd; }
    ok(d2.unreadable.join() === 'AUDIO' && !d2.files.some(f => f.p.startsWith('AUDIO/')), 'a folder that could not be read is named');
  }

  console.log('\nwhere it is saved');
  {
    const card = H.card(H.fresh('cr-card2'), H.CARD_CLASSIC);
    const out = H.fresh('cr-out');
    const before = JSON.stringify(H.snapshotTree(card));
    saveAs = { canceled: false, filePath: path.join(card, 'DCIM', 'report.pdf') };
    printed = [];
    const r1 = await call('contents-report-save', { html: '<p>x</p>', folderPath: card, defaultName: 'INGESTO_contents_A' });
    ok(r1.ok === false && r1.inside === true && printed.length === 0 && JSON.stringify(H.snapshotTree(card)) === before,
       'inside the folder it describes: refused, nothing written there');
    saveAs = { canceled: false, filePath: path.join(out, 'A001 report') };
    const r2 = await call('contents-report-save', { html: '<p>page</p>', folderPath: card, defaultName: 'x' });
    ok(r2.ok === true && r2.pdf === path.join(out, 'A001 report.pdf') && r2.html === path.join(out, 'A001 report.html'),
       'elsewhere: the PDF under the name chosen, the page beside it');
    ok(fs.readFileSync(r2.html, 'utf8') === '<p>page</p>' && fs.readFileSync(r2.pdf, 'utf8').startsWith('%PDF') && printed[0].html === '<p>page</p>' && printed[0].o.landscape === false,
       'the PDF is the page printed, upright');
    saveAs = { canceled: true };
    const r3 = await call('contents-report-save', { html: 'x', folderPath: card, defaultName: 'x' });
    ok(r3.ok === false && r3.canceled === true, 'the save window closed: nothing');
  }

  console.log('\nthe page');
  {
    const ctx = vm.createContext({ REPORT_CSS: '', INGESTO_I18N: null, String, Number, Date, Math,
      fmtSize: (b) => b + ' B', tr: (s) => s, trf: (s, v) => s.replace('{date}', v.date), fmtReportDate: (x) => 'DATE' });
    vm.runInContext(extractFn(REND, 'buildContentsReportHtml'), ctx);
    const d = { path: '/Volumes/A001', name: 'A001', bytes: 30, clips: 2, hde: false, camera: { brand: 'Sony', model: 'FX6' },
      unreadable: ['PRIVATE/<b>X</b>'],
      files: [{ p: 'Z.MP4', s: 10, m: 1 }, { p: 'A/<img src=x onerror=alert(1)>.MP4', s: 20, m: 1 }] };
    const h = ctx.buildContentsReportHtml(d, '2026-12-08T10:00:00Z');
    ok(h.indexOf('Nothing was copied and nothing was verified') > 0 && h.indexOf('Nothing was copied') < h.indexOf('<table'),
       'it says first that nothing was copied or verified');
    ok(!/<script/i.test(h) && !h.includes('<img') && h.includes('&lt;img src=x') && !h.includes('<b>X</b>'), 'a name is text, never markup; the page runs no script');
    ok(h.indexOf('A/&lt;img') < h.indexOf('Z.MP4') && h.includes('Sony FX6') && h.includes('could not be read'), 'files in order, the camera, and what could not be read');
    const h2 = ctx.buildContentsReportHtml(Object.assign({}, d, { hde: true, unreadable: [], camera: null, clips: null }), 'x');
    ok(h2.includes('Virtual volume') && !h2.includes('could not be read') && !h2.includes('CLIPS') && !h2.includes('CAMERA'), 'a virtual volume is said; what is not known is not shown');
  }

  console.log('\nnot while an ingest runs');
  {
    const asked = [], toasts = [];
    const ctx = vm.createContext({ S: { copying: true, _starting: false }, Date, String, Promise,
      showToast: (m) => toasts.push(m), revealPath: () => {}, buildContentsReportHtml: () => 'page',
      window: { ingesto: { contentsScan: async (p) => { asked.push(p); return { name: 'A001', files: [] }; },
                           contentsReportSave: async (q) => { asked.push(q); return { ok: false, inside: true }; } } } });
    vm.runInContext(extractFn(REND, 'makeContentsReport') + '\n' + extractFn(REND, 'contentsReportName'), ctx);
    await ctx.makeContentsReport('/Volumes/A001');
    ok(asked.length === 0 && /once the ingest is over/.test(toasts[0]), 'during an ingest: nothing is read, and it says why');
    ctx.S.copying = false; toasts.length = 0;
    await ctx.makeContentsReport('/Volumes/A001');
    ok(asked[0] === '/Volumes/A001' && asked[1].folderPath === '/Volumes/A001' && /^INGESTO_contents_A001_\d{4}-\d\d-\d\d$/.test(asked[1].defaultName),
       'after: the folder is listed, and the save window is told which folder not to write into');
    ok(toasts.some(t => /never written inside the folder/.test(t)), 'a place inside the folder is refused with its reason');
  }

  H.cleanup();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
