// A report as a PDF: the same HTML page as the report, printed by a hidden
// window. One page, two files: the PDF never says something the HTML does not.
//
// The page is printed with its print stylesheet (light, every card on its own
// line) and WITHOUT running its script: the script is what unfolds the file
// lists, so a PDF of an ingest report lists the cards only, a few pages that
// a production can read. A report of a folder's contents (contents-report.js)
// has no script and lists every file.
//
// The page is someone else's text: it re-reads records from a report on a
// drive anyone can write to. So the window that prints it runs no script,
// reaches nothing but the page itself, opens no other window and goes nowhere.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { BrowserWindow, session } = require('electron');
const { pathContains, safeRmTree } = require('./source-lock');

const PARTITION = 'ingesto-pdf';   // in memory: nothing kept between prints
let guarded = false;
const allowed = new Set();         // the pages being printed right now
function pdfSession() {
  const ses = session.fromPartition(PARTITION);
  if (!guarded) {
    guarded = true;
    // The page itself, and nothing else it would load (an image, a font, a
    // stylesheet, on the web or on this computer).
    ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !allowed.has(d.url) }));
    ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  }
  return ses;
}

// Resolves to the PDF bytes. `landscape`: the ingest report has eleven
// columns; a list of files reads better upright.
async function htmlToPdf(html, { landscape = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ingesto-pdf-'));
  const file = path.join(dir, 'report.html');
  const url = pathToFileURL(file).href;
  let win = null;
  try {
    fs.writeFileSync(file, String(html), 'utf8');
    allowed.add(url);
    win = new BrowserWindow({ show: false, width: 1280, height: 900,
      webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false,
                        session: pdfSession(), spellcheck: false } });
    win.webContents.on('will-navigate', e => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    await win.loadFile(file);
    return await win.webContents.printToPDF({ landscape, printBackground: true, pageSize: 'A4',
      margins: { marginType: 'custom', top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 } });
  } finally {
    allowed.delete(url);
    if (win && !win.isDestroyed()) win.destroy();
    // Our own scratch folder, and only that: through the lock, like every removal.
    try { if (pathContains(os.tmpdir(), dir) && path.basename(dir).startsWith('ingesto-pdf-')) safeRmTree(dir); } catch (_) {}
  }
}

module.exports = { htmlToPdf };
