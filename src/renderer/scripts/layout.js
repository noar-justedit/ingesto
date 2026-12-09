// ═══════════════════════════════════════════════════════
// The width of the side columns
// ═══════════════════════════════════════════════════════
// Sources and Destinations are dragged wider or narrower by the gap beside
// them; the centre takes what is left. A double-click on the gap gives the
// column back the width the window chose (S.colWidths 0). The widths are kept
// between launches, and clamped to what the window can hold: the centre never
// gets narrower than COL_CENTER_MIN, so the volume list and the queue stay
// readable.
const COL_LIMITS = { left: [260, 520], right: [300, 560] };
const COL_CENTER_MIN = 520;
function applyColWidths(){
  const main = document.getElementById('main'); if(!main) return;
  for(const side of ['left', 'right']){
    const w = clampColWidth(side, S.colWidths[side]);
    main.style.setProperty(side === 'left' ? '--col-left' : '--col-right', w ? w + 'px' : '');
  }
}
// 0 stays 0 (the window's choice); any other width within its limits and the
// room the other column leaves.
function clampColWidth(side, w){
  if(!(w > 0)) return 0;
  const other = side === 'left' ? 'right' : 'left';
  const otherW = S.colWidths[other] > 0 ? S.colWidths[other]
    : (document.getElementById(other === 'left' ? 'panel-left' : 'panel-right') || {}).offsetWidth || 340;
  const room = window.innerWidth - otherW - COL_CENTER_MIN - 60;
  return Math.round(Math.max(COL_LIMITS[side][0], Math.min(COL_LIMITS[side][1], room, w)));
}
function bindColSplits(){
  document.querySelectorAll('.col-split').forEach(h => {
    const side = h.dataset.side;
    h.onmousedown = (e) => {
      e.preventDefault();
      const panel = document.getElementById(side === 'left' ? 'panel-left' : 'panel-right');
      const x0 = e.clientX, w0 = panel.offsetWidth;
      h.classList.add('drag'); document.body.classList.add('col-resizing');
      const move = (ev) => {
        const d = (ev.clientX - x0) * (side === 'left' ? 1 : -1);
        S.colWidths[side] = clampColWidth(side, w0 + d) || COL_LIMITS[side][0];
        applyColWidths();
      };
      const up = () => {
        h.classList.remove('drag'); document.body.classList.remove('col-resizing');
        document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up);
        persistPrefs();
      };
      document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
    };
    h.ondblclick = () => { S.colWidths[side] = 0; applyColWidths(); persistPrefs(); };
  });
  window.addEventListener('resize', applyColWidths);
}

// The columns of the history: CARD, DRIVES and DATE are dragged by the right
// edge of their title (FOLDER's edge moves DRIVES the other way); FOLDER takes
// what is left. A double-click gives a column back its width. Kept between
// launches (S.histCols, 0 = the stylesheet's width).
const HIST_COL_LIMITS = { card: [50, 320], drives: [40, 320], date: [60, 180] };
function clampHistCol(col, w){
  if(!(w > 0)) return 0;
  const [lo, hi] = HIST_COL_LIMITS[col];
  return Math.round(Math.max(lo, Math.min(hi, w)));
}
function applyHistCols(){
  const card = document.getElementById('sess-card'); if(!card) return;
  for(const col of Object.keys(HIST_COL_LIMITS)){
    const w = clampHistCol(col, S.histCols[col]);
    card.style.setProperty('--hc-' + col, w ? w + 'px' : '');
  }
}
function bindHistCols(){
  document.querySelectorAll('.hc-grip').forEach(g => {
    const col = g.dataset.col, inv = g.dataset.inv === '1';
    g.onmousedown = (e) => {
      e.preventDefault(); e.stopPropagation();
      const cell = document.querySelector(`.sess-cols > .hc:nth-child(${col === 'card' ? 4 : col === 'drives' ? 6 : 7})`);
      const x0 = e.clientX, w0 = cell ? cell.offsetWidth : 0;
      g.classList.add('drag'); document.body.classList.add('col-resizing');
      const move = (ev) => { S.histCols[col] = clampHistCol(col, w0 + (ev.clientX - x0) * (inv ? -1 : 1)) || HIST_COL_LIMITS[col][0]; applyHistCols(); };
      const up = () => {
        g.classList.remove('drag'); document.body.classList.remove('col-resizing');
        document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up);
        persistPrefs();
      };
      document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
    };
    g.ondblclick = (e) => { e.stopPropagation(); S.histCols[col] = 0; applyHistCols(); persistPrefs(); };
  });
}
