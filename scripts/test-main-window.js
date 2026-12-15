#!/usr/bin/env node
// The main window of 2.18.0, run on the real code of the window:
//
//   the volume list    grouped by kind, sorted by name or free space, each
//                      volume carrying the numbers of the cards and
//                      destinations it holds (SRC1, DST2...)
//   the Folder card    the next folder, the counter in it, the template menu
//   the columns        dragged wider or narrower within their limits
//   the fills          the queue fills; a loaded card shows its outcome
//
//   node scripts/test-main-window.js
//
const vm = require('vm');
const { RENDERER: REND, extractFn, extractConst } = require('./lib/source');

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ok   ' + l); } else { fail++; console.log('  FAIL ' + l); } };
const esc = x => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// A const of the window, written on one line or as an array over several.
const constOf = (name) => {
  const m = REND.match(new RegExp('^const ' + name + ' = (?:\\[[\\s\\S]*?\\];|\\{[\\s\\S]*?\\};|.*;)$', 'm'));
  if (!m) throw new Error('const ' + name + ' not found');
  return m[0];
};

// ── The volume list ─────────────────────────────────────────────────────────
console.log('\nthe volume list');
{
  const grid = { innerHTML: '', cls: new Set(), querySelectorAll: () => [] };
  grid.classList = { toggle: (c, v) => v ? grid.cls.add(c) : grid.cls.delete(c) };
  const els = { 'vols-grid': grid, vcnt: { textContent: '' } };
  let saved = 0;
  const c = vm.createContext({
    S: { volumes: [], sources: [], dests: [], filters: { system: false, network: false }, hiddenVolumes: new Set(), showHidden: false,
         volSort: { by: 'name', dir: 1 }, volView: 'list', copying: false, centerView: 'volumes' },
    document: { getElementById: id => els[id] || null },
    window: { ingesto: { platform: 'darwin' } },
    esc, persistPrefs: () => saved++, getVolIcon: (v, isSrc, isDst) => `<i data-ico="${isSrc ? 'src' : isDst ? 'dst' : 'none'}"></i>`,
    fmtSize: b => (b / 1e9).toFixed(1) + ' GB', String, Number, Math, Set, Array,
  });
  vm.runInContext([constOf('VOL_GROUPS'), extractFn(REND, 'volIconSymbol'), extractFn(REND, 'pathContains'), extractFn(REND, 'onVolume'), extractFn(REND, 'volumeOf'),
    extractFn(REND, 'volBadges'), extractFn(REND, 'setVolSort'), extractFn(REND, 'setVolView'), extractFn(REND, 'paintVolView'), extractFn(REND, 'renderVolumes')].join('\n'), c);
  const V = (name, o) => Object.assign({ name, path: '/Volumes/' + name, fsType: 'external', totalSize: 2e12, usedSize: 1e12, freeSize: 1e12, format: 'exFAT' }, o);
  c.S.volumes = [
    // As macOS lists it: /Volumes/Macintosh HD, the disk mounted at "/" (rootPath).
    V('Macintosh HD', { path: '/Volumes/Macintosh HD', rootPath: '/', isSystem: true, format: 'APFS', freeSize: 300e9 }),
    V('NAS', { isNetwork: true, format: 'SMB', freeSize: 9e12 }),
    V('RAID', { freeSize: 4e12 }),
    V('A001', { fsType: 'sdcard', totalSize: 256e9, freeSize: 10e9 }),
    V('SHUTTLE', { freeSize: 500e9 }),
  ];
  c.S.sources = [{ path: '/Volumes/A001' }, { path: '/Users/noar/Desktop/B002' }];
  c.S.dests = [{ path: '/Volumes/RAID/SHOOT' }, { path: '/Volumes/SHUTTLE' }];

  ok(c.onVolume('/Volumes/RAID', '/Volumes/RAID/SHOOT') && !c.onVolume('/Volumes/RAID', '/Volumes/RAID2'),
     'a folder lies on its volume, and RAID2 is not RAID');
  ok(c.onVolume('/', '/Users/noar') && c.onVolume('C:\\', 'C:\\Users'), 'the root of the system holds every path under it');
  ok(c.onVolume('D:\\', 'd:\\DCIM') && c.onVolume('/Volumes/A001', '/volumes/a001/DCIM'), 'case does not matter on Windows and macOS (pathContains)');
  ok(!c.onVolume('/Volumes/A001', '/Volumes/A001/../B002'), 'nor does a ".." that climbs out of the volume fool it');
  ok(c.volumeOf('/Volumes/A001/DCIM').name === 'A001' && c.volumeOf('/Users/noar/Desktop/B002').name === 'Macintosh HD',
     'a path belongs to the deepest volume holding it, not to the system disk mounted at "/"; a folder of the home, to the system disk');
  { const keep = c.S.volumes; c.S.volumes = keep.slice().reverse();
    ok(c.volumeOf('/Volumes/A001/DCIM').name === 'A001', 'whatever the order the system lists the volumes in');
    c.S.volumes = keep; }
  ok(c.volumeOf('/Volumes/Macintosh HD/Users/x').name === 'Macintosh HD' && c.volumeOf('E:\\DCIM') === null,
     'the system disk is also found by its /Volumes name; a path on no listed volume has none');

  c.renderVolumes();
  const h = grid.innerHTML;
  const groups = [...h.matchAll(/<div class="vl-group">([A-Z]+)<span>(\d+)<\/span>/g)].map(m => m[1] + ':' + m[2]);
  ok(groups.join() === 'CARDS:1,DRIVES:2,NETWORK:1,SYSTEM:1', 'grouped by kind, cards first, the system last: ' + groups.join());
  const names = [...h.matchAll(/class="vl-n"[^>]*>([^<]+)</g)].map(m => m[1]);
  ok(names.join() === 'A001,RAID,SHUTTLE,NAS,Macintosh HD', 'and by name inside each group: ' + names.join());
  const row = n => (h.split('<div class="vl-row').find(x => x.includes('>' + n + '<')) || '');
  ok(/tag-src">SRC1</.test(row('A001')) && !/tag-dst/.test(row('A001')), 'the card loaded as SRC1 carries SRC1');
  ok(/tag-dst">DST1</.test(row('RAID')) && /tag-dst">DST2</.test(row('SHUTTLE')), 'each destination drive carries its number, a folder on it too');
  ok(/tag-src">SRC2</.test(row('Macintosh HD')), 'a card loaded from a folder on the system disk badges that disk');
  ok(/exFAT · 256\.0 GB/.test(row('A001')) && /SMB/.test(row('NAS')), 'under the name, its format and its capacity');
  ok(/data-ico="src"/.test(row('A001')) && /data-ico="dst"/.test(row('RAID')) && /data-ico="none"/.test(row('NAS')),
     'the icon is red or green only on the volumes that hold a card or a destination');
  ok(c.document.getElementById('vcnt').textContent === 5, 'the tab counts the volumes listed');

  // Linux lists its system disk at "/", which holds every path: the icon of
  // the system disk must not turn red for a card on /media/... (2.18.0 audit).
  { const keep = [c.S.volumes, c.S.sources, c.S.dests];
    c.S.volumes = [V('System', { path: '/', isSystem: true }), V('A001', { path: '/media/u/A001', fsType: 'sdcard' })];
    c.S.sources = [{ path: '/media/u/A001' }]; c.S.dests = [];
    c.renderVolumes();
    const sys = grid.innerHTML.split('<div class="vl-row').find(x => x.includes('>System<')) || '';
    ok(/data-ico="none"/.test(sys) && !/tag-src/.test(sys), 'Linux: the system disk at "/" is neither red nor badged for a card on /media');
    [c.S.volumes, c.S.sources, c.S.dests] = keep; c.renderVolumes(); }
  c.setVolSort('free');
  const free = [...grid.innerHTML.matchAll(/class="vl-n"[^>]*>([^<]+)</g)].map(m => m[1]);
  ok(c.S.volSort.by === 'free' && c.S.volSort.dir === -1 && free.join() === 'A001,RAID,SHUTTLE,NAS,Macintosh HD',
     'sorted by free space: most free first, inside each group');
  c.setVolSort('free');
  const free2 = [...grid.innerHTML.matchAll(/class="vl-n"[^>]*>([^<]+)</g)].map(m => m[1]);
  ok(c.S.volSort.dir === 1 && free2.join() === 'A001,SHUTTLE,RAID,NAS,Macintosh HD', 'a second click turns the order round');
  ok(saved === 2, 'the order is kept between launches');
  ok(/data-sort="free">FREE<span> ▲<\/span>/.test(grid.innerHTML) && /data-sort="name">NAME<span><\/span>/.test(grid.innerHTML),
     'the arrow is on the column sorted, apart from its name so the name is translated');

  c.setVolView('icons');
  { const h = grid.innerHTML;
    ok(c.S.volView === 'icons' && grid.cls.has('vicons') && saved === 3, 'the icons view, kept between launches');
    const gr = [...h.matchAll(/<div class="vl-group">([A-Z]+)<span>\d+<\/span><\/div><div class="vt-grid">/g)].map(m => m[1]);
    ok(gr.join() === 'CARDS,DRIVES,NETWORK,SYSTEM', 'tiles grouped as in the list: ' + gr.join());
    ok(/class="vt vl-row[^"]*"[^>]*>[\s\S]*?>A001<[\s\S]*?tag-src">SRC1</.test(h) && /exFAT · 256\.0 GB/.test(h),
       'a tile carries the same name, badges, format and capacity');
    ok(/data-sort="free"/.test(h), 'and the same sort');
  }
  c.setVolView('nonsense'); ok(c.S.volView === 'icons', 'an unknown view changes nothing');
  c.setVolView('list'); ok(!grid.cls.has('vicons') && !/vt-grid/.test(grid.innerHTML), 'back to the list');
  c.S.filters.system = true; c.S.filters.network = true; c.renderVolumes();
  ok(!/Macintosh HD|>NAS</.test(grid.innerHTML) && !/SYSTEM<span>|NETWORK<span>/.test(grid.innerHTML),
     'HIDE SYSTEM and HIDE NETWORK take their volumes and their group out');
  c.S.filters.system = false; c.S.filters.network = false;
  c.S.hiddenVolumes = new Set(['/Volumes/SHUTTLE']); c.renderVolumes();
  ok(!/>SHUTTLE</.test(grid.innerHTML), 'a volume hidden by hand is not listed');
  c.S.showHidden = true; c.renderVolumes();
  ok(/vl-row vl-hidden[^>]*>[\s\S]*?>SHUTTLE<[\s\S]*?tag-hidden">HIDDEN</.test(grid.innerHTML), 'until the eye shows it, marked HIDDEN');
  ok(/class="vl-n" data-i18n-skip title="&quot;&gt;&lt;img/.test((() => {
    c.S.volumes.push(V('"><img src=x onerror=alert(1)>')); c.renderVolumes(); return grid.innerHTML; })()) &&
     !/<img src=x/.test(grid.innerHTML), 'a hostile volume name is shown as text, never as markup');
}

