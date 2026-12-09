#!/usr/bin/env node
// The picture profile: {pp}.
//
// A free-text field beside the camera model (SLog3, DLog, VLog, LogC4...) and
// a template variable that puts it in the folder name.
//
// The danger is not the field, it is the variable. Every free-text token in a
// template is also read BACK out of a folder name by makeCounterMatcher(),
// which decides the next free counter. A token the matcher does not know falls
// through to its literal branch, the pattern then matches nothing at all, the
// scan answers "next = 001" for ever, and the next card is written on top of
// the first. That is the whole reason this suite exists, and the round-trip
// section below is the part of it that matters.
//
// The rest checks the plumbing: what the operator types has to arrive at the
// engine, in the shooting note, in the report, and in the handoff document. A
// field that is typed and then dropped is worse than no field at all, because
// the operator believes the information was recorded.
//
//   node scripts/test-picture-profile.js
//
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const MAIN = require('./lib/source').ENGINE;
const REND = require('./lib/source').RENDERER;
// Folder names and source kinds live in src/shared since 2.10.2 (one copy for
// the engine and the window).
const SHARED = ['folder-names.js', 'sources.js']
  .map(f => fs.readFileSync(path.join(__dirname, '..', 'src', 'shared', f), 'utf8')).join('\n');
const SHARED_API = Object.assign({}, require('../src/shared/folder-names'), require('../src/shared/sources'));

function extractConst(src, name, where) {
  const m = src.match(new RegExp(`^const ${name} = .*;$`, 'm'));
  if (!m) throw new Error(`const ${name} not found in ${where}`);
  return m[0];
}
function extractFn(src, name, where) {
  let start = src.indexOf(`async function ${name}(`);
  if (start < 0) start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`function ${name} not found in ${where}`);
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error(`unbalanced braces in ${name} (${where})`);
}

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ok   ' + l); } else { fail++; console.log('  FAIL ' + l); } };

// ── The engine ──────────────────────────────────────────────────────────────
const eng = vm.createContext({ console });
vm.runInContext([
  extractConst(SHARED, 'CLOCK_TOKENS',      'src/shared'),
  extractFn(SHARED, 'asciiFold', 'src/shared'),
  extractFn(SHARED, 'resolveTemplateVars', 'src/shared'),
  extractFn(SHARED, 'cleanSegment',        'src/shared'),
  extractFn(SHARED, 'buildFolderSegments', 'src/shared'),
  extractFn(SHARED, 'buildFolderName',     'src/shared'),
  extractFn(SHARED, 'templateSegments',    'src/shared'),
  extractFn(SHARED, 'makeCounterMatcher',  'src/shared'),
  extractFn(SHARED, 'structuralLevelPatterns', 'src/shared'),
].join('\n'), eng);

// ── The interface ───────────────────────────────────────────────────────────
// The defaults are empty: the card's own values are the only input, exactly as
// they are once a card has been loaded and its fields filled.
const ren = vm.createContext({
  console,
  S: { counter: 7, counterWidth: 3, copyDefaults: { operator:'', camera:'', pp:'', note:'' } },
  COUNTER_WIDTHS: [2, 3, 4],
  document: { getElementById: () => null },
  window: { IngestoShared: SHARED_API },
});
vm.runInContext(extractFn(REND, 'padCounter',     'index.html'), ren);
vm.runInContext(['normPP', 'profileOf', 'resolveTplSegs'].map(n => extractFn(REND, n, 'index.html')).join('\n'), ren);

const CLOCK = new Date(2026, 0, 5, 3, 4, 5);
const CARD = (over) => Object.assign(
  { counter: '007', name: 'A001', cameraman: 'noar', camera: 'FX6', pp: 'SLog3' }, over);
const engName = (tpl, over) => eng.buildFolderName(tpl, CARD(over), CLOCK);
const renSegs = (tpl, over) => {
  const c = CARD(over);
  return ren.resolveTplSegs(tpl, { name: c.name, operator: c.cameraman, camera: c.camera, pp: c.pp },
                            0, CLOCK).join('/');
};

console.log('\nthe profile lands in the folder name');
{
  ok(engName('{counter}_{cardname}_{pp}') === '007_A001_SLOG3', 'at the end of the name, in capitals whatever was typed');
  ok(engName('{pp}_{counter}') === 'SLOG3_007', 'at the start of it');
  ok(engName('{counter}_{camera}_{pp}') === '007_FX6_SLOG3', 'next to the camera model');
  ok(eng.buildFolderSegments('{pp}/{counter}_{cardname}', CARD(), CLOCK).join('/') === 'SLOG3/007_A001',
     'and as a subfolder level of its own');
}

