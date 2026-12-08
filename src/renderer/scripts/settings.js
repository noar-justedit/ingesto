// ══════════════════════════ INGEST REPORT ══════════════════════════
// Is any format of the report switched on? One answer for the master switch.
function anyReportFormat(){ return !!(S.reportHtml||S.reportCsv||S.reportJson||S.reportPdf); }
function onReportToggle(el){
  S.writeReport=el.checked;
  // Re-enabling the master with no format selected → turn on the default (HTML)
  if(el.checked && !anyReportFormat()){
    S.reportHtml=true;
    const h=document.getElementById('rf-html'); if(h) h.checked=true;
  }
  persistPrefs();
  updateSettingsDetails();
}
// Full report vs light report. This applies to the ingest ABOUT TO RUN and to
// nothing else: every card carries its own file list, so cards already in the
// report keep exactly what they recorded. The switch can be flipped between two
// ingests without ever losing anything — one shoot archived in full, the next
// logged as a single line, in the same report.
function onReportDetail(el){
  S.reportFull=el.checked;
  updateReportDetailNote();
  persistPrefs();
}
function updateReportDetailNote(){
  const n=document.getElementById('rf-full-note');
  if(!n) return;
  n.textContent = S.reportFull
    ? 'The next ingest will list every file it copies. Cards already in the report keep what they recorded.'
    : 'The next ingest will be recorded as a single line, without file names. Cards already in the report keep their file lists.';
}
// `el`: the switch just flipped. The PDF is the HTML page printed, and the
// HTML is what carries the history of the drive from one ingest to the next:
// without it, each PDF would hold the last ingest only. So the PDF turns the
// HTML on, and turning the HTML off turns the PDF off.
function onReportFmt(el){
  const wasAny=anyReportFormat();
  const box=id=>document.getElementById(id);
  if(el && el.id==='rf-pdf' && el.checked && box('rf-html')) box('rf-html').checked=true;
  if(el && el.id==='rf-html' && !el.checked && box('rf-pdf')) box('rf-pdf').checked=false;
  S.reportHtml=!!box('rf-html')?.checked;
  S.reportCsv =!!box('rf-csv')?.checked;
  S.reportJson=!!box('rf-json')?.checked;
  S.reportPdf =!!box('rf-pdf')?.checked && S.reportHtml;
  syncMaster('report-toggle', anyReportFormat(), wasAny, v=>S.writeReport=v);
  persistPrefs();
}
function onChecksumToggle(el){
  S.writeChecksum=el.checked;
  // Re-enabling the master with no format selected → turn on the default (Checksum list)
  if(el.checked && !(S.cksumList||S.cksumMhl||S.ascMhl)){
    S.cksumList=true;
    const l=document.getElementById('cf-list'); if(l) l.checked=true;
  }
  persistPrefs();
  updateSettingsDetails();
}
function onChecksumFmt(){
  const wasAny=S.cksumList||S.cksumMhl||S.ascMhl;
  S.cksumList=!!document.getElementById('cf-list')?.checked;
  S.cksumMhl =!!document.getElementById('cf-mhl')?.checked;
  S.ascMhl   =!!document.getElementById('cf-ascmhl')?.checked;
  syncMaster('cksum-toggle', (S.cksumList||S.cksumMhl||S.ascMhl), wasAny, v=>S.writeChecksum=v);
  persistPrefs();
}
// Keep a master (Ingest Report / Write Checksum) consistent with its formats,
// WITHOUT ever greying/disabling it. No format left → master unchecks (still clickable).
// A format switched back on (from the no-format state) re-checks the master. When
// formats persist, the master is left as the user set it (manual pause preserved).
function syncMaster(masterId, nowAny, wasAny, setFlag){
  const t=document.getElementById(masterId); if(!t) return;
  t.disabled=false;
  if(!nowAny){ t.checked=false; setFlag(false); }
  else if(!wasAny){ t.checked=true; setFlag(true); }
}
function initMaster(masterId, anyFormat, setFlag, getFlag){
  const t=document.getElementById(masterId); if(!t) return;
  t.disabled=false;
  if(!anyFormat){ t.checked=false; setFlag(false); }
  else { t.checked=getFlag(); }
}
// ── Settings panel + ntfy notification ──
function openSettings(){
  updateSettingsDetails();
  renderFolderNames();
  renderHistorySettings();
  if (S.fileFilter && S.fileFilterFormats) renderFilterList();
  document.getElementById('settings-ov').classList.add('open');
}
function closeSettings(){ document.getElementById('settings-ov').classList.remove('open'); }