// ── A destination row ───────────────────────────────────────────────────────
console.log('\na destination shows the free space of its own drive');
{
  const list = { innerHTML: '', querySelectorAll: () => [] };
  const els = { 'dst-list': list, 'dst-zone': { classList: { toggle(){} } }, 'dst-hint': {}, 'dst-count': {} };
  const c = vm.createContext({ S: { sources: [], dests: [{ name: 'RAID', path: '/media/u/RAID/SHOOT' }],
      volumes: [{ name: 'System', path: '/', totalSize: 1e12, usedSize: 9e11, freeSize: 1e11 },
                { name: 'RAID', path: '/media/u/RAID', totalSize: 8e12, usedSize: 2e12, freeSize: 6e12 }] },
    document: { getElementById: id => els[id] || null }, window: { ingesto: { platform: 'linux' } },
    setTimeout(){}, applyIngestLock(){}, esc, destFolderLines: () => '', fmtSize: b => (b / 1e12).toFixed(1) + ' TB',
    String, Number, Math });
  vm.runInContext([constOf('ZONE_HINT'), extractFn(REND, 'pathContains'), extractFn(REND, 'onVolume'), extractFn(REND, 'volumeOf'), extractFn(REND, 'renderZoneList')].join('\n'), c);
  c.renderZoneList('dst');
  ok(/6\.0 TB free/.test(list.innerHTML) && /width:25%/.test(list.innerHTML), 'RAID\'s free space and bar, not those of the system disk listed before it');
  ok(els['dst-hint'].textContent === 'Add a destination' && els['dst-count'].textContent === '1', 'the zone offers to add a destination, the column counts one');
}

