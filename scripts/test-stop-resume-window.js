#!/usr/bin/env node
// Stopping and resuming an ingest, as the WINDOW handles it (2.16.0). The
// engine side (what may be resumed, what is written) is test-resume.js.
//
// Reported from a shoot: the display went to sleep during an offload, the
// operator pressed Space to wake it, and the ingest stopped. Start becomes
// Cancel and kept the keyboard, so any Space or Enter pressed Cancel, without
// a question. And once stopped, the card could not be continued.
//
// The functions of the window are taken out of its source and RUN here, with
// the rest of the window replaced by stand-ins that record what they are
// asked. Nothing below checks how a line of code is written.
//
//   node scripts/test-stop-resume-window.js
//
const fs   = require('fs');
const os   = require('os');
const path = require('path');
const vm   = require('vm');
const { RENDERER: REND, extractFn } = require('./lib/source');

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ok   ' + l); } else { fail++; console.log('  FAIL ' + l); } };
const tick = (ms) => new Promise(r => setTimeout(r, ms || 0));
const fns = (...names) => names.map(n => extractFn(REND, n)).join('\n');

// The real startCopy, in a window made of stand-ins. `w` overrides them.
function startWindow(S, w = {}) {
  const log = { engine: [], collision: [], asked: [], probes: [], finds: 0, completed: [] };
  const ctx = vm.createContext(Object.assign({ console, Promise, setTimeout, Date, Math, Map, Set, Number, String, Array, S,
    document: { getElementById: () => ({ value: '', style: {}, classList: { add(){}, remove(){} }, blur(){} }) },
    window: { ingesto: {
      setPowerBlock(){},
      checkCounterCollision: async (d, n) => { log.collision.push(n); return null; },
      startCopy: async (p) => { log.engine.push(p); return []; },
      resumeFind: async () => { log.finds++; return w.found || []; },
      resumeProbe: async (q) => { log.probes.push(q); return w.probe || { ok: true }; },
    } },
    preflightIngest: () => null, checkVolumesStillThere: async () => null, scanCounter: async () => {}, renderCounter(){},
    checkDiskSpace: async () => (w.space === false ? { ok: false } : { ok: true }), confirmDiskSpace: async () => false, warnSpaceUnknown: async () => false,
    showRefusal: async (spec) => { log.asked.push(spec); return w.answer ? w.answer(spec) : 'cancel'; },
    setIngestLock(){}, updateBtn(){}, tfExit(){}, tfEnter(){}, showToast(){}, resetSpark(){}, flushPrefs(){}, esc: (x) => String(x),
    buildTplStr: () => '{counter}_{cardname}', nameRule: () => 'strict', buildFileFilterOptions: () => null, profileOf: () => '',
    rememberOperators(){}, renderSourceInfoCards(){}, renderZoneList(){}, renderVolumes(){},
    padCounter: (n) => String(n).padStart(3, '0'),
    onComplete: (R) => { log.completed.push(R); },
  }, w.ctx || {}));
  vm.runInContext(fns('runCounters', 'runCounterOf', 'counterAfterRun', 'scanOptions', 'resumeRefusedSpec', 'askResume', 'startCopy', 'resumeStopped'), ctx);
  return { ctx, log };
}
const state = (sources, more) => Object.assign({ copying: false, _starting: false, counterOverride: true, counter: 9, run: null, kioskMode: false,
  sources, dests: [{ path: '/d', name: 'D' }], copyDefaults: {}, mode: 'slow' }, more || {});
const sent = (log) => log.engine.flatMap(p => p.sources).map(s => s.counter + ':' + s.name + (s.resume ? '>' + s.resume.relFolder : '')).join(' ');

