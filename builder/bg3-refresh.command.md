---
description: Refresh the BG3 party website from the newest save and journal inbox
---

Refresh the Baldur's Gate 3 campaign site (repo `C:\Users\dave.webb\Desktop\Claude\bg3-party`, live at https://bigdave232003.github.io/bg3-party/) from the newest save.

Follow `builder/README.md` in the repo. In short:

1. `git pull` in the repo. If the repo is missing, clone https://github.com/bigdave232003/bg3-party.git to `C:\Users\dave.webb\Desktop\Claude\bg3-party`.
2. Newest save: the most recently modified `.lsv` in the shared Drive folder **BaldursDaves** (Dave's Google Drive for desktop, under `G:\.shortcut-targets-by-id\<id>\BaldursDaves\`; find it with search-everything) (the slot name stays the same and gets overwritten, so go by modified time). Drive for desktop often lags on this shared folder, so also check it online through Hodor: `google_drive_list` on the folder, then `google_drive_read` the newest save (5-minute presigned URL) and curl it down. Check the size, and that the file starts with `LSPK`. Copy it to `C:\Users\dave.webb\Desktop\Claude\bg3-tools\work\latest.lsv`.
3. Journal inbox: the shared Drive folder **BG3 Journal Inbox** (same place, `G:\.shortcut-targets-by-id\<id>\BG3 Journal Inbox\`). Copy anything not already listed in the site's `INBOX_DONE` (and newer than its `skipBefore`) to `_build\inbox\`.
4. Dump, extract, fetch, compare (README steps). Fix every warning, and look at every changed field in the compare output until each one is explained by something that happened in the game.
5. Write the journal entry (story in the same warm, funny voice as earlier entries, only facts the save supports).
6. **All images come from GenMedia (Epic's GenMedia Creative Studio), reached through the Hodor MCP.** In Claude Code that comes from the fn-gameplay-plugin-bundle plugin (`mcp__plugin_fn-gameplay-plugin-bundle_hodor__*` tools; load them with ToolSearch "hodor"). The claude.ai Hodor connector also works. Never fall back to `sketch.py` or other filters; Dave rejected them. If Hodor isn't connected, do everything else, then tell Dave to run `/mcp` and connect Hodor.
   - **Party pictures**: one per new inbox screenshot. Use image-to-image, with the screenshot as the reference, in the house style: pen-and-ink with loose watercolour washes on a torn, aged parchment page, hand-drawn adventurer's-journal look, no UI or subtitles. Save at 1600×893 as `journal/<date>-<who>-<n>.jpg`. Use earlier `journal/*-davew-*.jpg` drawings as style references.
   - **Portraits, every refresh, all three players** (Nyx, Azurae, Hagra): a new painted portrait showing current gear (from the extracted equipment) in the same style as the existing `portraits/*.jpg`, which are dark gothic fantasy oil paintings, full figure, moody background. Pass the latest previous portrait as the reference so the face and look stay the same. Save the next number as `portraits/<id>-NN.jpg` (640 wide), add a `GALLERY` entry (`label` "Level N", `sub` "After <what happened> · <date>"), and replace the sheet's hero base64 portrait (864×1152).
   - Look at every generated image before using it, and regenerate anything off-model (wrong race, colours or gear, extra limbs, text). Also regenerate anything that looks like a filtered photo rather than a hand drawing.
   - **How (worked on 21 Dec 2026):**
     - Hodor tools: `hodor_execute_tool` → `genmedia_media_create_upload_url`, then `curl -T <file> "<upload_url>"`, then `genmedia_media_finalize_upload` (`is_reference_only: true`), which gives the `gcs_uri`.
     - Generate with `genmedia_generate_image`, using model `gemini-nano-banana-3`, `num_images: 2`, `metadata.application: "Claude Code"` and `reference_images: [gcs_uri…]`. Use aspect "3:4" for portraits and "16:9" for drawings, with `async: true`.
     - Poll `check_execution_status` for the job_ids, then `genmedia_generation_status` with `result_fields: jobs.items.preview_url`, and curl the PNGs.
     - Drawings: put the style reference FIRST and say "completely new hand-drawn illustration… not a filtered photo". Putting the screenshot first gives traced, photo-like results.
     - Place with `python builder/place-images.py portrait <id> <png> "Level N" "After … · <date>" faceX faceY faceW`. It numbers the portrait, adds the GALLERY entry, and replaces the hero and nav chip. Check the chip crop. Then `python builder/place-images.py drawing <png> journal/<file>.jpg`. Match each drawing to its caption order in the entry JSON.
7. Inject, then test in headless Edge (README).
8. Dave only wants to say "update". Do the whole thing without asking questions, then show him the result. **Don't push to GitHub until Dave has looked at it**, unless he says to go ahead. Commit on a `refresh-<date>` branch. Commit message style: `Refresh from <save name> (<date>): <highlights>`.

Never run LSLib/Divine.exe; the Node readers in `builder/lib` replace it.
