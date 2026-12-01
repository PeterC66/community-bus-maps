---
date: 2026-12-01
title: "The engine can draw the public sheet footer, and minimatch is patched"
---

- **Re-vendored `footer.js`, `page.js`, `place/gen_internal.js` and `area/gen_external_radial.js`** (#526, from claude-skills #436, engine 1.0.1) for a new `routes.json` key, `publicSheet`, which the engine reads only together with `unreviewedDraft`. On an unattended sheet it replaces the UNREVIEWED DRAFT watermark and note with the footer agreed for the public catalogue (buses-data plan "Every English town, unattended", C6): a dated "generated automatically … not checked by a person" line, one "check live times and fares" sentence on both sheets, "Map: CC BY 4.0 · engine 1.0.1", and the town's page address.
- **Patched four runtime packages in `package-lock.json`** (#526): `minimatch` 11.0.5 → 11.0.10 for three high-severity advisories published on 1 December (GHSA-cf2h-pxjq-68xw, GHSA-c859-jr93-m5j4, GHSA-hqmv-qgp3-jx75), reached through `@fastify/static` → `glob`, with `glob` 14.0.4 → 14.0.7 and `fast-uri` 3.1.8 → 3.1.9 and 4.2.1 → 4.2.4. Each is a patch inside its existing range, and no package was added.
- **What a customer sees.** Nothing: only the unattended drafter sets the key and no published map carries it, so every sheet is drawn byte for byte as before (`verify:area`, `verify:defaults` and `verify:place` pass on the re-vendored fixtures, and only the St Ives gate fixture's engine stamp changed). No route, schema or form changes.