console.log('\none form, whatever was typed');
{
  // A profile is an acronym and everyone writes it differently. Left as typed,
  // the same shoot gets SLOG3 on one card and SLog3 on the next: two folders
  // for one thing, and a script routing on the name has to guess.
  const npp = vm.createContext({ console });
  vm.runInContext(extractFn(REND, 'normPP', 'index.html'), npp);
  const n = npp.normPP;
  ok(n('SLog3') === 'SLOG3', 'capitals');
  ok(n('s-log3') === 'SLOG3', 'a dash is dropped');
  ok(n('S Log 3') === 'SLOG3', 'so are spaces');
  ok(n('d.log2') === 'DLOG2', 'and a dot');
  ok(n('  hlg  ') === 'HLG', 'padding disappears');
  ok(n('C-Log') === 'CLOG', 'C-Log is CLOG');
  ok(n('Rec.709') === 'REC709', 'Rec.709 is REC709');
  ok(n('') === '' && n(null) === '' && n(undefined) === '', 'nothing stays nothing');
  ok(n('S/Log3') === 'SLOG3', 'a separator cannot survive it either');
  ok(n('..') === '' && n('   ') === '', 'a value made only of punctuation comes out empty');
  ok(n(n('S-Log3')) === n('S-Log3'), 'and applying it twice changes nothing');
  // The caret. sanitizePP fires on a case-only change, where nothing is
  // removed, which sanitizeMeta never could: a caret at position 0 must not be
  // thrown to the end of the value by a test that reads 0 as "no caret".
  {
    const box = vm.createContext({ console, String, Math });
    vm.runInContext(extractFn(REND, 'normPP', 'index.html'), box);
    vm.runInContext(extractFn(REND, 'sanitizePP', 'index.html'), box);
    const field = (value, caret) => { let at = -1;
      return { value, selectionStart: caret, setSelectionRange(a){ at = a; }, get caretAt(){ return at; } }; };
    const f0 = field('slog3', 0); box.sanitizePP(f0);
    ok(f0.value === 'SLOG3' && f0.caretAt === 0, 'a caret at the start stays at the start');
    const f3 = field('slog3', 3); box.sanitizePP(f3);
    ok(f3.value === 'SLOG3' && f3.caretAt === 3, 'a caret in the middle stays where it was');
    const fr = field('s-log3', 2); box.sanitizePP(fr);
    ok(fr.value === 'SLOG3' && fr.caretAt === 1, 'and moves back only by what was removed');
    const fn = field('SLOG3', 2); box.sanitizePP(fn);
    ok(fn.value === 'SLOG3' && fn.caretAt === -1, 'a value already in form is left completely alone');
  }
  // Applied at the field AND on the way to the engine: a value that arrived by
  // another door (an imported settings file, an old preferences file) is not
  // allowed to put a lower-case folder on the drive.
  ok(/pp:\s*profileOf\(x, globalPP\)/.test(REND.slice(REND.indexOf('sources:    S.sources.map('),
                                       REND.indexOf('sources:    S.sources.map(') + 420)),
     'the frozen run list applies it (profileOf, run below)');
  ok(/pp:\s*profileOf\(s, globalPP\)/.test(REND.slice(REND.indexOf('cameraman: s.operator || globalOp'),
                                       REND.indexOf('cameraman: s.operator || globalOp') + 260)),
     'and so does the payload handed to the engine');
  { const c = vm.createContext({});
    vm.runInContext(extractFn(REND, 'normPP', 'index.html') + '\n' + extractFn(REND, 'profileOf', 'index.html'), c);
    ok(c.profileOf({ pp:'s-log 3' }, 'VLOG') === 'SLOG3' && c.profileOf({ pp:'' }, 'v-log') === 'VLOG',
       'profileOf: the card value, else the default, always normalised');
    ok(c.profileOf({ pp:'SLOG3', _camAudio:true }, 'VLOG') === '', 'and none for an audio recorder, whatever the default'); }
  // The suggestions have to be in the form the folders will carry, or picking
  // one from the menu and typing the same thing by hand give two answers.
  // Since 2.8.0 they are the Profile menu, grouped by manufacturer.
  const g0 = REND.indexOf('const PP_GROUPS = ['), g1 = REND.indexOf('const PP_COLUMNS = ');
  const c1 = REND.indexOf('\n', g1);
  const menu = vm.createContext({});
  vm.runInContext(REND.slice(g0, c1).replace(/^const /gm, 'var '), menu);
  const groups = menu.PP_GROUPS || [], cols = menu.PP_COLUMNS || [];
  const opts = groups.flatMap(g => g[1].map(e => e[1]));
  ok(opts.length >= 12, `the profile menu was read (${opts.length} profiles)`);
  ok(opts.every(o => n(o) === o), 'every value is already in that form: ' + opts.join(' '));
  ok(new Set(opts).size === opts.length, 'and none is offered twice');
  for (const must of ['SLOG3', 'VLOG', 'CLOG', 'HLG', 'LOGC4', 'REC709'])
    ok(opts.includes(must), `${must} is offered`);
  // A group missing from the columns would never be shown at all.
  const placed = cols.flat();
  ok(groups.every(g => placed.includes(g[0])) && placed.length === groups.length,
     'every manufacturer group has its place in the menu, once');
}