// ── The two drop zones ──────────────────────────────────────────────────────
// Empty column: the zone is large, breathes and says "Drop a …". As soon as one
// item is loaded: one still line saying "Add a …". Removing the last item
// brings the empty state back.
console.log('\nthe drop zones: empty, then loaded');
{
  const zone = () => ({ cls: new Set(), classList: { toggle(c, v){ v ? this.o.cls.add(c) : this.o.cls.delete(c); } }, init(){ this.classList.o = this; return this; } }).init();
  const els = { 'src-zone': zone(), 'dst-zone': zone(), 'src-hint': {}, 'dst-hint': {}, 'src-count': {}, 'dst-count': {},
                'dst-list': { innerHTML: '', querySelectorAll: () => [] } };
  const S = { sources: [], dests: [], volumes: [] };
  const c = vm.createContext({ S, document: { getElementById: id => els[id] || null }, window: { ingesto: { platform: 'darwin' } },
    setTimeout(){}, applyIngestLock(){}, esc, destFolderLines: () => '', fmtSize: () => '', String, Number, Math });
  vm.runInContext([constOf('ZONE_HINT'), extractFn(REND, 'pathContains'), extractFn(REND, 'onVolume'), extractFn(REND, 'volumeOf'), extractFn(REND, 'renderZoneList')].join('\n'), c);
  c.renderZoneList('src'); c.renderZoneList('dst');
  ok(els['src-zone'].cls.has('dz-empty') && els['src-hint'].textContent === 'Drop a card', 'no card: the Sources zone is empty and says "Drop a card"');
  ok(els['dst-zone'].cls.has('dz-empty') && els['dst-hint'].textContent === 'Drop a destination', 'no destination: the Destinations zone is empty and says "Drop a destination"');
  S.sources.push({ name: 'A001', path: '/Volumes/A001' }); c.renderZoneList('src');
  ok(!els['src-zone'].cls.has('dz-empty') && els['src-hint'].textContent === 'Add a card', 'one card: the zone leaves its empty state and says "Add a card"');
  ok(els['dst-zone'].cls.has('dz-empty'), 'the Destinations zone is not touched by a card');
  S.dests.push({ name: 'RAID', path: '/Volumes/RAID' }); c.renderZoneList('dst');
  ok(!els['dst-zone'].cls.has('dz-empty') && els['dst-hint'].textContent === 'Add a destination', 'one destination: "Add a destination"');
  S.sources.length = 0; c.renderZoneList('src');
  ok(els['src-zone'].cls.has('dz-empty') && els['src-hint'].textContent === 'Drop a card', 'the last card removed: back to the empty state');
}

