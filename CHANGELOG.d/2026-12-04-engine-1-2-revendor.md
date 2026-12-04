---
date: 2026-12-04
title: "The engine frames the hub and the river, puts the station first and adds a QR code"
---

- **Re-vendored `fit_set.js`, `landmark_rule.js`, `footer.js`, `page.js`, `road_labels.js` and `place/gen_internal.js`** (#531, from claude-skills #442, engine 1.2, house style release two in the buses-data plan "Every English town, unattended", C16). `internalRoads.fitAround.include` makes the frame hold extra points, such as the hub and the nearest water. Under `design.landmarkRule` a railway station takes the top band, so the thirty-symbol cap can no longer leave a station off. An optional `design.sheetQr` puts a QR code to the town page in the footer, and its `fitUrl` shrinks a long address rather than let it wrap the date line. A public sheet with the code says "Spotted a mistake? Scan the code" instead of printing the address twice. `design.exitInFrame` on the labeller-less exit placer and `design.roadNamesInFrame` keep exit captions and road names inside the map frame.
- **What a customer sees.** Nothing. Every new key is opt-in and set only by the unattended drafter, and no published map carries any of them, so every sheet is drawn byte for byte as before. The St Ives gate fixture's engine stamp is the only fixture change. `npm test`: 142 run, 0 failed. No route, schema or form changes.