console.log('\nan empty profile leaves no orphan separator behind');
{
  // The operator who never fills the field must not get "007_A001_" or
  // "_007_A001" on every destination for the rest of the shoot.
  ok(engName('{counter}_{cardname}_{pp}', { pp: '' }) === '007_A001', 'trailing separator is trimmed');
  ok(engName('{pp}_{counter}_{cardname}', { pp: '' }) === '007_A001', 'leading separator is trimmed');
  ok(engName('{counter}_{pp}_{cardname}', { pp: '' }) === '007_A001', 'and a separator run in the middle collapses');
  ok(eng.buildFolderSegments('{pp}/{counter}', CARD({ pp: '' }), CLOCK).join('/') === '007',
     'a subfolder level that resolves to nothing disappears instead of being created empty');
  ok(engName('{counter}_{cardname}_{pp}', { pp: '   ' }) === '007_A001', 'spaces alone count as nothing');
  ok(engName('{counter}_{cardname}_{pp}', { pp: null }) === '007_A001', 'so does a card that carries no field at all');
  ok(engName('{counter}_{cardname}_{pp}', { pp: undefined }) === '007_A001', 'and one where it is undefined');
}

console.log('\na separator typed into the profile never creates a subfolder');
{
  // Same rule as the card name and the operator: a "/" only ever means a new
  // level when the TEMPLATE has it. A profile typed as "S/Log3" that split the
  // path would push the counter out of the card's own folder.
  ok(eng.buildFolderSegments('{counter}_{pp}', CARD({ pp: 'S/Log3' }), CLOCK).length === 1,
     'a forward slash stays inside one level');
  // The engine applies the rule itself, as a last line before the folder is
  // created: a value that got here without passing the field is normalised
  // rather than written as it stands.
  ok(engName('{counter}_{pp}', { pp: 'S/Log3' }) === '007_SLOG3', 'and the separator is dropped, not kept');
  ok(engName('{counter}_{pp}', { pp: 's log 3' }) === '007_SLOG3', 'so are spaces, in the engine itself');
  ok(eng.buildFolderSegments('{counter}_{pp}', CARD({ pp: 'S\\Log3' }), CLOCK).length === 1,
     'a backslash does not split it either');
}

console.log('\nthe preview shows exactly what the engine will create');
{
  for (const tpl of ['{counter}_{cardname}_{pp}', '{pp}/{counter}_{cardname}',
                     '{camera}_{pp}_{counter}', '{counter}_{operator}_{camera}_{pp}',
                     '{pp}_{pp}_{counter}', '{YYYY}{MM}{DD}/{pp}/{counter}']) {
    for (const profile of ['SLog3', '', 'S/Log3', 'VLog']) {
      const a = eng.buildFolderSegments(tpl, CARD({ pp: profile }), CLOCK).join('/');
      const b = renSegs(tpl, { pp: profile });
      ok(a === b, `${tpl} with ${JSON.stringify(profile)} → ${a === b ? (a || '(nothing)') : `engine "${a}" vs preview "${b}"`}`);
    }
  }
}

console.log('\nTHE ONE THAT MATTERS: the counter is still read back out of the name');
{
  // With {pp} absent from the VAR set in makeCounterMatcher(), every one of
  // these returns null: the scan finds no card on the drive, restarts at 001,
  // and the next ingest is written over the previous one.
  const cases = [
    '{pp}_{counter}',
    '{counter}_{pp}',
    '{pp}_{counter}_{cardname}',
    '{counter}_{cardname}_{pp}',
    '{camera}_{pp}_{counter}',
    '{counter}_{operator}_{camera}_{pp}',
    '{pp}_{cardname}_{counter}_{operator}',
  ];
  for (const tpl of cases) {
    const name = engName(tpl);
    const got = eng.makeCounterMatcher(tpl).extract(name);
    ok(got === 7, `${tpl} → "${name}" → counter ${got === 7 ? '7' : String(got) + ' (expected 7)'}`);
  }
  // And with the field left empty, which is the folder most operators will
  // actually have on the drive.
  for (const tpl of cases) {
    const name = eng.buildFolderName(tpl, CARD({ pp: '' }), CLOCK);
    const got = eng.makeCounterMatcher(tpl).extract(name);
    ok(got === 7, `${tpl} with no profile → "${name}" → counter ${got === 7 ? '7' : String(got) + ' (expected 7)'}`);
  }
  // A folder from a DIFFERENT card must not be read as this one's counter.
  const m = eng.makeCounterMatcher('{pp}_{counter}_{cardname}');
  ok(m.extract('SLog3_012_B002') === 12, 'a later reel gives its own number back');
  ok(m.extract('VLog_003_C003') === 3, 'whatever profile it was shot on');
}