// Breathing belongs to the empty state only; the red and green tints to every
// state. Read from the stylesheet's last word on each zone.
console.log('\nthe drop zones: colour and breathing');
{
  const css = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'renderer', 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = sel => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].split(',').some(x => x.trim() === sel)).map(m => m[2]);
  const animated = sel => rules(sel).some(b => /animation:\s*dzBreath/.test(b));
  ok(animated('.drop-zone.src-z.dz-empty:not(.over)') && animated('.drop-zone.dst-z.dz-empty:not(.over)'), 'an empty zone breathes, red for the cards, green for the destinations');
  ok(![...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some(m => /animation:\s*dzBreath/.test(m[2]) && !/dz-empty/.test(m[1])), 'nothing else breathes: a loaded zone is still');
  ok(rules('.drop-zone.src-z:not(.over)').some(b => /rgba\(242,85,90/.test(b)) && rules('.drop-zone.dst-z:not(.over)').some(b => /rgba\(53,201,139/.test(b)), 'the tints hold whether the zone is empty or not');
  ok(/@media \(prefers-reduced-motion:reduce\)\{\.drop-zone\.dz-empty\{animation:none/.test(css), 'no breathing when the system asks for reduced motion');
}

// Each PRO setting wears the colour of the step it governs in the queue:
// the checksum algorithm the verification (blue), Card re-read the card
// re-read (violet).
console.log('\nthe PRO settings take the colours of their steps');
{
  const css = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'renderer', 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'renderer', 'index.html'), 'utf8');
  const last = sel => { let v = null; for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (m[1].split(',').some(x => x.trim() === sel)) { const b = /background:([^;}]+)/.exec(m[2]) || /(?:^|;)color:([^;}]+)/.exec(m[2]); if (b) v = b[1].trim(); } return v; };
  const algos = [...html.matchAll(/<label class="([^"]*)"><input data-js="algo-[^"]+"/g)].map(m => m[1]);
  ok(algos.length === 3 && algos.every(c => /\bsw-verify\b/.test(c)), 'the three algorithm switches are verification switches');
  ok(/<label class="[^"]*\bsw-reread\b[^"]*"><input type="checkbox" aria-label="Card re-read" id="pro-dr-toggle"/.test(html), 'the Card re-read switch is a re-read switch');
  ok(last('.switch.sw-verify input:checked + .slider') === 'var(--blue)' && last('.pa-item.on .pa-cap') === 'var(--blue)', 'algorithm on: blue, like VERIFYING');
  ok(last('.switch.sw-reread input:checked + .slider') === 'var(--pro)' && last('.pa-item-dr.on .pa-cap') === 'var(--pro)', 'Card re-read on: violet, like CARD RE-READ');
}