// Show a section's details only while its master switch is on
function updateSettingsDetails(){
  const map = {
    'cksum-details':  S.writeChecksum,
    'report-details': S.writeReport,
    'ff-details':     S.fileFilter,
    'ntfy-details':   S.ntfyEnabled,
    'hook-details':   S.hookEnabled,
    'handoff-details': S.handoffEnabled,
  };
  for (const [id,on] of Object.entries(map)){
    const el=document.getElementById(id);
    if (el) el.classList.toggle('on', !!on);
  }
  const ffEmpty=document.getElementById('ff-empty'); if(ffEmpty) ffEmpty.checked=S.copyEmptyFolders;
  const ffReorg=document.getElementById('ff-reorg'); if(ffReorg) ffReorg.checked=S.reorganizeFiles;
}
async function openNtfySite(){ await window.ingesto.openExternal('https://ntfy.sh/'); }
function onNtfyToggle(el){ S.ntfyEnabled=el.checked; persistPrefs(); updateSettingsDetails(); }
function onHookToggle(el){ S.hookEnabled=el.checked; persistPrefs(); updateSettingsDetails(); }
function onHookField(){ S.hookCommand=(document.getElementById('set-hook').value||'').trim(); persistPrefs(); }
function onHandoffToggle(el){ S.handoffEnabled=el.checked; persistPrefs(); updateSettingsDetails(); }
function onHandoffField(){ S.handoffCommand=(document.getElementById('set-handoff').value||'').trim(); persistPrefs(); }

// ── Settings file export / import ─────────────────────────────────────────
// Shares the ingest setup between machines. Deliberately excluded: source and
// destination paths, the post-ingest hook, notifications, kiosk PIN, and
// operator/camera/notes — machine- or person-specific, and the hook is a shell
// command (importing one from a shared file would be a code-execution vector).
const EXPORT_INC = { 'sx-tpl':'namingTemplate','sx-presets':'namingPresets','sx-mode':'copyMode',
  'sx-track':'cardTracking','sx-cksum':'writeChecksum','sx-report':'ingestReport','sx-filter':'fileFilter' };
function onExportInc(){
  S.exportInclude = {};
  for (const [id,key] of Object.entries(EXPORT_INC))
    S.exportInclude[key] = !!document.getElementById(id)?.checked;
  persistPrefs();
}
function getExportInclude(){
  const inc={};
  for (const [id,key] of Object.entries(EXPORT_INC))
    inc[key] = !!document.getElementById(id)?.checked;
  return inc;
}
async function exportSettingsFile(){
  const inc = getExportInclude();
  const d = Object.assign({ ingestoSettingsVersion:1, exported:new Date().toISOString(), include:inc },
                          settingsForFile({ to:'export', cats:inc }));
  try{
    const r = await window.ingesto.exportSettings(d);
    if (r && r.ok) showToast('Settings exported.', 'ok');
    else if (r && r.error) showToast('Export failed: '+r.error, 'warn');
  }catch(_){ showToast('Export failed.', 'warn'); }
}
// Settings can be opened mid-ingest to read the ntfy topic. Importing a FILE
// there would change the copy mode, the template and the algorithm under a
// run already in flight, headlining a FAST ingest "Secure Transfer Complete".
function importBusy(){
  if(!(S.copying || S._starting)) return false;
  showToast('An ingest is running. Settings cannot be imported until it completes.','warn',5000);
  return true;
}
async function importSettingsFile(){
  if(importBusy()) return;
  let r=null;
  try{ r = await window.ingesto.importSettings(); }catch(_){}
  // Asked again on the way back. Choosing a file is a system dialog that can
  // stay open for minutes, and the check above was made before it opened: an
  // ingest started in the meantime would get the new mode, template and
  // algorithm applied to it halfway through.
  if(importBusy()) return;
  if (!r || !r.ok) { if (r && r.error) showToast('Import failed: '+r.error, 'warn'); return; }
  const d = r.data;
  if (!d || d.ingestoSettingsVersion !== 1 || !d.include){ showToast('Not a valid ingesto settings file.', 'warn'); return; }
  // The file's own include map is authoritative: it says what it contains.
  // Within an included category, a missing or unusable value takes the
  // default, as at launch (applySettings, preferences.js).
  const inc = d.include;
  applySettings(d, { from:'export', cats: inc });
  showSettings();
  if (inc.namingTemplate){ renderTemplate(); syncRaw(); }
  if (inc.namingPresets) renderPresets();
  persistPrefs();
  updateSettingsDetails();
  showToast('Settings imported. All included categories applied.', 'ok');
}