console.log('\na profile subfolder level is still counted as a card level');
{
  // structuralLevelPatterns() marks the levels built from the CLOCK or from
  // fixed text, which are never cards. A level the operator fills in is not one
  // of them. If {pp} were mistaken for a structural level, a card sitting under
  // it would be skipped by the scan and the counter would restart.
  ok(eng.structuralLevelPatterns('{pp}/{counter}_{cardname}').length === 0,
     'a profile level is not read as structure');
  ok(eng.structuralLevelPatterns('{YYYY}/{pp}/{counter}').length === 1,
     'the year beside it still is, and only it');
  ok(eng.structuralLevelPatterns('DAY1/{pp}/{counter}').length === 1,
     'so is a level of fixed text');
}

console.log('\nthe profile is in the shooting note');
{
  // The note is the one artefact that stays with the footage and is read by a
  // human months later. A profile typed at ingest and missing from it would
  // have to be guessed from the picture.
  // The note is markdown and its header a list of bold labels. The block that
  // writes it is the one where the title is followed by a blank line;
  // isShootingNote() also names '# ' + NOTE_HEADER, but only to read it.
  const noteAt = MAIN.indexOf("'# ' + NOTE_HEADER, ''");
  const note = MAIN.slice(noteAt, noteAt + 1300);
  ok(noteAt > 0, 'the markdown note block was found');
  // Since 2.9.0 the labels go through the main process's dictionary
  // (i18n.t), so the note is in the language of the interface.
  ok(/'- \*\*' \+ i18n\.t\('Profile:'\) \+ '\*\* '\s*\+\s*mdEscapeText\(source\.pp/.test(note), 'the note writes a Profile line from source.pp');
  ok(note.includes("'Unknown'"), 'and says Unknown rather than leaving it blank');
  const labels = [...note.matchAll(/'- \*\*' \+ i18n\.t\('([A-Za-z]+):'\)/g)].map(m => m[1]);
  ok(['Date','Counter','Card','Operator','Camera','Profile'].every(l => labels.includes(l)),
     'every header line is there: ' + labels.join('|'));
}

console.log('\nthe profile survives the run payload, frozen at START');
{
  // S.run is built at START and everything written afterwards reads from it.
  // A field present in the live list but absent from the frozen one would be
  // in the preview and missing from the report.
  const start = REND.indexOf('sources:    S.sources.map(');
  ok(start > 0, 'the frozen source list was found');
  const frozen = REND.slice(start, start + 420);
  ok(/pp:\s*profileOf\(x, globalPP\)/.test(frozen),
     'it carries the profile, normalised, with the same global fallback the engine gets');
  ok(/operator: x\.operator \|\| globalOp/.test(frozen) && /camera:   x\.camera   \|\| globalCam/.test(frozen),
     'and the operator and the camera fall back the same way');

  // And the list handed to the engine falls back to the global field.
  const s2 = REND.indexOf('cameraman: s.operator || globalOp');
  ok(s2 > 0, 'the engine payload was found');
  const payload = REND.slice(s2, s2 + 260);
  ok(/pp:\s*profileOf\(s, globalPP\)/.test(payload),
     'the card value wins, the global field is the fallback, and the rule is applied once more here');
  ok(/const globalPP\s*=\s*S\.copyDefaults\.pp;/.test(REND),
     'and that fallback is the default the next card starts from');
}

console.log('\nthe frozen list and the engine payload describe the SAME card');
{
  // Two lists are built from S.sources at START: the one handed to the engine,
  // which decides the folder on the drive, and the frozen one the report, the
  // phone notification and the handoff document are written from. They are
  // written a hundred lines apart and they used to disagree: the engine fell
  // back to the global Operator / Camera / Picture profile fields, the frozen
  // list did not. A card is "customised" the moment anything on it is edited,
  // a note included, and a customised card stops receiving the global fields.
  // So a note plus the global fields produced a folder carrying the operator,
  // the camera and the profile, and a report and a handoff document saying all
  // three were empty.
  //
  // Both expressions are taken FROM THE SOURCE and run side by side, so this
  // cannot be satisfied by a comment claiming they match.
  const takeMap = (needle) => {
    const at = REND.indexOf(needle);
    if (at < 0) throw new Error('not found: ' + needle);
    const start = REND.indexOf('(', REND.indexOf('=>', at));
    let depth = 0;
    for (let j = start; j < REND.length; j++) {
      if (REND[j] === '(') depth++;
      else if (REND[j] === ')') { depth--; if (depth === 0) return REND.slice(start, j + 1); }
    }
    throw new Error('unbalanced: ' + needle);
  };
  const frozenExpr = takeMap('sources:    S.sources.map(x =>');
  const engineExpr = takeMap('const sources=S.sources.map((s,i)=>');

  const box = vm.createContext({ console, Object, String, Number, Array });
  vm.runInContext(extractFn(REND, 'normPP', 'index.html'), box);
  vm.runInContext(extractFn(REND, 'profileOf', 'index.html'), box);
  vm.runInContext(extractFn(REND, 'padCounter', 'index.html'), box);
  box.COUNTER_WIDTHS = [2, 3, 4];
  box.S = { counter: 7, counterWidth: 3, run: { base: 7, counters: [7], counterWidth: 3 } };
  box.resume = new Map();
  vm.runInContext(`var frozenOf = (x, globalOp, globalCam, globalPP) => ${frozenExpr};`, box);
  vm.runInContext(`var engineOf = (s, i, globalOp, globalCam, globalPP) => ${engineExpr};`, box);

  const CASES = [
    ['nothing on the card, everything global',
     { path:'/c', name:'A001', operator:'', camera:'', pp:'', note:'' }, 'Noar', 'FX6', 'SLOG3'],
    ['a note typed on the card, which makes it customised',
     { path:'/c', name:'A001', operator:'', camera:'', pp:'', note:'day 2' }, 'Noar', 'FX6', 'SLOG3'],
    ['the card overrides all three',
     { path:'/c', name:'A001', operator:'Ana', camera:'FX3', pp:'VLOG', note:'' }, 'Noar', 'FX6', 'SLOG3'],
    ['the card overrides one of them',
     { path:'/c', name:'A001', operator:'', camera:'FX3', pp:'', note:'' }, 'Noar', 'FX6', 'SLOG3'],
    ['nothing anywhere',
     { path:'/c', name:'A001', operator:'', camera:'', pp:'', note:'' }, '', '', ''],
    ['a profile that still has to be normalised',
     { path:'/c', name:'A001', operator:'', camera:'', pp:'s-log 3', note:'' }, '', '', 'd.log2'],
    ['an audio recorder, with a default profile',
     { path:'/c', name:'ZOOM', operator:'', camera:'', pp:'', note:'', _camAudio:true }, 'Noar', 'F6', 'SLOG3'],
  ];
  for (const [label, card, gOp, gCam, gPP] of CASES) {
    const a = box.frozenOf(card, gOp, gCam, gPP);
    const b = box.engineOf(card, 0, gOp, gCam, gPP);
    ok(a.pp === b.pp, `${label}: profile — frozen "${a.pp}" vs engine "${b.pp}"`);
    ok(a.operator === b.cameraman, `${label}: operator — frozen "${a.operator}" vs engine "${b.cameraman}"`);
    ok(a.camera === b.camera, `${label}: camera — frozen "${a.camera}" vs engine "${b.camera}"`);
  }
  // And the global fields have to be read ABOVE the freeze, or the frozen list
  // cannot use them at all.
  const startAt = REND.indexOf('S.copying=true;updateBtn();');
  const freezeAt = REND.indexOf('  S.run = {', startAt);
  ok(startAt > 0 && freezeAt > startAt, 'the freeze was found');
  ok(REND.slice(startAt, freezeAt).includes("S.copyDefaults.pp"),
     'the default profile is read before the run is frozen');
}

console.log('\nthe profile is in the report, all three formats');
{
  const csvHead = REND.slice(REND.indexOf("const head=['#','Date'"), REND.indexOf("const head=['#','Date'") + 260);
  ok(csvHead.includes("'Profile'"), 'the CSV has a Profile column');
  const csvRow = REND.slice(REND.indexOf('return [r.n,r.date,r.card,r.folder'), REND.indexOf('return [r.n,r.date,r.card,r.folder') + 200);
  ok(/r\.pp\s*\|\|\s*''/.test(csvRow), 'and fills it');
  // The CSV header and its row must have the SAME number of cells, or every
  // column after Profile is shifted by one and the sheet is wrong throughout.
  const headCells = (csvHead.match(/'[^']*'/g) || []).length;
  const rowCells  = csvRow.replace(/fmtSize\([^)]*\)/g, 'X').replace(/num\([^)]*\)/g, 'X')
                          .replace(/fmtReportDur\([^)]*\)/g, 'X');
  ok(headCells >= 20, `the header row was read (${headCells} columns)`);
  ok(/r\.pp/.test(rowCells) && /'Profile'/.test(csvHead), 'header and row both name it');

  ok(/pp:\s*src\.pp\s*\|\|\s*''/.test(REND), 'the report record carries the profile');
  ok(/pp:\s*r\.pp\s*\|\|\s*''/.test(REND), 'and so does the slim record embedded in the HTML report');
  ok(/r\.pp\?`<div class="c-path">\$\{escH\(r\.pp\)\}<\/div>`/.test(REND),
     'the HTML report shows it under the camera, and escapes it');
}

