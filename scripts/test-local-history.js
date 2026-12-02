#!/usr/bin/env node
// The ingest history kept on this computer: what is recorded, what stays when
// a drive goes, what the purge removes, and what the window makes of it. The
// main-process part runs for real, on real files; the window part runs the
// window's own functions.
//
//   node scripts/test-local-history.js
//
const fs   = require('fs');
const path = require('path');
const vm   = require('vm');
const H    = require('./lib/harness');
const { RENDERER: REND, extractFn } = require('./lib/source');

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ok   ' + l); } else { fail++; console.log('  FAIL ' + l); } };

let picked = null;                       // the folder the "choose a folder" window answers
const { call, userData } = H.loadMain({ dialog: { showOpenDialog: async () => picked ? { canceled: false, filePaths: [picked] } : { canceled: true, filePaths: [] } } });
const LH = require(path.join(H.ROOT, 'src', 'main', 'local-history.js'));
const DAY = 86400000;
const rec = (n, over) => Object.assign({ n, date: '01.12.2026 10:00', card: 'A' + n, folder: n + '_A' + n, files: 10, bytes: 1000, clips: 3,
                                        result: 'OK', rclass: 'r-ok', mode: 'Secure', modeClass: 'm-secure' }, over);
const file = path.join(userData, LH.FILE_NAME);

