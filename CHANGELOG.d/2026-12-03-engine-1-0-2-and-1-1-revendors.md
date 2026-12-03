---
date: 2026-12-03
title: "Main roads drawn as roads, and the house style a drafted town carries"
---

- **Re-vendored `place/gen_internal.js`, `linear_features.js` and `feature_labels.js`** (#528, from claude-skills #438, engine 1.0.2). A main road is drawn as a road: a grey casing round a white core, named with a road-sign box, instead of a solid amber band that read as a bus route. Every automatic feature label is placed on the stretch of its feature a reader can see.
- **Re-vendored `page.js` and `services_panel.js`** (#529, from claude-skills #439, engine 1.1). A public sheet's footer can end with a standing sentence that dial-a-ride and community buses not in the open data are not shown. A new drafter-only key, `subtitleViaOptional`, lets a Services row drop its "via ..." when a "not shown" note will not otherwise fit.
- **What a customer sees.** The road change (#528) shows on any sheet drawn from now on: main roads in grey with a road-sign name. The engine 1.1 change (#529) shows nowhere in the portal: only the unattended drafter and the public build set what it reads. The St Ives gate fixture was recut for #528's river label and re-stamped for #529, and `verify:area` and `verify:place` reproduced their sheets byte for byte after each. No route, schema or form changes.