console.log('\nthe profile is in the handoff document');
{
  const ctx = vm.createContext({ ...require('../src/shared/modes'), console, Set, Map, Math, Date, Array, String, Number, JSON,
                                 S: { appVersion: 'test' } });
  vm.runInContext(extractFn(REND, 'buildHandoff', 'index.html'), ctx);
  const RUN = { dests: [{ path: '/Volumes/SHUTTLE_1', name: 'SHUTTLE_1' }],
                runId: 'r1', cksum: true, cksumList: true, cksumMhl: false, ascMhl: false,
                sources: [{ path: '/Volumes/A001', name: 'A001', operator: 'noar', camera: 'FX6', pp: 'SLog3' },
                          { path: '/Volumes/B002', name: 'B002', operator: 'ana',  camera: 'FX3', pp: 'VLog'  }] };
  const r = { sourceName: 'A001', sourcePath: '/Volumes/A001',
              destPath: '/Volumes/SHUTTLE_1/001_A001', relFolder: '001_A001',
              mode: 'pro', proAlgo: 'xxh128', proDoubleRead: true,
              success: true, canceled: false, errors: 0, errorList: [],
              failedFiles: [], unstableFiles: [], quarantinedPaths: [], sidecarFailed: [],
              scanIncomplete: false, coldVerify: true, doubleReadCached: false,
              seenFiles: 186, totalFiles: 186, copiedFiles: 186, skippedFiles: 0 };

  const d0 = ctx.buildHandoff([r], RUN, 0);
  ok(d0.source.pictureProfile === 'SLog3', 'the document names the profile of the card it is about');
  ok(d0.source.camera === 'FX6' && d0.source.operator === 'noar', 'with the camera and the operator beside it');
  ok(d0.safeToErase === true, 'and a clean run still says yes');

  // The CARD decides which entry, not the position. Card two of a batch handed
  // over with card one's profile would send the wrong LUT and nobody would
  // notice until the grade.
  const r2 = Object.assign({}, r, { sourceName: 'B002', sourcePath: '/Volumes/B002' });
  const d1 = ctx.buildHandoff([r2], RUN, 1);
  ok(d1.source.pictureProfile === 'VLog', 'the second card of a batch gets its own profile');
  ok(d1.source.camera === 'FX3', 'and its own camera');

  // The position is NOT what is trusted. A card refused at pre-flight, or
  // results arriving in another order, shifts every card after it: matching by
  // position would hand card two the profile of card one, in a document that
  // looks perfectly well formed.
  ok(ctx.buildHandoff([r2], RUN, 0).source.pictureProfile === 'VLog',
     'a card at the wrong position is still matched by its path');
  ok(ctx.buildHandoff([r], RUN, 1).source.pictureProfile === 'SLog3',
     'and so is the first one');
  // Two cards with the same label are two cards: the path separates them.
  const SAME = { dests: RUN.dests, runId: 'r1', cksum: true, cksumList: true,
                 cksumMhl: false, ascMhl: false,
                 sources: [{ path: '/Volumes/A001',   name: 'A001', pp: 'SLog3' },
                           { path: '/Volumes/A001-1', name: 'A001', pp: 'LogC4' }] };
  const rDup = Object.assign({}, r, { sourceName: 'A001', sourcePath: '/Volumes/A001-1' });
  ok(ctx.buildHandoff([rDup], SAME, 0).source.pictureProfile === 'LogC4',
     'two cards labelled the same are told apart by their path');

  // A run object from before this version, or one that never carried the list,
  // still has to produce a document. It is the last thing said about a card
  // that may be erased next.
  const bare = Object.assign({}, RUN); delete bare.sources;
  const db = ctx.buildHandoff([r], bare, 0);
  ok(db.source.pictureProfile === '' && db.source.camera === '',
     'a run without the list leaves the fields empty rather than failing');
  ok(db.safeToErase === true, 'and still answers the question it exists to answer');
  // A result that carries no path falls back to the label. It should not
  // happen, and the document is still written if it does.
  const noPath = Object.assign({}, r, { sourceName: 'B002', sourcePath: '' });
  ok(ctx.buildHandoff([noPath], RUN, 0).source.pictureProfile === 'VLog',
     'a result with no path is matched by the card label');

  const unknown = Object.assign({}, r, { sourceName: 'Z999', sourcePath: '/Volumes/Z999' });
  ok(ctx.buildHandoff([unknown], RUN, 9).source.pictureProfile === '',
     'a card that is in no list leaves the field empty rather than guessing');
}

