// The variables of the command run after an ingest (Settings > After Ingest).
// Shared by the window, which fills them in, and the main process, which
// checks that the command it is asked to run is the one in Settings with
// only these variables filled in. One list, so the two never disagree.
//   {destPath}   the first destination
//   {card}       the cards of the ingest, separated by ", "
//   {count}      how many cards
//   {bytes}      their total size
//   {result}     ok, errors or suspect
//   {reportHtml} {reportPdf} {reportJson}
//                the report of the first destination, once written; empty
//                when that format is off or could not be written
(function (root) {
'use strict';

const HOOK_VAR_NAMES = ['destPath', 'card', 'count', 'bytes', 'result', 'reportHtml', 'reportPdf', 'reportJson'];
// Splits a piece of the command around its variables: odd parts are variables.
const HOOK_VARS = new RegExp('(\\{(?:' + HOOK_VAR_NAMES.join('|') + ')\\})');

const api = { HOOK_VAR_NAMES, HOOK_VARS };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.IngestoShared = Object.assign(root.IngestoShared || {}, api);
})(typeof window !== 'undefined' ? window : this);