// ══════════════════════════ FOLDER NAMES ══════════════════════════
// Strict or Flexible (see nameRule() in init.js). Under each choice, the
// current template written with example values, so the rule is read by
// looking at a name rather than at a description.
const NM_EXAMPLE = { name:'DAY 1', cameraman:'Hélène Dupont', camera:'FX6', pp:'SLOG3' };
function folderNameExample(rule){
  const tpl = S.tokens.map(t => t.type==='var' ? `{${t.key}}` : tplText(t.key, rule)).join('');
  const segs = window.IngestoShared.buildFolderSegments(tpl,
    Object.assign({ counter: padCounter(S.counter||1), nameRule: rule }, NM_EXAMPLE, { name: tplText(NM_EXAMPLE.name, rule) }),
    new Date());
  return segs.join('/');
}
function renderFolderNames(){
  document.querySelectorAll('#set-names-sec .nm-opt').forEach(b => {
    const on = b.dataset.v === S.folderNames;
    b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  const ex = { strict:'ascii', flexible:'unicode' };
  for(const [v, rule] of Object.entries(ex)){
    const el = document.getElementById('nm-ex-' + v); if(el) el.textContent = folderNameExample(rule);
  }
}
// Switching to Strict corrects what is already typed, as typing would: the
// cards, the defaults, the kiosk fields and the fixed text of the template.
// Switching to Flexible changes nothing typed: there is nothing to undo.
function setFolderNames(v){
  if(v !== 'strict' && v !== 'flexible') return;
  if(S.copying || S._starting) return;
  S.folderNames = v;
  if(v === 'strict'){
    for(const src of S.sources){ src.operator = cleanMeta(src.operator); src.camera = cleanMeta(src.camera); }
    S.copyDefaults.operator = cleanMeta(S.copyDefaults.operator);
    S.copyDefaults.camera   = cleanMeta(S.copyDefaults.camera);
    for(const id of ['k-op', 'k-cam']){ const el = document.getElementById(id); if(el) el.value = cleanMeta(el.value); }
    S.tokens = S.tokens.map(t => t.type==='var' ? t : Object.assign({}, t, { key: tplText(t.key) })).filter(t => t.type==='var' || t.key !== '');
    renderTemplate();
  }
  renderSourceInfoCards();
  updatePreview();
  if(S.dests.length) scanCounter(false);
  persistPrefs();
  renderFolderNames();
}

// ══════════════════════════ INGEST HISTORY ══════════════════════════
// The history kept on this computer: recorded or not, how much is kept, and
// the purge of what is older than a number of days.
const HISTORY_DAYS_MIN = 1, HISTORY_DAYS_MAX = 3650, HISTORY_DAYS_DEFAULT = 30;
// Switching it off stops recording. What is already kept stays, until
// Delete history or the purge.
function onHistoryToggle(el){
  S.historyLocal = el.checked;
  persistPrefs();
  refreshSessionLog();
}
// The purge runs when ingesto starts (init.js), never at the click: switching
// it on by mistake deletes nothing until the next launch.
function onHistoryPurgeToggle(el){
  S.historyPurge = el.checked;
  persistPrefs();
}
// The number of days, as typed: digits only. An empty or impossible value
// gives the default when the field is left.
function onHistoryDaysInput(el){
  el.value = el.value.replace(/[^0-9]/g, '');
  const n = parseInt(el.value, 10);
  if(Number.isInteger(n) && n >= HISTORY_DAYS_MIN && n <= HISTORY_DAYS_MAX){ S.historyPurgeDays = n; persistPrefs(); }
}
function onHistoryDaysDone(el){
  const n = parseInt(el.value, 10);
  if(!(Number.isInteger(n) && n >= HISTORY_DAYS_MIN && n <= HISTORY_DAYS_MAX)){ S.historyPurgeDays = HISTORY_DAYS_DEFAULT; persistPrefs(); }
  el.value = String(S.historyPurgeDays);
}
// What is kept, and since when: the line that says nothing goes by itself
// unless the purge is on.
async function renderHistorySettings(){
  const check = (id, on) => { const el = document.getElementById(id); if(el) el.checked = on; };
  check('hist-toggle', S.historyLocal); check('hist-purge', S.historyPurge);
  const days = document.getElementById('hist-days');
  if(days && document.activeElement !== days) days.value = String(S.historyPurgeDays);
  const line = document.getElementById('hist-kept'); if(!line) return;
  let entries = [];
  try{ entries = await window.ingesto.historyLocalRead(); }catch(_){ entries = []; }
  const n = Array.isArray(entries) ? entries.length : 0;
  line.textContent = n === 0 ? 'No ingest kept yet'
    : `${n} ingest${n>1?'s':''} kept, since ${fmtDay(Math.min(...entries.map(e => e.ts)))}`;
  const del = document.getElementById('hist-delete'); if(del) del.disabled = n === 0;
}