console.log('\nthe dry run shows the fields, and still answers no');
{
  // The dry run is how the script that erases cards gets written. A field that
  // comes out empty there reads as a field that does not exist, and the script
  // is written without it.
  const ctx = vm.createContext({ console, Set, Map, Math, Date, Array, String, Number, JSON,
                                 COUNTER_WIDTHS: [2, 3, 4] });
  let handed = null;
  ctx.window = { ingesto: { handoff: async (payload) => { handed = payload; return { ok: true }; } } };
  ctx.document = { getElementById: () => null };
  ctx.S = { mode: 'pro', proAlgo: 'xxh128', proDoubleRead: true, counter: 1, counterWidth: 3,
            handoffCommand: '/bin/echo', appVersion: 'test' };
  vm.runInContext(extractFn(REND, 'tokenizeCommand',      'index.html'), ctx);
  vm.runInContext(extractFn(REND, 'padCounter',           'index.html'), ctx);
  Object.assign(ctx, require('../src/shared/modes'));
  vm.runInContext(extractFn(REND, 'buildHandoff',         'index.html'), ctx);
  vm.runInContext(extractFn(REND, 'handoffDryRun',        'index.html'), ctx);
  return vm.runInContext('handoffDryRun()', ctx).then(() => {
    ok(handed !== null, 'the dry run produced a document');
    ok(handed.dryRun === true, 'marked as a dry run');
    ok(handed.safeToErase === false, 'and answering no, whatever the rest of it says');
    ok(handed.source.pictureProfile === 'EXAMPLE', 'the profile field is filled in, not empty');
    ok(handed.source.camera === 'EXAMPLE' && handed.source.operator === 'EXAMPLE',
       'and so are the camera and the operator');
    ok(!/\/Volumes\/[A-Z0-9_]*$/.test(handed.source.path) || handed.source.path.includes('EXAMPLE'),
       'and the card it names is still the fictional one');
    rest();
  });
}