(async () => {
  console.log('\nevery ingest is kept, oldest first');
  {
    ok((await call('history-local-read')).length === 0 && !fs.existsSync(file), 'nothing kept, no file, before the first ingest');
    const d1 = H.fresh('drive1'); fs.mkdirSync(path.join(d1, '001_A001'));
    const now = Date.now();
    ok(await call('history-local-append', [{ ts: now - 40 * DAY, rec: rec('001'), dests: [{ name: 'D1', path: d1 }] }]) === true, 'an ingest is recorded');
    await call('history-local-append', [{ ts: now - 10 * DAY, rec: rec('002'), dests: [{ name: 'D1', path: d1 }, { name: 'GONE', path: path.join(H.TMP, 'not-there') }] },
                                        { ts: now, rec: rec('003'), dests: [{ name: 'GONE', path: path.join(H.TMP, 'not-there') }] }]);
    const all = await call('history-local-read');
    ok(all.length === 3 && all.map(e => e.rec.n).join() === '001,002,003', 'three ingests, in the order they were made');
    ok(all[0].rec.clips === 3 && all[0].rec.folder === '001_A001' && all[0].dests[0].name === 'D1', 'the record is the one of the report, with its destinations');
    ok(all[0].dests[0].present === true, 'a card whose folder is still on its drive says so');
    ok(all[1].dests[0].present === false && all[1].dests[1].present === false, 'a card whose folder is gone, or whose drive is unplugged, says so too');
    ok(JSON.parse(fs.readFileSync(file, 'utf8')).entries.length === 3 && !fs.existsSync(file + '.ingesto-tmp'), 'written whole, nothing left half-written');
  }

  console.log('\nwhat is not an ingest is not recorded');
  {
    const before = (await call('history-local-read')).length;
    await call('history-local-append', [null, {}, { ts: 'yesterday', rec: rec('x'), dests: [] }, { ts: Date.now(), dests: [] }, { ts: -5, rec: rec('y') }]);
    await call('history-local-append', 'not a list');
    ok((await call('history-local-read')).length === before, 'entries without a time or without a record are refused');
    await call('history-local-append', [{ ts: Date.now(), rec: rec('004'), dests: [{ name: 7, path: '/x' }, { path: 12 }, 'nope'] }]);
    const last = (await call('history-local-read')).pop();
    ok(last.rec.n === '004' && last.dests.length === 1 && last.dests[0].name === '', 'a destination without a path is dropped, one without a name keeps its path');
  }

  console.log('\nthe purge removes what is older than the number of days, and nothing else');
  {
    ok(await call('history-local-purge', 60) === 0 && (await call('history-local-read')).length === 4, '60 days: nothing is that old, nothing goes');
    ok(await call('history-local-purge', 30) === 1, '30 days: the ingest of 40 days ago goes');
    ok((await call('history-local-read')).map(e => e.rec.n).join() === '002,003,004', 'the others stay');
    ok(LH.purgeDays(0) === 30 && LH.purgeDays('abc') === 30 && LH.purgeDays(99999) === 30 && LH.purgeDays(7.9) === 7 && LH.purgeDays(3650) === 3650,
       'a number of days that makes no sense gives the default (30), never zero');
    ok(await call('history-local-purge', 0) === 0 && (await call('history-local-read')).length === 3, 'so a purge asked with 0 days deletes nothing recent');
  }

  console.log('\na history file that cannot be read is set aside, never overwritten');
  {
    fs.writeFileSync(file, '{ "v": 1, "entries": [ { "ts": 17');
    ok((await call('history-local-read')).length === 0, 'it reads as empty');
    const aside = file.replace(/\.json$/, '.unreadable.json');
    ok(fs.existsSync(aside) && fs.readFileSync(aside, 'utf8').includes('"ts": 17'), 'and the damaged file is kept beside it, under another name');
    await call('history-local-append', [{ ts: Date.now(), rec: rec('005'), dests: [] }]);
    ok((await call('history-local-read')).length === 1 && fs.existsSync(aside), 'the next ingest starts a new history; the old file is still there');
    fs.writeFileSync(file, JSON.stringify({ something: 'else' }));
    ok((await call('history-local-read')).length === 0 && fs.existsSync(file.replace(/\.json$/, '.unreadable-2.json')), 'a second one is set aside too, without replacing the first');
  }

  console.log('\nDelete history');
  {
    await call('history-local-append', [{ ts: Date.now(), rec: rec('006'), dests: [] }]);
    ok(await call('history-local-clear') === true && (await call('history-local-read')).length === 0, 'everything kept on this computer goes');
    ok(fs.existsSync(file.replace(/\.json$/, '.unreadable.json')), 'the files set aside are not touched');
  }

  console.log('\nthe export writes only its own files, where the person chose');
  {
    const out = H.fresh('export');
    const good = [{ name: 'INGESTO_history_20261102_20261201.html', content: '<html>h</html>' }, { name: 'INGESTO_history_20261102_20261201.csv', content: 'a,b' }];
    picked = null;
    const c = await call('history-export', good);
    ok(c.ok === false && c.canceled === true && fs.readdirSync(out).length === 0, 'no folder chosen: nothing is written');
    picked = out;
    const r = await call('history-export', good.concat([{ name: '../evil.sh', content: 'x' }, { name: 'INGESTO_history_20261102_20261201.exe', content: 'x' },
                                                         { name: 'notes.html', content: 'x' }, { name: 'INGESTO_history_20261102_20261201.json', content: 42 }]));
    ok(r.ok === true && fs.readdirSync(out).sort().join() === 'INGESTO_history_20261102_20261201.csv,INGESTO_history_20261102_20261201.html',
       'the two reports are written, and no other name gets through: ' + fs.readdirSync(out).join(', '));
    ok(fs.readFileSync(path.join(out, 'INGESTO_history_20261102_20261201.csv'), 'utf8') === 'a,b', 'with the contents given');
    const none = await call('history-export', [{ name: 'x.txt', content: 'x' }]);
    ok(none.ok === false && !none.canceled, 'nothing valid to write: refused before any folder is asked');
  }

  console.log('\nthe window: which history is shown');
  {
    const c = vm.createContext({ S: { dests: [], historyView: 'drives' } });
    vm.runInContext(['historyViewNow', 'localHistoryRows', 'historyPeriod', 'fmtDay'].map(n => extractFn(REND, n)).join('\n')
      + '\nglobalThis.T = { historyViewNow, localHistoryRows, historyPeriod, fmtDay };', c);
    const T = c.T;
    ok(T.historyViewNow() === 'computer', 'without a destination there is no drive to read: the computer');
    c.S.dests = [{ path: '/D' }];
    ok(T.historyViewNow() === 'drives', 'with a destination: the drives, as before');
    c.S.historyView = 'computer';
    ok(T.historyViewNow() === 'computer', 'or the computer when it is chosen');
    const t0 = new Date(2026, 10, 2, 9, 0).getTime();
    const entries = [
      { ts: t0,            rec: rec('001'), dests: [{ name: 'SHUTTLE', path: '/S', present: false }] },
      { ts: t0 + 5 * DAY,  rec: rec('002'), dests: [{ name: 'SHUTTLE', path: '/S', present: false }, { name: 'RAID', path: '/R', present: true }] },
      { ts: t0 + 29 * DAY, rec: rec('003'), dests: [{ name: 'RAID', path: '/R', present: true }] },
    ];
    const rows = T.localHistoryRows(entries);
    ok(rows.map(r => r.rec.n).join() === '003,002,001', 'the most recent ingest first');
    ok(rows[2].gone === true && rows[2].destPath === '' && rows[2].drives.join() === 'SHUTTLE', 'a card whose only drive is gone keeps its line, with nothing to open');
    ok(rows[1].gone === false && rows[1].destPath === '/R' && rows[1].drives.join() === 'SHUTTLE,RAID', 'a card still on one of its drives opens there');
    ok(T.localHistoryRows(null).length === 0, 'no history at all: an empty list');
    ok(T.fmtDay(t0) === '02.11.2026', 'the day it goes back to: ' + T.fmtDay(t0));
    const per = (a, b) => T.historyPeriod(entries, a, b).map(e => e.rec.n).join();
    ok(per('2026-11-02', '2026-12-01') === '001,002,003', 'a period takes both its ends, oldest first: ' + per('2026-11-02', '2026-12-01'));
    ok(per('2026-11-03', '2026-11-30') === '002', 'and nothing outside them');
    ok(per('2026-12-01', '2026-11-02') === '' && per('', '2026-12-01') === '', 'a period that ends before it starts, or has no start, holds nothing');
  }

  console.log('\nthe window: the list of the computer');
  {
    const els = {};
    const c = vm.createContext({ S: { historyHidden: ['x', 'y'], historyLocal: true, dests: [], historyView: 'computer' }, _sessOpen: new Set(),
      historyKey: r => r.n, esc: x => String(x == null ? '' : x).replace(/[&<>"]/g, ''), fmtSize: () => '1 GB', sessDetails: () => '',
      SESS_ICON: { 'r-ok': '', 'r-err': '', 'r-suspect': '' }, Number, String, Array, Set, Math, Date, isNaN,
      document: { getElementById: (id) => (els[id] = els[id] || { innerHTML: '', textContent: '', disabled: false, querySelector: () => null, querySelectorAll: () => [] }) } });
    vm.runInContext(['historyViewNow', 'fmtDay', 'renderSessionLog'].map(n => extractFn(REND, n)).join('\n'), c);
    const t0 = new Date(2026, 10, 2, 9, 0).getTime();
    c.renderSessionLog([
      { rec: rec('002'), ts: t0 + DAY, local: true, drives: ['RAID'], gone: false, destPath: '/R' },
      { rec: rec('001'), ts: t0, local: true, drives: ['SHUTTLE'], gone: true, destPath: '' }]);
    const html = els['sess-list'].innerHTML, sum = els['sess-sum'].innerHTML;
    ok((html.match(/class="sess-item/g) || []).length === 2, 'one line per ingest');
    ok((html.match(/<button class="sess-rev"/g) || []).length === 1 && (html.match(/class="sess-rev-off"/g) || []).length === 1,
       'only the card still on a drive has a folder to open');
    ok(/class="sess-drives gone"[^>]*><span data-i18n-skip>SHUTTLE</.test(html) && /class="sess-drives"[^>]*><span data-i18n-skip>RAID</.test(html), 'the drive that is gone is marked as such');
    // The drive's name is never translated, the hint on the box is (2.15.2:
    // "Not on a connected drive any more" stayed in English).
    ok(/<span class="sess-drives gone" title="Not on a connected drive any more">/.test(html), 'and the box around its name carries a hint the translation reaches');
    ok(/^2 cards · 1 GB · since 02\.11\.2026$/.test(sum), 'the summary says how far back the history goes, and offers nothing hidden to show: ' + sum);
    c.renderSessionLog([]);
    ok(/Nothing has been ingested on this computer yet\./.test(els['sess-list'].innerHTML), 'an empty history says so');
    c.S.historyLocal = false; c.renderSessionLog([]);
    ok(/The history is not kept on this computer\./.test(els['sess-list'].innerHTML), 'and says when it is switched off');
  }

  console.log('\nthe window: the settings');
  {
    const src = fs.readFileSync(path.join(H.ROOT, 'src', 'renderer', 'scripts', 'state.js'), 'utf8');
    ok(/historyLocal:true,/.test(src) && /historyPurge:false,/.test(src) && /historyPurgeDays:30,/.test(src),
       'the history is kept by default, nothing is purged by default, 30 days when it is');
    let saved = 0, purges = 0;
    const c = vm.createContext({ S: { historyLocal: true, historyPurge: false, historyPurgeDays: 30 }, persistPrefs: () => saved++,
      window: { ingesto: { historyLocalPurge: async () => { purges++; return 0; } } }, parseInt, Number, String });
    const consts = (REND.match(/const HISTORY_DAYS_MIN = [^\n]*/) || [''])[0];
    vm.runInContext(consts + '\n' + ['onHistoryDaysInput', 'onHistoryDaysDone', 'onHistoryPurgeToggle'].map(n => extractFn(REND, n)).join('\n'), c);
    const el = { value: '45x' };
    c.onHistoryDaysInput(el);
    ok(el.value === '45' && c.S.historyPurgeDays === 45 && saved === 1, 'digits only, taken as typed');
    el.value = ''; c.onHistoryDaysInput(el);
    ok(c.S.historyPurgeDays === 45, 'an empty field changes nothing while typing');
    c.onHistoryDaysDone(el);
    ok(el.value === '30' && c.S.historyPurgeDays === 30, 'left empty: the default, 30');
    el.value = '0'; c.onHistoryDaysInput(el); c.onHistoryDaysDone(el);
    ok(c.S.historyPurgeDays === 30 && el.value === '30', '0 days would delete everything: refused, 30');
    el.value = '60'; c.onHistoryDaysInput(el); c.onHistoryDaysDone(el);
    c.onHistoryPurgeToggle({ checked: true });
    ok(c.S.historyPurgeDays === 60 && c.S.historyPurge === true && purges === 0,
       'switching the purge on, or changing its days, deletes nothing at the click');
    ok(/if\(S\.historyPurge\)\{ try\{ await window\.ingesto\.historyLocalPurge\(S\.historyPurgeDays\); \}/.test(REND), 'and the purge runs at launch, only when it is on');
    ok(/const kept = \(built && S\.historyLocal\) \? keepLocalHistory\(built\) : Promise\.resolve\(\);/.test(REND), 'an ingest is recorded only while the history is on');
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  H.cleanup();
  process.exit(fail ? 1 : 0);
})();
