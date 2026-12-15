# Changelog

All notable changes to ingesto. Versions before 2.5.5 are not listed here.

## 2.20.1 (2026-12-15)
Fixed
- During the verification and the card re-read, the progress, the speed and
  the remaining time no longer stand still while a large clip is read back:
  they move as the clip is read, as during the copy. Before, they moved only
  once a whole file was read, which on a card of large clips could look like
  a stall for minutes. Reported by Manuel López.
- Pause during the verification and the card re-read takes effect at once,
  even in the middle of a clip, instead of at the end of the file. Cancel too.
  During the copy, Pause still finishes the file being copied.
- Verify (re-check a folder): the progress moves inside a large file, and
  Cancel stops at once.

Changed
- PRO settings take the colours of the steps they govern: the checksum
  algorithm is blue like VERIFYING, Card re-read violet like CARD RE-READ.
  Suggested by Manuel López.

## 2.20.0 (2026-12-14)
Changed
- New app icon, on a black background like the other just edit apps: three
  cards in a fan going into a drive whose green bar shows the copy.
- The drop zones read "Drop a card" and "Drop a destination" while their
  column is empty, and breathe (red for the cards, green for the
  destinations). Once something is loaded they read "Add a card" and "Add a
  destination", keep their colour and stay still.
- The Browse buttons have a folder icon.
- The orange "Insert your card" button is gone: it said the same thing as
  the empty Sources zone. With no card, START stays grey.

## 2.19.0 (2026-12-09)
Changed
- During an ingest, a card going to several destinations no longer fills
  behind them: each destination line fills on its own, the card keeps its
  figure and its state. A card going to one destination fills itself.
- The Sources column no longer shows the progress, which is in the queue
  beside it. A card turns green when it is done (VERIFIED, or COPIED in FAST
  and SIZE CHECK) and red when it failed, and stays so until it is removed.
- Each destination is a card of its own, and the drop zone of the
  Destinations column is at the top, as in Sources.
- Copy mode: the selected button is framed in the colour of its mode.
- The counter has its own row in the Folder card, always on screen when the
  template uses it: −, the number, +, Auto.
- Volumes: two views, a list (by default) and icons, with the same groups and
  sort. The choice is kept.
- History: the CARD, DRIVES and DATE columns can be resized by dragging the
  edge of their title (double-click resets); the widths are kept. A card
  written to several drives shows the first one and "+2", so its line keeps
  its height.

Fixed
- With several cards in the queue, a card could be squeezed and its last
  destination cut off.

## 2.18.0 (2026-12-09)
Changed
- A lighter main window, with every function kept.
  - Sources: a loaded card shows three lines, its full name (never cut), its
    number with its size and clips, and the folder it will create. A click
    opens its files count, Operator, Camera, Profile and Notes, one per line.
    A small icon says when a card has a note.
  - The centre has two tabs, Volumes and History. Volumes is a list grouped
    by kind (cards, drives, network, system), sorted by name or free space,
    with each volume's format and capacity, and the numbers of the cards and
    destinations it holds (SRC1, DST2...).
  - History is one list: what this computer ingested and what the reports
    on the connected drives say, each card once. A drive name in grey is not
    connected; a card ingested on another computer is tagged so. Export
    exports this list.
  - Copy mode: four compact buttons; what each mode does shows over its (i).
  - The Folder card, above START: the next folder, the counter in it (a click
    on the number gives −, + and Auto), the template menu, and Edit, which
    opens the template editor in the same column, preview first.
  - During an ingest the cards fill with the colour of their phase, and one
    progress bar replaces the rings.
  - The Sources and Destinations columns can be resized by dragging the gap
    beside them; a double-click gives them back their width. The widths are
    kept.
- Escape closes the counter, the template menu, then the template editor.

## 2.17.0 (2026-12-08)
New
- PDF report. Settings > Ingest Report > PDF writes `INGESTO_report.pdf`
  beside the HTML on each destination, after each ingest: the same page,
  printed, with the cards only (a few pages a production can read). It needs
  the HTML, which carries the history of the drive: turning the PDF on turns
  the HTML on, turning the HTML off turns the PDF off.
