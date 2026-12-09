// ═══════════════════════════════════════════════════════
// The Folder card, at the bottom of the Destinations column
// ═══════════════════════════════════════════════════════
// What the next card will be called, and the two things that decide it, set
// once per shoot: the template, chosen in a menu, and the counter, in the
// name itself (a click on the number opens −, + and Auto). Edit opens the
// template editor (#dst-setup) over the column, at its width.

// The folder the next card will get: the first loaded card's, or a card
// called A001 when none is loaded. The counter is drawn as a button when the
// template uses it.
function renderFolderCard(){
  const el = document.getElementById('next-folder'); if(!el) return;
  const demo = S.sources.length ? S.sources[0] : { name:'A001' };
  // The counter is found by its place in the template, not by its digits: in
  // "{cardname}_{counter}" the number 001 is also inside the name A001. The
  // folder is built once with a marker in its place (plain capitals, which no
  // folder-name rule alters), then the marker is replaced by the number.
  const MARK = 'QXCOUNTERXQ';
  const n = padCounter(S.counter);
  const marked = (folderPathFromTemplate(demo, 0, undefined, MARK) || []).join('/');
  const at = marked.indexOf(MARK);
  const path = marked.split(MARK).join(n) || '-';
  el.innerHTML = at < 0 ? esc(path)
    : esc(path.slice(0, at)) + `<button type="button" class="cnt-chip lockable" id="cnt-chip" aria-expanded="false" title="Counter: click to change it">${esc(n)}</button>` + esc(path.slice(at + n.length));
  const chip = document.getElementById('cnt-chip');
  const box = document.getElementById('cnt-box');
  if(chip && box){
    chip.setAttribute('aria-expanded', box.style.display === 'none' ? 'false' : 'true');
    chip.onclick = (e) => { e.stopPropagation(); showCounterBox(box.style.display === 'none'); };
  }
  // Without the counter in the template, there is no number to change.
  if(box && at < 0) box.style.display = 'none';
  const cur = document.getElementById('tpl-cur');
  if(cur){
    const p = S.presets[S.activePreset];
    cur.textContent = p ? p.name : 'Custom';
    cur.toggleAttribute('data-i18n-skip', !!p);   // a saved name is the user's; "Custom" is ours
  }
  applyIngestLock();
}
// The menu of saved templates, opened upward: the card sits at the bottom of
// the window. A saved template loads; an empty slot is shown, not clickable
// (saving is in the editor).
function toggleTemplateMenu(e){
  if(e) e.stopPropagation();
  if(document.body.classList.contains('ingesting')) return;
  const menu = document.getElementById('tpl-menu'), sel = document.getElementById('tpl-sel');
  const open = !menu.classList.contains('open');
  if(open){
    menu.innerHTML = S.presets.map((p, i) => {
      const motif = p ? (p.tokens||[]).map(t => t.type === 'var' ? '{'+t.key+'}' : t.key).join('') : 'empty';
      return `<div class="tm-it${p ? '' : ' dim'}${i === S.activePreset ? ' on' : ''}" role="menuitem" data-i="${i}"${p ? ' tabindex="0"' : ' aria-disabled="true"'}>
        <div class="tm-name"${p ? ' data-i18n-skip' : ''}>${esc(p ? p.name : 'Template ' + (i+1))}</div>
        <div class="tm-motif"${p ? ' data-i18n-skip' : ''}>${esc(motif)}</div>
        ${i === S.activePreset ? '<span class="tm-ck">✓</span>' : ''}</div>`;
    }).join('');
    menu.querySelectorAll('.tm-it').forEach(it => {
      const i = +it.dataset.i;
      if(!S.presets[i]) return;
      const pick = () => { closeTemplateMenu(); loadFromSlot(i); };
      it.onclick = (ev) => { ev.stopPropagation(); pick(); };
      it.onkeydown = (ev) => { if(ev.key === 'Enter' || ev.key === ' '){ ev.preventDefault(); pick(); } };
    });
  }
  menu.classList.toggle('open', open);
  sel.setAttribute('aria-expanded', String(open));
}
function closeTemplateMenu(){
  const menu = document.getElementById('tpl-menu'); if(menu) menu.classList.remove('open');
  const sel = document.getElementById('tpl-sel'); if(sel) sel.setAttribute('aria-expanded', 'false');
}
document.addEventListener('click', (e) => { if(!e.target.closest || !e.target.closest('#tpl-menu')) closeTemplateMenu(); });
// −, + and Auto, under the folder name. Opened by the number, closed by it
// again, by Escape or by a click elsewhere.
function showCounterBox(on){
  const box = document.getElementById('cnt-box'); if(!box) return;
  box.style.display = on ? '' : 'none';
  const chip = document.getElementById('cnt-chip'); if(chip) chip.setAttribute('aria-expanded', on ? 'true' : 'false');
}
document.addEventListener('click', (e) => {
  const box = document.getElementById('cnt-box');
  if(box && box.style.display !== 'none' && e.target.closest && !e.target.closest('#cnt-box')) showCounterBox(false);
});
// The template editor, over the Destinations column.
function openFolderEditor(on){
  const ed = document.getElementById('dst-setup'); if(!ed) return;
  ed.style.display = on ? '' : 'none';
  document.getElementById('panel-right').classList.toggle('editing', !!on);
  if(on){ updatePreview(); const b = document.getElementById('fs-done'); if(b) b.focus(); }
}
