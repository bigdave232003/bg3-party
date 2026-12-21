# Site builder

Reads a Baldur's Gate 3 save and updates `index.html`. Everything here runs on plain Node (v22+, for `zlib.zstdDecompressSync`) and Python 3 with Pillow and numpy. No game install and no LSLib needed.

## Refresh, step by step

```
cd builder
node inject.js --dump ../index.html ../_build/site            # what the site shows now: party.json, journal.json, gallery.json, inbox-done.json
node extract.js <save.lsv> ../_build/site/party.json ../_build/party-new.json
node fetch-items.js ../_build/party-new.needwiki.json         # only if extract says items need wiki lookups; then rerun extract
node fetch-names.js <names it lists>                         # only if extract lists NPC names not looked up yet; then rerun extract
node compare.js ../_build/site/party.json ../_build/party-new.json   # check every change makes sense
```

Then:

1. **Warnings** from `extract.js`: add anything missing to `data/curated.json` (proficiency notes for a new companion, title/desc/img/wiki for a new quest, a new place), then rerun.
2. **Journal entry**: write `data/entry-<date>.json` (same shape as the entries in `journal.json`). The main picture is the save's own screenshot (the `.WebP` inside the `.lsv`). Story facts come from the compare output, quest changes and the story flags (`lib/save.js` gives `flags` and `facts`).
3. **Party pictures and portraits** are generated with GenMedia (image-to-image) through the Hodor connector. See the `/bg3-refresh` command for prompts and sizes. Make a party picture for each new inbox screenshot, and a new painted portrait for each player character on every refresh (plus a `GALLERY` entry and the sheet hero image). Add the submissions' `.json` names to `inbox-done.json`. `sketch.py` is a last-resort placeholder only, not for publishing.
4. **Inject**: `node inject.js ../index.html --party ../_build/party-new.json --journal <journal.json with the new entry first> --inbox <inbox-done.json>`.
5. Open the page and check it (see "Testing"), then commit.

A new companion also needs a sheet in `index.html`, cloned from Wyll's, plus their name added to the companion lists in the page's scripts.

## Files

| File | What it does |
|---|---|
| `lib/lspk.js` | Opens the `.lsv` (an LSPK v18 package: LZ4/zlib/zstd). |
| `lib/lsf.js` | LSF v7 binary resources (`Globals.lsf`, `LevelCache/*.lsf`, `meta.lsf`). |
| `lib/lsmf.js` | The "LSMF" entity-component blob inside those files: component records by entity GUID. |
| `lib/osiris.js` | `StorySave.bin`: every Osiris database (facts) by name. |
| `lib/save.js` | Loads all of the above into one context (entities, flags, facts, journal). |
| `lib/levelups.js` | Level-up choices (skills, expertise, feats) per character. |
| `extract.js` | Builds the site's `PARTY` object. Reuses curated text (item details, quest descriptions, proficiency notes) from the previous `PARTY`. |
| `fetch-items.js` | Item details and 144px icons from bg3.wiki for new item templates → `data/items.json`, `../icons/items/`. |
| `fetch-names.js` | Real names of named NPCs from bg3.wiki (NPC pages list their internal `S_...` name) → `data/wiki-names.json`. |
| `compare.js` | Field-by-field diff of two `PARTY` files. |
| `inject.js` | Dumps or replaces the `PARTY`, `JOURNAL`, `GALLERY` and `INBOX_DONE` blocks in `index.html`. |
| `place-images.py` | Puts GenMedia images into the site: numbered portrait, GALLERY entry, hero and nav chip, or a 1600×893 journal drawing. |
| `sketch.py` | Procedural parchment filter. Placeholder only; publish GenMedia images instead. |
| `data/names.js` | Display names for spells, creatures, objects and crimes. |
| `data/tables.js` | Class, subclass, race and background UUIDs. |
| `data/curated.json` | Hand-written text the save can't provide. |
| `explore.js` | Development tool: dumps one component type from the save. |

## What comes from where

* Stats, HP, XP, level, gear, bags, gold, spells: the entity components (`Globals.lsf` LSMF blob).
* Kills and things smashed: `DeathComponent` (first damage source is the killer), in every level cache.
* Quests: the `Journal` node in `Globals.lsf` (shown once unlocked, done when in `CompletedQuests` and disabled).
* Approval, crimes, perception and knowledge checks, waypoints, places, party membership: Osiris databases.
* Withers' revives: the Jergal flags. Respecs aren't recorded by the game; they're counted when a build changes at the same level.
* Location: the leader's `DB_Subregion_Current` (SaveInfo says `CAMP_SUB` for anywhere you can rest).

## Testing

Headless Edge runs the page and prints console output:

```
"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless --disable-gpu --user-data-dir=<temp dir> --enable-logging=stderr --virtual-time-budget=6000 --dump-dom "file:///<repo>/index.html#karlach"
```

Look for `Uncaught` in stderr. `--screenshot=<png> --window-size=1400,2400` shows a sheet.

## Restoring on a new computer

Everything needed lives in this repo, so a wiped machine can be set up again:

1. Install Git, Node (v20+), Python 3 with `pip install pillow numpy`, and Claude Code.
2. Clone: `git clone https://github.com/bigdave232003/bg3-party.git C:\Users\<you>\Desktop\Claude\bg3-party`
3. Restore the slash command: copy `builder/bg3-refresh.command.md` to `%USERPROFILE%\.claude\commands\bg3-refresh.md`. Then fill in the two Drive paths, using Google Drive for desktop's `G:\.shortcut-targets-by-id\...` folders for **BaldursDaves** (saves) and **BG3 Journal Inbox**. They're kept out of this public repo.
4. Install the Epic plugin bundle that provides the Hodor MCP (`fn-gameplay-plugin-bundle`). Run `/mcp`, sign in to Hodor, and make sure GenMedia access (SailPoint: "GenMedia Creative Studio Live") is still active.
5. In Claude Code, say `/bg3-refresh` (or just "update").