(async () => {
  console.log('\nCancel never stops an ingest on one press');
  {
    const blurred = [], asked = [];
    let answer = 'keep', stops = 0, starts = 0, pending = null, removed = 0;
    const c = vm.createContext({ console, Promise, setTimeout,
      S: { copying: true, sources: [{}], dests: [{}] },
      document: { getElementById: (id) => id === 'pf-ov' ? { remove: () => { removed++; } } : { blur: () => blurred.push(id) } },
      showRefusal: (spec) => { asked.push(spec); return answer === 'wait' ? new Promise(r => { pending = r; c._pfPending = r; }) : Promise.resolve(answer); },
      doCancelCopy: () => { stops++; }, startCopy: () => { starts++; }, updateBtn(){},
      window: { ingesto: { pauseCopy(){}, resumeCopy(){} } }, setPauseBadge(){},
    });
    vm.runInContext('var _stopAsking=false; var _pfPending=null;\n' + fns('onStartBtn', 'askStopIngest', 'dismissStopAsk', 'onPauseBtn'), c);

    c.onStartBtn(); await tick();
    ok(asked.length === 1 && stops === 0, 'a press on Cancel asks, and stops nothing');
    ok(blurred.includes('start-btn'), 'the button gives the keyboard back: Space and Enter no longer reach it');
    const spec = asked[0];
    ok(spec.focus === 0 && spec.buttons[0].value === 'keep' && spec.buttons[0].label === 'KEEP COPYING',
       'the question opens on KEEP COPYING: the same key pressed again keeps copying');
    ok(spec.buttons.length === 2 && spec.buttons[1].value === 'stop' && spec.buttons[1].label === 'STOP', 'STOP is the other button, and must be chosen');
    answer = 'dismiss'; c.onStartBtn(); await tick();
    ok(stops === 0, 'a click outside the question keeps copying');
    answer = 'stop'; c.onStartBtn(); await tick();
    ok(stops === 1, 'STOP stops the ingest');
    answer = 'wait'; const n = asked.length;
    c.onStartBtn(); c.onStartBtn(); c.onStartBtn(); await tick();
    ok(asked.length === n + 1, 'pressed three times, the question is asked once');
    // The ingest ends by itself while the question is on screen.
    c.S.copying = false; c.dismissStopAsk(); await tick();
    ok(removed === 1 && stops === 1, 'when the ingest ends, the question is taken down and stops nothing');
    c.onStartBtn(); await tick();
    ok(starts === 1, 'and the same button starts an ingest again');
    c.S.copying = true; answer = 'wait'; c.onStartBtn(); await tick();
    c.S.copying = false; pending('stop'); await tick();
    ok(stops === 1, 'STOP chosen after the ingest has ended stops nothing');
    c.S.copying = true; c.S.paused = false; c.onPauseBtn();
    ok(blurred.includes('pause-btn') && c.S.paused === true, 'Pause gives the keyboard back too, and still pauses');
  }

  console.log('\nthe question keeps the keyboard, on the button asked for');
  {
    let focused = null;
    const btn = (i) => ({ dataset: { i: String(i) }, onclick: null, focus: () => { focused = i; } });
    const btns = [btn(0), btn(1)];
    const ov = { className: '', innerHTML: '', id: '', style: {}, onclick: null, onkeydown: null, remove(){},
      querySelectorAll: (s) => s === '.pf-btn' ? btns : [],
      querySelector: (s) => { const m = /data-i="(\d+)"/.exec(s); return m ? btns[+m[1]] : null; } };
    const doc = { createElement: () => ov, body: { appendChild(){} }, getElementById: () => null, activeElement: null };
    const c = vm.createContext({ console, Promise, setTimeout, document: doc });
    vm.runInContext('var _pfPending=null; const PF_ICO={};\n' + fns('esc', 'showRefusal'), c);
    const p = c.showRefusal({ kind: 'warn', title: ['Stop this ingest?'], focus: 0, buttons: [{ label: 'KEEP COPYING', value: 'keep' }, { label: 'STOP', value: 'stop' }] });
    await tick(10);
    ok(focused === 0, 'KEEP COPYING has the keyboard when the question opens');
    doc.activeElement = btns[1]; let prevented = 0;
    ov.onkeydown({ key: 'Tab', shiftKey: false, preventDefault: () => { prevented++; } });
    ok(prevented === 1 && focused === 0, 'Tab on the last button comes back to the first: it never reaches the window behind');
    ov.onclick({ target: ov });
    ok(await p === 'dismiss', 'a click outside answers nothing: never the last button');
    focused = null; ov.onkeydown = null;
    c.showRefusal({ kind: 'block', title: ['x'], buttons: [{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }] });
    await tick(10);
    ok(focused === null && ov.onkeydown === null, 'a refusal that asks nothing takes the keyboard nowhere, as before');
  }

  console.log('\nthe kiosk: Start does not start twice, Cancel asks');
  {
    let starts = 0; const blurred = [];
    const on = { 'kiosk-run-ov': false, 'kiosk-result-ov': false };
    const S = { copying: false, _starting: false, dests: [{}], sources: [{}], copyDefaults: {} };
    const c = vm.createContext({ S, console,
      document: { getElementById: (id) => ({ value: 'x', disabled: false, blur: () => blurred.push(id), classList: { contains: () => !!on[id] } }) },
      cleanMeta: (v) => v, normPP: (v) => v, kioskShowResult(){}, startCopy: async () => { starts++; } });
    vm.runInContext(fns('kioskScreenUp', 'kioskStart'), c);
    await c.kioskStart();
    ok(starts === 1 && blurred.includes('k-start'), 'Start starts the card, and gives the keyboard back');
    on['kiosk-run-ov'] = true; await c.kioskStart();
    on['kiosk-run-ov'] = false; on['kiosk-result-ov'] = true; await c.kioskStart();
    ok(starts === 1, 'under the progress screen or the result screen, a key that reaches Start starts nothing');
    on['kiosk-result-ov'] = false; S.copying = true; await c.kioskStart();
    ok(starts === 1, 'nor during an ingest');
    // The real binding of the kiosk Cancel.
    const calls = [];
    const el = { blur: () => calls.push('blur') };
    const b = vm.createContext({ console, document: { querySelectorAll: (s) => s === '#krun-cancel' ? [el] : [{}] },
      askStopIngest: (stop) => calls.push('ask:' + (stop === b.kioskCancelCopy)), kioskCancelCopy: () => calls.push('STOPPED') });
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'scripts', 'bindings.js'), 'utf8');
    try { vm.runInContext(src, b); } catch (_) { /* the other bindings need the rest of the window */ }
    if (el.onclick) el.onclick.call(el, {});
    ok(calls.join() === 'blur,ask:true', 'the kiosk Cancel asks the same question, and stops nothing by itself (' + calls.join() + ')');
  }

  console.log('\nthe counter of each card of a start');
  {
    const c = vm.createContext({ Map, Set, Number, Math });
    vm.runInContext(fns('runCounters', 'runCounterOf', 'counterAfterRun'), c);
    const A = { path: '/A' }, B = { path: '/B' }, C = { path: '/C' };
    ok(c.runCounters(7, [A, B, C], new Map()).join() === '7,8,9', 'cards take the next numbers, in order');
    ok(c.runCounters(9, [B, C], new Map([['/B', { counter: 8 }]])).join() === '8,9', 'a resumed card keeps the number of its folder; the next card takes the next number');
    ok(c.runCounters(8, [A, B, C], new Map([['/B', { counter: 9 }]])).join() === '8,9,10', 'a number kept by a resumed card is not given to another');
    ok(c.runCounters(5, [A, B], new Map([['/A', { counter: null }]])).join() === '5,6', 'a resumed card whose folder holds no number takes one like any other');
    const run = { base: 9, counters: [8, 9, 10], sources: [B, C, A], resumed: ['/B'] };
    ok(c.counterAfterRun(run, [{ sourcePath: '/B' }, { sourcePath: '/C' }]) === 10, 'after the run the counter is one past the last NEW card that ran');
    ok(c.counterAfterRun(run, [{ sourcePath: '/B' }]) === 9, 'a resume alone does not move the counter');
    ok(c.counterAfterRun({ base: 5, counters: [8], sources: [B], resumed: ['/B'] }, [{ sourcePath: '/B' }]) === 5, 'even when its number is higher than the one the window shows');
    ok(c.counterAfterRun(run, [{ sourcePath: '/B' }, { sourcePath: '/C' }, { sourcePath: '/A' }]) === 11, 'every card that ran counts');
    ok(c.runCounterOf(run, '/C', 99) === 9 && c.runCounterOf(run, '/Z', 99) === 99 && c.runCounterOf(null, '/C', 99) === 99, 'the report asks for a card\'s counter by its path');
  }

  console.log('\nat Start, a stopped ingest of the card is found and offered');
  {
    const B = { path: '/B', name: 'B' }, C = { path: '/C', name: 'C' };
    const found = [{ destPath: '/d', relFolder: '008_B', card: 'B', started: '2026-12-03T10:00:00Z', counter: 8 },
                   { destPath: '/d', relFolder: '003_B', card: 'B', started: '2026-11-01T10:00:00Z', counter: 3 },
                   { destPath: '/d', relFolder: '005_X', card: 'X', started: '2026-12-03T11:00:00Z', counter: 5 }];
    let w = startWindow(state([B, C]), { found, answer: (spec) => spec.code === 'RESUME' ? 'resume' : 'cancel' });
    await w.ctx.startCopy();
    const q = w.log.asked.find(s => s.code === 'RESUME');
    ok(q && q.buttons.map(b => b.label).join() === 'RESUME,NEW INGEST,CANCEL' && /008_B/.test(q.cause) && !/003_B/.test(q.cause),
       'the most recent stop of a card of that name is offered: RESUME, NEW INGEST or CANCEL');
    ok(w.log.probes.length === 1 && w.log.probes[0].relFolder === '008_B' && w.log.probes[0].source.path === '/B', 'only after the engine said it can be resumed');
    ok(sent(w.log) === '008:B>008_B 009:C', 'RESUME: the card goes back into its folder with its counter, the next card follows (' + sent(w.log) + ')');
    ok(w.log.collision.length === 1 && w.log.collision[0].join() === '9', 'its folder is not taken for a counter already used; the other card is still checked');
    ok(w.ctx.S.run.resumed.join() === '/B' && w.ctx.S.run.counters.join() === '8,9', 'and the run knows which card resumes');

    w = startWindow(state([B, C]), { found, answer: (spec) => spec.code === 'RESUME' ? 'new' : 'cancel' });
    await w.ctx.startCopy();
    ok(sent(w.log) === '009:B 010:C', 'NEW INGEST: an ordinary start, new folders, new numbers (' + sent(w.log) + ')');

    w = startWindow(state([B, C]), { found, answer: () => 'cancel' });
    await w.ctx.startCopy();
    ok(w.log.engine.length === 0 && w.ctx.S._starting === false, 'CANCEL, or a click outside: nothing starts');

    // Found, but the engine says it cannot be resumed: RESUME is not offered,
    // and the window says why instead of starting into a refusal that would not.
    const busy = { ok: false, why: 'busy', reason: 'A file in it is still being written, by another program or another computer.',
                   file: 'DCIM/C1.MP4.ingesto-part', dest: 'D', absPath: '/d/008_B' };
    w = startWindow(state([B, C]), { found, probe: busy, answer: () => 'cancel' });
    await w.ctx.startCopy();
    let why = w.log.asked.find(s => s.code === 'PF-E12');
    ok(!w.log.asked.some(s => s.code === 'RESUME') && why && w.log.engine.length === 0,
       'a stop that cannot be resumed is not offered: the window says so, and CANCEL starts nothing');
    ok(why && why.title.join(' ') === 'This ingest cannot be resumed' && why.cause.includes(busy.reason) && why.cause.includes(busy.file) && why.cause.includes('008_B'),
       'it names the folder, the reason and the file');
    ok(why && why.buttons.map(b => b.label).join() === 'NEW INGEST,REVEAL FOLDER,CANCEL', 'NEW INGEST, REVEAL FOLDER or CANCEL');
    w = startWindow(state([B, C]), { found, probe: { ok: false, why: 'foreign', reason: 'x', file: 'a.txt', absPath: '/d/008_B' }, answer: (spec) => spec.code === 'PF-E12' ? 'new' : 'cancel' });
    await w.ctx.startCopy();
    ok(sent(w.log) === '009:B 010:C', 'NEW INGEST: an ordinary start, new folders, new numbers (' + sent(w.log) + ')');
    w = startWindow(state([B, C]), { found, probe: { ok: false, why: 'other-card' }, answer: () => 'cancel' });
    await w.ctx.startCopy();
    ok(w.log.asked.length === 0 && sent(w.log) === '009:B 010:C', 'the folder of another card of the same name: nothing is said, the ordinary start decides');

    w = startWindow(state([B, C], { kioskMode: true }), { found, answer: () => 'resume' });
    await w.ctx.startCopy();
    ok(w.log.finds === 0 && sent(w.log) === '009:B 010:C', 'the kiosk asks nothing: its operator only loads a card');
  }

  console.log('\na resume belongs to one start');
  {
    const B = { path: '/B', name: 'B' }, C = { path: '/C', name: 'C' };
    const ask = new Map([['/B', { relFolder: '008_B', counter: 8 }]]);
    // Resume, then "not enough space", then CANCEL.
    let w = startWindow(state([B, C]), { space: false });
    await w.ctx.startCopy(ask);
    ok(w.log.engine.length === 0, 'the start is called off');
    ok(!('_resume' in B) && Object.keys(B).join() === 'path,name', 'and nothing is left on the card');
    // The operator types another counter and presses Start: an ordinary start.
    w.ctx.S.counter = 20;
    const w2 = startWindow(w.ctx.S, {});
    await w2.ctx.startCopy();
    ok(sent(w2.log) === '020:B 021:C' && w2.ctx.S.counter === 20, 'the next Start is an ordinary one, with the counter typed (' + sent(w2.log) + ')');
    // Given by the Resume button, it is not asked again.
    w = startWindow(state([B, C]), { found: [{ destPath: '/d', relFolder: '008_B', card: 'B', started: 'x', counter: 8 }], answer: () => 'new' });
    await w.ctx.startCopy(ask);
    ok(!w.log.asked.some(s => s.code === 'RESUME') && sent(w.log) === '008:B>008_B 009:C', 'a card already resuming is not asked about');
  }

  console.log('\nthe end-of-ingest window offers Resume when it can settle everything');
  {
    const sum = extractFn(REND, 'showSummary');
    const block = sum.slice(sum.indexOf('// A stopped ingest the engine says can be resumed'), sum.indexOf('setupEjectButtons(R, G, { ok });'));
    const shown = {};
    const mk = (S, canceled, R) => { const c = vm.createContext({ S, canceled, R, Set, Array, document: { getElementById: (id) => (shown[id] = shown[id] || { style: {} }) } }); vm.runInContext(block, c); return S._resumeFrom; };
    const run = { base: 7, counters: [7, 8, 9], sources: [{ path: '/A' }, { path: '/B' }, { path: '/C' }] };
    const done = (p) => ({ sourcePath: p, canceled: false, success: true });
    const stop = (p) => ({ sourcePath: p, canceled: true, success: false, resumable: true, relFolder: '008_B' });
    const f = mk({ run }, true, [done('/A'), done('/A'), stop('/B'), stop('/B')]);
    ok(f && f.sourcePath === '/B' && f.relFolder === '008_B' && f.counter === 8, 'the stopped card, its folder, and the counter it had');
    ok(f && f.completed.join() === '/A' && shown['sum-resume'].style.display === '', 'the cards the run completed before it; Resume is shown');
    ok(mk({ run }, true, [{ sourcePath: '/A', canceled: false, success: false, errors: 3 }, stop('/B')]) === null && shown['sum-resume'].style.display === 'none',
       'not when another card of the run failed: it must not be dropped as "done"');
    ok(mk({ run }, true, [{ sourcePath: '/A', refused: true, success: false }, stop('/B')]) === null, 'nor when another card was refused');
    ok(mk({ run }, true, [done('/A'), { ...stop('/B'), resumable: false }]) === null, 'nor when the engine says the stop cannot be resumed');
    ok(mk({ run }, false, [done('/A'), done('/B')]) === null, 'nor on an ingest that was not stopped');
    ok(mk({ run: null }, true, [stop('/B')]) === null, 'nor after a retry, which is not a run of its own');
  }

  console.log('\nResume, from the end-of-ingest window');
  {
    const A = { path: '/A', name: 'A' }, B = { path: '/B', name: 'B' }, C = { path: '/C', name: 'C' };
    const from = () => ({ sourcePath: '/B', relFolder: '008_B', counter: 8, completed: ['/A'] });
    let w = startWindow(state([A, B, C], { _resumeFrom: from(), _clearSrcOnClose: true }), {});
    w.ctx.resumeStopped(); await tick(20);
    ok(w.ctx.S.sources.map(s => s.path).join() === '/B,/C', 'the completed card leaves the list; the stopped one and the one that was waiting stay');
    ok(sent(w.log) === '008:B>008_B 009:C', 'the stopped card resumes with its counter, the next one follows (' + sent(w.log) + ')');
    ok(w.ctx.S._resumeFrom === null && w.ctx.S._clearSrcOnClose === false, 'the offer is used once');
    w.ctx.resumeStopped(); await tick(20);
    ok(w.log.engine.length === 1, 'a second press does nothing');
    // The card was taken out of the list in the meantime.
    let toasts = 0, closed = 0;
    w = startWindow(state([A, C], { _resumeFrom: from() }), { ctx: { showToast: () => { toasts++; },
      document: { getElementById: () => ({ value: '', style: {}, classList: { add(){}, remove: () => { closed++; } } }) } } });
    w.ctx.resumeStopped(); await tick(20);
    ok(toasts === 1 && closed === 0 && w.log.engine.length === 0 && w.ctx.S._resumeFrom !== null, 'the card is no longer loaded: said so, and the window stays');
    // During an ingest.
    w = startWindow(state([A, B, C], { _resumeFrom: from(), copying: true }), {});
    w.ctx.resumeStopped(); await tick(20);
    ok(w.log.engine.length === 0 && w.ctx.S.sources.length === 3, 'never during an ingest');
    // The offer goes with its window.
    const S = { _resumeFrom: from(), _clearSrcOnClose: false };
    const c = vm.createContext({ S, document: { getElementById: () => ({ classList: { remove(){} } }) }, clearSources(){} });
    vm.runInContext(fns('closeSummary'), c); c.closeSummary();
    ok(S._resumeFrom === null, 'closing the window withdraws the offer (the next Start makes it again)');
  }

  console.log('\nwhen a run ends: the counter, the question, the records');
  {
    const run = (R, S) => {
      const seen = { built: 0, dismissed: 0 };
      S = Object.assign({ copying: true, counter: 9, historyLocal: true, kioskMode: false,
        run: { base: 9, counters: [8, 9], resumed: ['/B'], sources: [{ path: '/B' }, { path: '/C' }], report: { any: true } }, sources: [] }, S || {});
      const c = vm.createContext({ console, Promise, Set, Map, Math, Array, Number, S,
        dismissStopAsk: () => { seen.dismissed++; }, setIngestLock(){}, tfExit(){}, renderCounter(){}, updateBtn(){}, persistPrefs(){},
        window: { ingesto: { setPowerBlock(){} } },
        buildRunRecords: () => { seen.built++; return {}; }, keepLocalHistory: async () => {}, updateReports: async () => {},
        refreshSessionLog(){}, renderHistorySettings(){}, sendIngestNotification: async () => {}, addSummaryNote(){},
        runPostHook(){}, runHandoff(){}, renderSummaryNotes(){}, playIngestSound(){}, showEngineRefusal(){}, showSummary(){}, kioskAfterIngest(){} });
      vm.runInContext(fns('runCounterOf', 'counterAfterRun', 'onComplete'), c);
      c.onComplete(R);
      return Object.assign(seen, { counter: S.counter });
    };
    const r = run([{ sourcePath: '/B', success: true }, { sourcePath: '/C', success: true }]);
    ok(r.counter === 10 && r.built === 1, 'a resume and a new card: the counter is one past the new card (' + r.counter + ')');
    ok(r.dismissed === 1, 'the question "Stop this ingest?" is taken down when the ingest ends by itself');
    ok(run([{ sourcePath: '/B', success: true }]).counter === 9, 'a resume alone leaves the counter where it was');
    const refused = run([{ sourcePath: '/B', refused: true }, { sourcePath: '/C', refused: true }]);
    ok(refused.counter === 9 && refused.built === 0, 'a start refused altogether takes no counter and leaves no record');
    const plain = run([{ sourcePath: '/x', success: true }], { counter: 7, run: { base: 7, report: { any: true } } });
    ok(plain.counter === 8, 'a run that froze no counters (an older path) still advances by its cards');

    // The same at the end of a retry: the real recopyFailed, one group to redo.
    let d = 0, shown = 0;
    const S2 = { copying: false, recopyCanceled: false, proDoubleRead: false,
      _failedGroups: [{ sourcePath: '/c', sourceName: 'A', destPath: '/d/001_A', destName: '001_A', mode: 'slow', files: ['x.mp4'], destRelMap: {}, quarantined: [], _pro: {} }] };
    const c2 = vm.createContext({ S: S2, console, Promise, Array, Object, Math,
      dismissStopAsk: () => { d += S2.copying ? 1 : 100; },   // must be taken down while the retry is still "copying"
      document: { getElementById: () => ({ classList: { add(){}, remove(){} }, style: {} }) },
      window: { ingesto: { setPowerBlock(){}, recopyFailed: async () => [{ success: true, sourcePath: '/c', destPath: '/d/001_A', errors: 0 }] } },
      updateBtn(){}, setIngestLock(){}, tfInitFromGroups(){}, tfExit(){}, setCenterView(){}, resetSpark(){}, tfEnter(){},
      showSummary: () => { shown++; }, refreshSessionLog(){}, showToast(){} });
    vm.runInContext(extractFn(REND, 'recopyFailed'), c2);
    try { await c2.recopyFailed(); } catch (e) { console.log('    (retry stand-in: ' + e.message + ')'); }
    ok(d === 1, 'and when a retry ends: the question does not stay over its result');
  }

  console.log('\nthe records of a run');
  {
    const c = vm.createContext({ console, Date, String, Array, Set, Number, Math, S: { dests: [], sources: [] },
      padCounter: (n) => String(n).padStart(3, '0'), driveNameOf: () => 'D', reportModeLabel: () => 'Secure', reportModeClass: () => 'm-secure',
      reportErrEntry: (e) => e, REPORT_ERR_MAX: 20 });
    vm.runInContext(fns('runCounterOf', 'buildRunRecords'), c);
    const run = { base: 9, counters: [8, 9, 10], counterWidth: 3, report: { html: true, full: true },
      sources: [{ path: '/B', name: 'B' }, { path: '/C', name: 'C' }, { path: '/E', name: 'E' }], dests: [{ path: '/d', name: 'D' }] };
    const res = (o) => Object.assign({ success: true, errors: 0, errorList: [], failedFiles: [], unstableFiles: [], totalFiles: 5, totalBytes: 50, relFolder: 'f', fileList: [] }, o);
    const recs = c.buildRunRecords([
      res({ sourcePath: '/B', sourceName: 'B', resumed: true, relFolder: '008_B' }),
      res({ sourcePath: '/C', sourceName: 'C', refused: true, success: false, errors: 1, errorList: [{ file: '(pre-flight)', error: 'x', phase: 'setup' }] }),
      res({ sourcePath: '/E', sourceName: 'E', relFolder: '010_E' })], 9, run).newRecs;
    ok(recs.length === 2 && recs.map(r => r.card).join() === 'B,E', 'a card the engine refused wrote nothing: it gets no line, even among cards that ran');
    ok(recs[0].n === '008' && recs[1].n === '010', 'each line carries the counter its card had, whatever the cards around it (' + recs.map(r => r.n).join() + ')');
    ok(recs[0].resumed === true && recs[0].result === 'OK · resumed' && recs[1].resumed === undefined && recs[1].result === 'OK', 'the line of a resume says it is one');
  }

  console.log('\na resumed ingest is one line, not two');
  {
    const { isStoppedRecordOf, dropResumedStops } = require('../src/shared/records');
    const stop = { n: '008', card: 'B', folder: '008_B', result: 'canceled' };
    const res  = { n: '008', card: 'B', folder: '008_B', result: 'OK · resumed', resumed: true };
    ok(isStoppedRecordOf(stop, res), 'the record of the stop is the one a resume replaces');
    ok(!isStoppedRecordOf(stop, { ...res, resumed: false }) && !isStoppedRecordOf(stop, { ...res, folder: '009_B' }) &&
       !isStoppedRecordOf(stop, { ...res, card: 'C' }) && !isStoppedRecordOf({ ...stop, result: 'OK' }, res) &&
       !isStoppedRecordOf({ ...stop, folder: '' }, { ...res, folder: '' }),
       'never another card, another folder, a record that was not a stop, or an ingest that was not a resume');
    const kept = dropResumedStops([{ n: '007', card: 'A', folder: '007_A', result: 'OK' }, stop, { n: '003', card: 'B', folder: '003_B', result: 'canceled' }], [res]);
    ok(kept.length === 2 && kept.every(k => k !== stop), 'the other lines of the report stay, another stop of the same card included');

    // The reports on the drives: the real updateReports, reading back a report that holds the stop.
    const written = [];
    const uc = vm.createContext({ console, Promise, Array, S: { dests: [] }, esc: (x) => x, showToast(){},
      buildReportHtml: async (created, now, p, records) => JSON.stringify(records), buildReportCsv: () => '', buildReportJson: () => '',
      window: { IngestoShared: require('../src/shared/records'), ingesto: {
        reportRead: async () => ({ created: 'c', records: [{ n: '007', card: 'A', folder: '007_A', result: 'OK' }, stop] }),
        reportWrite: async (p, html) => { written.push(JSON.parse(html)); return true; }, reportWriteNamed: async () => true } } });
    vm.runInContext(extractFn(REND, 'updateReports') + '\n' + extractFn(REND, 'reportPathOn'), uc);
    await uc.updateReports([], 9, {}, { RP: { html: true }, runDests: [{ path: '/d', name: 'D' }], newRecs: [res], isoNow: 'n' });
    ok(written.length === 1 && written[0].length === 2 && written[0].map(r => r.result).join('|') === 'OK|OK · resumed', 'the report on the drive shows the card once, resumed');

    // The history of this computer: replaced on a drive they share, kept otherwise.
    const LH = require('../src/main/local-history');
    const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'ingesto-hist-'));
    const D = [{ name: 'D', path: '/d' }], E = [{ name: 'E', path: '/e' }];
    LH.append(ud, [{ ts: 1000, rec: { n: '007', card: 'A', folder: '007_A', result: 'OK' }, dests: D },
                   { ts: 1500, rec: stop, dests: E },      // the same name, stopped weeks ago on another drive
                   { ts: 2000, rec: stop, dests: D }]);
    LH.append(ud, [{ ts: 3000, rec: res, dests: D }]);
    const e = LH.readEntries(ud);
    ok(e.length === 3 && e.map(x => x.ts).join() === '1000,1500,3000', 'in the history of this computer too, and only the stop on a drive the resume used (' + e.map(x => x.ts).join() + ')');
    fs.rmSync(ud, { recursive: true, force: true });
  }

  console.log('\nthe result of a resumed card is translated, whatever comes with it');
  for (const [lang, file] of [['fr', 'fr.js'], ['zh-CN', 'zh-CN.js']]) {
    const store = { 'ingesto-language': lang };
    const window = {};
    const ctx = vm.createContext({ window, document: { readyState: 'complete', documentElement: {}, body: null, getElementById: () => null, addEventListener(){} },
      localStorage: { getItem: k => store[k], setItem(){} }, navigator: { language: lang }, Map, Set, RegExp, String, Object, MutationObserver: function () {} });
    window.confirm = () => {}; window.alert = () => {};
    const dir = path.join(__dirname, '..', 'src', 'renderer');
    vm.runInContext(fs.readFileSync(path.join(dir, 'lang', file), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(dir, 'i18n.js'), 'utf8'), ctx);
    const t = window.INGESTO_I18N.t;
    const left = ['OK · resumed', 'OK · read-back may have come from memory · resumed', 'OK · card re-read came from memory · resumed',
                  'Stop this ingest?', 'KEEP COPYING', 'STOP', 'RESUME', 'NEW INGEST', 'Resume',
                  'An ingest of this card', 'was stopped here', 'This ingest cannot', 'be resumed',
                  'RESUMING', 'Resuming', 'Already copied, read for the check', '7 of 12 files already copied', '1 of 12 files already copied',
                  ...Object.values(require('../src/main/engine').RESUME_REFUSED)]
      .filter(s => t(s) === s || /resumed/.test(t(s)));
    ok(left.length === 0, `${lang}: nothing stays in English` + (left.length ? ': ' + left.join(' | ') : ''));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
