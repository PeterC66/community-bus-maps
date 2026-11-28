---
date: 2026-11-28
title: "The engine can put each internal-sheet \"to X\" on its own end"
---

- **Re-vendored `place/gen_internal.js` and `frame_gaps.js`** (#516, from claude-skills #411) for a new opt-in `routes.json` key, `internalRoads.terminiLiteral`. When it is set to `true`, each place the route leaves the internal sheet's frame carries the "to X" configured for that end of the route, and never the other end's. Without it, a route configured with both ends that left the frame at only one end printed its far end's name there. The Phase 1 zero-touch re-run (buses-data, 28 November 2026) found Chard's 95 saying "to Merriott" on the road to Taunton, and the same fault at four more places. `draft_town.py` sets the key on every unattended draft.
- **Dependencies** (#514, Dependabot): `fastify` 5.12.7 → 5.12.8 and `@fastify/static` 10.1.6 → 10.1.10, which moves its own dependency `glob` from 13 to 14. The portal does not call `glob` itself, and the test, verify and audit runs on that commit were green.
- **What a customer sees.** Nothing. No published map carries the key, and with it absent the engine draws every sheet byte for byte as before (`verify:place` reproduces all four fixture sheets). No route, schema or form changes.
