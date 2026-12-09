#!/usr/bin/env node
// The guards of the interface: what it refuses to do while an ingest is in
// flight, what it cleans before a value reaches a folder name, and what the
// written report is allowed to call verified.
//
// Every case here comes from a defect found in the 2.7.0 review of the
// renderer. Each one names the scenario that produced it.
//
//   node scripts/test-ui-guards.js
//
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const REND = require('./lib/source').RENDERER;

function extractFn(src, name) {
  let start = src.indexOf(`async function ${name}(`);
  if (start < 0) start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`function ${name} not found in index.html`);
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error(`unbalanced braces in ${name}`);
}

function tagOf(src, id) {
  const m = new RegExp(`<[a-z]+[^>]*\\sid="${id}"[^>]*>`).exec(src);
  if (!m) throw new Error(`element #${id} not found`);
  return m[0];
}

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ok   ' + l); } else { fail++; console.log('  FAIL ' + l); } };

// ── 1. The copy mode after the PRO warning ──────────────────────────────────
console.log('\ncancelling the PRO warning leaves the mode where it was');
{
  // FAST, click PRO out of curiosity, click outside the dialog. The mode used
  // to become SECURE, and be persisted, with nothing said.
  const ctx = vm.createContext({ ...require('../src/shared/modes'),
    S: { mode: 'fast', proWarnDismissed: false, _modeBeforeProWarn: null },
    setMode(m) { this.S.mode = m; },
    document: { getElementById: () => ({ checked: false, classList: { add() {}, remove() {} } }) },
  });
  ctx.setMode = (m) => { ctx.S.mode = m; };
  vm.runInContext(extractFn(REND, 'onSelectPro'), ctx);
  vm.runInContext(extractFn(REND, 'proWarnCancel'), ctx);
  vm.runInContext(extractFn(REND, 'proWarnUse'), ctx);

  for (const from of ['fast', 'normal', 'slow']) {
    ctx.S.mode = from;
    ctx.onSelectPro();
    ctx.proWarnCancel();
    ok(ctx.S.mode === from, `from ${from.toUpperCase()}, cancelling goes back to ${from.toUpperCase()}`);
  }
  // Confirming still selects PRO, which is the whole point of the dialog.
  ctx.S.mode = 'fast';
  ctx.onSelectPro();
  ctx.proWarnUse();
  ok(ctx.S.mode === 'pro', 'confirming selects PRO');
  // Nothing selected yet: SECURE is the safe landing.
  ctx.S.mode = null; ctx.S._modeBeforeProWarn = null;
  ctx.proWarnCancel();
  ok(ctx.S.mode === 'slow', 'with no previous mode, cancelling lands on SECURE');
}

