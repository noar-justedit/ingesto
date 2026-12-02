// How many CLIPS a list of files holds: what a data wrangler counts on a card,
// which is not the number of files. Worked out from the paths alone, so the
// same count can be made on a card before the copy and on the files an ingest
// took, without reading anything.
//
// A clip is:
//   - one RED .RDC folder (its .R3D parts are one clip), or the .R3D files
//     sharing a name up to their part number when there is no .RDC folder;
//   - one folder of ARRIRAW frames (.ari, .arx), or of 24 CinemaDNG frames or
//     more (fewer are photographs);
//   - one Canon XF clip folder (CONTENTS/CLIPS001/AA0001: its .MXF spans are
//     one clip);
//   - one GoPro recording (its chapters GX01, GX02... are one clip), one
//     Insta360 recording (its two lens files are one clip);
//   - otherwise one video file.
// Proxies do not count (Sony Sub, the Proxy folders), nor the audio .MXF of a
// P2 card (CONTENTS/AUDIO), which belong to the clips of CONTENTS/VIDEO.
//
// Returns the number of clips, or null when the list holds no video this
// function knows: no figure is better than a wrong one.
'use strict';

const VIDEO_EXT = new Set(['mxf', 'mp4', 'mov', 'braw', 'crm', 'mts', 'm2ts', 'avi', 'mkv', 'm4v', 'mpg', 'insv', '360']);
const FRAME_EXT = new Set(['ari', 'arx']);
const PROXY_DIRS = new Set(['sub', 'proxy', 'proxies']);
const DNG_MIN_FRAMES = 24;

function countClips(rels) {
  const clips = new Set();
  const dngByDir = new Map();
  for (const raw of (Array.isArray(rels) ? rels : [])) {
    const rel = String(raw == null ? '' : raw).replace(/\\/g, '/');
    const parts = rel.split('/').filter(Boolean);
    if (!parts.length) continue;
    const name = parts[parts.length - 1];
    if (name.startsWith('._')) continue;
    const dirs = parts.slice(0, -1);
    const lowDirs = dirs.map(d => d.toLowerCase());
    const dir = dirs.join('/');
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
    const base = dot > 0 ? name.slice(0, dot) : name;
    if (lowDirs.some(d => PROXY_DIRS.has(d))) continue;

    const rdc = dirs.findIndex(d => /\.rdc$/i.test(d));
    if (rdc >= 0) { if (ext === 'r3d') clips.add('rdc:' + dirs.slice(0, rdc + 1).join('/').toLowerCase()); continue; }
    if (ext === 'r3d') { clips.add('r3d:' + (dir + '/' + base.replace(/_\d{3}$/, '')).toLowerCase()); continue; }
    if (FRAME_EXT.has(ext)) { clips.add('frames:' + dir.toLowerCase()); continue; }
    if (ext === 'dng') { dngByDir.set(dir.toLowerCase(), (dngByDir.get(dir.toLowerCase()) || 0) + 1); continue; }
    if (!VIDEO_EXT.has(ext)) continue;

    const iContents = lowDirs.indexOf('contents');
    if (ext === 'mxf' && iContents >= 0) {
      if (lowDirs[iContents + 1] === 'audio') continue;                       // P2: sound of a VIDEO clip
      if (/^clips\d+$/.test(lowDirs[iContents + 1] || '') && dirs.length > iContents + 2) {
        clips.add('xf:' + dirs.slice(0, iContents + 3).join('/').toLowerCase()); continue;   // Canon XF spans
      }
    }
    const gopro = /^(G[HXL])(\d{2})(\d{4})$/i.exec(base);
    if (gopro && ext === 'mp4') { clips.add('gopro:' + (dir + '/' + gopro[1] + gopro[3]).toLowerCase()); continue; }
    const insta = /^(VID_\d{8}_\d{6})_\d{2}_(\d+)$/i.exec(base);
    if (insta && ext === 'insv') { clips.add('insta:' + (dir + '/' + insta[1] + '_' + insta[2]).toLowerCase()); continue; }
    clips.add('file:' + rel.toLowerCase());
  }
  for (const [dir, n] of dngByDir) if (n >= DNG_MIN_FRAMES) clips.add('frames:' + dir);
  return clips.size > 0 ? clips.size : null;
}

module.exports = { countClips };
