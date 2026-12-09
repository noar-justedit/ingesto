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

  console.log('\nthe window: one list, from this computer and from the drives (2.18.0)');
  {
    const c = vm.createContext({ Number, String, Array, Set, Map, Math, Date, Object, isNaN });
    vm.runInContext(['historyKey', 'recDateMs', 'mergeHistory', 'historyPeriod', 'fmtDay'].map(n => extractFn(REND, n)).join('\n')
      + '\nglobalThis.T = { historyKey, recDateMs, mergeHistory, historyPeriod, fmtDay };', c);
    const T = c.T;
    const t0 = new Date(2026, 10, 2, 9, 0).getTime();
    const at = (ts) => { const d = new Date(ts), p = x => String(x).padStart(2, '0'); return `${p(d.getDate())}.${p(d.getMonth()+1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
    const r1 = rec('001', { date: at(t0) }), r2 = rec('002', { date: at(t0 + 5 * DAY) }), r3 = rec('003', { date: at(t0 + 29 * DAY) });
    const local = [
      { ts: t0,           rec: r1, dests: [{ name: 'SHUTTLE', path: '/S', present: false }] },
      { ts: t0 + 5 * DAY, rec: r2, dests: [{ name: 'SHUTTLE', path: '/S', present: false }, { name: 'RAID', path: '/R', present: true }] },
    ];
    // RAID's report knows 002 (made here) and 003, which this computer never recorded.
    const drives = [{ dest: { name: 'RAID', path: '/R' }, records: [r2, r3] }];
    const rows = T.mergeHistory(local, drives, [], true);
    ok(rows.map(r => r.rec.n).join() === '003,002,001', 'one list, the most recent ingest first: ' + rows.map(r => r.rec.n).join());
    ok(rows.filter(r => r.rec.n === '002').length === 1, 'a card known from both this computer and a drive is listed once');
    const by = {}; rows.forEach(r => { by[r.rec.n] = r; });
    ok(by['002'].drives.map(d => d.name + (d.present ? '+' : '-')).join() === 'SHUTTLE-,RAID+',
       'its line names every drive it went to, the connected ones marked so: ' + by['002'].drives.map(d => d.name + (d.present ? '+' : '-')).join());
    ok(by['002'].destPath === '/R' && by['001'].destPath === '', 'it opens on a drive that is connected, and a card on no connected drive has nothing to open');
    ok(by['003'].other === true && by['002'].other === false && by['001'].other === false,
       'a card only a drive knows, from after this computer started keeping its history, was ingested on another computer');
    ok(T.mergeHistory(local, drives, [], false).find(r => r.rec.n === '003').other === false,
       'but not when this computer does not keep its history: nothing to compare with');
    const old = rec('000', { date: at(t0 - 40 * DAY) });
    ok(T.mergeHistory(local, [{ dest: { name: 'RAID', path: '/R' }, records: [old] }], [], true).find(r => r.rec.n === '000').other === false,
       'nor an ingest older than the history of this computer');
    ok(by['003'].ts === t0 + 29 * DAY, 'a line known from a drive only is dated by its report');
    const failed = rec('002', { date: r2.date, rclass: 'r-err' });
    ok(T.mergeHistory(local, [{ dest: { name: 'RAID', path: '/R' }, records: [failed] }], [], true).find(r => r.rec.n === '002').rec.rclass === 'r-err',
       'a card that failed on any of its drives is shown as failed');
    const hid = T.mergeHistory(local, drives, [T.historyKey(r3), T.historyKey(r1)], true);
    ok(hid.map(r => r.rec.n).join() === '002', 'the lines cleared from the list stay out of it');
    ok(T.mergeHistory(null, null, null, true).length === 0, 'no history at all: an empty list');
    ok(T.recDateMs('nope') !== T.recDateMs('nope'), 'a date that is not one reads as no date (NaN)');
    ok(T.fmtDay(t0) === '02.11.2026', 'the day it goes back to: ' + T.fmtDay(t0));
    const entries = rows.map(r => ({ ts: r.ts, rec: r.rec }));
    const per = (a, b) => T.historyPeriod(entries, a, b).map(e => e.rec.n).join();
    ok(per('2026-11-02', '2026-12-01') === '001,002,003', 'a period takes both its ends, oldest first: ' + per('2026-11-02', '2026-12-01'));
    ok(per('2026-11-03', '2026-11-30') === '002', 'and nothing outside them');
    ok(per('2026-12-01', '2026-11-02') === '' && per('', '2026-12-01') === '', 'a period that ends before it starts, or has no start, holds nothing');
  }

  console.log('\nthe window: the History tab');
  {
    const els = {};
    const c = vm.createContext({ S: { historyHidden: ['x', 'y'], historyLocal: true, dests: [] }, _sessOpen: new Set(),
      historyKey: r => r.n, esc: x => String(x == null ? '' : x).replace(/[&<>"]/g, ''), fmtSize: () => '1 GB', sessDetails: () => '',
      tr: x => x, trf: (x, v) => x.replace(/\{(\w+)\}/g, (m, k) => String(v[k])),
      SESS_ICON: { 'r-ok': '', 'r-err': '', 'r-suspect': '' }, Number, String, Array, Set, Math, Date, isNaN,
      document: { getElementById: (id) => (els[id] = els[id] || { innerHTML: '', textContent: '', disabled: false, style: {}, querySelector: () => null, querySelectorAll: () => [] }) } });
    vm.runInContext(['fmtDay', 'sessDate', 'renderSessionLog'].map(n => extractFn(REND, n)).join('\n'), c);
    const t0 = new Date(2026, 10, 2, 9, 0).getTime();
    c.renderSessionLog([
      { rec: rec('003'), ts: t0 + 2 * DAY, local: false, other: true, drives: [{ name: 'RAID', path: '/R', present: true }], destPath: '/R' },
      { rec: rec('002'), ts: t0 + DAY, local: true, other: false, drives: [{ name: 'SHUTTLE', path: '/S', present: false }, { name: 'RAID', path: '/R', present: true }], destPath: '/R' },
      { rec: rec('001'), ts: t0, local: true, other: false, drives: [{ name: 'SHUTTLE', path: '/S', present: false }], destPath: '' }]);
    const html = els['sess-list'].innerHTML, sum = els['sess-sum'].innerHTML;
    ok((html.match(/class="sess-item/g) || []).length === 3, 'one line per ingest');
    ok((html.match(/<button class="sess-rev"/g) || []).length === 2 && (html.match(/class="sess-rev-off"/g) || []).length === 1,
       'only a card on a connected drive has a folder to open');
    ok(/<span class="sess-drv on" data-i18n-skip>RAID<\/span>/.test(html) && /<span class="sess-drv" data-i18n-skip title="Not connected">SHUTTLE<\/span>/.test(html),
       'a drive that is not connected is greyed, and says so in a hint the translation reaches');
    ok((html.match(/class="sess-other"/g) || []).length === 1, 'the card ingested on another computer is tagged, and only it');
    ok(/<span class="sess-drv sess-more" data-i18n-skip title="RAID">\+1<\/span>/.test(html),
       'past the first drive, a line says how many more, and its hint names them: the line keeps its height');
    ok(els['hcnt'].textContent === '3', 'the tab counts the lines');
    ok(/^2 hidden, show again$/.test((sum.match(/<button class="sess-restore">([^<]*)</) || [])[1] || ''), 'and the lines cleared can be shown again: ' + sum);
    ok(/^3 cards · 1 GB · since 02\.11\.2026/.test(sum), 'the summary says how far back the history goes: ' + sum);
    c.S.historyHidden = [];
    c.renderSessionLog([]);
    ok(/Nothing has been ingested yet\./.test(els['sess-list'].innerHTML), 'an empty history says so');
    ok(els['sess-clear'].disabled === true && els['sess-export'].disabled === true, 'and there is nothing to clear or export');
    c.S.historyLocal = false; c.renderSessionLog([]);
    ok(/The history is not kept on this computer\./.test(els['sess-list'].innerHTML), 'and says when it is switched off, with no drive loaded');
    c.S.historyClearedAt = new Date(2026, 11, 8, 18, 37).toISOString(); c.renderSessionLog([]);
    ok(/History cleared on 08\.12\.2026 at 18:37\./.test(els['sess-list'].innerHTML), 'a cleared history says when it was cleared');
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
