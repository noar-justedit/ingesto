#!/usr/bin/env node
// What a card says about itself before anything is copied: its camera, its
// size, and its clips, which a data wrangler counts and which are not its
// files. Run against the real detection, the real counter and the real engine,
// on cards written the way the cameras lay them out.
//
//   node scripts/test-card-facts.js
//
const fs   = require('fs');
const path = require('path');
const H    = require('./lib/harness');

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ok   ' + l); } else { fail++; console.log('  FAIL ' + l); } };

const { call } = H.loadMain();
const { detectCamera } = require(path.join(H.ROOT, 'src', 'main', 'camera-detect.js'));
const { countClips }   = require(path.join(H.ROOT, 'src', 'main', 'clips.js'));

const mediaPro = (kind, clips) => `<?xml version="1.0" encoding="UTF-8"?>
<MediaProfile xmlns="http://xmlns.sony.net/pro/metadata/mediaprofile" version="2.60">
	<Properties><System systemId="0000" systemKind="${kind}" masterVersion="AXS@2.10.00"/></Properties>
	<Contents>${clips.map(c => `<Material uri="./Clip/${c}/${c}.mxf" type="MXF"/>`).join('')}</Contents>
</MediaProfile>`;

(async () => {
  console.log('\na Sony X-OCN card (AXS): everything under <card>_CINE');
  {
    // The layout an FX5 recording X-OCN leaves, as reported from a shoot: no
    // XDROOT, no M4ROOT, and MEDIAPRO.xml written with a lower-case extension.
    const names = ['J011C001_261130SN', 'J011C002_261130HJ', 'J011C003_26113082'];
    const files = { 'SONY/SONYCARD.IND': 'x', 'PRIVATE/DATABASE/DATABASE.BIN': 'x',
                    'J011C7YT_CINE/MEDIAPRO.xml': mediaPro('ILME-FX5 ver.1.000', names) };
    for (const n of names) {
      files[`J011C7YT_CINE/Clip/${n}/${n}.mxf`] = 5000;
      files[`J011C7YT_CINE/Clip/${n}/${n}M01.xml`] = '<x/>';
      files[`J011C7YT_CINE/Thmbnl/${n}T01.jpg`] = 'jpg';
    }
    const card = H.card(H.fresh('xocn'), files);
    const cam = detectCamera(card);
    ok(cam && cam.brand === 'Sony' && cam.model === 'FX5', 'the camera is read from MEDIAPRO.xml in the _CINE folder: ' + JSON.stringify(cam));
    const facts = await call('card-facts', card);
    ok(facts && facts.files === 12 && facts.clips === 3 && facts.bytes > 15000, `12 files, 3 clips, a size: ${JSON.stringify(facts)}`);
    const dst = H.fresh('xocn-dst');
    const R = await call('start-copy', { sources: [{ name: 'J011C7YT', path: card, counter: '001' }],
      destinations: [{ name: 'D1', path: dst }], options: { mode: 'slow', folderTemplate: '{counter}_{cardname}', writeSentinel: false } });
    ok(R[0].success === true && R[0].totalFiles === 12 && R[0].clips === 3, `the ingest reports the same: ${R[0].totalFiles} files, ${R[0].clips} clips`);
    // A folder that only looks like one is not a Sony card.
    const other = H.card(H.fresh('notsony'), { 'PROJECT_CINE/notes.txt': 'x' });
    ok(detectCamera(other) === null, 'a _CINE folder without MEDIAPRO.xml names no camera');
    const fx6 = H.card(H.fresh('fx6'), { 'XDROOT/MEDIAPRO.XML': mediaPro('ILME-FX6V ver.5.000', ['A001C001']), 'XDROOT/Clip/A001C001.MXF': 100 });
    ok((detectCamera(fx6) || {}).model === 'FX6', 'an XAVC card is read as before');
  }

  console.log('\nclips are not files');
  {
    const n = (list) => countClips(list);
    ok(n(['XDROOT/Clip/A001C001.MXF', 'XDROOT/Clip/A001C001M01.XML', 'XDROOT/Clip/A001C002.MXF', 'XDROOT/Sub/A001C001S03.MP4',
          'XDROOT/Sub/A001C002S03.MP4', 'XDROOT/MEDIAPRO.XML']) === 2, 'Sony XAVC: the MXF files, not their proxies in Sub nor their XML');
    ok(n(['PRIVATE/M4ROOT/CLIP/C0001.MP4', 'PRIVATE/M4ROOT/CLIP/C0002.MP4', 'PRIVATE/M4ROOT/SUB/C0001S03.MP4',
          'PRIVATE/M4ROOT/THMBNL/C0001T01.JPG']) === 2, 'Sony XAVC S');
    ok(n(['A001_C001_1201AB.RDC/A001_C001_1201AB_001.R3D', 'A001_C001_1201AB.RDC/A001_C001_1201AB_002.R3D',
          'A001_C001_1201AB.RDC/A001_C001_1201AB.RMD', 'A001_C002_1201CD.RDC/A001_C002_1201CD_001.R3D']) === 2,
       'RED: one clip per .RDC folder, whatever its number of parts');
    ok(n(['A001_C001_1201AB_001.R3D', 'A001_C001_1201AB_002.R3D', 'A001_C002_1201CD_001.R3D']) === 2, 'RED without .RDC folders: by name');
    const ari = Array.from({ length: 50 }, (_, i) => `A001R1AB/A001C001_261201_R1AB/A001C001_261201_R1AB.${String(i).padStart(7, '0')}.ari`)
      .concat(Array.from({ length: 30 }, (_, i) => `A001R1AB/A001C002_261201_R1AB/A001C002_261201_R1AB.${String(i).padStart(7, '0')}.ari`));
    ok(n(ari) === 2, 'ARRIRAW frames: one clip per folder (80 files, 2 clips)');
    ok(n(['A001R1AB/A001C001_261201_R1AB.mxf', 'A001R1AB/A001C002_261201_R1AB.mxf', 'A001R1AB/ALE/A001R1AB.ale']) === 2, 'ARRI MXF: one per file');
    ok(n(['A001_12011030_C001.braw', 'A001_12011031_C002.braw', 'Proxy/A001_12011030_C001.mp4', 'A001_12011030_C001.sidecar']) === 2,
       'Blackmagic RAW: the .braw, not the proxies');
    ok(n(['CONTENTS/CLIPS001/AA0001/AA000101.MXF', 'CONTENTS/CLIPS001/AA0001/AA000102.MXF', 'CONTENTS/CLIPS001/AA0001/AA0001.CIF',
          'CONTENTS/CLIPS001/AA0002/AA000201.MXF']) === 2, 'Canon XF: the spans of a clip folder are one clip');
    ok(n(['CONTENTS/VIDEO/0001AB.MXF', 'CONTENTS/VIDEO/0002CD.MXF', 'CONTENTS/AUDIO/0001AB00.MXF', 'CONTENTS/AUDIO/0001AB01.MXF',
          'CONTENTS/CLIP/0001AB.XML']) === 2, 'P2: the VIDEO files, not their AUDIO');
    ok(n(['DCIM/100GOPRO/GX010012.MP4', 'DCIM/100GOPRO/GX020012.MP4', 'DCIM/100GOPRO/GX010013.MP4', 'DCIM/100GOPRO/GX010012.LRV',
          'DCIM/100GOPRO/GX010012.THM']) === 2, 'GoPro: the chapters of a recording are one clip');
    ok(n(['DCIM/Camera01/VID_20261201_101500_00_012.insv', 'DCIM/Camera01/VID_20261201_101500_10_012.insv',
          'DCIM/Camera01/VID_20261201_103000_00_013.insv']) === 2, 'Insta360: the two lens files are one clip');
    const dng = Array.from({ length: 30 }, (_, i) => `CLIP_0001/CLIP_0001_${String(i).padStart(6, '0')}.dng`);
    ok(n(dng) === 1, 'CinemaDNG: a folder of frames is one clip');
    ok(n(['DCIM/100MEDIA/DJI_0001.DNG', 'DCIM/100MEDIA/DJI_0002.DNG', 'DCIM/100MEDIA/DJI_0001.JPG']) === null, 'a few DNG photographs are not a clip');
    ok(n(['DCIM/100MEDIA/DJI_0001.MP4', 'DCIM/100MEDIA/DJI_0001.LRF', 'DCIM/100MEDIA/DJI_0002.MOV', 'DCIM/100MEDIA/DJI_0002.SRT']) === 2, 'MP4 and MOV: one per file');
    ok(n(['STEREO/FOLDER01/ZOOM0001.WAV', 'notes.txt']) === null && n([]) === null && n(null) === null,
       'no video this version knows: no figure rather than a wrong one');
    ok(n(['XDROOT\\Clip\\A001C001.MXF', 'XDROOT\\Sub\\A001C001S03.MP4']) === 1, 'Windows paths count the same');
    ok(n(['Clip/._A001C001.MXF', 'Clip/A001C001.MXF']) === 1, 'macOS sidecar files are not clips');
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  H.cleanup();
  process.exit(fail ? 1 : 0);
})();
