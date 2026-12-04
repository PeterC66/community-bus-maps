---
date: 2026-12-04
title: "A map note with no room on the map goes under the Key"
---

- **Re-vendored `note_place.js` and `place/gen_internal.js`** (#533, from claude-skills #444, after busmaps' March sheet of 4 December 2026 printed "Also serving March, not on this map:" with its two lines under the footer plate). A searched map note that finds no clear ground in the frame is now placed at the foot of the panel column under the Key. With no room there either, it is drawn with its last line on the footer's edge and refused under `STRICT_GUARDS`, so an unattended build stops instead of publishing it. The other half of #444, linear features asked for over the road box, is in `draft_town.py`, which the portal does not vendor.
- **What a customer sees.** Nothing. No published map carries a searched note, so every sheet is drawn byte for byte as before. The St Ives gate fixture's engine stamp is the only fixture change. `verify:place`: byte-identical on 4 sheets across 2 fixtures; `npm test`: 142 run, 0 failed. No route, schema or form changes.
