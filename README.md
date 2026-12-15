# ingesto
### Professional Camera Media Ingest
by just edit

Free, open-source ingest tool for video and audio professionals (DITs, camera
operators, editors) — copy footage off cards and drives to as many destinations
as you need, with every file read back and verified, camera auto-detection,
checksum lists, MHL and ASC MHL manifests, ingest reports, push notifications,
and a kiosk mode for on-set use.

Licensed under the **GNU General Public License v3.0** (see [`LICENSE`](./LICENSE)).
You're free to use, study, modify, and redistribute this software, as long as any
distributed modified version stays under the same license and its source is made
available. See the license file for the full terms.

macOS · Windows · Linux.

---

## See it work — 60 seconds

[![ingesto — 60-second overview](https://img.youtube.com/vi/_rSURz65jlo/maxresdefault.jpg)](https://youtu.be/_rSURz65jlo)

---

## What it does

- **Copies one card to several destinations at once**, then reads every
  destination back and compares fingerprints — the destinations are verified
  **at the same time**, not one after the other.
- **Tells you where every card is**, all the way through: one block per card,
  one line per destination, each with its own progress and its own throughput.
- **Refuses to start when something is wrong** rather than failing file by file
  — a drive that was unplugged after being loaded, two cards that would land in
  the same folder, a card with nothing on it.
- **Writes what it did**: an HTML/CSV/JSON report, and its PDF to send to a
  production, checksum lists, MHL and ASC MHL v2.0 manifests, and a push
  notification per card.
- **Never claims more than it can prove.** The word *verified* is reserved for
  a run in which every file was read back from the destination and compared
  (SECURE, PRO). FAST says *not verified*; SIZE CHECK says *sizes checked* —
  on every surface: the summary, the transfer list, the report, the phone
  notification, kiosk mode. A card that reported errors, a stopped batch, a run
  that copied nothing: never a success.
- **Calls a card by its own name**, on every platform. On Windows the volume
  list shows `LUMIX (D:)` so two identical cards in two readers can be told
  apart, while `{cardname}`, the ingest report and the phone notification get
  the bare label — `LUMIX`.
- **Never touches the source card.** ingesto never deletes, renames or
  overwrites a file on a card it copies. While a card is being ingested it is
  locked: any delete, rename or write that would land on it is refused,
  including through a symbolic link pointing into it, and a refusal stops the
  operation instead of finding another way. The only thing that ever writes on
  a card is **Card Tracking**, off by default, and it writes nothing but its own
  journal, `.ingesto.json`.
- **Speaks your language.** English, French and Simplified Chinese, chosen in
  Settings (the system language at first launch). The interface, the reports
  and the phone notifications follow it; card, drive and folder names never
  change. More languages are welcome, see [Translating ingesto](#translating-ingesto).
- **Never writes into a card folder that already exists.** Whatever the
  interface has checked, the engine refuses to write into a destination folder
  that holds anything but its own residue from an interrupted run. That is the
  last line of defence against overwriting footage — a template without
  `{counter}`, two cards labelled "NO NAME", a folder that is a symbolic link, a
  counter read wrong, two computers on one drive: all refused, nothing written.

---

## Screenshots

![ingesto during an ingest](docs/screenshots/ingesto-ingest.png)

| Main window | Kiosk mode | Report |
|---|---|---|
| ![ingesto main window](docs/screenshots/ingesto-main.png) | ![ingesto kiosk mode](docs/screenshots/ingesto-kiosk.png) | ![ingesto ingest report](docs/screenshots/ingesto-report.png) |

---

## Quick install (no coding knowledge required)

**The easiest way:** download the ready-made installer from the
[Releases page](https://github.com/noar-justedit/ingesto/releases/latest).
Since v2.5.5 the macOS app is **signed and notarized by Apple** — it opens with
a normal double-click, no security warning, no workaround.

**System requirements (since v2.8.0):** macOS 13 Ventura or later on Apple
Silicon, Windows 10 or 11 (64-bit), Linux x64. The 2.7 versions still run on
macOS 12 Monterey.

Prefer building it yourself? Follow the steps below.

### Step 1 — Install Node.js
1. Open your browser and go to **https://nodejs.org**
2. Click the green **"LTS"** button (recommended version)
3. Download and install the `.pkg` file
4. Follow the installer (click "Continue" through to the end)

### Step 2 — Download ingesto
Clone or download this repository (`Code` → `Download ZIP`, or
`git clone https://github.com/noar-justedit/ingesto.git`), and unzip it
wherever you like (e.g. your Desktop or `~/Documents`).

### Step 3 — Build the app
1. Open the `ingesto/scripts/` folder
2. **Double-click `build_mac.command`**
   - If macOS asks for confirmation, click **"Open"**
   - If double-clicking opens the file in a text editor instead of running it,
     the download lost the executable flag. Open Terminal in the `ingesto`
     folder and run `chmod +x scripts/*.command scripts/*.sh` once, or just
     run the build directly with `bash scripts/build-mac.sh`.
   - A Terminal window opens and builds everything automatically
   - The first run takes 2-3 minutes (downloading dependencies)
3. When it's done, the script offers to open the `dist/` folder

For Windows, use `scripts/build_win_from_mac.command` (cross-build from a Mac) —
the resulting installer is unsigned, so Windows will show a SmartScreen warning
on first launch (expected; click "More info" → "Run anyway").
For Linux, run `bash scripts/build-linux.sh` on a Linux machine.

Building for one platform never erases another platform's output: you can build
the Mac app and the Windows installer one after the other and keep both.

### Step 4 — Install the app
1. In the `dist/` folder, open the `.dmg` file
2. Drag **ingesto** into your **Applications** folder
3. A build you made yourself is unsigned (signing requires an Apple Developer
   certificate). If macOS ever blocks it on first launch, right-click the app →
   **"Open"**. The installers on the Releases page don't have this issue — they
   are signed and notarized.

---

## Test without building (dev mode)

If you just want to try it before building:
1. Install Node.js (see Step 1)
2. Double-click `scripts/dev.sh`

---

## Using the app

### Interface

Three columns: what you copy, what is happening, where it goes.

**Sources** (left)

- At the top, the drop zone: **Drop a card** while the column is empty (the
  zone breathes in red), **Add a card** once one is loaded. **Browse** picks a
  folder instead of dropping it.
- A loaded card shows three lines: its full name, its number (SRC1, SRC2...)
  with its **total size** and **clips**, and the folder it will create. A click
  opens it: its number of files, then its own **Operator**, **Camera**,
  **Profile** (picture profile), one per line, and **Notes**. An icon beside
  the name says the card has a note.
- **Profile** opens a menu of the usual picture profiles, grouped by
  manufacturer (Sony, Canon, Panasonic, Fujifilm, ARRI, RED, Nikon, Blackmagic,
  DJI, smartphones...). Each entry shows what `{pp}` will write. Anything else
  can be typed at the bottom of the menu.
- **Operator** remembers the names used since ingesto was opened: the arrow
  lists them, and typing the first letters narrows the list. A name joins the
  list when an ingest starts. The list is never saved: it is empty again at
  the next launch.
- **Notes** are written in markdown. Type with the formatting buttons (bold,
  italic, underline, strikethrough, heading, lists, checklist), or switch to
  **MD** to type the markdown itself. The note is saved next to the footage as
  `001_note.md` (2.7 and earlier wrote `001_note.txt`; both are recognised by
  Verify). Underline has no markdown form and is written `<u>text</u>`.
- Operator, camera and picture profile are **kept from one card to the next**:
  a new card starts from the last values entered, until you change them. Notes
  describe one card and are cleared after each ingest. The **broom** beside the
  title clears all four fields in one click.
- A small green **(A)** beside a label means ingesto read the value off the
  card; a grey **(M)** means it was typed, on this card or carried over from
  the previous one.
- Clips are counted per format (a RED clip is its `.RDC` folder, an ARRIRAW
  clip its folder of frames, proxies are left out); a format ingesto does not
  know shows no clip figure rather than a wrong one.
- During an ingest the progress is in the queue (centre). A card turns
  **green** once it is done (VERIFIED, or COPIED in FAST and SIZE CHECK) and
  **red** if it failed, until it is removed.

**Volumes and History** (centre, two tabs)

- **Volumes**: SD cards, drives, network shares and the system disk, grouped
  by kind, as a **list** or as **icons** (the two buttons beside the filters).
  Click **NAME** or **FREE** to sort; a second click turns the order round. Each volume shows its format (APFS, exFAT, NTFS...) and capacity, its
  free space, and the numbers of the cards and destinations it holds (SRC1,
  DST2...).
- **History**: one list of every card ingested, from two sources: what this
  computer ingested (kept in its own data folder, so it stays when a drive is
  erased or unplugged) and what the reports on the destinations loaded say
  (so a drive brought back from another machine arrives with its history). A
  card known from both is listed once, with every drive it went to; a drive
  name in grey is not connected, and a card only a drive knows, ingested on
  another computer, is tagged so. The folder button of a line shows that
  card's folder in the Finder or the Explorer. Drag the edge of a column title
  (CARD, DRIVES, DATE) to resize it; double-click to reset. **Export** writes one report
  for a period (HTML, CSV, JSON). In Settings, **Ingest History** switches
  this computer's history off, deletes it, or purges what is older than a
  number of days when ingesto starts (off by default).
- **Contents report**: right-click on a volume or a loaded card, *Contents
  report…*. ingesto lists what the folder holds (files, sizes, dates, clips,
  camera) and saves it as a PDF with its HTML page, where you choose, never
  inside that folder. Nothing is copied or verified, and the report says so.
- **Click a line** to open its details: date and time, number of files, size,
  duration of each phase, copy speed, copy mode, every destination, operator,
  camera, picture profile and note.
- The **eraser** in its header clears the list in ingesto, and nothing else:
  the reports on the drives are never touched. The list stays cleared after a
  restart, and **Show it again** brings the hidden lines back.
- During an ingest the column shows the **ingest queue**, with one progress
  bar, and only it. Each card fills as it is copied (green) and verified
  (blue); with several destinations, each destination fills on its own line.
  The tabs come back when the ingest ends.
- **Filters** (Volumes tab): hide System and/or Network volumes, or manually
  hide a given volume (right-click → Hide Volume)
- **Eject** (right-click a card or drive → **Eject**): unmounts it without
  leaving the app. Offered only for ejectable volumes — never the system disk or
  a network share — and refused while an ingest is running. If the volume was
  loaded as SOURCE or DESTINATION it is unloaded automatically, but only once
  the eject actually succeeded.
- **↻ Refresh**: refresh the volume list

**Destinations** (right)

- Each destination lists **the folders it will create**, one per card of the
  batch: the drive in grey, the new folder in green.
- Each destination is a card of its own. The zone at the top of the column
  reads **Drop a destination** while there is none (it breathes in green),
  then **Add a destination**.
- The **Folder** card, above START, shows the folder the next card will get,
  and the **counter** on its own row: **−**, the number, **+**, **Auto**. **Template**
  opens the four saved templates, each with the structure it writes.
- **Edit** opens the template editor in the same column: the preview first,
  then the structure, built from the **Insert** menu (the card, the date,
  text typed by you, such as `DAY1`, and separators); drag the tokens to
  reorder them, or **double-click** the strip to type the template by hand.
  Below, the saved templates: click one to load it, click an empty one to save
  the current structure there; save, export and import are the icons of the
  header. **Done** or Escape closes it.

**Columns**: drag the gap beside Sources or Destinations to make the column
wider or narrower; double-click it to reset. The widths are kept.

### Typical workflow
1. **Connect** your source cards / drives
2. **Drag** a source volume into the **Sources** zone (left)
   — or right-click a volume → **Set as SOURCE**
3. **Drag** one or more destination drives into the **Destinations** zone (right)
4. Enter the **operator**, **camera**, **profile** and notes if
   needed — globally, or per card
5. Choose a **copy mode** (below; hover the **(i)** of a mode for what it does)
6. Pick a **template** in the Folder card, or build one with **Edit**
7. Click **START INGEST**

You can load several cards at once. They are ingested one after the other, each
one to every destination.

### Copy modes

| Mode | What it does |
|---|---|
| **FAST** | Copy only, no checks |
| **SIZE CHECK** | Detects incomplete copies (size only — a corrupted file of the same size passes; not verified) |
| **SECURE** | Detects any data corruption — every file is read back from each destination and fingerprinted (xxHash64) |
| **PRO** | Secure, plus checksum lists and manifests, a choice of algorithm (xxHash64 / xxHash128 / MD5), and an optional **card re-read** that reads the card itself a second time to catch a card that is failing |

In SECURE and PRO the read-back genuinely goes to the disk — ingesto defeats the
operating system's cache before verifying, so a network destination is really
read over the network rather than out of memory.

**Virtual volumes and HDE (ARRIRAW, CODEX Platform).** CODEX Platform (formerly
Device Manager) can present ARRIRAW as HDE: on a CFast card as an extra volume
whose name ends in `_hde`, on ALEXA LF / SXT / XT media as the card's own
volume, under its usual name. Either way the files are produced while they are
read. ingesto recognises such a volume by its name or because the system
reports it as produced by a program (FUSE), and says so when the card is
loaded. It then verifies the copies against what the volume delivers, not
against the card, and the card re-read is off for that card. With HDE on a
CFast card, clips in other formats (ProRes) stay on the card's other volume.

### During the copy — the ingest queue

While a copy runs, the centre column shows the queue:

- a **ring for the whole queue**, weighted by bytes across every piece of work
  — the copy, one verification per destination, plus the card re-read when
  PRO has it on. A small card finishing no longer pushes the figure ahead of a
  large one still waiting.
- **one block per card**, each with its own ring and, in multi-destination, one
  nested line per destination carrying its own percentage and its own
  throughput. A drive falling behind the others is visible instead of being
  averaged away.
- a **bar that says which phase** by its colour — green copying, blue verifying,
  violet during the card re-read, red on error.
- live figures under the header: current file, files and data remaining, speed
  with its throughput graph, time remaining (estimated per phase), errors.

**Pause** and **Cancel** stay available throughout. During the copy, Pause
finishes the file being copied, then waits. While ingesto reads back (the
verification and the card re-read), it stops at once, even in the middle of a
large clip, and the bars move all along a clip instead of jumping at its end.
Everything else — the card
list, the destinations, the folder template, the counter, the copy mode — is
locked for the length of the run, and the values are captured when you press
Start, so nothing touched afterwards can reach a copy already in flight.

**Cancel** asks before it stops anything, and opens on *Keep copying*: a key
pressed by mistake (to wake the display, for instance) never stops an ingest.

A stopped ingest can be **resumed**: the end-of-ingest window offers it, and
so does the next Start of that card, even after ingesto was closed or the
power was cut. ingesto goes back into the folder only when it can prove it was
filling it with that very card. What was already written is not written
again; in SECURE and PRO it is read back and compared with the card like every
other file, so a resumed ingest proves what a full one proves. In FAST and
SIZE CHECK it is accepted on its size, as those modes accept any copy.

If files fail, a **re-copy** button redoes only those files, and shows the same
queue while it does it.

### Checksums and manifests

In PRO mode, and depending on your settings, ingesto writes alongside the
footage:

- a **checksum list** in the TeraCopy-compatible format
  (`.xxh` / `.xxh3` / `.md5`)
- a **classic MHL** manifest
- an **ASC MHL v2.0** history — an `ascmhl` folder holding a manifest and a
  chain file, in the format the DIT tools of the industry read. Every algorithm
  ingesto can produce is accepted, and re-copying failed files adds a
  generation rather than rewriting history. Fingerprints are recorded as
  `verified`, not `original`: every file in the list was read back from the
  destination and compared.

Nothing is fingerprinted twice — the manifests are written from the values
already computed during the ingest.

### Safety checks before an ingest starts

- **A drive that has gone.** Every card and every destination is checked the
  moment you press Start. Ejecting a destination after loading it and then
  starting used to run the whole ingest into errors; ingesto now refuses to
  begin, names the drive, and says nothing has been copied. The check also
  catches a folder that was a mount point and no longer is, and a different
  card mounted at the same place.
- **Two cards landing in the same folder.** With a template carrying no
  `{counter}` and two cards labelled the same — `NO NAME` is the factory label
  on half the cards in circulation — the second used to overwrite the first,
  with both runs reporting success. ingesto resolves every folder name before
  writing anything and refuses to start if two collide, naming the two cards.
- **A card with nothing to copy.** A run that copied no file at all is an error
  that says why — an empty folder, or a file filter that excluded everything —
  not a green summary.

### Notifications

With ntfy configured, ingesto sends **one complete message per card**: counter
number and card name, operator, camera and picture profile, file count, volume and copy mode,
the source path, one line per destination with its own result, the copy /
verify / card re-read timings, the total duration, and the card note. A card
that failed is raised to high priority and names the destination that failed.

### Kiosk mode

A locked, full-screen view for a shared ingest station: one card, big type, a
ring that follows the whole queue, and an automatic eject when the ingest is
complete — the screen says *Verified* only after a SECURE or PRO run, and *do
not erase it yet* after a FAST or SIZE CHECK one. The camera model detected on
the card carries the same green **(A)** as in the standard window. Leaving
kiosk mode requires a PIN, which is never written to disk.

### Verifying a folder later
The **Verify** button (book icon) lets you re-check a folder that was already
ingested, by reading back its checksum list or MHL manifest, without copying
anything again.

---

## Folder structure and name

| Variable | Description | Example |
|----------|-------------|---------|
| `{counter}` | Auto-incrementing counter | `001`, `002`… |
| `{cardname}` | Source volume name | `A001` |
| `{operator}` | Operator name entered | `JohnDoe` |
| `{camera}` | Camera model entered/detected | `SonyFX3` |
| `{pp}` | Picture profile entered | `SLOG3` |
| `{YY}` | Short year | `26` |
| `{YYYY}` | Full year | `2026` |
| `{MM}` | Month | `04` |
| `{DD}` | Day | `29` |
| `{HH}` | Hour | `14` |
| `{MIN}` | Minutes | `35` |

`{cameraman}` is kept as a legacy alias of `{operator}`, so older templates
still load.
`{SS}` (seconds) works too, by typing it: it is not in the Insert menu.

**Example**: `001_A001_JohnDoe_SonyFX3_260429_1435`

**What a folder name may hold.** In English and French, folder names are
plain ASCII: accents become the plain letter (`Hélène` gives `Helene`), and
spaces and special characters are removed (a card labelled `NO NAME` gives
`NONAME`). Only `_` and `-` are kept as separators. A name with no Latin letter
at all becomes `CARD`. The shooting note, written next to the footage, keeps
everything you typed. In Chinese, only the characters a filesystem forbids
(`/ \ : * ? " < > |`) are removed. The variables themselves (`{counter}`,
`{cardname}`...) are the same in every language.

`{pp}` is the picture profile the camera was set to. The Profile menu offers
the usual ones (`SLOG3`, `CLOG3`, `VLOG`, `FLOG2`, `LOGC4`, `HLG`...) and
accepts anything else you type. Spaces and punctuation are dropped and the value is
written in capitals, so `s-log 3` and `SLog3` both become `SLOG3`: one shoot
never ends up with two folders for the same profile. Like every other field it
is optional, and left empty it creates no folder and no leftover separator.

### Subfolders

A `/` in the template starts a **subfolder**, so one ingest can build the whole
destination structure — created during the copy, identically on every
destination:

```
DAY1/{camera}/{counter}_{operator}_{YY}{MM}{DD}
      →  DAY1/SonyFX3/001_JohnDoe_260429
```

In the folder structure, the part before the last `/` is shown in **blue**
(the subfolders) and the card's own folder in **green**. A **bold** token is a
variable, an *italic* one is text you typed and that never changes. The `/`
button beside the Insert menu adds a subfolder.

Rules, all enforced before anything is written:

- `{counter}` must be in the card's own folder — the part after the last `/`.
  It numbers cards, not days or cameras, and the counter stays **global** to
  the destination: before each ingest ingesto walks the destination — through
  the subfolder levels your template describes — so it keeps counting across
  days and cameras, and a gap in the numbering still means a card is missing.
- A `/` typed into a card name, an operator, a camera or a picture profile
  field never creates a folder: only the template decides the structure.
- A **subfolder level built from the clock or from fixed text** — `{YYYY}`,
  `{YYYY}{MM}{DD}`, `DAY1` — is never counted as a card, wherever it sits in the
  tree. Without this a `{YYYY}` level was read as card 2026 and the next ingest
  was numbered 2027; `{YY}` did the same, more quietly, as card 26. A level you
  fill in yourself (`{camera}`, `{operator}`, `{pp}`) is not recognisable this way and
  keeps the old behaviour: it may be counted, which only pushes the counter
  forward and is visible on screen.
- A **subfolder** level that resolves to nothing (a card with no camera)
  creates no folder: that card simply lands one level up. The **last** level
  may never vanish — the card would land in the folder it shares with every
  other card of the day — so the ingest is refused instead.
- A `/` at the end of the template names no level; it is ignored.
- Four levels maximum, and `..` never creates a level, so an ingest can never
  be written outside the destination you chose.
- Two cards that would land on the same path are refused, and so is a card that
  would land *inside* another card's folder.
- The ingest report stays at the root of each destination and records the full
  path of every card, so the report always matches what is on the drive. The
  ntfy notification carries the same full path.
- The PDF (Settings > Ingest Report > PDF) is the HTML report printed, cards
  only: `INGESTO_report.pdf`, beside the HTML, rewritten after each ingest. It
  needs the HTML, which carries the history of the drive.
- The command after ingest (Settings) runs once the reports are written. Its
  variables: `{destPath}`, `{card}`, `{count}`, `{bytes}`, `{result}`, and the
  report of the first destination, `{reportHtml}`, `{reportPdf}`,
  `{reportJson}` (empty when that format is off).

---

## Building and testing

Node 20.19 or newer.

```
npm ci               # exactly the versions pinned in package-lock.json
npm start            # run from source
npm test             # engine test suite
node scripts/test-regression.js --update   # re-record the reference after an INTENDED change of behaviour
npm run build        # macOS (Apple Silicon)
npm run build:win    # Windows installer, cross-built from a Mac
npm run build:linux  # Linux (run on Linux)
```

The build scripts use `npm ci`, so two builds carrying the same version number
carry the same dependencies — including `koffi`, the native library the
cache-bypassing read-back depends on. Use `npm install` only to change a
dependency on purpose, and commit the updated `package-lock.json` with it.

---

## Project structure

```
ingesto/
├── src/
│   ├── main/                  — Electron main process
│   │   ├── main.js            — Window, menus, IPC handlers (what the interface can ask)
│   │   ├── engine.js          — The copy engine: one card to every destination, in phases
│   │   ├── copy-io.js         — Reading once and writing to every destination, temp files
│   │   ├── source-lock.js     — The lock that keeps every write and delete off the card
│   │   ├── manifests.js       — Checksum lists, MHL, ASC MHL, the shooting note
│   │   ├── hashing.js         — xxHash / MD5 fingerprints
│   │   ├── io-deadline.js     — Deadline on every read of a card that may stop answering
│   │   ├── mounts.js          — Mount table: volumes produced on read (HDE...)
│   │   ├── volumes.js         — Drives and cards, on every system
│   │   ├── counter-scan.js    — Reading the counter back from the destinations
│   │   ├── run-control.js     — Pause and cancel, shared by the running ingest
│   │   ├── util.js            — Small helpers
│   │   ├── camera-detect.js   — Camera brand/model detection from card structure
│   │   ├── clips.js           — How many clips a list of files holds
│   │   ├── local-history.js   — The ingest history kept on this computer
│   │   ├── resume.js          — Resuming a stopped ingest: the marker, and what may be resumed
│   │   ├── sentinel.js        — Card tracking (.ingesto.json), off by default
│   │   ├── nocache.js         — Uncached read-back verification (macOS/Windows/Linux)
│   │   ├── lang.js            — Texts of the main process in the chosen language
│   │   └── preload.js         — Secure bridge between main and renderer
│   ├── shared/                — Rules used by both the engine and the interface
│   │   ├── folder-names.js    — The folder template: variables, subfolders, safe names
│   │   ├── modes.js           — The four copy modes
│   │   └── sources.js         — What kind of source a path is (HDE)
│   └── renderer/              — The interface, in English
│       ├── index.html         — The markup of the window
│       ├── styles.css         — Its styles
│       ├── scripts/           — Its code, one file per part of the window
│       │                        (loaded in the order index.html lists them)
│       ├── i18n.js            — Shows the interface in the chosen language
│       └── lang/              — One dictionary per language (fr.js, zh-CN.js)
├── build-resources/
│   ├── icon_source.svg        — The app icon, drawn (source of the two below)
│   ├── icon.icns / icon.ico   — Compiled app icons
│   └── entitlements.mac.plist
├── docs/
│   └── screenshots/            — Screenshots used in this README
├── scripts/
│   ├── build_mac.command      — Build the app for Mac
│   ├── build_win_from_mac.command — Build the Windows installer from a Mac
│   ├── build-linux.sh         — Build the app for Linux
│   ├── dev.sh                 — Run in dev mode, without building
│   ├── test-*.js              — Engine test suites (run by `npm test`)
│   ├── test-regression.js     — Real ingests compared with a recorded reference
│   ├── lib/harness.js         — The real engine loaded outside Electron, for the tests
│   ├── lib/source.js          — The source text of the engine and the window, for the tests
│   └── fixtures/              — The recorded reference of test-regression.js
├── package.json                — Project configuration
├── LICENSE                     — Full text of the GPL v3 license
└── README.md                   — This file
```

---

## Troubleshooting

**"ingesto can't be opened because Apple cannot check it for malicious software"
/ "...because the developer cannot be verified" (macOS, first launch)**

You should not see this with a release from v2.5.5 onward — those are signed
and notarized, and open normally. This message means you are running an older
release, or a copy you built yourself, which is unsigned. Two ways to fix it,
either works — you only need to do this once:

- **Right-click method (easiest)**: right-click (or Control+click) ingesto in
  Applications → **Open** → **Open** again in the dialog that appears.
- **Terminal method**: open Terminal (Applications → Utilities → Terminal),
  paste the following, press Enter, then launch ingesto normally:
  ```
  xattr -cr /Applications/ingesto.app
  ```

**"build-mac.sh" won't open**
→ Terminal → `chmod +x /path/to/build-mac.sh && /path/to/build-mac.sh`

**Volumes aren't showing up**
→ Click **↻ Refresh**; check that your cards are actually mounted in Finder/Explorer

**Copying is slow in SECURE or PRO mode**
→ Expected — every file is read back from every destination and fingerprinted,
and the read deliberately bypasses the operating system's cache so that the
check is real. That's the trade-off between speed and integrity guarantees.

**The card stopped answering**
→ ingesto gives every read of a card 60 seconds. A reader that hangs, or a
virtual volume whose service stalls, is reported as silent instead of freezing
the app: the files left are listed as not copied, and the report says which.
Check the reader and the cable, then copy the card again.

**What went wrong on a card, after the fact**
→ Open `INGESTO_report.html` on the drive and click the result of the card
(`2 errors ▸`): each file is listed with the step and the message. The CSV has
an `Errors` column, the JSON an `errs` list.

**An ingest refuses to start**
→ Read the message: it names what is wrong (a drive that is no longer there,
two cards that would land in the same folder, a card with nothing to copy) and
tells you that nothing has been copied.

---

## Contributing

Issues and pull requests are welcome on this repository. The maintainer remains
the sole decision-maker on what gets merged, but any genuine contribution will
be considered.

### Translating ingesto

The interface stays in English in its code; `src/renderer/i18n.js` shows it
in another language from a dictionary in `src/renderer/lang/`. A text missing
from the dictionary simply stays in English, so a translation can be added a
little at a time.

To add a language:
1. Copy `src/renderer/lang/fr.js` to `src/renderer/lang/<code>.js` (`de.js`,
   `zh-CN.js`...), rename `INGESTO_LANG_FR`, and translate the values. Keys
   are the English texts and stay as they are.
2. Add one `<script src="lang/<code>.js"></script>` line next to the French
   one in `src/renderer/index.html`, and one entry in `LANGS` in
   `src/renderer/i18n.js`.
3. Run `npm test`: `scripts/test-i18n.js` checks every dictionary (patterns,
   `{variables}` kept, no text left untranslated in the reports and
   notifications).

Never translated: the template variables, the mode names (FAST, SIZE CHECK,
SECURE, PRO), card, drive and file names, and the field names of the JSON
report. Open a pull request with the file; you will be credited.

Translations:
- French: Noar.
- Simplified Chinese (`zh-CN.js`): [wenjianpai](https://github.com/wenjianpai),
  building on the earlier work of [wibi8bo](https://github.com/wibi8bo), who
  reworked it in 2.13.0 to one term per idea across the whole interface.

Thanks also to [wibi8bo](https://github.com/wibi8bo) for the fixes of 2.12.1
(the notes editor in every language, the unsigned Mac build, portable tests).

## License

This project is licensed under **GNU GPL v3.0**. See the [`LICENSE`](./LICENSE)
file for the full text. In short: you're free to use, study, modify, and
redistribute this software; any modified version you distribute must stay
under the same license, with its source code made available.

## Support

**ingesto** — [github.com/noar-justedit/ingesto](https://github.com/noar-justedit/ingesto)

For a bug report or feature request, open an *issue* on this repository:
[github.com/noar-justedit/ingesto/issues](https://github.com/noar-justedit/ingesto/issues)

Copyright © Just Edit — 2026
