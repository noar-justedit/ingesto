#!/usr/bin/env node
// The four copy modes are named and coloured in several places, and those
// places used to disagree. SIZE CHECK wore GREEN on its COPY MODE badge (a
// leftover from when the mode was called VERIFIED) while the end-of-ingest
// window painted the same mode ORANGE, and the info panel still called it
// "VERIFIED". Green also means "the transfer worked" everywhere else in the
// app, so the one mode that does NOT check contents wore the colour meaning
// "verified".
//
// Nothing enforced the agreement, so this suite reads the real CSS and the real
// tables out of the window's sources and pins them together:
//
//   FAST        grey    no check
//   SIZE CHECK  blue    partial check (sizes)
//   SECURE      orange  contents verified
//   PRO         violet  verified and the card read back
//
//   node scripts/test-mode-palette.js
//
const fs   = require('fs');
const path = require('path');

const REND = require('./lib/source').RENDERER;

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ok   ' + l); } else { fail++; console.log('  FAIL ' + l); } };

// The palette, once. Every check below reads back to this table.
const WANT = {
  fast:   { name: 'FAST',       token: '--grey'   },
  normal: { name: 'SIZE CHECK', token: '--blue'   },
  slow:   { name: 'SECURE',     token: '--orange' },
  pro:    { name: 'PRO',        token: '--pro'    },
};
// The rule that colours the selected button of a mode (2.18.0: its name, in
// the colour of the mode, its name and a frame).
const onRule = (k) => { const m = REND.match(new RegExp('^\\.mbtn\\.mb-' + k + '\\.on\\{([^}]*)\\}', 'm')); return m ? m[1] : null; };

console.log('\nthe COPY MODE buttons');
for (const k of Object.keys(WANT)) {
  const w = WANT[k];
  // The button text must be the mode's real name: "VERIFIED" lived on for two
  // versions after the mode was renamed.
  ok(new RegExp('class="mbtn mb-' + k + '[^"]*" id="mode-' + k + '"[^>]*>' + w.name + '<span class="m-inf" data-mode="' + k + '"').test(REND),
     `the ${k} button reads "${w.name}" and carries its (i)`);
  const r = onRule(k);
  ok(!!r && new RegExp('color:var\\(' + w.token + '\\);box-shadow:inset 0 0 0 1\\.5px var\\(' + w.token + '\\)').test(r), `selected, ${w.name} and its frame are ${w.token} (${(r || '').trim()})`);
}

console.log('\nthe end-of-ingest window uses the same four colours');
{
  const m = REND.match(/const MODE_UI=\{([\s\S]*?)\};/);
  ok(!!m, 'MODE_UI is there');
  const body = m ? m[1] : '';
  for (const k of Object.keys(WANT)) {
    const w = WANT[k];
    const e = body.match(new RegExp(k + ":\\['([^']*)','var\\((--[a-z0-9]+)\\)'\\]"));
    ok(!!e, `MODE_UI.${k} is declared`);
    if (e) {
      ok(e[1] === w.name, `MODE_UI.${k} is named "${w.name}" (found "${e[1]}")`);
      ok(e[2] === w.token, `MODE_UI.${k} is ${w.token} (found ${e[2]})`);
    }
  }
}

console.log('\nthe detail shown over each (i) is there, for each mode');
for (const k of Object.keys(WANT)) {
  ok(new RegExp('<div id="mode-details" hidden>[\\s\\S]*<div data-mode="' + k + '"><b>[^<]+</b>').test(REND),
     `#mode-details has the "${WANT[k].name}" entry`);
}
ok(!/>VERIFIED</.test(REND), 'and the old "VERIFIED" name is gone from the interface');

console.log('\ngreen and red stay reserved for the result of a transfer');
{
  const rules = Object.keys(WANT).map(onRule).join(' ');
  ok(!/var\(--green\)/.test(rules), 'no mode is green');
  ok(!/var\(--red\)/.test(rules), 'no mode is red');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