// ── START with nothing to start ─────────────────────────────────────────────
console.log('\nthe START button before an ingest');
{
  const btn = () => ({ disabled: false, innerHTML: '', style: {}, cls: new Set(), init(){ const o = this; this.classList = { add(c){ o.cls.add(c); }, remove(c){ o.cls.delete(c); }, toggle(c, v){ v ? o.cls.add(c) : o.cls.delete(c); } }; return this; } }).init();
  const els = { 'start-btn': btn(), 'pause-btn': btn(), 'pause-badge': { style: {} }, 'pause-badge-txt': {} };
  const S = { copying: false, paused: false, sources: [], dests: [] };
  const c = vm.createContext({ S, document: { getElementById: id => els[id] || null }, PLAY_SVG: '<svg/>', PAUSE_SVG: '', STOP_SVG: '' });
  vm.runInContext([extractFn(REND, 'setPauseBadge'), extractFn(REND, 'updateBtn')].join('\n'), c);
  const b = els['start-btn'];
  c.updateBtn();
  ok(b.disabled && /Start Ingest/.test(b.innerHTML) && !/Insert/i.test(b.innerHTML) && b.cls.size === 0, 'no card: a plain grey START, the empty zone gives the instruction');
  S.sources.push({}); c.updateBtn();
  ok(b.disabled && /Choose a destination/.test(b.innerHTML), 'a card but no destination: the button names what is missing');
  S.dests.push({}); c.updateBtn();
  ok(!b.disabled && /Start Ingest/.test(b.innerHTML), 'a card and a destination: START is live');
}

