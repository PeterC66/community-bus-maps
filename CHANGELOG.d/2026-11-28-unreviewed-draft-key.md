---
date: 2026-11-28
title: "The engine can mark a sheet as an unreviewed draft"
---

- **Re-vendored `page.js`, `place/gen_internal.js` and `area/gen_external_radial.js`** for a new opt-in `routes.json` key, `unreviewedDraft`. Set to `true`, both sheets' footers say the routes come from the UK Bus Open Data Service only and were NOT checked against bustimes.org or the operators, and a diagonal "UNREVIEWED DRAFT" watermark is drawn over each sheet. `draft_town.py` sets it on every unattended draft, after the Phase 1 zero-touch trial (buses-data, 28 November 2026) found every unattended sheet claiming a bustimes.org cross-check that never ran.
- **What a customer sees.** Nothing: no published map carries the key, and with it absent the engine draws every sheet byte for byte as before (`verify:area` and `verify:defaults` pass on the re-vendored fixtures). No route, schema or form changes.