function rest(){
console.log('\nthe interface offers the field, everywhere a card is described');
{
  ok(/id="k-pp"/.test(REND), 'the kiosk screen has a Picture profile field');
  ok(/updateSrcField\(i, 'pp', this\.value\)/.test(REND), 'each loaded card has its own');
  ok(/(?:addTok|insPick)\('var','pp'\)/.test(REND), 'and the Insert menu offers the variable');
  // The same sanitiser as the operator and the camera: what goes in a folder
  // name is letters and digits, decided in one place rather than three.
  const PP_LBL = '<label class="sif-label">Profile</label>';
  const perCard = REND.slice(REND.indexOf(PP_LBL), REND.indexOf(PP_LBL) + 380);
  // The handlers are bound by the code (source-cards.js, bindings.js), not
  // written in the markup.
  ok(/const ppIn = card\.querySelector\('\[data-js="pp"\]'\);\s*if\(ppIn\) ppIn\.oninput = function\(\)\{ sanitizePP\(this\); updateSrcField\(i, 'pp'/.test(REND),
     'the per-card field is normalised as it is typed');
  const kiosk = REND.slice(REND.indexOf('id="k-pp"'), REND.indexOf('id="k-pp"') + 220);
  ok(/on\('#k-pp', 'input', function \(event\) \{ sanitizePP\(this\);/.test(REND), 'and so is the kiosk one');
  // 2.8.0: the three fields are shown as a button opening the Profile menu.
  ok(/data-pp\b/.test(kiosk) && /data-pp\b/.test(perCard),
     'and both open the Profile menu');
  ok(!/<datalist id="pp-list">/.test(REND), 'the old suggestion list is gone');

  // 2.7.1: the profile is KEPT for the next card (it rarely changes on a
  // shoot), and the broom beside the title clears it with the rest.
  const clear = REND.slice(REND.indexOf('function clearSources()'), REND.indexOf('function clearSources()') + 900);
  ok(!/copyDefaults\.pp|copyDefaults = /.test(clear), 'the profile is kept for the next card (run in test-ui-guards)');
  const broom = REND.slice(REND.indexOf('function clearCopyInfo()'), REND.indexOf('function clearCopyInfo()') + 700);
  ok(/S\.copyDefaults = \{ operator:'', camera:'', pp:'', note:'' \}/.test(broom) && /src\.pp = ''/.test(broom),
     'and the broom clears it, on the defaults and on every card');
}

console.log('\na detected camera is offered its own profiles (2.14.0)');
{
  const ci = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'scripts', 'copy-info.js'), 'utf8');
  const grab = (name) => (ci.match(new RegExp('^const ' + name + ' = [\\s\\S]*?\\n\\];|^const ' + name + ' = \\{[\\s\\S]*?\\n\\};|^const ' + name + ' = .*;$', 'm')) || [''])[0];
  const c = vm.createContext({ S:{ sources:[] }, document:{ getElementById:() => null } });
  vm.runInContext([grab('PP_GROUPS'), grab('PP_COLUMNS'), grab('PP_BRANDS'), extractFn(REND, 'ppGroupsFor'), extractFn(REND, 'ppBrandFor'),
                   'globalThis.T = { PP_GROUPS, PP_COLUMNS, ppGroupsFor, ppBrandFor };'].join('\n'), c);
  const T = c.T;
  const vals = (brand) => { const g = T.ppGroupsFor(brand); return g && g.map(([t, items]) => t + ':' + items.map(x => x[1]).join(',')).join(' | '); };
  ok(vals('Sony') === 'Sony:SLOG3,SLOG2,SCINETONE,HLG3 | Standard:REC709,HLG,PQ', 'Sony: its profiles, then the standard curves');
  ok(vals('Canon') === 'Canon:CLOG3,CLOG2,CLOG | Standard:REC709,HLG,PQ', 'Canon');
  ok(vals('Fuji').startsWith('Fujifilm:FLOG2C') && vals('BMD').startsWith('Blackmagic:') && vals('Arri').startsWith('ARRI:'),
     'the names the detection gives (Fuji, BMD, Arri) find their group');
  ok(vals('RED') === 'RED:LOG3G10 | Standard:REC709,HLG,PQ', 'RED: Log3G10');
  ok(vals('Nikon') === 'Nikon:NLOG,LOG3G10 | Standard:REC709,HLG,PQ', 'Nikon: N-Log, and Log3G10 for R3D NE');
  ok(vals('Apple') === 'Apple:APPLELOG2,APPLELOG | Standard:REC709,HLG,PQ', 'Apple: Apple Log only, not Samsung');
  ok(vals('Insta360').startsWith('Insta360:ILOG |') && vals('ZCAM').startsWith('Z CAM:ZLOG2 |'), 'Insta360 and Z CAM');
  for (const b of ['GoPro', 'Tascam', 'Zoom', 'Phantom', '', undefined])
    ok(T.ppGroupsFor(b) === null, `${JSON.stringify(b)}: no profile of its own, the whole list`);
  // Every value offered to a brand exists in the full list: one list of profiles.
  const all = new Set(T.PP_GROUPS.flatMap(([, it]) => it.map(x => x[1])));
  ok(['Sony','Canon','Panasonic','Fuji','Arri','RED','Nikon','BMD','DJI','Apple','Insta360','ZCAM']
       .every(b => T.ppGroupsFor(b).every(([, it]) => it.length && it.every(x => all.has(x[1])))), 'every brand offers profiles of the full list');
  ok(T.PP_COLUMNS.flat().every(g => T.PP_GROUPS.some(([n]) => n === g)) && T.PP_GROUPS.every(([n]) => T.PP_COLUMNS.flat().includes(n)),
     'the full list still shows every group');
  // Which brand the menu filters on, for the field it opens from.
  const card = (i) => ({ id:'k', closest: () => ({ id:'sic-' + i }) });
  c.S.sources = [{ _camDetected:true, _camBrand:'Sony' }, { _camDetected:true, _camBrand:'Sony', _forced:{ camera:true } },
                 { _camDetected:false, _camBrand:'' }];
  ok(T.ppBrandFor(card(0)) === 'Sony', 'a camera read off the card: its brand');
  ok(T.ppBrandFor(card(1)) === '', 'a camera typed over: the whole list');
  ok(T.ppBrandFor(card(2)) === '', 'no detection: the whole list');
  const kc = { _typed:false };
  c.document.getElementById = (id) => id === 'k-cam' ? kc : null;
  ok(T.ppBrandFor({ id:'k-pp' }) === 'Sony', 'the kiosk: the brand of its card');
  kc._typed = true;
  ok(T.ppBrandFor({ id:'k-pp' }) === '', 'until the camera is typed over');
  ok(/entry\._camBrand = cam\.brand \|\| '';/.test(REND) && /S\.sources\[0\]\._camBrand=cam\.brand\|\|''/.test(REND),
     'the detection keeps the brand, in the window and in the kiosk');
  ok(/S\.ppAllBrands = e\.target\.checked/.test(REND) && /if\(groups && !S\.ppAllBrands\)/.test(REND),
     'All brands is kept for the session, in S');
  ok(!/ppAllBrands/.test(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'scripts', 'preferences.js'), 'utf8')),
     'and never saved: filtered again at the next launch');
  ok(/\$\{src\._camAudio \? '' : `<label class="sif-label">Profile<\/label>/.test(REND),
     'the card of an audio recorder shows no Profile field');
  ok(/entry\._camAudio = !!cam\.audio;[^\n]*\n\s*if \(entry\._camAudio\) entry\.pp = '';/.test(REND), 'and is not given the default profile');
  ok(/f\.style\.display = audio \? 'none' : ''/.test(extractFn(REND, 'renderKioskSource')), 'in the kiosk too');
  // The detection says which cards are audio recorders, and only those.
  const det = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'camera-detect.js'), 'utf8');
  const rets = [...det.matchAll(/return \{ brand: '([^']+)'[^}]*\}/g)].map(m => [m[1], /audio: true/.test(m[0]), m[0]]);
  const AUDIO = ['Tascam', 'Zoom', 'PicoMic'];
  const wrong = rets.filter(([b, a, txt]) => a !== (AUDIO.includes(b) || /model: 'DJIMic'/.test(txt)));
  ok(rets.length > 40 && wrong.length === 0, 'audio: true on the audio recorders (Tascam, Zoom, PicoMic, DJI Mic), on nothing else'
     + (wrong.length ? ' : ' + wrong.map(w => w[2]).join(' | ') : ''));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
}
