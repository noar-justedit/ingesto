// ═══════════════════════════════════════════════════════
// Per-source info cards
// ═══════════════════════════════════════════════════════
// "42 clips", "1 clip": one wording for the card, the queue and the summary.
function plurClips(n){ return `${n} clip${n===1?'':'s'}`; }
function plurFiles(n){ return `${n} file${n===1?'':'s'}`; }
// What the card holds, under its name: the size first, then the clips, then
// the files. No clip figure when the format is not one ingesto counts.
function cardFactsHtml(src){
  const f = src && src._facts; if(!f) return '';
  return `<b>${esc(fmtSize(f.bytes))}</b>`+
         (f.clips != null ? `<span>${esc(plurClips(f.clips))}</span>` : '')+
         `<span>${esc(plurFiles(f.files))}</span>`;
}
function renderCardFacts(i){
  const el = document.getElementById('sicfacts-'+i);
  if(el) el.innerHTML = cardFactsHtml(S.sources[i]);
}

function renderSourceInfoCards(){
  const list  = document.getElementById('src-info-list');
  if(!list) return;

  if(S.sources.length === 0){
    list.innerHTML = '';
    updatePreview();
    return;
  }

  // Single source: expand by default; multiple: collapsed by default
  list.innerHTML = S.sources.map((src, i) => {
    const isOpen  = S.sources.length === 1 || src._open;
    const op      = src.operator || '';
    const cam     = src.camera   || '';
    const pp      = src.pp       || '';
    const note    = src.note     || '';
    return `<div class="src-info-card${isOpen ? ' open' : ''}" id="sic-${i}">
      <div class="src-info-header" role="button" tabindex="0"
        aria-expanded="${isOpen ? 'true' : 'false'}"
        aria-label="${esc(src.name)}, ${isOpen ? 'collapse' : 'expand'} this card">
        <span class="src-info-chevron">▶</span>
        <span class="sic-num">SRC${i+1}</span>
        <div class="src-info-icon">${getZoneIcon('src')}</div>
        <span class="src-info-name">${esc(src.name)}</span>
        <button class="sic-rm" aria-label="Remove card ${esc(src.name)}" title="Remove card">×</button>
      </div>
      <div class="sic-sub">
        <div class="sic-preview" id="sicprev-${i}">${esc(previewForSource(src,i))}</div>
        <div class="sic-facts" id="sicfacts-${i}">${cardFactsHtml(src)}</div>
      </div>
      <div class="src-info-body">
        <div class="sif-grid row3">
          <div>
            <div class="sif-label">OPERATOR</div>
            <input class="sif-input" type="text" value="${esc(op)}" data-opcb data-js="operator"
              aria-label="Operator of card ${esc(src.name)}"
              placeholder="Operator">
          </div>
          <div>
            <div class="sif-label">CAMERA${srcMark(src,'camera')}</div>
            <input class="sif-input" type="text" value="${esc(cam)}" data-js="camera"
              aria-label="Camera of card ${esc(src.name)}"
              placeholder="Camera">
          </div>
          <div${src._camAudio ? ' style="display:none"' : ''}>
            <div class="sif-label">PROFILE</div>
            <input class="sif-input" type="text" value="${esc(pp)}" data-pp data-js="pp"
              aria-label="Picture profile of card ${esc(src.name)}">
          </div>
        </div>
        <div>
          <textarea class="sif-textarea" data-mdn data-mdn-label="NOTES" data-mdn-lc="sif-label" data-i="${i}"
            aria-label="Notes for card ${esc(src.name)}"
            placeholder="Shooting notes, lens info, location…">${esc(note)}</textarea>
        </div>
      </div>
    </div>`;
  }).join('');
  // The handlers, before fieldsInit adds its own to the same fields.
  list.querySelectorAll('.src-info-card').forEach((card, i) => {
    const head = card.querySelector('.src-info-header');
    head.onkeydown = function(event){ if(event.key==='Enter'||event.key===' '){ event.preventDefault(); toggleSIC(i); } };
    head.onclick = function(){ toggleSIC(i); };
    head.oncontextmenu = function(event){ const s=S.sources[i]; if(s) sourceCardMenu(event, s.path); };
    card.querySelector('.sic-rm').onclick = function(event){ event.stopPropagation(); removeZoneAt('src', i); };
    card.querySelector('[data-js="operator"]').oninput = function(){ sanitizeMeta(this); updateSrcField(i, 'operator', this.value); };
    card.querySelector('[data-js="camera"]').oninput = function(){ sanitizeMeta(this); markForced(i, 'camera'); updateSrcField(i, 'camera', this.value); };
    card.querySelector('[data-js="pp"]').oninput = function(){ sanitizePP(this); updateSrcField(i, 'pp', this.value); };
    card.querySelector('textarea.sif-textarea').oninput = function(){ updateSrcField(i, 'note', this.value); };
  });
  fieldsInit(list);
  updatePreview();
  applyIngestLock();   // the cards are rebuilt at START — bring the lock back
}

function toggleSIC(i){
  S.sources[i]._open = !S.sources[i]._open;
  const card = document.getElementById(`sic-${i}`);
  if(card) card.classList.toggle('open', S.sources[i]._open);
}

// The card fields that become the default of the next card: what is typed on
// a card is "the last entered value", and the next card starts from it. The
// note describes one card and is not carried over.
const SRC_DEFAULT_FIELDS = ['operator', 'camera', 'pp'];
function updateSrcField(i, field, value){
  if(S.sources[i]){
    S.sources[i][field] = value;
    S.sources[i]._customised = true; // user has manually edited this card
    if(SRC_DEFAULT_FIELDS.includes(field)){ S.copyDefaults[field] = value; persistPrefs(); }
    if(field==='operator'||field==='camera'||field==='pp') updatePreview(); // also refreshes the top box + all per-card previews
  }
}

// The broom: Operator, Camera, Picture profile and Notes emptied in one click,
// on the defaults and on every loaded card. Refused during an ingest, like
// every other field (the run already holds its own copy of them).
function clearCopyInfo(){
  if(S.copying || S._starting) return;
  S.copyDefaults = { operator:'', camera:'', pp:'', note:'' };
  S.sources.forEach(src => {
    src.operator = ''; src.camera = ''; src.pp = ''; src.note = '';
    src._customised = false; src._camDetected = false;
    if(src._forced) src._forced.camera = false;
  });
  persistPrefs();
  renderSourceInfoCards();
  try{ updatePreview(); }catch(_){}
  showToast('Operator, camera, picture profile and notes cleared.');
}
