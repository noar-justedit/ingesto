// ══════════════════════════ CONTENTS REPORT ══════════════════════════
// A report of what a folder holds, made without an ingest: right-click on a
// volume, or on a loaded card. The folder is listed (names, sizes, dates,
// clips, camera), nothing is read, copied or written on it. The operator
// chooses where the report goes; it is saved as a PDF with its HTML page
// beside it, never inside the folder it describes.
async function makeContentsReport(p){
  if(!p) return;
  // The listing reads the drive an ingest is reading or writing.
  if(S.copying || S._starting){ showToast('A contents report can be made once the ingest is over.', 'warn', 6000); return; }
  if(S._contentsBusy) return;
  S._contentsBusy = true;
  try{
    showToast('Listing the folder…', 'info', 2500);
    const d = await window.ingesto.contentsScan(p);
    if(!d){ showToast('This folder could not be read.', 'warn', 6000); return; }
    const html = buildContentsReportHtml(d, new Date().toISOString());
    const r = await window.ingesto.contentsReportSave({ html, folderPath: p, defaultName: contentsReportName(d.name, new Date()) });
    if(r && r.ok){ showToast('Contents report saved.', 'ok', 4000); revealPath(r.pdf); return; }
    if(r && r.canceled) return;
    if(r && r.inside){ showToast('Not saved: a report is never written inside the folder it describes. Choose another place.', 'warn', 8000); return; }
    showToast('The contents report could not be saved.', 'warn', 7000);
  } finally { S._contentsBusy = false; }
}
// The name offered in the save window: INGESTO_contents_<folder>_<date>.
function contentsReportName(name, now){
  const p = x => String(x).padStart(2,'0');
  const day = `${now.getFullYear()}-${p(now.getMonth()+1)}-${p(now.getDate())}`;
  return `INGESTO_contents_${String(name||'folder').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_')}_${day}`;
}
// The menu of a loaded card (right-click on its header): the same menu look
// as the volumes'.
function sourceCardMenu(e, p){
  e.preventDefault(); e.stopPropagation();
  document.getElementById('win-vol-ctx')?.remove();
  const m=document.createElement('div');
  m.id='win-vol-ctx'; m.className='win-vol-ctx';
  const it=document.createElement('div');
  it.className='wvc-item'+((S.copying||S._starting)?' wvc-disabled':'');
  it.textContent='Contents report…';
  it.onclick=()=>{ m.remove(); makeContentsReport(p); };
  m.appendChild(it);
  const mw=190, x=Math.min(e.clientX, window.innerWidth-mw-6), y=Math.min(e.clientY, window.innerHeight-60);
  m.style.cssText='position:fixed;left:'+x+'px;top:'+y+'px;z-index:3000;';
  document.body.appendChild(m);
  setTimeout(()=>document.addEventListener('click',function h(ev){
    if(!m.contains(ev.target)){ m.remove(); document.removeEventListener('click',h); }
  }),50);
}