// ── The Folder card ─────────────────────────────────────────────────────────
console.log('\nthe Folder card');
{
  const mk = (id) => ({ id, innerHTML: '', textContent: '', style: {}, attrs: {}, cls: new Set(),
    classList: { contains(c){ return this.o.cls.has(c); }, toggle(c, v){ (v === undefined ? !this.o.cls.has(c) : v) ? this.o.cls.add(c) : this.o.cls.delete(c); }, add(c){ this.o.cls.add(c); }, remove(c){ this.o.cls.delete(c); } },
    setAttribute(k, v){ this.attrs[k] = v; }, toggleAttribute(k, v){ if (v) this.attrs[k] = ''; else delete this.attrs[k]; },
    querySelectorAll: () => [], focus(){} });
  const els = {};
  const el = id => { if (!els[id]) { els[id] = mk(id); els[id].classList.o = els[id]; } return els[id]; };
  ['next-folder', 'cnt-box', 'tpl-cur', 'tpl-menu', 'tpl-sel', 'dst-setup', 'panel-right', 'fs-done'].forEach(el);
  els['cnt-box'].style.display = 'none';
  let tpl = '{counter}_{cardname}', locked = 0, loaded = null;
  const body = mk('body'); body.classList.o = body;
  const c = vm.createContext({
    S: { sources: [], counter: 7, presets: [{ name: 'Shoot', tokens: [{ type: 'var', key: 'counter' }, { type: 'txt', key: '_' }, { type: 'var', key: 'cardname' }] }, null, null, null], activePreset: -1 },
    document: { getElementById: id => els[id] || null, body, addEventListener(){} },
    esc, padCounter: n => String(n).padStart(3, '0'), buildTplStr: () => tpl,
    folderPathFromTemplate: (src, i, d, ct) => [tpl.split('{counter}').join(ct != null ? ct : '007').replace('{cardname}', src.name)],
    applyIngestLock: () => locked++, updatePreview(){}, loadFromSlot: i => { loaded = i; },
    String, Number, Array,
  });
  vm.runInContext(['renderFolderCard', 'toggleTemplateMenu', 'closeTemplateMenu', 'openFolderEditor'].map(n => extractFn(REND, n)).join('\n'), c);
  c.renderFolderCard();
  ok(els['next-folder'].innerHTML === '<button type="button" class="cnt-chip lockable" id="cnt-chip" title="Counter: click to change it">007</button>_A001',
     'without a card: the folder an A001 card would get, its counter drawn as a button: ' + els['next-folder'].innerHTML);
  ok(els['cnt-box'].style.display === '', 'the counter has its own row, on screen as long as the template uses it');
  c.S.sources = [{ name: '<B002>' }]; c.renderFolderCard();
  ok(/007<\/button>_&lt;B002&gt;$/.test(els['next-folder'].innerHTML), 'with a card: the folder of the first one, its name as text');
  ok(els['tpl-cur'].textContent === 'Custom' && !('data-i18n-skip' in els['tpl-cur'].attrs), 'a template not saved reads Custom, translated');
  c.S.activePreset = 0; c.renderFolderCard();
  ok(els['tpl-cur'].textContent === 'Shoot' && 'data-i18n-skip' in els['tpl-cur'].attrs, 'a saved one reads its name, never translated');
  ok(locked === 3, 'and the card is locked again each time it is drawn, so it stays locked during an ingest');
  tpl = '{cardname}_{counter}'; c.S.sources = [{ name: 'A007' }]; c.renderFolderCard();
  ok(els['next-folder'].innerHTML === 'A007_<button type="button" class="cnt-chip lockable" id="cnt-chip" title="Counter: click to change it">007</button>',
     'the number is found by its place in the template, not by its digits: A007 keeps its 007, the counter is the last one');
  tpl = '{cardname}'; els['cnt-box'].style.display = ''; c.renderFolderCard();
  ok(!/cnt-chip/.test(els['next-folder'].innerHTML) && els['cnt-box'].style.display === 'none',
     'a template without the counter has no number to change: no button, no counter row');

  c.toggleTemplateMenu();
  const m = els['tpl-menu'];
  ok(m.cls.has('open') && els['tpl-sel'].attrs['aria-expanded'] === 'true', 'the template menu opens');
  ok((m.innerHTML.match(/class="tm-it/g) || []).length === 4 && /tm-name" data-i18n-skip>Shoot<\/div>\s*<div class="tm-motif" data-i18n-skip>\{counter\}_\{cardname\}/.test(m.innerHTML),
     'four slots, each on two lines: its name, then its pattern');
  ok(/tm-it dim" role="menuitem" data-i="1" aria-disabled="true"/.test(m.innerHTML) && /tm-it on"[\s\S]*?tm-ck/.test(m.innerHTML),
     'an empty slot cannot be picked; the template in use is ticked');
  c.closeTemplateMenu();
  ok(!m.cls.has('open') && els['tpl-sel'].attrs['aria-expanded'] === 'false', 'and closes');
  body.cls.add('ingesting'); c.toggleTemplateMenu();
  ok(!m.cls.has('open'), 'during an ingest it does not open: the template of a running ingest is fixed');
  body.cls.delete('ingesting');

  c.openFolderEditor(true);
  ok(els['dst-setup'].style.display === '' && els['panel-right'].cls.has('editing'), 'Edit opens the editor over the column');
  c.openFolderEditor(false);
  ok(els['dst-setup'].style.display === 'none' && !els['panel-right'].cls.has('editing'), 'Done closes it');
}

// ── A refusal leads to what has to change ────────────────────────────────────
console.log('\nthe buttons of a refusal open what they point at');
{
  const did = [];
  const field = (id) => ({ scrollIntoView(){}, focus(){ did.push('focus ' + id); }, select(){}, value: '{counter}_{camera}', setSelectionRange(a, b){ did.push('select ' + a + '-' + b); } });
  const c = vm.createContext({ document: { getElementById: id => field(id) },
    openFolderEditor: on => did.push('editor ' + on) });
  vm.runInContext([extractFn(REND, 'pfEditTemplate'), extractFn(REND, 'pfChangeCounter'), extractFn(REND, 'focusCounter')].join('\n'), c);
  c.pfEditTemplate('{camera}');
  ok(did.join() === 'editor true,focus tpl-raw,select 10-18', 'EDIT TEMPLATE opens the editor, then selects the culprit: ' + did.join());
  did.length = 0; c.pfChangeCounter();
  ok(did.join() === 'focus counter-input', 'CHANGE COUNTER puts the cursor in the counter: ' + did.join());
}

// ── The columns ─────────────────────────────────────────────────────────────
console.log('\nthe side columns are resized within their limits');
{
  const main = { props: {}, style: { setProperty(k, v){ main.props[k] = v; } } };
  const c = vm.createContext({ S: { colWidths: { left: 0, right: 0 } }, window: { innerWidth: 1500 }, Math,
    document: { getElementById: id => id === 'main' ? main : (id === 'panel-right' ? { offsetWidth: 396 } : { offsetWidth: 376 }) } });
  vm.runInContext([constOf('COL_LIMITS'), constOf('COL_CENTER_MIN'), extractFn(REND, 'clampColWidth'), extractFn(REND, 'applyColWidths')].join('\n'), c);
  ok(c.clampColWidth('left', 0) === 0, '0 is the width the window chooses, kept as such');
  ok(c.clampColWidth('left', 100) === 260 && c.clampColWidth('right', 100) === 300, 'never narrower than the column can hold');
  ok(c.clampColWidth('left', 900) === 520, 'nor wider than it needs');
  c.window.innerWidth = 1300;
  ok(c.clampColWidth('left', 500) === 1300 - 396 - 520 - 60, 'and never so wide that the centre gets narrower than 520 px');
  c.window.innerWidth = 1100;
  ok(c.clampColWidth('left', 500) === 260, 'on a window too small for both, the column keeps its minimum');
  c.S.colWidths = { left: 400, right: 0 }; c.window.innerWidth = 1500; c.applyColWidths();
  ok(main.props['--col-left'] === '400px' && main.props['--col-right'] === '', 'the widths reach the grid; the default one is left to the stylesheet');
  ok(/#main\{grid-template-columns:var\(--col-left,376px\) 12px minmax\(0,1fr\) 12px var\(--col-right,396px\);/.test(REND),
     'which reads them, with the widths of before as the default');
  ok(/volSort:\{by:'name',dir:1\}/.test(REND.replace(/\s/g, '')) && /colWidths:\{left:0,right:0\}/.test(REND.replace(/\s/g, '')),
     'by default: volumes by name, columns at the window\'s widths');
}

// ── The fills ───────────────────────────────────────────────────────────────
console.log('\nthe columns of the history are resized within their limits');
{
  const card = { props: {}, style: { setProperty(k, v){ card.props[k] = v; } } };
  const c = vm.createContext({ S: { histCols: { card: 0, drives: 400, date: 10 } }, Math, Object,
    document: { getElementById: id => id === 'sess-card' ? card : null } });
  vm.runInContext([constOf('HIST_COL_LIMITS'), extractFn(REND, 'clampHistCol'), extractFn(REND, 'applyHistCols')].join('\n'), c);
  c.applyHistCols();
  ok(card.props['--hc-card'] === '' && card.props['--hc-drives'] === '320px' && card.props['--hc-date'] === '60px',
     'a default column keeps the stylesheet width; the others are held between their limits');
  ok(/var\(--hc-card,minmax\(60px,140px\)\) minmax\(90px,2fr\) var\(--hc-drives,minmax\(40px,1fr\)\) var\(--hc-date,78px\)/.test(REND),
     'FOLDER takes what CARD, DRIVES and DATE leave');
  ok((REND.match(/class="hc-grip" data-col="(card|drives|date)"/g) || []).length === 4 && /class="hc-grip" data-col="drives" data-inv="1"/.test(REND),
     'CARD, DRIVES and DATE are dragged by the edge of their title; the edge of FOLDER moves DRIVES');
}

console.log('\nthe queue fills; a loaded card only shows its outcome');
{
  const mkEl = () => { const kids = []; const o = { kids, cls: new Set(), classList: { toggle(c, v){ v ? o.cls.add(c) : o.cls.delete(c); } },
    querySelector: () => kids[0] || null, prepend: k => kids.unshift(k) }; return o; };
  const fillEl = () => { const f = { style: {}, dataset: {}, cls: new Set(), setAttribute(){}, className: '' };
    f.classList = { add: c => f.cls.add(c), remove: c => f.cls.delete(c) }; return f; };
  const els = {};
  const el = id => (els[id] = els[id] || Object.assign(mkEl(), { hidden: true, textContent: '' }));
  const c = vm.createContext({ document: { createElement: fillEl, getElementById: el },
    S: { sources: [{ path: '/A' }, { path: '/B' }, { path: '/C' }],
         tf: { multi: true, hasV1: true, sizeOnly: false, cards: [
           { path: '/A', phase: 'verify', d: 0.4, errors: 0, dests: [{ frac: 1, phase: 'done' }, { frac: 0.3, phase: 'verify' }] },
           { path: '/B', phase: 'queued', d: 0, errors: 0, dests: [{ frac: 0, phase: 'queued' }, { frac: 0, phase: 'queued' }] }] } },
    tfCardDone: x => x.d, Math });
  vm.runInContext(['setFill', 'tfDoneClean', 'sourceOutcome', 'paintSourceOutcome', 'fillSourceCards', 'tfFills'].map(n => extractFn(REND, n)).join('\n'), c);
  const e = mkEl();
  c.setFill(e, 0.25, 'copy');
  const f = e.kids[0];
  ok(f && f.style.transform === 'scaleX(0.2500)' && f.cls.has('ph-copy'), 'a quarter copied: a quarter of the line, green');
  c.setFill(e, 0.5, 'verify');
  ok(e.kids.length === 1 && f.style.transform === 'scaleX(0.5000)' && f.cls.has('ph-verify') && !f.cls.has('ph-copy'),
     'the same layer moves on and changes colour: it slides, nothing is redrawn');
  c.setFill(e, 7, 'done'); ok(f.style.transform === 'scaleX(1.0000)', 'never past the edge');
  c.setFill(e, NaN); ok(f.style.transform === 'scaleX(0.0000)' && f.cls.has('ph-queued'), 'nothing known: empty, waiting');

  c.tfFills();
  ok(el('tfc-0').kids.length === 0 && el('tfkid-0-0').kids[0].style.transform === 'scaleX(1.0000)' && el('tfkid-0-1').kids[0].cls.has('ph-verify'),
     'several destinations: each line fills, the card behind them does not');
  ok(el('sic-0').kids.length === 0 && !el('sic-0').cls.has('end-done') && el('sicend-0').hidden,
     'a loaded card shows no progress while it is ingested');
  c.S.tf.multi = false; c.S.tf.cards[0].dests = [c.S.tf.cards[0].dests[1]]; c.tfFills();
  ok(el('tfc-0').kids[0].style.transform === 'scaleX(0.4000)', 'one destination: the card is the only bar and fills');

  c.S.tf.cards[0].phase = 'done'; c.S.tf.cards[1].phase = 'done'; c.S.tf.cards[1].errors = 2; c.tfFills();
  ok(el('sic-0').cls.has('end-done') && el('sicend-0').textContent === 'VERIFIED' && !el('sicend-0').hidden, 'finished clean: green, VERIFIED');
  ok(el('sic-1').cls.has('end-err') && el('sicend-1').textContent === 'FAILED', 'finished with errors: red, FAILED');
  ok(!el('sic-2').cls.has('end-done') && !el('sic-2').cls.has('end-err'), 'a card not in the run is left as it is');
  c.S.tf.hasV1 = false; c.tfFills();
  ok(el('sicend-0').textContent === 'COPIED', 'in FAST nothing was read back: COPIED, never VERIFIED');
  c.S.tf.hasV1 = true; c.S.tf.sizeOnly = true; c.tfFills();
  ok(el('sicend-0').textContent === 'COPIED', 'nor in SIZE CHECK');
  c.S.tf = null; c.fillSourceCards();
  ok(el('sic-0').cls.has('end-done') && el('sic-1').cls.has('end-err'), 'the outcome stays once the queue is gone, until the card is removed');
  c.S.tf = { multi: true, hasV1: true, cards: [{ path: '/A', phase: 'copy', d: 0.1, errors: 0, dests: [] }] }; c.fillSourceCards();
  ok(!el('sic-0').cls.has('end-done') && el('sicend-0').hidden && el('sic-1').cls.has('end-err'),
     'a card put into a new run loses its previous outcome; the others keep theirs');
  {
    let view = null;
    const t = vm.createContext({ S: { tf: {}, _tfSig: 'x', centerView: 'transfers' }, document: { getElementById: () => ({ classList: { remove(){} } }) },
      applyCenterView: () => { view = t.S.centerView; } });
    vm.runInContext(extractFn(REND, 'tfExit'), t);
    t.tfExit();
    ok(view === 'volumes' && t.S.tf === null, 'the end of an ingest gives the column back');
  }
  ok(/\.fillbar\{position:absolute;inset:0;transform-origin:left center;transform:scaleX\(0\);[^}]*transition:transform \.2s linear/.test(REND),
     'the layer glides between two progress events');
  ok(/\.tf-card,\.tf-kid\{position:relative;overflow:hidden;\}/.test(REND), 'and stays inside its card or line');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
