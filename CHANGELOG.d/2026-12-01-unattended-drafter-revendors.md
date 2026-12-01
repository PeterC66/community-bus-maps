---
date: 2026-12-01
title: "The engine learns the unattended drafter's layout rules"
---

- **Re-vendored `place/gen_internal.js` and `frame_gaps.js`** (#518, from claude-skills #414) for the rim-only route rule.
- **Re-vendored `place/gen_internal.js` and `fit_set.js`** (#519, from claude-skills #417) for the drafted frame chosen by distance: two new drafter-only keys, `internalRoads.fitAround` and `design.keyDrawnOnly`.
- **Re-vendored `place/gen_internal.js`, `services_panel.js` and `poi_select.js`, and added `landmark_rule.js`** (#521, from claude-skills #426) for the third sample's layout fixes and the drafter's landmark rule, `design.landmarkRule`. The services panel gains a frame-aware "not drawn" note and a fitted panel title, and it prints the Key heading only when the Key has a row.
- **Re-vendored `landmark_rule.js`** (#522, from claude-skills #427) to apply decision 7 of the buses-data plan "Every English town, unattended": the landmark rule draws places within 500 m of a drawn stop, up from 400 m.
- **Re-vendored `place/gen_internal.js` and added `exit_rows.js`** (#523, from claude-skills #434) for the fifth sample's exit rows: `design.exitRowsMax` limits how many destination rows one exit of the internal sheet can stack. This fixes East Farleigh, which stacked five.
- **What a customer sees.** Nothing. Only the unattended drafter sets these keys and no published map carries any of them, so every sheet is drawn byte for byte as before. After each re-vendor `verify:place` reproduced all four fixture sheets, and after the last three `verify:area` reproduced the shipped SVG too. Each re-vendor changed only the St Ives gate fixture's engine stamp. No route, schema or form changes.