- Contents report. Right-click on a volume or a loaded card, "Contents
  report…": ingesto lists what the folder holds (files, sizes, dates, clips,
  camera) and saves it as a PDF with its HTML page, where the operator
  chooses. Nothing is copied or verified, and the report says so first. It
  is never saved inside the folder it describes, and it is refused during an
  ingest. A folder that could not be read is named.
- The command after ingest is told where the reports are: `{reportHtml}`,
  `{reportPdf}`, `{reportJson}` (first destination; empty when that format is
  off or could not be written). It now runs once the reports are written:
  before, it could start while they were still being written.

## 2.16.0 (2026-12-03)
From feedback on a real shoot (thank you Manuel López).

Fixed
- Pressing Space or Enter during an ingest stopped it: the Start button
  becomes Cancel and kept the keyboard, so a key pressed to wake the display
  pressed Cancel. The buttons no longer keep the keyboard, and Cancel asks
  before it stops anything ("Stop this ingest?"), opening on KEEP COPYING.
  Same in kiosk mode, where Start could also be pressed a second time by a
  key, under the progress or the result screen.
- A card the engine refused to start (nothing written) no longer takes a
  counter nor leaves a "FAILED, 0 files" line in the reports and the history.
- A folder dropped from the Finder or the Explorer on the right part of the
  Source column was added as a destination: the column was decided by a
  fixed position, narrower than the column. It now follows the layout.

New
- Resume. An ingest that was stopped (Cancel, a crash, a power cut) can be
  continued in its folder. The end-of-ingest window offers it (Resume), and so
  does the next Start of the card: ingesto finds the stopped ingest on the
  destinations and asks, whatever the folder template.
  Files already written are not written again. In SECURE and PRO they are
  read back and compared with the card like the others; in FAST and SIZE CHECK
  they are accepted on their size, as those modes accept any copy. A
  half-written file is removed and copied again.
  ingesto only goes back into a folder it can prove it was filling with that
  card (a marker it leaves while an ingest runs, with the fingerprint of the
  card): anything else is refused as before, with the reason. The reports and
  the history show one line for the card, "OK · resumed".
  While it runs, the window says it is a resume (RESUMING), how many files
  are already copied, and which file is only read again for the check: in
  SECURE and PRO the bar starts again from 0 % because those files are read
  from the card again, which is what lets the resume prove what a full
  ingest proves.

Interface
- During an ingest, the ring of the queue is larger, and it is the only
  ring: each card shows its figure alone, larger. The two rings measured
  different things (the queue, weighted by size, and one card) and read as
  the same measure.

## 2.15.3 (2026-12-02)
Fixed
- The end-of-ingest window names a folder of the card that could not be read
  as a folder, with the reason, instead of listing it among the files.
- A network share whose answer fails the SMB signature check (seen on
  Windows, with a share served by a Mac: "Invalid Signature") is named as the
  cause: the card is not in question, and the window no longer sends the
  operator to another card reader.

## 2.15.2 (2026-12-02)
Fixed
- During an ingest, the figures of the queue (Copying, Files Remaining...)
  covered its ring and its title. Since 2.15.1, on every system.
- In a narrow window (French, or volumes hidden), the refresh button fell
  onto the volumes. Since 2.15.1. The volume tools now go onto a second line
  together, at the right, instead of leaving one icon alone.
- The figures of the queue are never cut any more ("CHECKS R...", "88.3 ..."):
  each box is as wide as its figure, only the name of the file being copied
  may end in "...". In a window near its minimum width they go on two rows.
- In French and Chinese: the hint of the notes field during an ingest, the
  "N hidden" counter of the volumes, the HIDDEN tag of a hidden volume and
  the hint of a drive no longer connected in the history stayed in English.