// ── 2. The mode printed in the written report ───────────────────────────────
console.log('\nthe report never paints an unverified mode as verified');
{
  const ctx = vm.createContext({ ...require('../src/shared/modes') });
  vm.runInContext(extractFn(REND, 'reportModeClass'), ctx);
  vm.runInContext(extractFn(REND, 'reportModeLabel'), ctx);

  const cls = m => ctx.reportModeClass({ mode: m });
  const lbl = m => ctx.reportModeLabel({ mode: m, proAlgo: 'xxh64' });

  ok(cls('normal') === 'm-sizecheck', `SIZE CHECK prints as m-sizecheck ("${cls('normal')}")`);
  ok(cls('fast') === 'm-fast' && cls('slow') === 'm-secure' && cls('pro') === 'm-pro',
     'FAST, SECURE and PRO keep their own class');
  ok(/not verified/.test(lbl('normal')), 'and its label still says it is not verified');

  // The colour itself. m-verified is the old name for the same mode: reports
  // written before 2.7.0 carry it, and must stop being green the moment they
  // are re-rendered.
  const dark = /\.m-sizecheck,\.m-verified\{color:#4d90f0/.test(REND);
  const print = /\.m-sizecheck,\.m-verified\{color:#1a73c7/.test(REND);
  ok(dark, 'on screen, size check is blue, like the app');
  ok(print, 'and blue in the print stylesheet too');
  ok(!/\.m-verified\{color:#35c98b/.test(REND) && !/\.m-verified\{color:#0f9d58/.test(REND),
     'no rule paints it green any more');
  ok(/'m-sizecheck'/.test(REND) && /MODE_CLASSES[^;]*'m-verified'/.test(REND),
     'both names stay on the whitelist, so an older report still renders');
  ok(/\.m-fast\{color:#8b909b/.test(REND), 'and FAST is grey, like the app, instead of blue');
}

// ── 3. Kiosk: what reaches a folder name ────────────────────────────────────
console.log('\nkiosk fields are cleaned like the standard window');
{
  // "Jean Marc" used to create 001_A001_Jean Marc_… : the engine flattens only
  // / and \, so a space went straight into the folder name, where the standard
  // window would have written JeanMarc.
  const kop = tagOf(REND, 'k-op');
  const kcam = tagOf(REND, 'k-cam');
  // The handlers of the markup are in scripts/bindings.js.
  const kopIn = (REND.match(/on\('#k-op', 'input', function \(event\) \{ ([^}]*) \}\);/) || [])[1] || '';
  const kcamIn = (REND.match(/on\('#k-cam', 'input', function \(event\) \{ ([^}]*) \}\);/) || [])[1] || '';
  ok(kop && /sanitizeMeta\(this\)/.test(kopIn), 'the kiosk Operator field is sanitized as you type');
  ok(/kioskUpdateStart\(\)/.test(kopIn), 'and still enables the Start button');
  ok(kcam && /sanitizeMeta\(this\)/.test(kcamIn), 'the kiosk Camera field is sanitized as you type');

  // And again when Start is pressed, for a value that never went through an
  // input event: restored, pasted by a script, set programmatically.
  const start = extractFn(REND, 'kioskStart');
  ok(/const op=cleanMeta\(document\.getElementById\('k-op'\)\.value\);\s*const cam=cleanMeta\(document\.getElementById\('k-cam'\)\.value\);/.test(start),
     'kioskStart cleans the values again rather than trusting the fields, under the Folder Names rule');
  const kc = vm.createContext({ nameRule:() => 'ascii', asciiFold:t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '') });
  vm.runInContext(extractFn(REND, 'cleanMeta'), kc);
  ok(kc.cleanMeta('Jean Marc') === 'JeanMarc' && kc.cleanMeta('A/B') === 'AB' && kc.cleanMeta('') === '',
     'the rule itself, under Strict: letters and digits only');
  ok(kc.cleanMeta('Jean Marc/B', 'unicode') === 'Jean MarcB', 'under Flexible: the space stays, the slash still goes');
}

// ── 4. What cannot be done while an ingest is in flight ─────────────────────
console.log('\nnothing leaves under the ingest while it starts');
{
  // S._starting covers START up to the first byte: the counter scan and the
  // free-space check both await, and on a network share that is seconds.
  const eject = extractFn(REND, 'ejectVolumeFromMenu');
  ok(/S\.copying\s*\|\|\s*S\._starting/.test(eject),
     'a volume cannot be ejected during the start-up window either');

  const verify = extractFn(REND, 'startVerifyFolder');
  ok(/S\.copying\s*\|\|\s*S\._starting/.test(verify),
     'a folder verification cannot be started over a running ingest');
  ok(verify.indexOf('S.copying') < verify.indexOf('browseFolder'),
     'and it refuses before opening the folder picker, not after');
}

// ── 5. The retry blocks sleep, like the ingest ──────────────────────────────
console.log('\na retry holds the machine awake');
{
  const fn = extractFn(REND, 'recopyFailed');
  ok(/setPowerBlock\(true\)/.test(fn), 'the retry blocks power save when it starts');
  ok(/setPowerBlock\(false\)/.test(fn), 'and releases it when it ends');
  ok(fn.indexOf('setPowerBlock(true)') < fn.indexOf('setPowerBlock(false)'),
     'in that order');
}

// ── 6. Buttons that are only an icon ────────────────────────────────────────
console.log('\nevery icon-only button has a name');
{
  // data-tip is read by the app's own tooltip and means nothing to VoiceOver.
  for (const id of ['fb-verify', 'fb-settings', 'fb-showhidden', 'refresh-btn']) {
    const tag = tagOf(REND, id);
    ok(/aria-label="[^"]+"/.test(tag), `#${id} is announced`);
  }
}

// ── 7. The 2.7.0 interface ──────────────────────────────────────────────────
console.log('\nduring an ingest the centre column shows the transfers, with no switch');
{
  // The volumes are hidden during a transfer and only then, so a button to
  // bring them back mid-run had nothing left to do.
  ok(!/id="tf-switch"/.test(REND), 'the transfers / volumes switch is gone');
  ok(!/id="tf-sw-t"|id="tf-sw-v"/.test(REND), 'and so are its two buttons');
  ok(!/setCenterView\('volumes'\)/.test(REND), 'nothing else can switch to the volumes mid-run');
  // Every place that used to reach for it must not do so any more: two of the
  // calls were unguarded, and would have thrown at the start of every ingest.
  ok(!/getElementById\('tf-switch'\)/.test(REND), 'no code still looks the switch up');
  ok(!/getElementById\('tf-sw-[tv]'\)/.test(REND), 'nor its buttons');
  ok(/setCenterView\('transfers'\)/.test(extractFn(REND, 'tfEnter')), 'an ingest still opens on the transfers');
  ok(/S\.centerView = 'volumes'/.test(extractFn(REND, 'tfExit')), 'and the volumes come back when it ends');
}

console.log('\nthe Close button of Settings stays in view');
{
  // Eight sections: the button sat at the very end, and closing Settings meant
  // scrolling all the way down first.
  ok(/#settings-ov \.mi-close\{position:sticky;bottom:0/.test(REND), 'it is pinned to the bottom of the window');
  ok(/#settings-ov \.mi-close\{[^}]*box-shadow:[^}]*var\(--card\)/.test(REND),
     'with a band of the card colour, so the text scrolling under it does not show through');
}

console.log('\nthe destinations carry the folders they will create');
{
  // The single "Destination Preview" box is gone: it answered "what am I about
  // to create, and where" for the first destination only.
  // 2.18.0: the preview is back, inside the template editor only, at its top.
  ok((REND.match(/id="tpl-preview"/g) || []).length === 1 &&
     /id="dst-setup"[^>]*>\s*<div class="fs-hd">[\s\S]*?<\/div>\s*<div class="fs-sec"><div class="fs-lbl">Preview<\/div><div class="tpl-preview" id="tpl-preview">/.test(REND),
     'the separate preview block is gone: the preview lives at the top of the template editor');
  ok(/function destFolderLines\(/.test(REND), 'each destination lists the folders of the batch');
  const fn = extractFn(REND, 'destFolderLines');
  ok(/all\.length > 3/.test(fn), 'past three cards it shows a count instead of every line');
  ok(/folderPathFromTemplate/.test(fn), 'and it resolves them with the same code as the engine preview');
  ok(/renderZoneList\('dst'\)/.test(extractFn(REND, 'updatePreview')),
     'a change of template or counter redraws them');
}

console.log('\nthe Insert menu replaces the fifteen chips');
{
  ok(!/class="tpl-chips"/.test(REND), 'the chip row is gone');
  ok(/function toggleInsertMenu\(/.test(REND) && /function insPick\(/.test(REND), 'the menu is there');
  const mStart = REND.indexOf('<div class="ins-menu"');
  const mEnd = REND.indexOf('class="tpl-slash"', mStart);
  // What each entry does is in scripts/bindings.js, by its data-js name.
  const does = (name) => (REND.match(new RegExp(`on\\('\\[data-js="${name}"\\]', 'click', function \\(event\\) \\{ ([^}]*) \\}\\);`)) || [])[1] || '';
  const entry = (menuText, name, call) => menuText.includes(`data-js="${name}"`) && does(name).includes(call);
  const menu = mStart > 0 && mEnd > mStart ? REND.slice(mStart, mEnd) : '';
  for (const g of ['THE CARD', 'THE DATE', 'TYPED BY YOU', 'SEPARATORS'])
    ok(menu.includes(g), `the menu groups "${g}"`);
  ok(menu.indexOf('SEPARATORS') > menu.indexOf('TYPED BY YOU'),
     'the separators are their own group, after the custom text');
  ok(entry(menu, 'ins-pick-sep-underscore', "insPick('sep','_')") && entry(menu, 'ins-pick-sep-hyphen', "insPick('sep','-')"),
     'underscore and hyphen are two entries, not one line');
  ok(entry(menu, 'ins-pick-txt', "insPick('txt')"), 'custom text is an entry of the same menu');
  const tog = extractFn(REND, 'toggleInsertMenu');
  ok(/removeEventListener/.test(tog), 'its click-away listener is removed when it closes');
  ok(/Escape/.test(tog), 'and Escape closes it');
  ok(/on\('#tpl-box', 'dblclick', function \(event\) \{ showRawTemplate\(\); \}\);/.test(REND), 'a double-click on the strip switches to typing the template');
  ok(/function showRawTemplate\(/.test(REND) && /function hideRawTemplate\(/.test(REND),
     'and back again when the field loses focus');
}

console.log('\nEscape closes the window that only informs');
{
  ok(/ESC_CLOSERS/.test(REND), 'a single list holds the windows Escape may close');
  const blk = REND.slice(REND.indexOf('const ESC_CLOSERS'), REND.indexOf('function slotClick'));
  for (const id of ['settings-ov', 'counter-info-ov', 'dr-info-ov', 'pro-warn-ov'])
    ok(blk.includes(id), `${id} closes on Escape`);
  // 2.18.0: what opens inside the Folder card closes on Escape too, the menu
  // first. Run on the real handler.
  {
    let handler = null, closed = [];
    const els = { 'tpl-menu': { classList: { contains: () => menuOpen } }, 'dst-setup': { style: { display: '' } } };
    let menuOpen = true;
    const c = vm.createContext({ document: { addEventListener: (t, f) => { if (t === 'keydown') handler = f; },
        getElementById: (id) => els[id] || null },
      closeTemplateMenu: () => { closed.push('menu'); menuOpen = false; },
      showCounterBox: (on) => { closed.push('counter'); els['cnt-box'].style.display = on ? '' : 'none'; },
      openFolderEditor: (on) => { closed.push('editor:' + on); els['dst-setup'].style.display = 'none'; },
      proWarnCancel(){}, hideCounterInfo(){}, hideDrInfo(){}, closeVerifyResult(){}, closeSettings(){} });
    vm.runInContext(blk, c);
    const press = () => handler({ key: 'Escape', preventDefault(){} });
    els['dst-setup'].style.display = '';
    handler({ key: 'Escape', preventDefault(){}, defaultPrevented: true });
    els['ins-menu'] = { classList: { contains: c => c === 'on' } };
    press();
    els['save-name-overlay'] = { style: { display: 'flex' } }; delete els['ins-menu'];
    press();
    ok(closed.length === 0 && els['dst-setup'].style.display === '',
       'Escape in a window or a menu over the editor closes that one only, never the editor behind it');
    delete els['save-name-overlay'];
    els['cnt-box'] = { style: { display: '' } };
    press(); ok(closed.join() === 'counter', 'Escape closes the counter first');
    press(); ok(closed.join() === 'counter,menu', 'then the template menu');
    press(); ok(closed.join() === 'counter,menu,editor:false', 'then the template editor');
    press(); ok(closed.length === 3, 'and then nothing more');
  }
  ok(!blk.includes("'sum-ov'") && !blk.includes("'pf-ov'"),
     'the summary and a refusal are left to their own buttons, they carry a decision');
}

console.log('\nwhere a value came from is said beside its label');
{
  ok(/MARK_A/.test(REND) && /MARK_M/.test(REND), 'two marks exist');
  ok(/#35c98b/.test(REND.slice(REND.indexOf('const MARK_A'), REND.indexOf('const MARK_M'))),
     'the detected one is green');
  ok(/#8b909b/.test(REND.slice(REND.indexOf('const MARK_M'), REND.indexOf('const MARK_M') + 500)),
     'the typed one is grey');
  const mk = extractFn(REND, 'srcMark');
  ok(/_forced/.test(mk), 'a field typed by hand loses the green mark');
  const mf = extractFn(REND, 'markForced');
  ok(!/renderSourceInfoCards/.test(mf),
     'and marking it does not redraw the list, which would take the caret out of the field');
}

console.log('\nthe written report opens on its figures');
{
  ok(/class="tiles"/.test(REND), 'the report has a tile row');
  ok(/const totalFiles=records\.reduce/.test(REND), 'files are counted over every record on the drive');
  ok(/const badCount=records\.filter/.test(REND), 'and so are the cards with errors');
  ok(/<td><span class="\$\{rCls\}">/.test(REND),
     'the result is a badge inside its cell, not the whole cell painted');
}

// ── 8. Spelling on screen ───────────────────────────────────────────────────
console.log('\nthe stats strip');
{
  ok(!/Datas Remaining/.test(REND), '"Datas Remaining" is gone');
  ok(/Data Remaining/.test(REND), 'and reads "Data Remaining", beside "Files Remaining"');
}

// ── 8bis. What the 2.7.0 review changed in the interface ────────────────────
console.log('\nthe window is closed to anything it does not carry itself');
{
  ok(/http-equiv="Content-Security-Policy"/.test(REND), 'a content security policy is declared');
  const csp = REND.slice(REND.indexOf('Content-Security-Policy'), REND.indexOf('Content-Security-Policy') + 420);
  ok(/default-src 'none'/.test(csp), "nothing loads by default");
  ok(/connect-src 'none'/.test(csp), 'the window never opens a connection: the network lives in the engine');
  ok(/object-src 'none'/.test(csp) && /frame-src 'none'/.test(csp), 'no plugin, no frame');
}

console.log('\nthe folder to reveal is cleaned before it leaves the window');
{
  const rend = extractFn(REND, 'renderSessionLog');
  ok(/seg !== '\.\.'/.test(rend), 'a ".." segment is dropped');
  ok(/split\('\/'\)/.test(rend) && /filter\(seg =>/.test(rend), 'only plain segments are kept');
  // The rule itself, on the values a hostile report could carry.
  const clean = (f) => String(f || '').replace(/\\/g, '/').split('/')
    .filter(seg => seg && seg !== '.' && seg !== '..').join('/');
  ok(clean('../../payload.command') === 'payload.command', 'a climb out of the drive becomes a plain name');
  ok(clean('/etc/passwd') === 'etc/passwd', 'an absolute path becomes relative');
  ok(clean('001_A001_FX6') === '001_A001_FX6', 'an ordinary folder is untouched');
}

console.log('\nwhat the interface promises, it can do');
{
  const open = extractFn(REND, 'openReport');
  ok(/for\(const d of S\.dests\)/.test(open), 'Open the report tries every destination, not only the first');
  ok(/No report on these destinations yet/.test(open), 'and says so in the plural when none has one');

  const dfl = extractFn(REND, 'destFolderLines');
  ok(/if \(!S\.sources\.length\) return '';/.test(dfl),
     'a destination announces no folder while no card is loaded');
  ok(!/name: ?'A001'/.test(dfl) && !/name:'A001'/.test(dfl), 'the pretend card is gone');

  const auto = extractFn(REND, 'resetCounterOverride');
  ok(/if\(!S\.dests\.length\)/.test(auto) && /showToast/.test(auto),
     'Auto says why it cannot rescan when there is no destination');

  ok(/`Template \$\{_saveSlotIdx\+1\}`/.test(REND), 'the save dialog and the saved name agree on the word template');
  ok(!/`Memory \$\{/.test(REND), 'and "Memory" is gone from the interface');

  const slot = extractFn(REND, 'slotClick');
  ok(/promptSaveSlot\(i\)/.test(slot), 'clicking an empty slot offers to save into it');
  ok(/: 'Template ' \+ \(i \+ 1\);/.test(REND) && !/'Slot ' \+ \(i/.test(REND),
     'an empty entry is named like the one it will become');
  ok(/'Empty · click to save the current template here'/.test(REND), 'and its tooltip says what a click does');
  ok(/ingesting/.test(slot), 'except during an ingest');

  const rsl = extractFn(REND, 'renderSessionLog');
  ok(/hiddenN \? /.test(rsl) && /show again/.test(rsl),
     'a cleared history can be brought back even when the list is not empty');
}

console.log('\nthe keyboard reaches what the mouse reaches');
{
  ok(/class="mem-item [^"]*" role="button" tabindex="0"/.test(REND) || /role="button" tabindex="0"[^>]*mem-item/.test(REND) ||
     /mem-item[^>]*role="button"/.test(REND), 'a template slot is a button for the keyboard too');
  ok(/class="src-info-header" role="button" tabindex="0"/.test(REND), 'and so is the header of a loaded card');
  ok(/aria-expanded="\$\{isOpen \? 'true' : 'false'\}"/.test(REND), 'which announces whether it is open');
  const switches = [...REND.matchAll(/<label class="switch"><input type="checkbox"([^>]*)>/g)];
  const unnamed = switches.filter(m => !/aria-label="/.test(m[1]));
  ok(switches.length > 15 && unnamed.length === 0,
     `every switch is announced (${switches.length} switches, ${unnamed.length} without a name)`);
  for (const id of ['set-ntfy-server', 'set-ntfy-topic', 'set-hook', 'set-handoff'])
    ok(new RegExp(`<label for="${id}"`).test(REND), `the label of #${id} points at its field`);
  ok(/class="zi-rm" aria-label="Remove destination \$\{esc\(e\.name\)\}"/.test(REND), 'the remove cross of a destination is announced');
  ok(/class="sic-rm" aria-label="Remove card/.test(REND), 'and the one on a loaded card too');
}

console.log('\nthe skin repairs, measured in the running app');
{
  const fixes = REND.slice(REND.indexOf('Reparations, mesurees dans l app qui tourne'));
  ok(/\.drop-zone\{background:var\(--card\) !important;border:1\.5px dashed/.test(fixes),
     'the drop zone has a surface and its dashed outline again');
  ok(/input:focus-visible[^{]*\{[^}]*box-shadow:inset/.test(fixes),
     'a focused field shows where the caret is, which the skin had removed');
  ok(/\.pillbtn\.on[^{]*\{[^}]*rgba\(242,85,90,\.15\)/.test(fixes), 'an active filter pill is visibly active');
  ok(/\.tpl-box\{background:var\(--ins\)/.test(fixes), 'the token strip matches the field it turns into');
  // 2.18.0: no "SELECTED" word to cut any more. The selected mode is told by
  // its colour, and to a screen reader by aria-checked. Run on setMode.
  {
    const btn = {}; const mk = id => (btn[id] = { classList: { on: false, toggle(c, v){ this.on = v; } }, attrs: {}, setAttribute(k, v){ this.attrs[k] = v; } });
    const c = vm.createContext({ MODES: ['fast','normal','slow','pro'], MODE: { PRO: 'pro' }, S: {}, persistPrefs(){},
      document: { getElementById: id => btn[id] || (id.startsWith('mode-') ? mk(id) : { style: {} }) } });
    vm.runInContext(extractFn(REND, 'setMode'), c);
    c.setMode('normal', false);
    ok(btn['mode-normal'].attrs['aria-checked'] === 'true' && btn['mode-slow'].attrs['aria-checked'] === 'false' && btn['mode-normal'].classList.on,
       'the selected mode is marked for the eye and for a screen reader, the others unmarked');
    ok(!/class="msel"|>SELECTED</.test(REND), 'and no SELECTED word is left to be cut');
  }
  // During an ingest the queue takes the whole column; the tabs come back the
  // moment it ends. Run on applyCenterView.
  {
    const els = {}; const el = id => (els[id] = els[id] || { id, style: {}, classList: { s: new Set(), toggle(c, v){ v ? this.s.add(c) : this.s.delete(c); } }, setAttribute(){} });
    const body = { classList: { s: new Set(), toggle(c, v){ v ? this.s.add(c) : this.s.delete(c); } } };
    let painted = 0, vols = 0;
    const c = vm.createContext({ S: { centerView: 'transfers', centerTab: 'hist', copying: true },
      document: { getElementById: el, body }, tfPaint: () => painted++, renderVolumes: () => vols++ });
    vm.runInContext(extractFn(REND, 'applyCenterView'), c);
    c.applyCenterView();
    const shown = id => els[id].style.display !== 'none';
    ok(!shown('ctabs') && !shown('sess-card') && !shown('vols-grid') && shown('tf-head') && body.classList.s.has('tf-on') && painted === 1,
       'during an ingest the queue takes the whole column, the tabs and the history step aside');
    c.S.copying = false; c.S.centerView = 'volumes'; c.applyCenterView();
    ok(shown('ctabs') && shown('sess-card') && !shown('vols-grid') && !shown('tf-head') && !body.classList.s.has('tf-on'),
       'and come back the moment it ends, on the tab that was open');
    c.S.centerTab = 'vols'; c.applyCenterView();
    ok(shown('vols-grid') && !shown('sess-card') && shown('vh-tools') && vols === 1, 'the Volumes tab shows the list and its tools');
  }
  // 2.15.2: fixed shares cut "CHECKS REMAINING" and "123.4 GB (456.7 GB)"
  // as soon as the column narrowed. Only the file name may be cut.
  ok(/#tf-stats \.sbox\{flex:0 0 auto;\}\s*#tf-stats \.sbox-file\{flex:1 1 0;min-width:0;\}/.test(fixes) &&
     !/#tf-stats \.sbox-(size|files|spd|eta)\{flex:/.test(REND) && /class="sbox sbox-files"/.test(REND) && /class="sbox sbox-eta"/.test(REND),
     'each figure of the queue gets the width of what it shows; the file name takes what is left');
  ok(/#center\{container-type:inline-size;container-name:center;\}/.test(fixes) &&
     /@container center \(max-width:640px\)\{\s*#tf-stats\.on\{display:grid;grid-template-columns:minmax\(0,1fr\) max-content max-content;\}\s*\}/.test(fixes),
     'on a narrow column the figures go on two rows of three rather than squeeze the file name');
  ok(/\.k-loaded\{background:var\(--ins\) !important;border:none !important;/.test(fixes),
     'the kiosk card sits in an inset like the fields, without the last border of the old skin');
}

console.log('\nthe kiosk says where the camera came from, like the standard window');
{
  ok(!/auto-detected/.test(REND), 'no more "auto-detected" text: the same (A) as everywhere else');
  const osa = extractFn(REND, 'onSourceAdded');
  ok(/S\.kioskMode && S\.sources\[0\] === entry/.test(osa) && /kioskCamMark\('A'\)/.test(osa) && /renderKioskSource\(\)/.test(osa),
     'a card inserted while locked is detected in the kiosk too, not only one picked with Browse');
  ok(/!kc\._typed/.test(osa), 'without overwriting a camera the operator typed');
  // Behaviour of the mark itself.
  const el = { innerHTML:'' }, kc = { _typed:false };
  const ctx = vm.createContext({ document:{ getElementById:(id) => id === 'k-cam-auto' ? el : kc }, MARK_A:'(A)', MARK_M:'(M)' });
  vm.runInContext(extractFn(REND, 'kioskCamMark') + '\n' + extractFn(REND, 'kioskCamTyped'), ctx);
  ctx.kioskCamMark('A');
  ok(el.innerHTML === '(A)', 'detected: (A)');
  ctx.kioskCamTyped();
  ok(el.innerHTML === '(M)' && kc._typed === true, 'typed over: (M), and remembered');
  ctx.kioskCamMark('');
  ok(el.innerHTML === '' && kc._typed === false, 'the next shooter starts clean');
  ok(/on\('#k-cam', 'input', function \(event\) \{ sanitizeMeta\(this\);kioskCamTyped\(\); \}\);/.test(REND), 'and typing in the field is what turns it grey');
}

console.log('\nthe settings are written once per pause, and never lost');
{
  // Behaviour: ten keystrokes, one write; a flush writes what is pending, and
  // only once.
  let writes = 0; const timers = [];
  const ctx = vm.createContext({
    window: { addEventListener(){}, ingesto: {} }, document: { addEventListener(){} },
    setTimeout: (f) => { timers.push(f); return timers.length; }, clearTimeout: () => {},
  });
  const i = REND.indexOf('let _prefsTimer = null;');
  vm.runInContext(REND.slice(i, REND.indexOf('function persistPrefsNow(', i)) +
                  '\nfunction persistPrefsNow(){ __w(); }', Object.assign(ctx, { __w: () => writes++ }));
  for (let k = 0; k < 10; k++) ctx.persistPrefs();
  ok(writes === 0, 'nothing is written while the operator is typing');
  ctx.flushPrefs();
  ok(writes === 1, 'a flush writes what is pending, once');
  ctx.flushPrefs();
  ok(writes === 1, 'and a second flush has nothing left to write');
  const sc = extractFn(REND, 'startCopy');
  ok(/^\s*flushPrefs\(\);/m.test(sc.slice(sc.indexOf('{') + 1, sc.indexOf('{') + 200)),
     'START writes what was typed a moment ago before anything else');
  ok(/addEventListener\('beforeunload', flushPrefs\)/.test(REND), 'and so does closing the window');
}

// ── 8ter. 2.7.1, issue #11 ──────────────────────────────────────────────────
console.log('\nInsert > Text, said the way it is looked for');
{
  ok(/data-js="ins-pick-txt" class="ins-it ins-txt" role="menuitem">Custom text…<span>/.test(REND) &&
     /on\('\[data-js="ins-pick-txt"\]', 'click', function \(event\) \{ insPick\('txt'\); \}\);/.test(REND),
     'the entry is called Custom text…');
  // 2.7.2: the menu was one column of 486 px cut at 340. Custom text and the
  // separators sat under the edge, and macOS hides the scroll bar on a
  // trackpad, so nothing said there was more.
  const menu = REND.slice(REND.indexOf('<div class="ins-menu" id="ins-menu"'), REND.indexOf('<span class="tipwrap">', REND.indexOf('<div class="ins-menu" id="ins-menu"')));
  const cols = menu.split('<div class="ins-col">').slice(1);
  ok(cols.length === 2, 'two columns');
  ok(/THE CARD/.test(cols[0]) && /data-js="ins-pick-txt"/.test(cols[0]) && /SEPARATORS/.test(cols[0]), 'Custom text and the separators in the first one');
  ok(/THE DATE/.test(cols[1]) && !/insPick\('txt'\)/.test(cols[1]), 'the date in the second');
  ok((menu.match(/class="ins-it/g) || []).length === 14, 'all fourteen entries still there');
  const fx = REND.slice(REND.indexOf('Reparations, mesurees dans l app qui tourne'));
  ok(/\.ins-menu\.on\{display:grid !important;grid-template-columns:1fr 1fr;/.test(fx), 'laid out side by side');
  ok(/\.ins-menu\{left:0;right:0;width:auto !important;/.test(fx) && /\.tpl-hd > \.tipwrap:first-child\{position:static;\}/.test(fx),
     'as wide as the Folder Structure block, so the side panel never cuts it');
  ok(/\.ins-menu\{[^}]*background:#1b1d24 !important/.test(fx), 'on the surface of what floats, per the charter');
  ok(/::-webkit-scrollbar\{width:8px;/.test(fx) && /::-webkit-scrollbar-thumb\{background:#2a2d36;/.test(fx),
     'and scroll bars are dark, thin and always drawn');
}

console.log('\nan ingest history line opens on its details');
{
  const ctx = vm.createContext({ String, Number, isFinite, Math, Array,
    esc: (x) => String(x == null ? '' : x) });
  vm.runInContext([extractFn(REND, 'fmtReportDur'), extractFn(REND, 'fmtSize'), extractFn(REND, 'fmtSpd'),
                   extractFn(REND, 'mdEscape'), extractFn(REND, 'mdInline'), extractFn(REND, 'mdToHtml'),
                   extractFn(REND, 'sessDetails')].join('\n'), ctx);
  const html = ctx.sessDetails({ drives:[{ name:'RAID_SHOOT' }, { name:'NAS_BACKUP' }], rec:{
    date:'24.09.2026 09:12', files:168, bytes:26.4e9, copyMs:40000, v1Ms:30000, v2Ms:0,
    mode:'Secure', operator:'NOAR', cam:'FX6', pp:'SLOG3', note:'Interviews', rclass:'r-ok' } });
  ok(/24\.09\.2026 09:12/.test(html) && />168</.test(html), 'date and time, number of files');
  ok(/26\.4 GB/.test(html), 'total size, in decimal units like the Finder (26.4e9 bytes is 26.4 GB)');
  ok(/>1m10s</.test(html), 'duration: copy plus verification');
  ok(/660\.0 MB\/s/.test(html), 'copy speed: size over copy time');
  ok(/RAID_SHOOT, NAS_BACKUP/.test(html), 'every destination, named');
  ok(/copy 40s · verify 30s/.test(html) && !/source re-read/.test(html), 'the phases that ran, and only those');
  ok(/NOAR · FX6 · SLOG3/.test(html) && /Interviews/.test(html), 'who, which camera, which profile, the note');
  // 2.8.0: the note is markdown, shown formatted, and nothing typed in it can
  // become a tag of the history.
  const md = ctx.sessDetails({ drives:[{ name:'X' }], rec:{ files:1, bytes:1, note:'**Plateau B** <img src=x onerror=alert(1)>\n- [x] son' } });
  ok(/<b>Plateau B<\/b>/.test(md) && /class="task"/.test(md), 'a markdown note is shown formatted');
  ok(!/<img/.test(md) && /&lt;img/.test(md), 'and a tag typed in it stays text');
  const old = ctx.sessDetails({ drives:['X'], rec:{ files:3, bytes:0 } });
  ok(/DURATION<\/div><div class="sd-v">-</.test(old) && /COPY SPEED<\/div><div class="sd-v">-</.test(old),
     'a report from an older version, without timings, reads "-", not 0 or NaN');
  const rsl = extractFn(REND, 'renderSessionLog');
  ok(/sessDetails\(row\)/.test(rsl) && /role="button" tabindex="0"/.test(rsl) && /aria-expanded/.test(rsl),
     'the line is a button: click, Enter or Space');
  ok(/e\.target\.closest\('\.sess-rev'\)/.test(rsl), 'and the reveal button keeps its own job');
  ok(/_sessOpen/.test(rsl), 'an open line stays open when the list is redrawn');
}

console.log('\nCopy Info is kept from one card to the next, and a broom clears it');
{
  // The end of an ingest, run.
  const noop = () => {};
  const ctx0 = vm.createContext({ S:{ sources:[{}], copyDefaults:{ operator:'A', camera:'B', pp:'C', note:'D' } },
    persistPrefs:noop, renderZoneList:noop, renderVolumes:noop, renderSourceInfoCards:noop, updatePreview:noop, updateBtn:noop,
    refreshCardPreviews:noop, scanCounter:noop, document:{ getElementById:() => null } });
  vm.runInContext(extractFn(REND, 'clearSources'), ctx0);
  ctx0.clearSources();
  const d0 = ctx0.S.copyDefaults;
  ok(d0.operator === 'A' && d0.camera === 'B' && d0.pp === 'C', 'operator, camera and profile survive the end of an ingest');
  ok(d0.note === '', 'the note, which describes one card, does not');
  // A field typed on a card, run.
  let saved1 = 0;
  const ctx1 = vm.createContext({ S:{ sources:[{ operator:'', camera:'', pp:'', note:'' }], copyDefaults:{ operator:'', camera:'', pp:'', note:'' } },
    persistPrefs:() => saved1++, updatePreview:noop });
  vm.runInContext(extractFn(REND, 'updateSrcField').replace(/^/, "const SRC_DEFAULT_FIELDS = ['operator', 'camera', 'pp'];\n"), ctx1);
  ok(/const SRC_DEFAULT_FIELDS = \['operator', 'camera', 'pp'\];/.test(REND), 'the card fields carried over: operator, camera, profile');
  ctx1.updateSrcField(0, 'operator', 'MARC'); ctx1.updateSrcField(0, 'note', 'card note');
  ok(ctx1.S.copyDefaults.operator === 'MARC' && ctx1.S.copyDefaults.note === '' && saved1 === 1,
     'what is typed on a card becomes the value the next card starts from, the note excepted');
  // The mark: a carried-over camera is not a detected one.
  const ctx = vm.createContext({ MARK_A:'(A)', MARK_M:'(M)' });
  vm.runInContext(extractFn(REND, 'srcMark'), ctx);
  ok(ctx.srcMark({ camera:'FX6' }, 'camera') === '(M)', 'a camera carried over from the last card says (M)');
  ok(ctx.srcMark({ camera:'FX6', _camDetected:true }, 'camera') === '(A)', 'one read off this card says (A)');
  ok(ctx.srcMark({ camera:'FX3', _camDetected:true, _forced:{ camera:true } }, 'camera') === '(M)', 'typed over, (M) again');
  ok(/entry\._camDetected = true;/.test(extractFn(REND, 'onSourceAdded')), 'the detection is what sets (A)');
  // The broom, run.
  let toast = '', saved = 0;
  const ctx2 = vm.createContext({ S:{ copying:false, copyDefaults:{ operator:'x', camera:'x', pp:'x', note:'x' },
                                      sources:[{ operator:'A', camera:'B', pp:'C', note:'D', _camDetected:true, _forced:{camera:true} }] },
    persistPrefs:() => saved++, renderSourceInfoCards(){}, updatePreview(){},
    showToast:(m) => toast = m });
  vm.runInContext(extractFn(REND, 'clearCopyInfo'), ctx2);
  ctx2.clearCopyInfo();
  const s0 = ctx2.S.sources[0];
  ok(Object.values(ctx2.S.copyDefaults).every(x => x === ''), 'the broom empties the four defaults');
  ok(s0.operator === '' && s0.camera === '' && s0.pp === '' && s0.note === '' && !s0._camDetected, 'and every loaded card');
  ok(saved === 1 && /cleared/.test(toast), 'saved, and said');
  ctx2.S.copying = true; ctx2.S.copyDefaults.operator = 'kept'; ctx2.clearCopyInfo();
  ok(ctx2.S.copyDefaults.operator === 'kept', 'never during an ingest');
  // The defaults read from the preferences file follow the folder-name rule
  // of the language, like a field typed in the window.
  for (const [rule, want] of [['ascii', 'Helene'], ['unicode', 'Hé lène']]) {
    const c = vm.createContext({ nameRule:() => rule, asciiFold:t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '') });
    vm.runInContext(extractFn(REND, 'cleanMeta'), c);
    ok(c.cleanMeta('Hé lène/') === want && c.cleanMeta(undefined) === '', `a default read back under the ${rule} rule: "${want}"`);
  }
  ok(/S\.copyDefaults = \{ operator: cleanMeta\(prefs\.cameraman\), camera: cleanMeta\(prefs\.camera\),\s*pp: normPP\(prefs\.pp\)/.test(REND),
     'which is how the window reads them at launch');
  const brooms = REND.match(/on\('[^']*', 'click', function \(event\) \{ clearCopyInfo\(\); \}\);/g) || [];
  // Copy Info is never shown (2.13.0): the broom left is the one of Loaded Cards.
  ok(brooms.length === 1 && /data-js="clear-copy-info-cards"/.test(REND),
     'beside Loaded Cards (' + brooms.length + ')');
}

// ── 9. The session log ──────────────────────────────────────────────────────
// Last, because it is the only asynchronous case: the log reads the report of
// each destination before it can say anything.
(async () => {

console.log('\nthe session log is read back from the drives, not kept in memory');
{
  const src = extractFn(REND, 'refreshSessionLog');
  ok(/window\.ingesto\.reportRead/.test(src), 'it reads the report written on each destination');
  ok(!/S\.sessionLog/.test(REND), 'nothing is accumulated in memory beside it');

  // Behaviour: the same card written to two drives is ONE line naming both,
  // and a failure on either drive wins over an OK on the other.
  let captured = null;
  const REPORTS = {
    '/Volumes/SHUTTLE_1': { records: [
      { n:'001', card:'A001', date:'20.09.2026 21:48', folder:'001_A001', bytes:10, rclass:'r-ok' },
      { n:'002', card:'B002', date:'20.09.2026 22:05', folder:'002_B002', bytes:20, rclass:'r-ok' },
    ]},
    '/Volumes/NAS': { records: [
      { n:'001', card:'A001', date:'20.09.2026 21:48', folder:'001_A001', bytes:10, rclass:'r-ok' },
      { n:'002', card:'B002', date:'20.09.2026 22:05', folder:'002_B002', bytes:20, rclass:'r-err' },
    ]},
  };
  const ctx = vm.createContext({
    S: { dests: [{ path:'/Volumes/SHUTTLE_1', name:'SHUTTLE_1' }, { path:'/Volumes/NAS', name:'NAS' }], historyHidden: [], historyLocal: true },
    window: { ingesto: { reportRead: async (p) => REPORTS[p] || null, historyLocalRead: async () => [] } },
    document: { getElementById: () => ({ style:{}, textContent:'', innerHTML:'', querySelectorAll: () => [] }) },
    renderSessionLog: (rows) => { captured = rows; },
    Map, Set, Array, String, Number, Promise, Math, Date, Object, console,
  });
  vm.runInContext('let _sessBusy=false,_sessAgain=false,_sessRows=[];', ctx);
  vm.runInContext(['historyKey', 'recDateMs', 'mergeHistory'].map(n => extractFn(REND, n)).join('\n'), ctx);
  vm.runInContext(src, ctx);

  await ctx.refreshSessionLog();
  ok(captured && captured.length === 2,
     `two drives, two cards, two lines (${captured ? captured.length : 0})`);
  const a  = captured && captured.find(r => r.rec.card === 'A001');
  const bb = captured && captured.find(r => r.rec.card === 'B002');
  ok(a && a.drives.length === 2, 'a card written to both drives names both');
  ok(bb && bb.rec.rclass === 'r-err',
     'a card that failed on ONE destination reads as failed, not as OK');
  ok(captured && captured[0].rec.n === '002', 'the newest card is at the top');

  // A refresh asked for while one is running is remembered, not dropped:
  // dropping two destinations in quick succession used to leave the log
  // describing only the first.
  // Behaviour, not spelling: a second destination dropped WHILE the first read
  // is in flight must end up in the log. The refresh that arrives during a read
  // used to be dropped, and the log then described one drive out of two.
  {
    let slow = true;
    const ctx2 = vm.createContext({
      S: { dests: [{ path:'/Volumes/SHUTTLE_1', name:'SHUTTLE_1' }], historyHidden: [], historyLocal: true },
      window: { ingesto: { historyLocalRead: async () => [], reportRead: async (p) => {
        if (slow) await new Promise(r => setTimeout(r, 30));
        return REPORTS[p] || null;
      } } },
      document: { getElementById: () => ({ style:{}, textContent:'', innerHTML:'', querySelectorAll: () => [] }) },
      renderSessionLog: (rows) => { captured = rows; },
      Map, Set, Array, String, Number, Promise, Math, Date, Object, console, setTimeout,
    });
    vm.runInContext('let _sessBusy=false,_sessAgain=false,_sessRows=[];', ctx2);
    vm.runInContext(['historyKey', 'recDateMs', 'mergeHistory'].map(n => extractFn(REND, n)).join('\n'), ctx2);
    vm.runInContext(src, ctx2);

    captured = null;
    const first = ctx2.refreshSessionLog();          // starts reading, slowly
    ctx2.S.dests.push({ path:'/Volumes/NAS', name:'NAS' });   // a drive is dropped meanwhile
    slow = false;
    await ctx2.refreshSessionLog();                  // asked during the read
    await first;
    await new Promise(r => setTimeout(r, 60));       // let the queued run finish
    const a2 = captured && captured.find(r => r.rec.card === 'A001');
    ok(a2 && a2.drives.length === 2,
       `a destination added during a read still reaches the log (${a2 ? a2.drives.length : 0} drive(s))`);
  }

  const rend = extractFn(REND, 'renderSessionLog');
  ok(/addEventListener\('click'/.test(rend) && !/onclick="[^"]*revealPath/.test(REND),
     'the folder to reveal is bound in a closure, never written into an onclick');
  ok(/Promise\.allSettled\(\[kept, reports\]\)\.then\(\(\)=>\{ refreshSessionLog\(\);/.test(REND) &&
     /\? updateReports\(R, reportBase, S\.run, built\) : Promise\.resolve\(\);/.test(REND),
     'it is refreshed after the reports and the computer\'s history are written, not before');
}

console.log('\nthe ingest history can be cleared, and nothing on a drive is erased');
{
  // It is called a history, not a session: it is read from the reports on the
  // drives and survives a restart.
  ok(/id="tab-hist"[^>]*>History</.test(REND), 'its tab is called History');
  ok(!/THIS SESSION/.test(REND), 'and no longer claims to be the current session');
  const btn = tagOf(REND, 'sess-clear');
  ok(/aria-label="[^"]+"/.test(btn), 'the clear button is announced');
  ok(REND.includes('m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6'), 'with the lucide eraser icon');

  // Behaviour. The API stub records every call: clearing may READ reports, it
  // must never write, rename or delete one.
  const calls = [];
  let shown = null, saved = null;
  const REP = { '/Volumes/SHUTTLE_1': { records: [
    { n:'001', card:'A001', date:'20.09 21:48', folder:'001_A001', bytes:10, rclass:'r-ok' },
    { n:'002', card:'B002', date:'20.09 22:05', folder:'002_B002', bytes:20, rclass:'r-ok' },
  ]}};
  const api = new Proxy({}, { get: (_, k) => async (...a) => { calls.push(String(k)); return k === 'reportRead' ? REP[a[0]] : null; } });
  let answer = true;
  const ctx3 = vm.createContext({
    S: { dests: [{ path:'/Volumes/SHUTTLE_1', name:'SHUTTLE_1' }], historyHidden: [], historyClearedAt: '' },
    window: { ingesto: api },
    document: { getElementById: () => ({ style:{}, textContent:'', innerHTML:'', disabled:false, querySelectorAll: () => [] }) },
    renderSessionLog: (rows) => { shown = rows; },
    persistPrefs: () => { saved = { hidden: ctx3.S.historyHidden.slice(), at: ctx3.S.historyClearedAt }; },
    // The confirmation window answers what the test says (askConfirm, dialogs.js).
    askConfirm: async () => answer,
    Map, Set, Array, String, Number, Promise, Date, Math, Object, console,
  });
  vm.runInContext('let _sessBusy=false,_sessAgain=false,_sessRows=[];', ctx3);
  for (const f of ['tr', 'historyKey', 'recDateMs', 'mergeHistory', 'refreshSessionLog', 'clearIngestHistory', 'restoreIngestHistory'])
    vm.runInContext(extractFn(REND, f), ctx3);
  const settle = () => new Promise(r => setTimeout(r, 20));

  await ctx3.refreshSessionLog();
  ok(shown && shown.length === 2, 'before clearing, the two cards are listed');
  ctx3.clearIngestHistory(); await settle();
  ok(shown && shown.length === 0, 'after clearing, none is listed');
  ok(saved && saved.hidden.length === 2 && saved.at, 'what was hidden is saved, so it stays cleared after a restart');
  ok(calls.every(c => c === 'reportRead' || c === 'historyLocalRead'),
     `only the reports and this computer's history were READ, nothing written or deleted (${[...new Set(calls)].join(', ')})`);

  // A card ingested after the clear shows up.
  REP['/Volumes/SHUTTLE_1'].records.push({ n:'003', card:'C003', date:'21.09 09:10', folder:'003_C003', bytes:5, rclass:'r-ok' });
  await ctx3.refreshSessionLog();
  ok(shown && shown.length === 1 && shown[0].rec.card === 'C003', 'a card ingested after the clear appears');

  // A counter and a card name reused on another shoot are another line.
  ok(ctx3.historyKey({ n:'001', card:'A001', date:'20.09 21:48' }) !== ctx3.historyKey({ n:'001', card:'A001', date:'05.10 08:02' }),
     'the same number and card name on another day is not hidden');

  // And it can be undone.
  ctx3.restoreIngestHistory(); await settle();
  ok(shown && shown.length === 3, 'Show it again brings every line back');

  // Declining the confirmation changes nothing.
  ctx3.clearIngestHistory(); await settle();
  const before = ctx3.S.historyHidden.length;
  answer = false;
  ctx3.restoreIngestHistory(); await settle();
  ctx3.clearIngestHistory(); await settle();
  ok(ctx3.S.historyHidden.length === 0 && before === 3, 'declining the confirmation hides nothing');

  // What comes back from the preferences file is checked: test-settings.js.
}

console.log('\nthe history says VERIFIED only when the copy was read back (2.9.1)');
{
  // renderSessionLog() run on three records, its HTML read back.
  const c = vm.createContext({ S: { historyHidden: [], dests: [] }, _sessOpen: new Set(), historyKey: r => r.n,
    esc: x => String(x == null ? '' : x).replace(/[&<>"]/g, ''), fmtSize: () => '1 GB', sessDetails: () => '',
    tr: x => x, trf: (x, v) => x.replace(/\{(\w+)\}/g, (m, k) => String(v[k])),
    SESS_ICON: { 'r-ok': '', 'r-err': '', 'r-suspect': '' }, Number, String, Array, Set, Math, Date, isNaN,
    document: { getElementById: (id) => (c.__els[id] = c.__els[id] || { innerHTML: '', textContent: '', disabled: false, style: {}, querySelector: () => null, querySelectorAll: () => [] }) },
    __els: {} });
  vm.runInContext(['fmtDay', 'sessDate', 'renderSessionLog'].map(n => extractFn(REND, n)).join('\n'), c);
  const row = (n, modeClass, rclass) => ({ rec: { n, card: 'A' + n, modeClass, rclass: rclass || 'r-ok' }, drives: [{ name: 'D', present: true }] });
  c.renderSessionLog([row('1', 'm-fast'), row('2', 'm-sizecheck'), row('3', 'm-secure'), row('4', 'm-pro'), row('5', 'm-fast', 'r-err')]);
  const html = c.__els['sess-list'].innerHTML;
  const badges = [...html.matchAll(/>(VERIFIED|COPIED|FAILED|SUSPECT)</g)].map(m => m[1]);
  ok(badges.join(',') === 'COPIED,COPIED,VERIFIED,VERIFIED,FAILED',
     'FAST and SIZE CHECK: COPIED; SECURE and PRO: VERIFIED; an error: FAILED (' + badges.join(',') + ')');
}

console.log('\none format for sizes, durations and dates (2.9.1)');
{
  const f = vm.createContext({ Math, String, isFinite, Number });
  vm.runInContext(['fmtSize', 'fmtSizePair', 'fmtEta', 'fmtReportDur', 'fmtReportDate'].map(n => extractFn(REND, n)).join('\n'), f);
  ok(f.fmtSize(128e9) === '128.0 GB', 'a 128 GB card reads 128.0 GB, as in the Finder (' + f.fmtSize(128e9) + ')');
  ok(f.fmtSize(512) === '512 B' && f.fmtSize(1500) === '1.5 KB', 'small sizes too');
  ok(/64\.0 GB/.test(f.fmtSizePair(64e9, 128e9)) && /128\.0 GB/.test(f.fmtSizePair(64e9, 128e9)), 'the pair shares the same decimal scale (' + f.fmtSizePair(64e9, 128e9) + ')');
  ok(f.fmtEta(663) === '11m03s' && f.fmtEta(663) === f.fmtReportDur(663000), 'durations are spelled the same in the window and the report (11m03s)');
  ok(f.fmtEta(3900) === '1h05m' && f.fmtEta(3900) === f.fmtReportDur(3900000), 'and past an hour (1h05m)');
  ok(/^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}$/.test(f.fmtReportDate('2026-09-24T07:12:00Z')), 'dates read DD.MM.YYYY HH:MM');
  ok(/const dateStr=`\$\{p\(now\.getDate\(\)\)\}\.\$\{p\(now\.getMonth\(\)\+1\)\}\.\$\{now\.getFullYear\(\)\}/.test(REND), 'and each report line carries the year');
  ok(/dateStr = fmtReportDate\(d\.toISOString\(\)\)/.test(REND), 'and so does the "not formatted since" window');
}

console.log('\nleaving kiosk mode redraws the main window (2.9.1)');
{
  const fn = extractFn(REND, 'applyKioskMode');
  const exit = fn.slice(fn.indexOf('} else {'));
  ok(/renderZoneList\('src'\)/.test(exit) && /renderSourceInfoCards\(\)/.test(exit) && /updateBtn\(\)/.test(exit),
     'the source list, the card panel and the button are redrawn');
  const start = extractFn(REND, 'onStartBtn');
  ok(/if\(!S\.sources\.length \|\| !S\.dests\.length\)\{ updateBtn\(\); return; \}/.test(start),
     'and START with no card or no destination does nothing');
}

console.log('\nthe modes: one list, shared by the engine and the window');
{
  // The window loads the shared file as a plain script, as Electron does.
  const win = { };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'shared', 'modes.js'), 'utf8'), { window: win });
  const M = win.IngestoShared && win.IngestoShared.MODE;
  ok(M && M.FAST === 'fast' && M.SIZE_CHECK === 'normal' && M.SECURE === 'slow' && M.PRO === 'pro',
     'the window gets the four modes, with the values every earlier file records');
  ok(win.IngestoShared.MODES.join() === 'fast,normal,slow,pro', 'and the list of modes, in order');
  ok(win.IngestoShared.modeVerifiesContents('slow') && win.IngestoShared.modeVerifiesContents('pro') &&
     !win.IngestoShared.modeVerifiesContents('fast') && !win.IngestoShared.modeVerifiesContents('normal'),
     'SECURE and PRO verify the contents, FAST and SIZE CHECK do not');
  const tag = REND.indexOf('<script src="../shared/modes.js"></script>');
  const use = REND.indexOf('= window.IngestoShared;');
  ok(tag > 0 && use > tag, 'index.html loads the shared file before it reads it');
  ok(!/function modeVerifiesContents\(/.test(REND), 'and has no copy of the rule of its own');
  const code = REND.split('\n').filter(l => !/^\s*(\/\/|\/\*|\*)/.test(l)).join('\n');
  const literal = code.match(/[=!]==\s*'(fast|normal|slow|pro)'/g);
  ok(!literal, 'no mode is compared by its raw value in the window' + (literal ? ' : ' + literal.join(', ') : ''));
}

console.log('\nthe state of the window is declared in one place');
{
  // Every field of S the code reads or writes is declared, with its starting
  // value and what it holds, in the S literal of state.js. A field that only
  // appears where it is first set cannot be found by someone reading state.js.
  const st = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'scripts', 'state.js'), 'utf8');
  const lit = st.slice(st.indexOf('const S = {'), st.indexOf('\n};', st.indexOf('const S = {')));
  const declared = new Set([...lit.matchAll(/(?:^|[,{])\s*([A-Za-z_$][\w$]*)\s*:/gm)].map(m => m[1]));
  const used = new Set([...REND.matchAll(/\bS\.([A-Za-z_$][\w$]*)/g)].map(m => m[1]));
  const missing = [...used].filter(k => !declared.has(k));
  ok(declared.size > 40 && missing.length === 0,
     `every field of S is declared in state.js (${declared.size})` + (missing.length ? ' : ' + missing.join(', ') : ''));
}

console.log('\nno code in the markup, and the window refuses inline script');
{
  const HTML = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'index.html'), 'utf8');
  const markup = HTML.replace(/<!--[\s\S]*?-->/g, '');
  const inMarkup = markup.match(/<[a-zA-Z][^<>]*\son[a-z]+\s*=[^<>]*>/g) || [];
  ok(inMarkup.length === 0, 'index.html holds no onclick="..." or other handler attribute' + (inMarkup.length ? ' : ' + inMarkup[0].slice(0, 80) : ''));
  // The HTML the window's code draws. The ingest report is a page of its own,
  // written to the destination (reports.js, report-template.js): not this window.
  const dir = path.join(__dirname, '..', 'src', 'renderer', 'scripts');
  const drawn = fs.readdirSync(dir).filter(f => !/^report/.test(f)).flatMap(f =>
    (fs.readFileSync(path.join(dir, f), 'utf8').match(/<[a-zA-Z][^<>`]*\son[a-z]+=\\?["'][^<>]*>/g) || []).map(m => f + ': ' + m.slice(0, 70)));
  ok(drawn.length === 0, 'and neither does the HTML its code draws' + (drawn.length ? ' : ' + drawn[0] : ''));
  const csp = (HTML.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/) || [])[1] || '';
  const scriptSrc = (csp.match(/script-src ([^;]+)/) || [])[1] || '';
  ok(scriptSrc.trim() === "'self'", `the policy runs only the scripts of its own files (script-src ${scriptSrc.trim()})`);
  // The end-of-ingest sounds are files of the app: the policy must let them
  // play (with default-src 'none' alone, media would be refused in silence).
  const sounds = [...(REND.match(/new Audio\(([^)]*)\)/) || [''])[0].matchAll(/sounds\/[a-z]+\.wav/g)].map(m => m[0]);
  ok(sounds.length === 2 && sounds.every(f => fs.existsSync(path.join(__dirname, '..', 'src', 'renderer', f))) &&
     /(^|;)\s*media-src 'self'\s*(;|$)/.test(csp), 'and lets its own sounds play (media-src \'self\')');
  // Every control bindings.js names is in the markup: a handler bound to
  // nothing is a button that does nothing.
  const B = fs.readFileSync(path.join(dir, 'bindings.js'), 'utf8');
  const sels = [...B.matchAll(/^on\('([^']+)', '([a-z]+)'/gm)].map(m => m[1]);
  const ids = new Set([...markup.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
  const hooks = new Set([...markup.matchAll(/\sdata-js="([^"]+)"/g)].map(m => m[1]));
  const lost = sels.filter(x => x.startsWith('#') ? !ids.has(x.slice(1)) : !hooks.has((x.match(/data-js="([^"]+)"/) || [])[1]));
  ok(sels.length >= 140 && lost.length === 0, `every one of the ${sels.length} bindings finds its control` + (lost.length ? ' : ' + lost.join(', ') : ''));
  const unbound = [...hooks].filter(h => !B.includes(`[data-js="${h}"]`));
  ok(unbound.length === 0, 'and every data-js name of the markup is bound' + (unbound.length ? ' : ' + unbound.join(', ') : ''));
}

console.log('\nthe main window of 2.18.0: what is set once per shoot sits in one card');
{
  const CSS = REND;
  const markup = REND.slice(REND.indexOf('<div id="main">'), REND.indexOf('<div id="sum-ov">'));
  const right = markup.slice(markup.indexOf('id="panel-right"'));
  ok(/id="folder-card"[\s\S]*?id="next-folder"[\s\S]*?id="cnt-box"[\s\S]*?id="counter-auto-btn"[\s\S]*?id="tpl-sel"[\s\S]*?id="tpl-edit"[\s\S]*?id="launch"/.test(right),
     'the Folder card, at the bottom of the Destinations column above START: the next folder, the counter, the template menu, Edit');
  ok(/id="dst-setup"[\s\S]*?Folder Structure[\s\S]*?id="fs-done"[\s\S]*?Preview[\s\S]*?id="tpl-preview"[\s\S]*?id="tpl-box"[\s\S]*?id="ins-btn"[\s\S]*?data-js="add-tok-sep"[\s\S]*?Saved templates[\s\S]*?id="presets-row"/.test(right),
     'Edit opens the editor in the same column: Preview first, then the template with Insert and /, then the saved templates');
  ok(/\.fs-editor\{position:absolute;inset:0;/.test(CSS) && /\.panel-right\{position:relative;\}/.test(CSS),
     'the editor covers the column, at its width, rather than opening a wider panel');
  ok(!/no-src|no-dst/.test(REND), 'nothing is hidden any more until a card or a destination is loaded: the card is always there');
  ok(!/id="counter-sec"|id="src-info-title"/.test(REND), 'the separate Counter and Loaded Cards blocks are gone');
  ok(!/id="global-meta-sec"|id="copy-info-title"|id="meta-(cam|model|pp|note)"/.test(REND),
     'no Copy Info block of its own: a loaded card carries its own fields, the defaults live in S');
  ok(/#center-controls\{margin-top:auto;\}/.test(CSS), 'the copy modes stay at the bottom, the history never moves them');
  // One rule for the title row of every column: same height, same distance to the card.
  ok(/\.panel-hd, \.panel-scroll > \.sec-title, #vols-hd\{\s*display:flex; align-items:center; box-sizing:border-box;\s*min-height:28px; flex-shrink:0; padding:0 4px; margin:0 0 -6px;\s*\}/.test(CSS),
     'the titles above the cards share one rule: row height, 4 px from the edge, 6 px to the card');
  // 28 px is a minimum (2.15.2): a fixed height let the tools, gone onto a
  // second line in French, fall on the list.
  { const rule = CSS.slice(CSS.indexOf('.panel-hd, .panel-scroll > .sec-title'));
    ok(!/^[^}]*[^-]height:/.test(rule), 'a title row is never given a fixed height: it grows with what it holds'); }
  ok(/#refresh-btn\{padding:5px 6px;/.test(CSS) && /#refresh-btn \.rfr-ico svg\{width:17px;height:17px;\}/.test(CSS),
     'the refresh button is 28 px high, the height of the row, so the rows stay aligned');
  ok(/<div class="vh-tools" id="vh-tools">\s*<button class="pillbtn" id="fb-system">[\s\S]*?id="refresh-btn"[\s\S]*?<\/button>\s*<\/div>/.test(REND) &&
     /#vols-hd \.vh-tools\{display:flex;align-items:center;gap:9px;margin-left:auto;\}/.test(CSS),
     'the volume tools wrap as one group, at the right, never one icon alone');
  ok(/<div class="ctabs" id="ctabs" role="tablist">\s*<button class="ctab on" id="tab-vols" role="tab" aria-selected="true">Volumes<span class="ctab-n" id="vcnt">-<\/span><\/button>\s*<button class="ctab" id="tab-hist" role="tab" aria-selected="false">History<span class="ctab-n" id="hcnt"><\/span><\/button>/.test(REND),
     'the centre column has two tabs, Volumes and History, each with its count');
  ok(!/<div class="sec-title[^"]*" style="[^"]*padding/.test(REND), 'and no title carries a spacing of its own in the markup');
  ok(!/titlebar-logo/.test(REND), 'the title bar shows the name, without the icon');
}

console.log('\nFolder Names: switching to Strict corrects what is typed (2.14.0)');
{
  const noop = () => {};
  const kop = { value:'Jean Dupont' }, kcam = { value:'' };
  let saved = 0, scanned = 0;
  const c = vm.createContext({
    S:{ folderNames:'flexible', copying:false, dests:[{}],
        sources:[{ operator:'Hélène Dupont', camera:'FX 6', note:'a note, kept' }],
        copyDefaults:{ operator:'Hélène Dupont', camera:'FX 6', pp:'SLOG3', note:'n' },
        tokens:[{ type:'var', key:'counter' }, { type:'sep', key:'_' }, { type:'sep', key:'DAY 1' }, { type:'sep', key:' ' }] },
    asciiFold:t => t.normalize('NFD').replace(/[̀-ͯ]/g, ''),
    document:{ getElementById:(id) => id === 'k-op' ? kop : id === 'k-cam' ? kcam : null, querySelectorAll:() => [] },
    renderTemplate:noop, renderSourceInfoCards:noop, updatePreview:noop, scanCounter:() => scanned++, persistPrefs:() => saved++,
    renderFolderNames:noop,
  });
  vm.runInContext(['nameRule', 'tplText', 'cleanMeta', 'setFolderNames'].map(n => extractFn(REND, n)).join('\n'), c);
  c.setFolderNames('strict');
  const S2 = c.S;
  ok(S2.folderNames === 'strict' && saved === 1 && scanned === 1, 'saved, and the counter read again under the new template');
  ok(S2.sources[0].operator === 'HeleneDupont' && S2.sources[0].camera === 'FX6' && S2.sources[0].note === 'a note, kept',
     'the cards are corrected, the note is not');
  ok(S2.copyDefaults.operator === 'HeleneDupont' && S2.copyDefaults.camera === 'FX6', 'and the defaults of the next card');
  ok(kop.value === 'JeanDupont', 'and the kiosk fields');
  ok(S2.tokens.map(t => t.key).join('|') === 'counter|_|DAY1', 'and the fixed text of the template, an empty piece dropped');
  S2.sources[0].operator = 'Jean Marc'; c.setFolderNames('flexible');
  ok(S2.folderNames === 'flexible' && S2.sources[0].operator === 'Jean Marc', 'switching to Flexible changes nothing typed');
  S2.copying = true; c.setFolderNames('strict');
  ok(S2.folderNames === 'flexible', 'never during an ingest');
  c.setFolderNames('loose');
  ok(S2.folderNames === 'flexible', 'an unknown value is refused');
}

console.log('\na button says what happens when it is clicked (2.12.2)');
{
  // The rule: the verb of the question, never Yes/No, Cancel to back out,
  // one or two words, OK only where there is nothing to decide. Read without
  // the question, the buttons must still make sense.
  const code = REND.replace(/\/\/[^\n]*/g, '');
  ok(!/(^|[^.\w])(confirm|alert)\(/m.test(code),
     'no confirm() or alert(): they can only say OK (askConfirm names the action)');
  const words = t => t.replace(/\$\{[^}]*\}/g, ' ').replace(/&[a-z]+;/g, ' ')
                      .replace(/[↻⟳+✕×←→…]/g, ' ').replace(/\d+/g, ' ')
                      .split(/\s+/).filter(w => /[A-Za-z]/.test(w));
  const labels = [];
  // Buttons of the markup, and those built by the scripts. The copy-mode
  // cards, the items of the insert menu and the Folder Names choices are
  // choices in a list, not buttons that act, and carry a description under
  // their name.
  for (const m of REND.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
    if (/class="[^"]*\b(mbtn|ins-it|nm-opt)\b/.test(m[1])) continue;
    const text = m[2].replace(/<[^>]*>/g, ' ').replace(/`\s*\+\s*`/g, '').trim();
    if (text) labels.push(text);
  }
  for (const m of REND.matchAll(/\blabel:\s*'([^']*)'/g)) labels.push(m[1]);
  ok(labels.length > 40, `the labels are found (${labels.length})`);
  const yesNo = labels.filter(t => /^(yes|no)$/i.test(t.trim()));
  ok(yesNo.length === 0, 'never Yes or No' + (yesNo.length ? ' : ' + yesNo.join(' | ') : ''));
  // A count followed by its action ("3 hidden, show again") is read as the
  // action: only what follows the comma is counted.
  const long = labels.filter(t => words(t.split(',').pop()).length > 2);
  ok(long.length === 0, 'one or two words' + (long.length ? ' : ' + long.join(' | ') : ''));
  // The native dialogs of the main process.
  const MAIN = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'main.js'), 'utf8');
  const native = [...MAIN.matchAll(/buttons:\s*\[([^\]]*)\]/g)]
    .flatMap(m => [...m[1].matchAll(/t\('([^']*)'\)/g)].map(x => x[1]));
  ok(native.length >= 4, `the buttons of the native dialogs are found (${native.length})`);
  const badNative = native.filter(t => /^(yes|no|ok|stay)$/i.test(t) || words(t).length > 2);
  ok(badNative.length === 0, 'and they follow the same rule' + (badNative.length ? ' : ' + badNative.join(' | ') : ''));
  ok(native.filter(t => t === 'Cancel').length === native.length / 2, 'each one backs out with Cancel');
}

console.log('\na folder dropped from the file manager goes to the column it was dropped on');
{
  // Reported on 2.16.0: a folder dropped on the right part of the Source
  // column was added as a destination. The zone was decided by a fixed
  // position (264 px) while the Source column is wider than that.
  // The columns as the window lays them out at 1200, 1500 and 1920 px.
  const layouts = [{ w: 1200, src: [12, 318], center: [330, 850], dst: [862, 1188] },
                   { w: 1500, src: [12, 344], center: [356, 1124], dst: [1136, 1488] },
                   { w: 1920, src: [16, 388], center: [402, 1498], dst: [1512, 1904] }];
  for (const L of layouts) {
    const added = [];
    const ctx = vm.createContext({ _lastMouseX: 0, cardNameForPath: (p) => p,
      window: { innerWidth: L.w, ingesto: { resolvePath: async (p) => ({ path: p, name: p }) } },
      document: { getElementById: (id) => id === 'center' ? { getBoundingClientRect: () => ({ left: L.center[0], right: L.center[1], width: L.center[1] - L.center[0] }) } : null },
      addToZone: (z) => added.push(z) });
    vm.runInContext(extractFn(REND, 'onFinderDrop') + '\n' + extractFn(REND, 'zoneAtX'), ctx);
    const xs = [L.src[0] + 2, (L.src[0] + L.src[1]) / 2, L.src[1] - 2, L.dst[0] + 2, L.dst[1] - 2];
    for (const x of xs) await ctx.onFinderDrop('/Volumes/X', x);
    ok(added.join() === 'src,src,src,dst,dst', `${L.w} px: dropped anywhere on Source it is a source, on Destination a destination (${added.join()})`);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
})();
