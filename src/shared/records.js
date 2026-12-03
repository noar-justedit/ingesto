// Ingest records (a line of the report, of the history). Shared by the window,
// which writes the reports, and the engine side, which keeps the history of
// this computer.
(function (root) {
'use strict';

// A stopped ingest that was then resumed is ONE ingest. The record the stop
// left ("canceled") is replaced by the record of the resume: same card, same
// folder. Without this the report would show the card twice, once failed.
function isStoppedRecordOf(old, rec) {
  return !!old && !!rec && rec.resumed === true && old.result === 'canceled'
      && String(old.card || '') === String(rec.card || '')
      && String(old.folder || '') === String(rec.folder || '') && String(rec.folder || '') !== '';
}
// `records` without the stopped records that one of `incoming` resumes.
function dropResumedStops(records, incoming) {
  const inc = Array.isArray(incoming) ? incoming : [];
  return (Array.isArray(records) ? records : []).filter(old => !inc.some(rec => isStoppedRecordOf(old, rec)));
}

const api = { isStoppedRecordOf, dropResumedStops };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.IngestoShared = Object.assign(root.IngestoShared || {}, api);
})(typeof window !== 'undefined' ? window : this);