## 2.15.1 (2026-12-02)
Fixed
- The titles above the cards (Sources, Loaded Cards, Counter, Mounted
  Volumes, Destinations, Folder Structure, Templates) follow one rule: same
  height, same distance to the edge of their card and to the card below. The
  three columns start at the same height. Counter was half covered by its
  card since 2.13.0.
- Insert and "/" sit on the title row of Folder Structure, like the icons of
  Templates; the card below holds the template alone.
- Linux: a network share opened from the file manager (GVfs), sshfs or rclone
  was announced as a virtual volume (CODEX), which turned off the camera
  detection and the PRO card re-read. CODEX Platform exists for macOS only:
  on Linux, only a volume named "_hde" is now treated as HDE.

## 2.15.0 (2026-12-02)
From feedback on a real shoot (thank you Manuel López).

Fixed
- Verify and Card re-read showed no progress since 2.11.0: NaN in Checks
  Remaining and Data Remaining, no speed, no ETA, a ring stuck at the end of
  the copy, and a check mark from the start of the card re-read. The
  verification itself and its result were never affected.
- Sony cards recorded in X-OCN (AXS cards, everything under <card>_CINE) are
  recognised: an FX5 is named as one.
- In French and Chinese, the hint of the notes field of a card ("Shooting
  notes, lens info, location…") stayed in English.

New
- Size and clips of a card, as soon as it is loaded: total size, clips, files.
  The clips are counted per format (Sony, RED, ARRIRAW, ARRI MXF, Blackmagic
  RAW, Canon XF, P2, GoPro, Insta360, CinemaDNG, MP4/MOV), proxies left out;
  no figure for a format ingesto does not know. They are in the ingest queue,
  on the end-of-ingest window and in the three report formats (the CSV gets a
  Clips column, at the end).
- Ingest history kept on this computer, beside the one read from the drives:
  it stays when a drive is erased or unplugged. The history shows Drives or
  Computer; from Computer, Export writes one report (HTML, CSV, JSON) for a
  period. In Settings, Ingest History (on by default) says how many ingests
  are kept and since when, with Delete history and Auto purge (off by
  default, 30 days, applied when ingesto starts).

## 2.14.0 (2026-11-06)
- Folder Names, in Settings: Strict (letters, digits, _ and -; accents become
  plain letters, spaces are removed as you type) or Flexible (spaces, accents
  and other scripts kept; only the characters a drive refuses are removed).
  Under each choice, the current template written with example values. The
  default follows the language of the first launch (Flexible in Chinese,
  Strict otherwise), so nothing changes on update; once chosen, it no longer
  follows the language. Switching to Strict corrects what is already typed.
  The setting travels with the naming template in an exported settings file.
- Flexible names are written in one Unicode form (NFC), and the counter reads
  a folder whose accents a drive stored the other way as the same card.
- The kiosk follows the Folder Names setting.
- Picture profile menu: a card whose camera was detected is offered the
  profiles of its brand, the standard curves (Rec.709, HLG, PQ) and a value
  of one's own. "All brands" shows the whole list, for the rest of the
  session. A camera typed by hand, or a brand without known profiles, gets
  the whole list. RED and Nikon are separate (Nikon: N-Log and Log3G10).
- Audio recorders (Tascam, Zoom, PicoMic, DJI Mic) have no Profile field, and
  no default profile in their folder name.

## 2.13.0 (2026-11-05)
A lighter window.
- Without a card, the Sources column shows only its drop zone: the card
  fields and the counter appear with the first card. Without a destination,
  the folder structure and the templates appear with the first destination.
- The copy modes stay at the bottom of the window; the ingest history no
  longer moves them when a destination is added.
- The title bar shows the name alone, without the icon.
- The Copy Info block shown without a card is gone: a loaded card carries its
  own fields. A new card still starts from the last operator, camera and
  picture profile typed, kept between launches as before.
- Simplified Chinese reworked by wibi8bo (pull request #14): one term per idea
  across the whole interface (拷贝 for copy, 弹出 for eject, 摄影机 for camera,
  摄影师 for operator...). The two "Re-copy" patterns are adapted to 2.12.2.

## 2.12.2 (2026-11-05)
Every button now says what happens when it is clicked.
- Confirmations name their action: Clear history, Delete, Enable tracking,
  Run command, Quit Anyway, each next to Cancel. The three browser
  confirmations, which could only say OK, are replaced by ingesto's own
  dialog.
- Shorter labels that say the result: COPY NEW and COPY ALL on a card that was
  not formatted, Keep SECURE, Add card, KEEP CARD and REMOVE CARD on a
  write-protected card, START ANYWAY, OPEN FILTER, Open report, Check card,
  Download for an update.
- OK where there is nothing to decide (it replaces Got it, Done and Dismiss);
  Close for Settings.
- Four labels that were still in English in French are now translated.

## 2.12.1 (2026-11-04)
Fixes from wibi8bo (pull request #13), integrated with small adaptations.
- The notes editor is translated: its label, its buttons and their tooltips
  (Bold, Note format, Markdown source...) stayed in English in French and
  Chinese. What is typed in a note, and the note's file name under it, are
  still never translated.
- Mac build without a Developer ID certificate: the build is now explicitly
  unsigned, instead of electron-builder signing with any other certificate it
  finds (a keychain prompt, and an app that cannot be distributed). Builds
  signed with a Developer ID are unchanged.
- Tests: the regression bench compares the manifests and notes by their text
  only, not by their size, which depended on the user and machine names; it
  failed on any computer other than the one that recorded it. The Cancel
  during Verify test no longer depends on a 30 ms delay.

## 2.12.0 (2026-10-30)
- The interface, the reports and the phone notifications in Simplified
  Chinese (`src/renderer/lang/zh-CN.js`), chosen in Settings, or at first
  launch on a Mac or PC set to Chinese. Translation by wenjianpai (pull
  request #12), building on wibi8bo's earlier zh-CN work. Folder names keep
  the Chinese characters, as already planned for Chinese.
- The translation was made for 2.9.3; its ntfy paragraph is adapted to the
  window of 2.11.0 (the link it contains is wired from the code).

## 2.11.0 (2026-10-29)
Fixes found by the code review, and the end of the clean-up.

Fixed
- An empty card (or a card whose files are all excluded by the file filter)
  no longer creates its folder on the destinations. The empty folder took a
  counter number and read as an ingested card.
- The end-of-ingest sounds play again. The window's security policy, added in
  2.9.1, refused them without a word.
- "Check the card for real" (PRO, macOS) counts as a running ingest: START is
  refused and quitting asks first while the card is unmounted and re-read.
- Ejecting a card, and the unmount and remount of that check, no longer freeze
  the application while macOS works (up to 15 to 20 seconds).
- Cancel during a Verify stops that Verify only: a Verify started right after
  is no longer cancelled too, and a Verify started at the same moment no
  longer clears the Cancel.
- Settings: a value that is missing or unusable in the preferences file or in
  an imported settings file takes the default of ingesto, the same way in
  both. Before, an imported file without the report switch turned the report
  off, and an imported file with an unknown copy mode kept the current one.

Changed, nothing visible
- The window holds no code in its markup any more: every button is wired in
  `src/renderer/scripts/bindings.js`, and the window refuses inline script
  (`script-src 'self'`). A name or text that reached the page by mistake can
  never run.
- One table of settings (`src/renderer/scripts/preferences.js`) for saving,
  loading, exporting and importing.
- Every result of the engine has the same fields, refused or not.
- The verification is split in three steps (destinations, card re-read,
  manifests). The fixed parts of the HTML report (stylesheet and viewer) are
  in `src/renderer/scripts/report-template.js`; the reports written are
  identical.
- The window's listeners are removed one by one (`preload.js`): removing one
  no longer removes the others on the same channel.

## 2.10.2 (2026-10-29)
Clean-up, steps 2 to 6. Nothing changes for the user: every screen, every
ingest and every file written are the same as in 2.10.1.
- `src/shared/`: the rules the engine and the interface must apply alike exist
  once: the folder template and safe folder names (`folder-names.js`), the HDE
  rule (`sources.js`), the copy modes (`modes.js`). The interface no longer
  keeps its own copies.
- Copy modes are named in the code (`MODE.FAST`, `MODE.SIZE_CHECK`,
  `MODE.SECURE`, `MODE.PRO`). Their values ('fast', 'normal', 'slow', 'pro')
  are unchanged, so preferences, card logs and reports read as before.
- The main process is split into modules: `engine.js`, `copy-io.js`,
  `source-lock.js`, `manifests.js`, `hashing.js`, `io-deadline.js`,
  `mounts.js`, `volumes.js`, `counter-scan.js`, `run-control.js`, `util.js`.
  `main.js` keeps the window, the menus and the IPC handlers.
- The copy engine (`performCopyMulti`) runs in named phases around one `run`
  object instead of one function of 1,100 lines.
- The interface is split: `index.html` (markup), `styles.css`, and
  `src/renderer/scripts/` (one file per part of the window). Every field of the
  window state `S` is declared in `scripts/state.js`.
- Comments describe the current rule and its reason; the history stays here.
- Removed: the unused `scan-dest-counter` channel.
- Tests read the code through `scripts/lib/source.js`, and three new checks
  guard the result: one list of modes, no mode compared by its raw value, every
  field of `S` declared. The card-lock test now scans every engine file and
  refuses a renamed `fs`.

## 2.10.1 (2026-10-29)
Clean-up, step 1: the tests. The application is unchanged from 2.9.2.
- The eight tests that load the real engine now share `scripts/lib/harness.js`
  instead of each carrying its own stand-in for Electron.
- `test-engine-guards.js` rewritten as real ingests: the reveal action, the
  cleaned counter in the note's name, the card journal refusal and its 64 MB
  cap, the counter read back after a template ending in a dot, the batch
  refusal (PF-E6), the journal recording what the engine really did. Only the
  flush-before-rename rule is still read in the code: no test can observe a
  power cut.
- `test-source-stall.js`: the engine scenarios (a card that stops answering,
  a volume produced on read) now run as real ingests through named pipes, in
  a child process with the deadline shortened to 400 ms and a time limit, so
  a regression that hangs is a failure rather than a frozen test.
- For that, the engine reads `INGESTO_STALL_MS` from the environment; unset
  (always, in the application) the deadline stays 60 s.

## 2.10.0 (2026-10-29)
First step of the code clean-up (rule 8 of AGENTS.md). The application is
unchanged from 2.9.2; nothing is visible to the user.
- Regression bench: `scripts/test-regression.js` runs 14 real ingests through
  the real engine (every mode, two destinations, card log and "copy new files
  only", a refusal, subfolders and a note, the file filter, a batch of two
  cards, an empty card, Verify) and compares results and files, byte for byte,
  with the recorded reference `scripts/fixtures/regression.json`. Every later
  clean-up step must leave it green without touching the reference.
- `scripts/lib/harness.js`: the real engine loaded outside Electron, with
  temporary folders and deterministic test cards, shared by the tests.
- Publishing: the publishing scripts (`scripts/push_github.*`) leave GitHub
  with this version, like the other private files (rule 7).
- `AGENTS.md` carries the rules as of 29.10.2026 (rule 8 added, rules 5 and 7
  rewritten).

## 2.9.3 (2026-10-27)
Publishing script fix. The application itself is unchanged from 2.9.2.
- `push_github.command`, double-clicked from Finder, worked from the
  `scripts/` folder, where git looked for the private tracking files and for
  `version.json` in the wrong place: the private files stayed on GitHub and
  `version.json` was sent before the Release existed. The script now works
  from the project folder wherever it is started. New test
  `test-push-github.js`, which runs it the way it is double-clicked.
- The private tracking files leave GitHub with this version.

## 2.9.2 (2026-10-26)
Field report from an ALEXA Mini shoot (ARRIRAW, with and without HDE).
- Reports: each card now carries what went wrong, file by file, with the
  step and the message. HTML: click the result to open the list (the PDF
  export prints every list). CSV: new `Errors` column, last, so the column
  numbers do not move. JSON: `errs` and `errsMore`. Up to 50 lines per card.
- A card that stops answering no longer freezes ingesto. Every read of the
  card has a 60 s deadline (scan, copy, SIZE CHECK, card re-read); once it is
  missed, the card is reported as silent and the files left are listed as not
  copied. The volume list (macOS, Windows) no longer waits on a volume that
  does not answer; it lists it as such.
- Virtual volumes, HDE among them (CODEX Platform, formerly Device Manager):
  recognised by name (`A003_hde`, the extra volume of a CFast card) or because
  the system reports them as served by a program (FUSE), which covers ALEXA
  LF / SXT / XT media whose volume keeps the card's name. A notice says so
  when the card is loaded. The copies are compared with what the volume
  delivers (the announced sizes are not trusted), the card re-read (PRO) is
  off, the card log is never written there, and the window and report say
  what such a copy proves. An ordinary card is unaffected (same results and
  same files as 2.9.1, checked in every mode).
- French interface: the button of the information and refusal windows read
  "GOT IT" in English; it now reads "COMPRIS".
- The project's private tracking files leave GitHub with this version (they
  stay in the ZIP).

## 2.9.1 (2026-10-24)
Fixes and harmonisation after a full review of the code.
- History: a FAST or SIZE CHECK line that went fine now reads COPIED, not
  VERIFIED (its own details said "not verified"). VERIFIED stays for SECURE
  and PRO.
- Leaving kiosk mode redraws the main window: it no longer shows a card that
  is gone, and START with no card or no destination does nothing.
- The PRO "check the card for real" (unmount and re-read, macOS) works when the
  source is a folder inside the card; it used to report every file unreadable.
- The interface in French no longer grows in memory during long ingests.
- A language code in an unexpected form in the preferences can no longer stop
  an ingest after the copy.
- JSON report: `mode` and `result` stay in English for scripts and for the
  next read-back; `modeLabel` and `resultLabel` carry the translated texts.
- Windows: `System Volume Information`, `$RECYCLE.BIN` and
  `.DocumentRevisions-V100` on a source drive are skipped instead of failing
  the ingest; plugging a drive in during an ingest no longer freezes the
  copy (the volume scan no longer blocks).
- The engine refuses a second ingest while one runs.
- PRO card re-read: about 10 s of needless work removed on a 30,000-file card.
- Security: the post-ingest command and the card handoff run only after the
  operator has approved that exact command once, in a system dialog.
- One name for each step: Verify (the read-back on the destination) and Card
  re-read (the second read of the card, PRO). Report columns COPY / VERIFY /
  RE-READ; CSV columns renamed accordingly.
- One format: dates DD.MM.YYYY HH:MM everywhere (report lines now carry the
  year), durations "11m03s", sizes in decimal units like the Finder
  (a 128 GB card reads 128.0 GB).
- "ingesto" in lowercase everywhere; the logo dot is violet everywhere; kiosk
  shows a good copy in green like the main window.
- Labels and tooltips on the counter buttons and the template chips. The two
  remaining confirmations are translated.
- Tests: 2044 checks, all passing.

## 2.9.0 (2026-10-23)
- ingesto is open to translation. **French** is the first language besides
  English: Settings > Language, the system language at first launch. The
  interface, the HTML and CSV reports, the phone notifications, the system
  dialogs and the shooting note follow it. In the JSON report and the Card
  Handoff document, field names and codes stay in English for scripts.
- The translation engine follows the design of wibi8bo's Chinese translation
  (github.com/wibi8bo/ingesto), so other languages plug in the same way.
  Card, drive, folder and file names, notes and operator names are never
  translated.
- Folder names: in English and French, accents become the plain letter
  ("Hélène" gives "Helene", it gave "Hlne" before) and spaces and special
  characters are removed from card names, fixed text and fields alike. Only
  "_" and "-" stay. The shooting note keeps everything.
- With no card loaded, the start button says INSERT YOUR CARD and breathes in
  orange; empty drop zones are tinted, red for cards, green for destinations.
- Tests: 2003 checks, all passing.

## 2.8.1 (2026-10-23)
- Fix: the ingest report lost the `folder` of earlier cards (and the count of
  files already on the drive) at each new ingest to the same destination, in
  `INGESTO_report.html` and `INGESTO_report.json`. Reports written by 2.8.0
  and earlier keep the gap for the cards already in them; cards ingested from
  2.8.1 on keep their folder.
- The HTML report title no longer uses a long dash.
- The project's private tracking files (`AGENTS.md`, `ETAT_PROJET.md`,
  `CLAUDE.md`, `docs/notes/`) are no longer published on GitHub.
- Tests: 1917 checks, all passing.

## 2.8.0 (2026-10-13)
- Electron 44. **macOS 13 Ventura or later is now required** (the 2.7
  versions still run on macOS 12).
- Notes are written in markdown: formatting buttons (bold, italic, underline,
  strikethrough, heading, lists, checklist) or direct markdown input, one
  switch for both. The note is saved as `001_note.md`; Verify recognises both
  this and the `001_note.txt` of earlier versions. The HTML report and the
  ingest history show the note formatted.
- Operator, Camera and Profile on one row, in Copy Info, on each card and in
  kiosk mode. The notes field is larger.
- Profile is a menu of the usual picture profiles, grouped by manufacturer,
  with a free field for anything else.
- Operator offers the names used since ingesto was opened (list and
  autocompletion), kiosk included. The list is kept in memory only.
- User manual (English and French, HTML and PDF) and README screenshots
  updated for 2.8.0.
- Tests: 1890 checks, all passing.

## 2.7.3 (2026-10-03)
No change to the application: the copy engine, the verification and the
interface are the same as in 2.7.2.
- Build launchers renamed: `scripts/build_mac.command` and
  `scripts/build_win_from_mac.command`.
- New `scripts/push_github.command`: publishes the source folder to GitHub,
  including removed files and executable flags, and sends `version.json` only
  once the release and its binaries are out.
- Project tracking files added: `AGENTS.md`, `ETAT_PROJET.md`, `CHANGELOG.md`,
  `.gitignore`, and the project notes in `docs/notes/`.
- Tests: 1832 checks, all passing (6 new ones cover the two publishing scripts).

## 2.7.2
- Insert menu laid out on two columns: the end of the list was hidden below
  the edge, as macOS hides the scroll bar with a trackpad.
- "Custom text..." entry; menus on the floating surface colour; dark scroll
  bars everywhere.
- Tests: 1826 checks.

## 2.7.1
- Issue #11: expandable ingest history (date, files, size, durations, speed,
  destinations, operator).
- Operator, Camera and Picture profile are kept from one ingest to the next,
  Notes are cleared; a broom clears everything; (M) marks a camera entered by
  hand.
- Fixes: history covering the queue during a copy, SELECTED cut off, digit
  boxes cut off, camera not detected in kiosk mode.
- README and screenshots redone.

## 2.7.0
- Complete interface redesign.
- Ingest history read back from the reports on the drives.
- Source-card lock: ingesto never deletes, renames or overwrites a file on a
  source card.
- Full review: reveal could open a file (fixed), note names cleaned, journal
  capped at 64 MB, strict content security policy, destination-inside-card
  check for every card of a batch, manifests fsynced.
- Performance: 16 MB write buffer, progress 10 times per second, deferred
  preference writes.

## 2.6.6
- `{pp}` token (normalised picture profile).
- Build scripts executable.

## 2.6.5
- Counter width from 2 to 4 digits (issue #9).
- Card Handoff: `handoff.json` with `safeToErase` (issue #10).

## 2.6.3 / 2.6.4
- Every message rewritten (70 cases); safety release with 11 fixes.

## 2.6.0 to 2.6.2
- Subfolders in the folder template, `{YYYY}` token, Windows card names,
  `package-lock.json` and `npm ci`.

## 2.5.5
- First signed and notarized macOS release.
