// Generates the INTERNAL bus map ("Buses within <Town>") as SVG.
// Geo-anchored (real lat/lon, equirectangular + PCA auto-rotation to fill A4),
// route lines traced through stops, river from OSM, POI icons from OSM.
//
// FULLY CONFIG-DRIVEN (2026-06-07): every town-specific value is read from
// routes.json — nothing in this file is St-Ives/March-specific, so the SAME
// template runs UNCHANGED for any town. The per-town keys are:
//   routeOrder[]      internal draw order (defaults to palette key order)
//   panelOrder[]      Services-panel list order (defaults to routeOrder)
//   orientationRoute  route used to orient road-name labels (the town circular
//                     if any; defaults to the route with the most in-town stops)
//   atcoPrefix        in-town stop ATCO prefix for road labels (defaults to the
//                     anchor with its trailing digits stripped, e.g. 0500HSTIV)
//   internalDesc{}    {route:[title,subtitle]} for the Services panel; minorityNote{} its OA-452 words
//   poi{}             POI filter/tidy rules (industrialKeep, excludeName, tidy,
//                     canon, include e.g. ["allotments"])
//   internalCorridors bundle co-running services into ONE line with a badge
//                     stack (rung 1 of the complexity ladder) — see the block
//                     where it is parsed, below
//   coreBox           replace the congested centre with a labelled box that
//                     routes are cut at (rung 2)
//   corridorPalette   colour by corridor rather than by route (rung 3)
//   corridorDesc{}    {lead:[title,subtitle]} — internalDesc's twin for a LANE,
//                     used by design.panelCorridors (the badges carry the numbers,
//                     so the row's words describe the corridor)
//   corridorNote      overrides (or, false, suppresses) the sentence the sheet
//                     prints to explain the corridor rule
// (plus anchor/anchorLabel/internalZoom/features/internalBundle/internalTermini
//  already documented below).
//
// INTERNAL ROADS MODEL (2026-06-12; DEFAULT since 2026-08-04): the road-
// skeleton drawing model that makes the map read like the hand-made leaflet.
// Needs S2's roads_geo.json (pull_roads.js) + routes_paths.json
// (match_routes.js) — draft_town.py always writes both alongside the key.
// Every built town/place has opted in (8/8 towns, 5/5 places, 2026-08-04),
// so an ABSENT "internalRoads" key now defaults to the standard object below
// rather than falling back to the old classic stop-chord model. Set
// `internalRoads:false` explicitly to get the classic model (kept as an
// escape hatch; no live town uses it). Config (all optional):
//   internalRoads: {
//     stroke:1.7, gap:2.8,            // route line width / parallel-lane centre spacing.
//                                      // Visible daylight between adjacent bundled lines =
//                                      // gap-stroke, CONSTANT regardless of route count. gap
//                                      // only just above stroke (e.g. 1.9 vs 1.7 = 0.2mm) reads
//                                      // as one fat band at 300dpi; aim gap >= stroke + ~1mm.
//     corridor:{dist:2.4, angle:22},  // lane-bundling by GEOMETRY not edge id: two
//                                      // projected route segments share a lane-bundle
//                                      // (offset apart, not stacked) when their midpoints
//                                      // are within `dist` mm AND bearings within `angle`
//                                      // deg. Fixes same-road routes the map-matcher split
//                                      // onto different edge ids (they used to draw on one
//                                      // centreline, last colour hiding the rest, and re-
//                                      // converge at each boundary/stop). Raise dist to fuse
//                                      // more aggressively, lower it to avoid merging close
//                                      // parallel streets.
//     skeleton:"#e4e4e4", skeletonPad:1.3,   // road casing colour / extra width (bundle-sized)
//     skeletonMaxW:14,                // OPTIONAL ceiling on the casing width, mm. Absent =>
//                                      // uncapped (every map before 2026-08-23). The casing is
//                                      // sized by DRAWN LANES, so nine services on one corridor
//                                      // give 23.7 mm of grey whatever the street is like -- and
//                                      // at a junction, where the credited lanes are converging
//                                      // rather than running parallel, the round line-caps of
//                                      // those short wide segments fuse into a grey lobe wider
//                                      // than any road. Set it near the widest real road in the
//                                      // frame as it measures on the page. DBG_CASE=1 prints the
//                                      // uncapped maximum to size it from.
//     contextRoads:true, contextColor:"#f0f0f0", contextWidth:0.45, // named side roads
//     focus:{coreKm:1.1, comp:0.5},   // fisheye: built-up-centroid radius kept 1:1 / outer scale.
//                                      // LOWER comp => interchange bigger (smaller compressed
//                                      // extent => higher fit scale); raising coreKm makes it
//                                      // SMALLER. Optional 3-zone: add midKm + outerComp
//                                      // (true<coreKm, moderate comp out to midKm, strong
//                                      // outerComp beyond) to magnify the core while keeping the
//                                      // mid-town moderate; absent => single-band (byte-identical).
//     lenses:[{center:[lat,lon],radiusKm,mag}], // extra local fisheye lens(es): magnify a
//                                      // congested cluster (bounded Sarkar–Brown, boundary fixed)
//                                      // on top of the always-on centre focus. Absent => none.
//     fitExtra:["ATCO"...],           // extra stops in the fit set (default intown_cfg extraCore)
//     roadLabelMax:12, roadLabelInclude:["OSM name"...], roadRename:[["OSM name","Display name"]...],
//     keyRoads:["OSM name"...],       // drawn at skeleton weight even if no route uses them
//                                      // today; also implicitly label-eligible (folds into
//                                      // the roadLabelInclude effective list, one array to maintain)
//     roadLabelExclude:["OSM name"...], // never label these — a name shared by several
//                                      // out-of-frame localities (e.g. every village's "High
//                                      // Street") aggregates to ONE label at their combined
//                                      // centroid, which can land spuriously inside the town
//                                      // where no such road exists. Drops the label only, not
//                                      // any drawn road line.
//     roadLabelPin:["OSM name"...],    // place these names BEFORE the badges along the lines,
//                                      // so a badge gives way to them rather than the reverse
//                                      // (OA-176, Ramsey's Great Whyte under laneTrim). Also
//                                      // label-eligible. Absent => byte-identical (road_labels.js)
//     northArrow:false|{x,y,len?,angle?}, // compass for the rotated map — DRAWN BY DEFAULT on
//                                      // every internalRoads map; set false to suppress, or pass
//                                      // {x,y,len,angle} to position. Direction is the
//                                      // screen bearing of north under the active rotation
//                                      // (auto from theta); the schematic passes an explicit
//                                      // `angle` deg since its coords are pre-rotated at
//                                      // rotationDeg 0. Absent => no arrow (gate-safe).
//     badgeEvery:70,                  // route badge spacing along lines (mm)
//     termini:{ r:{start:"X",end:"Y",gap:"Z"} } // arrow labels per cut end (falls back to terminiLabels); gap: design.gapExits devices (OA-519)
//     terminiLiteral:true,            // each cut takes ITS side's label, never the other's (draft_town.py sets it; frame_gaps.js cutLabels). Absent => a single cut takes the one configured label. Its sibling sheetEndNames:true: a side whose line ENDS on the sheet prints its own termini name beside its terminus badge -- for drafted termini, which name each end's own place, never hand captions (draft_town.py sets it; frame_gaps.js sheetEndNames). Absent => an on-sheet end is unnamed.
//     fitAround:{radiusKm:1.2, minHalfKm:0.5}, // the frame is every drawn stop within radiusKm of the anchor, the anchor, and a square minHalfKm either side of it -- distance, not ATCO prefix (draft_town.py sets it; fit_set.js says why, buses-data plan T3). Absent => the prefix rule.
//   }
// The build-version stamp is READ here (LEAFLET_VERSION env, else routes.json
// "version") and passed to footerBand, which ACCEPTS AND IGNORES it: printing the
// engine build number on a public sheet was dropped on 2026-08-10 (Peter) because
// it duplicated the portal's own customer-facing version pill. No sheet in the
// estate carries "Map v<N.N>" - measured across all 35 ci-reference sheets on
// 2026-08-28, town and place alike, and all 35 carry "Valid from <date>" instead.
// The public version line that DOES print comes from a different key,
// design.sheetVersion / LEAFLET_SHEET_VERSION, and reads "Map version N".
// The plumbing below is kept deliberately (footer.js says `version` is "still
// accepted here (unused)" so existing call sites need not change) - do not read
// it as evidence that the stamp renders.
// Also additive (work in both models, no output when absent): mapNotes[] (each
// {text, x|at, y, dx, dy, size, color, anchor, lineGap, w} — `w` is the wrap
// width in mm, default the distance from x to the page edge),
// panelGroups, panelRow, keyRow, panelBadge, fareNote.
//   panelCols:{ cols:2, width:48, row:5.0, keyAt:{x,y} }
//                                   // Multi-COLUMN Services panel, for a town with
//                                   // more services than a single column fits on A4
//                                   // (High Wycombe: 34). Entries fill column-major,
//                                   // `cols` columns `width` mm apart starting at the
//                                   // panel x; `row` overrides panelRow inside the
//                                   // panel only; keyAt pins the Key block, which
//                                   // would otherwise start below the tallest column.
//                                   // Absent => single column, byte-identical.
const fs = require('fs');
const path = require('path');

// SHARED CODE IS SELF-RESOLVING, because this file runs in three places and only
// one of them has its siblings beside it. A require that resolves here and throws
// there is a recorded failure shape, so every shared dependency goes through one
// resolver -- engine_paths.js since 2026-09-02 (OA-224 Tier 3.4), whose header has
// the three deployments and the reasoning that used to be here. The four lines
// below are the bootstrap that finds THAT file: the one piece no module can own.
const _EP = (() => { const local = path.join(__dirname, 'engine_paths.js');
  try { if (fs.existsSync(local)) return local; } catch (e) {}
  if (process.env.SKILL_ASSETS) return path.join(process.env.SKILL_ASSETS, 'engine_paths.js');
  const across = path.join(__dirname, '..', '..', 'make-bus-leaflet', 'assets', 'engine_paths.js');
  try { if (fs.existsSync(across)) return across; } catch (e) {}
  return 'C:/u3a St Ives/.claude/skills/make-bus-leaflet/assets/engine_paths.js'; })();
const { engineDep, siblingOf } = require(_EP);
const _dep = engineDep(__dirname);

// ---- STRICT_GUARDS -----------------------------------------------------------
// A guard that REFUSES TO DRAW something the config asked for has not done its
// job, but it used to exit 0 all the same -- from the process's point of view it
// succeeded, because declining was the decision. The sheet is wrong and nothing
// on it says so; only stderr does. rollout.js learned to read that stream on
// 2026-08-18 and found 21 blocking warnings across 7 of 13 maps. The portal never
// learned: renderMap.js reads stderr only when the exit status is non-zero, so on
// the success path -- the only path that matters here -- the whole stream is
// discarded unread, and those are the bytes that go public.
//
// So make the refusal itself the exit code. Every spawn path, present and future,
// then catches it through the ordinary error handling it already has, with no
// change at the call site.
//
// Behind a flag because the byte-identical reproduce gate re-runs these generators
// over committed fixtures and some of those legitimately carry warnings. A
// generator that started failing on them would turn that gate red on day one,
// which is the surest way to get a check muted. Unset, this is inert: every
// existing caller behaves exactly as it did.
//
// Counted, not thrown, so one run reports EVERY refusal rather than only the
// first -- and the artwork is still written, so it can be looked at.
// The flag, the counter and refuse() live in strict_guards.js, shared with
// gen_boarding.js, which carried a second copy of all of it. The reasoning went
// with the code; the paragraphs above are what a reader of THIS file needs.
const { STRICT_GUARDS, NL: GUARD_NL, refuse, report: reportRefusals } = require(_dep('strict_guards.js'));

// ---- main() ---------------------------------------------------------------
// OA-224 Tier 4.1: the body below runs only when this file is RUN, never when it
// is required, so a test can ask whether it LOADS without asking it to draw a
// map. Nothing inside is re-indented -- the diff has to read as "a scope was
// added". Why it was worth a hash move, and the fault that proves it:
// make-bus-leaflet/test/generator_load.test.js.
function main() {
// ------------------------------------------------------------------------------
// All DATA files are read from, and SVG written to, the TOWN WORKING FOLDER
// (the current directory). Run this script from inside the town's folder.
const DIR = process.env.LEAFLET_DIR || process.cwd();
// Every shared dependency resolves through _dep above, which is the same three-
// step search these five each spelled out for themselves until 2026-08-27.
// font_metrics.js deliberately follows labeller.js rather than searching on its
// own: the labeller and its metrics table must come from ONE engine, and a
// search could pair a sibling labeller with a SKILL_ASSETS metrics file.
const { icon } = require(_dep('icons.js'));
const { footerBand, footerPlateTop } = require(_dep('footer.js'));
const _LABELLER = _dep('labeller.js');
const { Labeller } = require(_LABELLER);
const _from = siblingOf(_LABELLER);   // see engine_paths.js: the metrics table follows the labeller
const FONT = require(_from('font_metrics.js'));
const LN = require(_dep('lane_normals.js'));
const { landmarkRule, landmarkBudget, landmarkReport, REACH_MM: LM_REACH } = require(_dep('landmark_rule.js'));   // design.landmarkRule (buses-data plan T5)
const { selectPois, placerIds, mergePoiOverlay, printsName, labelPriority, poiLabelOverride, culledAfterTiers, culledAfterTiersNote, poiOverride, givesWay, placeOptInSymbols, seatStrandedSymbols, optInNudge, optInNote, pushOffBoxes } = require(_dep('poi_select.js'));
const { fitSet } = require(_dep('fit_set.js'));
const { projection } = require(_dep('projection.js'));
const { internalRoadsConfig } = require(_dep('internal_roads_config.js'));
const { svgPrimitives } = require(_dep('svg_primitives.js'));
const { linearFeatures } = require(_dep('linear_features.js'));
const { labelPlacer } = require(_dep('label_placer.js'));
const { drawServicesPanel, readMinorityNotes } = require(_dep('services_panel.js'));
const { complexityLadder, coreBoxGeometry, partnerBoxFit, partnerBoxGeometry, drawPartnerBox, thinKeep } = require(_dep('complexity_ladder.js'));
const { northArrow } = require(_dep('north_arrow.js'));
const { smoothCasingWidths, drawnLaneCasings } = require(_dep('casing_width.js'));
const { findGapCuts, gapEvents, gapLabel, cutLabels, sheetEndNames, queueSheetEndNames } = require(_dep('frame_gaps.js'));
const TS = require(_dep('trunk_segments.js'));
const { featureLabels } = require(_dep('feature_labels.js'));
const { placePointer, pointerOn, inkFromSvg } = require(_dep('place_pointer.js'));
const { placeSearchedNotes } = require(_dep('note_place.js'));
const { roadLabels } = require(_dep('road_labels.js'));
// wcag.js — the three DIFFERENT questions asked with the 0.2126/0.7152/0.0722
// coefficients, named apart (OA-135). This file asks two of them: rawLumHex for
// the two ink tests below, whose 0.62 threshold is calibrated against the RAW
// bytes and not against a relative luminance, and lab() for the route-vs-river
// colour distance in §5.2.
const { rawLumHex, lab: _lab } = require(_dep('wcag.js'));
// The internal map's footer notes are built just above FOOTER_OPTS (search
// INTERNAL_FOOTER_NOTES), not here. They used to be a fixed const at this line, and
// could not stay one once the cross-check DATE became per-map (routes.json
// `checkedAt`) — routes.json has not been read yet at this point in the file, which
// is the same reason FOOTER_PLATE_TOP is a `let` assigned later. Whichever notes
// array is passed to footerBand must be the one footerPlateTop() measured; passing
// the single FOOTER_OPTS object to both is what makes that true by construction.
// "Stop names in italics are approximate" was a legacy sentence carried over from the
// hand-made St Ives leaflet, and it described a convention this engine has never had:
// every placeLabel() call site passes italic=false, so a stop name is never italic on
// any sheet. Italics belong to map notes, feature (river) names and the scale note, and
// to nothing else. The claim also under-sold the map — stop POSITIONS are approximate on
// every sheet, italic or not, because a stop is snapped to the drawn road skeleton.
// Reported by Peter 2026-08-24 ("I do not see any. They are all approximate!").
// Two lines either way, so the footer plate's top edge does not move.
// FOOTER_PLATE_TOP is assigned just below DESIGN, not here: design.printSafe
// moves the footer's bottom baseline, which moves the plate top, and every
// consumer of this constant (the mapNotes check, the map frame's y1, the
// footerSafe reservation) must see the same number the footer will actually
// draw at. It was a plain const here until 2026-08-16 and could not stay one,
// because routes.json has not been read yet at this line.
let FOOTER_PLATE_TOP;
const atco2name = JSON.parse(fs.readFileSync(DIR+'/atco2name.json','utf8'));
const RJ  = JSON.parse(fs.readFileSync(DIR+'/routes.json','utf8'));
const C = RJ.palette, TXT = RJ.textOn;
// badgeLabels: optional map { <route key> : <text drawn in the badge> }. Lets a
// route keep a distinct internal key (matching the S2 data) while the badge
// shows something else — e.g. two different routes both numbered "46", or a
// lettered/branded service. Absent/empty => badge shows the key (byte-identical).
const BL = RJ.badgeLabels || {};
const blab = r => (BL[r] != null ? BL[r] : r);
// design{}: the opt-in cartographic-quality keys (design-quality plan, 2026-08-15).
// Every key defaults to the pre-2026-08-15 behaviour, so an absent `design` block is
// byte-identical and towns adopt them one at a time. See references/design-quality.md.
//   footerSafe:true   end the map frame just above the footer plate instead of at a
//                     flat y=205, which the plate then covered (Phase 1).
//   footerGap:1.0     mm of clear air between the frame and the plate.
//   reserveIcons:true POI icons reserve their box before any label is placed, so a
//                     later symbol can no longer be painted over an earlier label
//                     (Phase 1). Implied by labels.engine:"v2".
//   spreadIcons:true  POI symbols closer than iconMinSep are pushed apart (capped at
//                     spreadMax mm from their true position) so a cluster stops
//                     reading as one blob. Hand-placed POIs are never moved.
//   iconMinSep:3.2 / spreadMax:2.6   the two numbers that pass governs by.
//   iconInk:"charcoal" one neutral for every POI symbol, red kept for the GP
//                     cross, so colour on the sheet means ROUTE and nothing else
//                     (Peter's G3 answer, 2026-08-15 — option E of five rendered
//                     at printed size). Absent => the original palette.
//   iconSet:"grid"    the twelve pictograms redrawn on ONE 24x24 grid — one stroke
//                     weight, one corner radius, one detail level, solid rather
//                     than outlined, each with a 0.34 mm white casing so it holds
//                     against a dark route (Phase 5 craft, 2026-08-16; sheet at
//                     Development Docs/icon-set-redraw_2026-08-16.html). The set's
//                     20-unit LIVE AREA is the 4.2 mm box POI_HALF below reserves,
//                     which the shipped drawings overrun by ~18%. Pairs with
//                     iconInk; absent => the original drawings, byte-identical.
//   exitDevice:true   ONE design for every off-map continuation (Phase 5 §2.5):
//                     arrowhead at the frame cut, badge row a fixed distance back
//                     along the line, and the "to X" text INBOARD of the badges —
//                     the side the route arrives from — so every exit reads
//                     destination, badge, arrow, off the page. Needs
//                     labels.engine:"v2"; the pre-v2 path already had a fixed
//                     candidate order. Absent => the free placer picks per
//                     instance, which is what made St Ives' seven exits look like
//                     four devices.
//   panelScale:true   one 1.2-ratio type scale and one heading rhythm for the
//                     Services/Key panel, replacing eleven unrelated text sizes and
//                     two section headings that were different sizes with different
//                     amounts of air (Phase 6, §4.4). Full rationale at the panel
//                     code near the foot of this file.
//   panelCorridors:true  one Services row per DRAWN LANE rather than per service,
//                     with the badge stack the map already draws, plus a note saying
//                     the corridor rule on the sheet (Phase 7). Needs
//                     internalCorridors; row words come from corridorDesc{}.
const DESIGN = RJ.design || {};

/* ---- design.fixedOrientation — pin which way up this map is drawn -----------
 *
 * DEFAULT IS ABSENT, and absent means exactly what it has always meant: the map
 * is rotated by PCA onto the principal axis of its own stop cloud, to fill A4.
 * Nothing below runs, and the sheet is byte-identical to one built before this
 * key existed. That inertness is the point — 13 live maps rely on it.
 *
 * Accepted values:
 *   (absent) / null  auto — PCA, as before. No fixed orientation.
 *   "north"          north up. Sugar for 0, and the value worth naming: it is the
 *                    one orientation a reader can check against their own sense of
 *                    direction, and the one a council is most likely to ask for.
 *   <number>         any bearing, in degrees, same convention as the existing
 *                    internalRoads.rotationDeg: 0 = north up, and the value is the
 *                    map's rotation, so 90 puts east at the top. Accepts negatives
 *                    and anything outside 0–360; normalised below.
 *
 * WHY A TOWN WOULD WANT THIS. PCA re-derives the angle from the stop cloud on
 * every build, so a route added or withdrawn next month can swing the whole sheet
 * a few degrees. That is invisible in any gate — the artwork is "correct" either
 * way — but it is very visible to someone holding last month's printed copy next
 * to this month's, and it silently invalidates every hand-placed label position.
 * Pinning the angle makes successive months comparable.
 *
 * "AS THE CURRENTLY PUBLISHED SHEET" is deliberately NOT a value here. It cannot
 * be resolved at build time — the published sheet lives on the portal, and a
 * generator that reached out to the network to find out which way up it was would
 * be both fragile and untestable. Instead the generator RECORDS the angle it used
 * (build-meta.json, written on every build since OA-206), and freeze_orientation.js
 * turns that recorded number into an explicit `fixedOrientation: <deg>` here. The
 * config then says the angle out loud rather than referring to something absent.
 */
const FIXED_ORIENTATION = (function () {
  const raw = DESIGN.fixedOrientation;
  if (raw == null) return null;                       // auto — the default path
  if (typeof raw === 'string') {
    const w = raw.trim().toLowerCase();
    if (w === 'auto') return null;                    // explicit opt-out, same as absent
    if (w === 'north') return 0;
    // A bare numeric string ("-66") is a config-file typo worth accepting rather
    // than silently ignoring — JSON makes it far too easy to quote a number.
    if (w !== '' && Number.isFinite(Number(w))) return Number(w);
    // Anything else is a mistake, and a mistake that would SILENTLY fall back to
    // auto and draw a plausible sheet at the wrong angle. Refuse loudly instead.
    throw new Error(`design.fixedOrientation: "${raw}" is not understood. `
      + 'Use "north", "auto", or a number of degrees (0 = north up).');
  }
  // NOT normalised to 0–360, deliberately. -66 and 294 are the same bearing to a
  // reader and NOT the same to the FPU: Math.cos(-66°) and Math.cos(294°) differ in
  // the last bits, so normalising would silently change the drawn coordinates, break
  // byte-identity against a sheet built with the equivalent internalRoads.rotationDeg,
  // and make freeze_orientation.js's capture→write→rebuild round trip move the map.
  // The trig below is happy with any angle; leave the author's number alone.
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  throw new Error(`design.fixedOrientation must be "north", "auto" or a number — got ${JSON.stringify(raw)}.`);
})();
/* ---- G5: twelve keys promoted from per-town config to engine DEFAULTS
 * (2026-08-17, plan Phase 8 item 5) -------------------------------------
 *
 * Measured 2026-08-16: all eight towns, and (bar legendPlace, which lives
 * only on the external generators) all five places, carried an IDENTICAL
 * `design` block. "Should this be a default" was never a live question —
 * it was twelve keys carried as config in thirteen places because nobody
 * had listed the configs side by side. Any key repeated on every target is
 * a default in disguise ([[feedback_engine_vs_config_labeling]]).
 *
 * Each keeps an explicit escape hatch, because ABSENT no longer means off:
 * a target that genuinely needs the pre-2026-08-15 behaviour now writes
 * `design:{key:false}` rather than the plan re-opening. Booleans read
 * `!== false`; `iconInk`/`iconSet`/`cornerRadius` carry a VALUE when on, so
 * `false` reverts to the literal each replaced (full colour / the 12-icon
 * legacy set / a square corner). `labels.engine` accepts `"v1"` as well as
 * `false`, since it is the one non-boolean key with its own vocabulary.
 * `panelCorridors` and `spokeSpread` stay explicit config — the first needs
 * internalCorridors, the second is a per-composition judgement, and neither
 * was ever near 8/8.
 *
 * THE SELF-CHECK: every S3 that used to carry these keys explicitly still
 * carried the same effective value, so stripping the redundant key must
 * leave every shipped byte untouched — proved in scratch before any real S3
 * was touched, then again as rollout.js's byte-identical gate.
 */
const FOOTER_SAFE     = DESIGN.footerSafe    !== false;
const SPREAD_ICONS    = DESIGN.spreadIcons   !== false;
const PANEL_SCALE_ON  = DESIGN.panelScale    !== false;
const SCALE_BAR_ON    = DESIGN.scaleBar      !== false;
const ROUTE_CASING_ON = DESIGN.routeCasing   !== false;
const BADGE_FIT       = DESIGN.badgeFit      !== false;
const CORNER_RADIUS   = DESIGN.cornerRadius === false ? 0
  : (DESIGN.cornerRadius != null ? (DESIGN.cornerRadius === true ? 2.0 : DESIGN.cornerRadius) : 2.0);
const ICON_INK = DESIGN.iconInk === false ? undefined : (DESIGN.iconInk !== undefined ? DESIGN.iconInk : 'charcoal');
const ICON_SET = DESIGN.iconSet === false ? undefined : (DESIGN.iconSet !== undefined ? DESIGN.iconSet : 'grid');
// printSafe: inset every edge the footer touches to this many millimetres from
// the trim. `false` => today's 8/294/206 on a 297x210 page, byte-identical;
// absent => 5, the standard this whole key exists to enforce.
const PRINT_SAFE = DESIGN.printSafe === false ? null : (DESIGN.printSafe != null ? +DESIGN.printSafe : 5);
// design.sheetUrl / design.sheetQr — the printed route back to the current version.
// Bundled into ONE object because footerPlateTop() and footerBand() must be given
// identical arguments or the plate the map is fitted around is not the plate that
// gets drawn; passing the same object to both makes that true by construction
// rather than by remembering (see INTERNAL_FOOTER_NOTES' header above).
/*
 * routes.json `checkedAt` — WHEN this map's services were last cross-checked.
 *
 * The date in this note was a hardcoded "(June 2026)" in three generators until
 * 2026-08-28, identical on all 20 maps, and it was simply false on most of them:
 * the S1 passes it claims to describe ran between June and August 2026, and
 * Ramsey's had never happened at all. A provenance claim is not decoration — this
 * one tells a reader how old the timetable research is, and OA-153 raised it after
 * a member of the public found real errors on a sheet whose footer said it had been
 * checked.
 *
 * Deliberately NOT defaulted from `validFrom`. They are different claims — when the
 * timetable takes effect versus when we last verified it against the operator — and
 * they already disagree on Huntingdon (S1 ran 2026-07-12, validFrom "June 2026").
 * Silently reusing one for the other would manufacture a confident wrong date,
 * which is the fault being fixed.
 *
 * ABSENT => the parenthetical is omitted entirely, not filled with a guess. A
 * missing date is honest; a wrong one is not, and a new map that forgets the key
 * then says nothing rather than inheriting somebody else's month. This is the one
 * place the "absent config => byte-identical" invariant is knowingly broken, which
 * is why every one of the 20 maps is re-rendered and re-gated in the same commit.
 */
const CHECKED_AT = RJ.checkedAt ? ` (${RJ.checkedAt})` : '';
const PUB = require(_dep('page.js')).publicSheet(RJ), INTERNAL_FOOTER_NOTES = [PUB ? PUB.sources : RJ.unreviewedDraft ? require(_dep('page.js')).DRAFT_SOURCES_NOTE : `Routes & stops: UK Bus Open Data Service, cross-checked at bustimes.org${CHECKED_AT}, Open Government Licence v3.0.`,
          'Places: © OpenStreetMap contributors (ODbL). Stop positions are approximate' + (PUB ? '. ' + PUB.checkTimes : '; check live times at bustimes.org.')];   // PUB: routes.json publicSheet (page.js, engine 1.0.1); null => unchanged
const FOOTER_OPTS = { notes: INTERNAL_FOOTER_NOTES, safe: PRINT_SAFE,
  url: DESIGN.sheetUrl || null, qr: DESIGN.sheetQr === false ? null : (DESIGN.sheetQr || { mm: 14 }),
  // design.sheetQr DEFAULTS to a 14mm code (2026-08-24). It was opt-in, all 20 maps
  // set exactly {mm:14}, and a key every target repeats is a default in disguise. It
  // only fires where design.sheetUrl is set — qrBox() returns null without a url — so
  // this cannot put a code on a sheet that has no address to point at. `sheetQr:false`
  // switches it off. Proved byte-inert on all 20 maps before the keys were stripped.
  // design.sheetVersion — the PUBLISHED version, printed in the gap the QR left beside
  // the credit line (footer.js). Absent => no row, byte-identical.
  sheetVersion: PUB ? PUB.stamp : DESIGN.sheetVersion || null,
  ...(DESIGN.sheetUrlLabel !== undefined ? { urlLabel: DESIGN.sheetUrlLabel } : {}) };
FOOTER_PLATE_TOP = footerPlateTop(FOOTER_OPTS);
// labels{}: which label placer to use.
//   engine:"v2"  hand point labels to the shared labeller.js — real Arial widths, an
//                occupancy grid that knows where the route ink is, scored candidate
//                positions, a relaxation pass, two-line wrapping and leader lines,
//                and a report of anything it still could not place. `"v1"` or
//                `false` => the original first-fit placer, byte-identical.
const LABELS = RJ.labels || {};
const V2 = !(LABELS.engine === 'v1' || LABELS.engine === false);
if(V2 && DESIGN.reserveIcons === undefined) DESIGN.reserveIcons = true;
const atco2ll = JSON.parse(fs.readFileSync(DIR+'/atco2ll.json','utf8'));
// Routes to DRAW = the in-town DISPLAY subset (each route traced to the town EDGE,
// derived in S2 from the full both-direction chains). Prefer routes_intown_atco.json;
// fall back to routes_atco.json for towns built before the full-data standard.
const routes  = (function(){
  for(const f of ['routes_intown_atco.json','routes_atco.json']){
    try{ return JSON.parse(fs.readFileSync(DIR+'/'+f,'utf8')); }catch(e){}
  }
  throw new Error('no routes_intown_atco.json or routes_atco.json in '+DIR);
})();
// river_geo.json is the legacy single-river feature; a town with no river (common
// outside Cambridgeshire) simply has no such file — tolerate its absence (=> []).
// features[] in routes.json supplies the real linear features either way.
const river   = (function(){ try{ return JSON.parse(fs.readFileSync(DIR+'/river_geo.json','utf8')); }catch(e){ return []; } })();
// ---- internalRoads config + data: read by internal_roads_config.js, the SAME
// function the two pre-stages read it with (OA-230, 2026-09-02). DEFAULT ON since
// 2026-08-04: an absent key is the standard object, `true` too; only an explicit
// `internalRoads:false` gives null and the classic model. The nine defaults, and the
// four-lane casing ceiling that was tried on 2026-08-24 and measured wrong, are
// written up in that file.
const IR = internalRoadsConfig(RJ);

/* design.frequencyTiers — draw HOW USABLE a service is, not how many journeys it
 * runs (2026-08-17; Buses repo, Development Docs/frequency-tier-model_2026-08-17.md).
 *
 *   "frequency": {"<lane>":"frequent"|"all-day"|"limited"}    which class each LANE is
 *   "design":{"frequencyTiers":{"frequent":{"mm":2.4,"label":"…"},
 *                               "limited":{"mm":1.2}}}
 *
 * Keyed by the DRAWN LANE, which is why it reads the same key as `palette` and not
 * a route number: where internalCorridors bundles co-running services into one
 * line, the class belongs to the merged timetable, not to any one member.
 *
 * Needs BOTH keys; either absent ⇒ every string this touches is what it was, byte
 * for byte. A tier with no `mm` keeps IR.stroke, so a tier can be dash-only.
 *
 * A dashed tier gets a BUTT cap, per the 2026-08-17 dash gotcha: with round caps
 * the usable gap is (gap − width), so a 1.4 mm line dashed "2.6 2.4" would draw
 * solid with 1 mm of overlap per dash. The casing widens with the line, or a
 * heavier tier would show its casing as a fringe.
 *
 * Previewed on all eight sheets 2026-08-17. Dashing the limited tier was tried and
 * rejected there: 40% of a market town's lanes are limited, and dashing them made
 * Ramsey — which has no frequent lane at all — read as a town whose buses are
 * provisional. The shipped shape is three solid weights, with the dash kept for
 * what VL14's dashed grey already means: a service that runs on certain dates only.
 */
const FTIER = (DESIGN.frequencyTiers && RJ.frequency) ? DESIGN.frequencyTiers : null;
const ftier = r => FTIER ? (FTIER[RJ.frequency[r]] || null) : null;
const fw   = r => { const t=ftier(r); return (t && t.mm!=null) ? t.mm : (IR?IR.stroke:2.6); };
const fdash= r => { const t=ftier(r); return (t && t.dash) ? ` stroke-dasharray="${t.dash}"` : ''; };
const fcap = r => { const t=ftier(r); return (t && t.dash) ? 'butt' : 'round'; };
// Default wording for the Key row. A tier may override it with `label`; an unknown
// tier name falls back to itself, so a town can invent a fourth class and still
// get a row rather than a silent line style.
const FTIER_LABEL = { frequent:'Frequent — at least every 30 minutes',
                      'all-day':'Runs through the day',
                      limited:'Limited — check times' };
// ---- internalDiagram render extensions (tube-map diagram, 2026-07-10) ------
// Keyed off internalDiagramRENDER, which ONLY diagram_internal.js writes into
// its workspace routes.json (curated stop ticks, interchange lozenges, one-way
// loop arrows). Deliberately NOT the town's own `internalDiagram{}` key — that
// is the diagram engine's config and is present in the town routes.json, which
// the geographic and schematic builds also read; keying off it would leak the
// diagram's curated-stops filter into those maps (it did — caught by the v6.6
// S4 size check). Absent => zero effect, gate-safe.
const ID = RJ.internalDiagramRender || null;
let RG=null, RP=null, ICFG={};
if(IR){
  RG = JSON.parse(fs.readFileSync(DIR+'/roads_geo.json','utf8'));
  RP = JSON.parse(fs.readFileSync(DIR+'/routes_paths.json','utf8'));
  try{ ICFG = JSON.parse(fs.readFileSync(DIR+'/intown_cfg.json','utf8')); }catch(e){}
}

// ====== LINEAR FEATURES (river / main road / railway / canal …) =============
// A town has 1–3 key linear features. They are configured in routes.json as
//   "features":[{key,type,label,style{stroke,width,dash},labelPos{x,y},
//                labelColor,labelItalic,labelSize,labelReserve:[x0,y0,x1,y1]}]
// and their geometry comes from S2's features_geo.json (keyed by feature key:
//   { "<key>": [ [ [lat,lon],… ], … ] }  — array of polyline segments).
// Each feature is straightenable/nudgeable via overrides.json -> internal.features[key]
// (hide, move{dx,dy}, points/segments page-mm arrays, label{pos|offset,anchor,text,hide},
// merged style). BACKWARD-COMPAT: with NO "features" config, synthesize ONE river
// feature from river_geo.json using the legacy style/label so existing towns
// (St Ives, March) stay byte-identical. Per-type default styles:
const FEATURE_STYLES = {
  river:   { stroke:'#9ec9e8', width:3.4, dash:null },
  canal:   { stroke:'#7fb0d8', width:2.4, dash:'3 1.6' },
  // Ordnance-Survey-style railway (Peter's ask 2026-07-20): a black casing line
  // with regular, bolder perpendicular "sleeper" crossbars — reads unmistakably
  // as a railway, unlike the old thin grey line. tieEvery/tieLen/tieWidth are
  // honoured by drawFeature(); a town can still override any of them per feature.
  // minSegLen (page mm): drop polyline segments shorter than this before drawing.
  // A multi-track railway (ECML through a station) is mapped as many parallel ways
  // plus short crossover/point stubs; the stubs' perpendicular ties splay every
  // direction into a mess at the junction throat. Filtering out the short stubs
  // leaves the clean OS through-line. Harmless where a railway has no such clutter.
  railway: { stroke:'#333333', width:1.5, dash:null, ties:true, tieEvery:2.6, tieLen:1.6, tieWidth:0.7, minSegLen:3.5 },
  road:    { stroke:'#e6a532', width:2.8, dash:null },
  generic: { stroke:'#999999', width:2.2, dash:null }
};
// CHEQUER railway (Peter's ask 2026-08-15, plan Phase 1b): opt in per feature
// with style:{rail:"chequer"}. A black casing with white blocks laid ON TOP as a
// dash pattern, which the renderer distributes along the WHOLE path — so unlike
// the tie symbol it cannot bunch, reset its phase at a vertex or splay at a
// hairpin, whatever the diagram engine does to the geometry. Chosen because the
// tie symbol is computed per polyline segment: on geographic geometry the median
// segment (1.1-2.5mm) is shorter than the 2.6mm tie pitch, so spacing follows
// vertex density; on diagram geometry (featureDamp warping, turns up to 148 deg)
// adjacent ties cross each other. Picking chequer also turns ties off, retires
// the minSegLen stub hack (no longer needed, and it punched visible gaps in the
// line), and switches on railStitch + railMerge below. Any key is still
// overridable per feature via style{}.
// WEIGHT (plan Phase 6, §3.4): 1.6 mm of #4a4a4a, not 1.9 mm of #333. The
// railway is context; the bus routes are the subject, and they are drawn at
// 1.7 mm. At 1.9/#333 the railway was the widest and darkest single line on the
// sheet, so context out-shouted subject on every geographic town. coreWidth moves
// with width to hold the dark edging either side of a white block at 55% of the
// casing (1.05/1.9) — drop the width alone and the symbol goes pale and mushy
// rather than lighter. The dash pitch is deliberately NOT scaled: it sets the
// symbol's rhythm along the line, which is what makes it read as a railway at
// arm's length. Comparison on all four railway towns, with 300 dpi crops:
// Development Docs\railway-weight-options_2026-08-15.html.
// The base railway `stroke` stays #333333, so a feature that does NOT opt in is
// untouched by any of this. That used to be worth saying because the place
// sheets were still on the tie symbol; MEASURED 2026-08-27 by instrumenting
// every branch and running all 18 maps that have an internal sheet, they are
// not. All SIX maps with a railway take the chequer, the two place sheets
// included, so the tie symbol, its tieEvery/tieLen/tieWidth keys and the
// minSegLen stub filter are drawn by NO committed map at all. They are live
// features today's data does not select, not dead code — but the byte gate
// cannot certify any of them, and only test/linear_features.test.js does.
const RAIL_CHEQUER = { width:1.6, ties:false, dash:null, minSegLen:0, stroke:'#4a4a4a',
  coreWidth:0.88, coreColor:'#ffffff', chequer:'2.3 2.3',
  railStitch:0.5, railStitchTurn:60, railMerge:1.5, railMinRun:6 };
let FEATURES;
if(RJ.features && RJ.features.length){
  let fgeo={}; try{ fgeo=JSON.parse(fs.readFileSync(DIR+'/features_geo.json','utf8')); }catch(e){}
  FEATURES = RJ.features.map(f=>Object.assign({}, f, { geo: fgeo[f.key]||[] }));
  // A feature is looked up in features_geo.json BY KEY, so two entries sharing a
  // key silently share one geometry, and a key with no geometry draws nothing at
  // all while still printing its label. Ramsey shipped both faults together: two
  // features keyed "canal" against a features_geo.json whose "canal" holds zero
  // polylines, so "Canal" and "Bevills Leam" floated in the bottom-left corner as
  // italic blue text naming watercourses that are not on the map. Say so at build
  // time — a label pointing at nothing is worse than no label.
  const seen={};
  for(const f of FEATURES){
    // With labelPos:"auto" it is worse than shared geometry: the auto pass files each
    // solved position under the key, so the second name overwrites the first's spot
    // and BOTH print there, one over the other — Frodsham's "Halton Curve" over
    // "Railway", and three more drafts in the third sample (buses-data plan, 30
    // November 2026). That garbles the sheet, so it is refused, not warned.
    if(seen[f.key]!==undefined && FEATURES.some(g=>g.key===f.key && g.labelPos==='auto'))
      refuse('features: two entries share the key "'+f.key+'" ("'+seen[f.key]+'" and "'+f.label
        +'") and one is labelPos:"auto", so both names would print at ONE spot, one over the other. Give them distinct keys.');
    else if(seen[f.key]!==undefined) console.error('features: two entries share the key "'+f.key+'" ("'+seen[f.key]
      +'" and "'+f.label+'") — features_geo.json is keyed by `key`, so they will draw the SAME geometry. Give them distinct keys.');
    seen[f.key]=f.label;
    if(f.label && !(f.geo||[]).length) console.error('features: "'+f.label+'" (key "'+f.key
      +'") has NO geometry in features_geo.json — its label will print with no line under it. '
      +'Re-run S2 for that feature, or drop it from routes.json features[].');
  }
} else if(!(river||[]).length){
  // NO features[] AND NO RIVER GEOMETRY: there is nothing here to name, so name
  // nothing. The fallback below invents a feature whose label is a St Ives
  // inheritance — `RJ.riverLabel || 'River Great Ouse'` — and hands it `geo:
  // river`, which in this branch is empty. That is a label with no line under
  // it, which is precisely what feature_labels.js refuses to draw, so under
  // STRICT_GUARDS the generator exits non-zero and the map CANNOT BE RENDERED.
  //
  // It cost seven of the eighteen live maps (OA-137, measured on the live host
  // 2026-08-27 and reproduced here the same day with assets/render_sweep.js).
  // They could all still reproduce their committed bytes — the byte gate runs
  // with STRICT_GUARDS unset — so no board went red; what they could not do was
  // ever produce a NEW version, which for a published pilot map is the one thing
  // nobody tries until a customer asks.
  //
  // It was survivable because build_internal_place.js writes an overrides.json
  // saying {"internal":{"features":{"river":{"hide":true}}}} — a side file whose
  // whole content is undoing this default. All seven of those files contained
  // that and nothing else. A suppression is a worse answer than not inventing
  // the thing: the override has to survive delivery, import (where it is renamed
  // base-overrides.json), engine tracking and the customer merge, and it
  // demonstrably does not survive all four.
  //
  // The error message is worth naming too. The refusal quotes "River Great Ouse"
  // whatever the town, because the label is a DEFAULT and not a fact about the
  // place — so the finding read as "seven place maps on the Great Ouse" when two
  // of the seven (Beaconsfield Simpson Centre, St Ives Bus Station) are nowhere
  // near it. A default that reaches an error message gets read as evidence.
  //
  // BYTE-NEUTRAL on all 20 committed maps, and that is a fact about the reserve
  // pass rather than luck: a feature hidden by overrides is skipped both where
  // labelReserve claims its box and where the label is drawn, so a hidden
  // feature and an absent one already produced identical ink.
  FEATURES = [];
} else {
  // The legacy fallback's label has always sat at y=200 — which was fine against
  // the old flat frame bottom of 205, and is 4.8 mm INSIDE the footer plate once
  // design.footerSafe ends the frame at 192.16. March, the one town with no
  // features[] of its own, was drawing "River Nene (old course)" and then painting
  // the plate over it, so its river shipped unlabelled. Keep x (bottom-left is
  // where this label has always gone) and lift y to just inside the frame.
  // Gated on footerSafe so the five PLACE sheets, still on v1 until the Phase 8
  // re-vendor, stay byte-identical.
  const legacyY = FOOTER_SAFE
    ? Math.round((FOOTER_PLATE_TOP - (DESIGN.footerGap!=null?DESIGN.footerGap:3.0) - 6)*100)/100
    : 200;
  FEATURES = [{ key:'river', type:'river', label:(RJ.riverLabel||'River Great Ouse'),
    labelPos:{x:40,y:legacyY}, labelColor:'#7fb0d8', labelItalic:true, labelSize:4,
    labelReserve:[34,legacyY-7,86,legacyY+3], geo:river }];
}

// ====== TIER-1 MANUAL OVERRIDES (optional; absent/empty => byte-identical) ===
// overrides.json {"internal":{...}} lets you hand-adjust the auto layout and have
// it RE-APPLIED on every regenerate (survives data refreshes). Authored by hand
// or with the drag editor (assets/override-editor.html). Keys are stable: stops
// by ATCO, POIs by "cat:name". Supported: rotationDeg; viewport (frozen fit);
// stops[ATCO].pos{x,y}; align[] (straighten a run of stops onto a line, optional
// snap°); pois[cat:name].{hide,pos|move}; panel/legend/note {x,y} (read below).
// overrides come from OVERRIDES_FILE (editor preview) or the run-dir overrides.json
// NOTE (internalRoads): route geometry comes from the road graph, so stops[ATCO].pos
// moves the stop TICK only, and align/routeStops are ignored; routeOffsets,
// routeColors, features, pois, panel, rotationDeg, viewport all still apply.
const OVF = process.env.OVERRIDES_FILE || (DIR+'/overrides.json');
const ALLOV = (function(){ try{ return JSON.parse(fs.readFileSync(OVF,'utf8')); }catch(e){ return {}; } })();
const OV = ALLOV.internal || {};
// top-level routeColors recolour a route on BOTH maps (no-op when absent)
const RCOL = ALLOV.routeColors || {};
for(const r in RCOL) C[r] = RCOL[r];
const EDK = process.env.EDITOR_KEYS==='1';   // emit data-key attrs ONLY in editor mode

// ====== TOWN CONFIG (all from routes.json — nothing hardcoded) ==============
// ANCHOR = the central interchange / bus-station stop ATCO. It is the labelled
// hub AND the origin for the optional "zoom" compression below.
const ANCHOR = RJ.anchor || '0500HSTIV002';
const ANCHOR_LABEL = RJ.anchorLabel || 'St Ives Bus Station';
// ZOOM-ON-TOWN: when routes run far out along rural approach roads, keep the
// built-up core to scale and pull the outer stops in so the map zooms onto the
// town (user rule, all towns). Set routes.json "internalZoom":{"corePct":0.55,
// "comp":0.22} to enable. Defaults below = identity (no compression).
// (Under internalRoads this is superseded by the focus fisheye.)
const ZOOM = Object.assign({ corePct: 1.0, comp: 1.0 }, RJ.internalZoom || {});
// hiddenOperators (opt-in customer edit, top-level overrides.json array of
// routes.json operators[].name) — drop every route belonging to a hidden
// operator from the draw order AND the Services panel (the panel's own
// per-operator grouping then naturally omits that operator's now-empty
// group). Absent/empty => byte-identical.
const HIDDEN_OPS = new Set(ALLOV.hiddenOperators || []);
const HIDDEN_ROUTES = new Set();
if (HIDDEN_OPS.size) (RJ.operators||[]).forEach(op=>{ if(HIDDEN_OPS.has(op.name)) (op.routes||[]).forEach(r=>HIDDEN_ROUTES.add(r)); });
const dropHidden = arr => HIDDEN_ROUTES.size ? arr.filter(r=>!HIDDEN_ROUTES.has(r)) : arr;
// Route draw order (internal). Default = palette key order.
const order = dropHidden(RJ.routeOrder || Object.keys(C));
// Services-panel list order. Default = draw order.
const panelOrder = dropHidden(RJ.panelOrder || order);
// ====== THE COMPLEXITY LADDER — rungs 1, 2, 2b and 3 (P2/P3, 2026-07-28) ====
// internalCorridors bundles co-running services onto one line; coreBox replaces
// the congested centre with a labelled box; stopThinning draws only the stops
// that earn their place; corridorPalette colours by corridor rather than by
// route. The argument for each rung, and the "absent => identity" property that
// keeps every other town byte-identical, are in complexity_ladder.js.
// This call ALIASES COLOURS IN PLACE: C and TXT go in and are mutated.
const { CORR, CPAL, laneKey, colourShared, CBOX, THIN } = complexityLadder({ RJ, C, TXT });

// ====== blue-cyan belongs to the water (plan §5.2) ===========================
// Colour on this sheet is supposed to mean ROUTE and nothing else — the argument
// that took the colour out of the POI symbols (design.iconInk). The river is the
// one thing allowed to keep a hue regardless, because "the blue line is water" is
// not a convention a map can opt out of. So the ROUTE palette has to stay off it.
// St Ives draws route 9 in #66CCEE against a #9ec9e8 Great Ouse — dE 14.6, and
// where the busway runs beside the river the two read as one object; Ramsey's X31
// is the same hue against the same river.
//
// Reported, never fixed here: which hue a route wears is a config decision (and a
// route's colour is meant to be stable across updates and across both sheets), so
// the engine's job is to say that this town has put a bus in the water's colour.
// Both terms are needed — plain dE flags the #BBBBBB limited-service grey at 21.3
// purely on lightness, and a grey line is not mistakable for a river — so the test
// is CLOSE IN Lab AND CLOSE IN HUE, with near-neutral colours excluded outright.
{
  // The Lab conversion is wcag.js's lab(), taken as _lab at the head of main().
  // It sat here as nine lines, and pick_route_colour.js and quality_metrics.js
  // each carried the same nine (OA-135).
  const water=(FEATURES||[]).filter(f=>(f.type==='river'||f.type==='canal') && (f.geo||[]).length)
    .map(f=>({key:f.key, colour:(f.style&&f.style.stroke) || (FEATURE_STYLES[f.type]||{}).stroke}));
  for(const w of water){ if(!/^#[0-9a-f]{6}$/i.test(w.colour||'')) continue;
    const W=_lab(w.colour);
    for(const r of order){ const c=C[r];
      if(!/^#[0-9a-f]{6}$/i.test(c||'')) continue;
      const R=_lab(c), chroma=Math.hypot(R[1],R[2]);
      if(chroma<8) continue;                                   // a grey is not a river
      const dE=Math.hypot(R[0]-W[0],R[1]-W[1],R[2]-W[2]);
      let dH=Math.abs(Math.atan2(R[2],R[1])-Math.atan2(W[2],W[1]))*180/Math.PI;
      if(dH>180) dH=360-dH;
      if(dE<25 && dH<40) console.error('PALETTE WARNING route '+r+' is drawn in '+c
        +', which is the colour of the '+w.key+' ('+w.colour+') — dE '+dE.toFixed(1)+', hue '
        +dH.toFixed(0)+'° apart. Blue-cyan is reserved for water on a town that draws a '
        +'river: give this route another hue in the palette.');
    }
  }
  /* The other half of the same rule: GREY IS FURNITURE, so no route may wear it.
   *
   * The check above deliberately excludes near-neutral colours ("a grey is not a river")
   * and that exclusion left a gap nothing else covered. Every grey on these sheets is
   * apparatus — the road skeleton, the context roads, the railway casing, the footer type,
   * the scale bar, the north arrow — so a grey ROUTE claims to be none of those and reads
   * as whichever is nearest. Peter's item 23 is the worst case: Wisbech's X46 is #BBBBBB
   * in the palette AND `sparse` in the frequency map, which makes it a grey DASHED line,
   * i.e. the two properties the eye uses to spot a railway.
   *
   * #BBBBBB is the last entry of the Tol qualitative palette, where it means "other /
   * undefined" rather than a colour — so this fires wherever a town has run to the end of
   * the palette and taken it anyway, which is exactly when it should.
   *
   * Reported, never fixed here, same as above: which hue a route wears is a config
   * decision and it has to stay stable across updates and across both sheets.
   * pick_route_colour.js is the tool for choosing the replacement.
   */
  for(const r of order){ const c=C[r];
    if(!/^#[0-9a-f]{6}$/i.test(c||'')) continue;
    const R=_lab(c), chroma=Math.hypot(R[1],R[2]);
    if(chroma>=8) continue;                                    // it has a hue; not our case
    const dashed = FTIER && RJ.frequency && FTIER[RJ.frequency[r]] && FTIER[RJ.frequency[r]].dash;
    console.error('PALETTE WARNING route '+r+' is drawn in '+c+', which is a NEUTRAL GREY '
      +'(chroma '+chroma.toFixed(1)+') — the colour this sheet uses for its own furniture: '
      +'road casing, railway, footer type, scale bar.'+(dashed ? ' It is also dashed on this '
      +'sheet, so it reads as a railway rather than as a bus.' : '')+' Give it a hue from the '
      +'palette (node pick_route_colour.js --town "'+(RJ.town||'?')+'" --route '+r+').');
  }
  /* DARK AND DASHED IS A RAILWAY (#333333, L* 21), whatever the hue (Peter 2026-09-29,
   * buses-data OA-521: Ely Co-op v1.29's sparse 12 in #332288, L* 22.4). L* < 35 takes
   * #332288 #004488 #882255 and leaves #994455 (40.5) up. Greys: the check above. */
  for(const r of order){ const c=C[r], t=ftier(r);
    if(!(t && t.dash) || !/^#[0-9a-f]{6}$/i.test(c||'')) continue;
    const R=_lab(c);
    if(Math.hypot(R[1],R[2])<8 || R[0]>=35) continue;
    console.error('PALETTE WARNING route '+r+' is drawn DASHED in '+c+', which is very dark '
      +'(L* '+R[0].toFixed(1)+', below 35) — dark and dashed reads as a railway rather than '
      +'as a bus. Give it a lighter colour from the palette (node pick_route_colour.js --town "'
      +(RJ.town||'?')+'" --route '+r+').');
  }
}

// Internal Services-panel descriptions {route:[title,subtitle]}.
const INTDESC = RJ.internalDesc || {};
// Orientation route for road-name labels: the town circular if named, else the
// route with the most in-town stops (so road labels still align on towns with
// no circular).
const ORI = RJ.orientationRoute
  || Object.keys(routes).sort((a,b)=>(routes[b]?routes[b].length:0)-(routes[a]?routes[a].length:0))[0];
// In-town stop ATCO prefix (road-name labels only look at these). Default: the
// anchor code with trailing digits stripped (0500HSTIV002 -> 0500HSTIV).
const PREFIX = RJ.atcoPrefix || String(ANCHOR).replace(/\d+$/,'');
// POI rules (filter / tidy / canonicalise). All optional; absent => keep named
// industrial, no name excludes, generic tidy only.
//
// TIERS CAN ALSO ARRIVE FROM THE OVERRIDES LAYER (OA-212, 2026-09-01), as
// `internal.poiTiers`, and the two are merged per key with the overrides
// winning. This is what lets the portal's landmark chooser be a live control
// rather than a form whose answer somebody transcribes: the portal never writes
// `routes.json` — data flows one way from buses-data into its object store, and
// every customer edit lives in `overrides.json` behind `safeSubset.js`.
//
// It is a SEPARATE key from `internal.pois`, deliberately. That one holds
// `{hide,pos,move}` — render-time adjustments to a POI that has already been
// selected — and a tier is not one of those: `miss` acts at selection, before
// anything reserves a box. Sharing the key would have hidden the distinction
// that the tier mechanism exists to make.
//
// THE CATEGORY SWITCH ARRIVES THE SAME WAY (OA-439), as `internal.poiInclude`,
// `{pubs: true}` adding an opt-in category to `poi.include` and `false` taking
// it away. Both merges live in poi_select.js's mergePoiOverlay(), because the
// portal's chooser must enumerate with the same rule the sheet is drawn with.
//
// ABSENT, THIS IS THE OLD OBJECT UNTOUCHED, which is what keeps the change
// byte-inert for every map that has no answer yet — the merge allocates nothing
// when there is nothing to merge.
const POI = mergePoiOverlay(RJ.poi, OV);
// ===========================================================================

// ---------- classify POIs from raw OSM ----------
// The rules, the filters and the de-duplication live in poi_select.js. Reading
// stays here: the module is given elements, in file order, because that order
// decides which of two duplicates survives.
const poiReport = {};
// design.landmarkRule: a place's OpenStreetMap `short_name`, where it has one, is the name it is drawn under.
const POI_ELS = ['osm.json','osm2.json'].map(f => JSON.parse(fs.readFileSync(DIR+'/'+f,'utf8')).elements
  .map(e => DESIGN.landmarkRule && e.tags && e.tags.short_name ? { ...e, tags: { ...e.tags, name: e.tags.short_name } } : e));
const pois = selectPois(POI_ELS, POI, poiReport), poiUid = placerIds(pois);   // one placer identity per POI (OA-250)
/* A `poi.tiers` key that named nothing is the one way the customer's answer can
 * fail in silence — they classified a place, and no sheet ever changed. Say so at
 * build time, where whoever wrote the key is standing. */
if((poiReport.unknownTierKeys||[]).length) process.stderr.write('poi.tiers: '
  + poiReport.unknownTierKeys.length + ' key' + (poiReport.unknownTierKeys.length>1?'s':'')
  + ' matched no POI on this sheet and did nothing — '
  + poiReport.unknownTierKeys.map(k=>'"'+k+'"').join(', ')
  + '. The key is "<category>:<name>" AFTER poi.tidy and poi.canon have run and after'
  + ' de-duplication; poi_worksheet.js prints the keys this town actually has.'+GUARD_NL);
if((poiReport.renameCollisions||[]).length) process.stderr.write('poi.tiers: a rename has'
  + ' collided — ' + poiReport.renameCollisions.map(k=>'"'+k+'"').join(', ')
  + ' now names more than one POI, so they share an override key and a tier answer.'
  + ' Give one of them a different "as", or classify one of them "miss".'+GUARD_NL);
/* Two POIs with the same key BEFORE any rename. Only reachable since 2026-09-04
 * (OA-234), and widened again by OA-338, which is why the text below no longer
 * says `neither has a name`: two REAL names collide now — St Neots has two Lidls
 * 2.9 km apart — and that sentence contradicted the key it was printing. Said
 * rather than collapsed, because collapsing it is the fault OA-234 removed; but
 * it is real, and every key-addressed thing downstream (the tier answer,
 * internal.pois) cannot tell them apart; the placer can (placerIds), and so can an `osm:` key (keyedAnswer). */
if((poiReport.duplicateCandidateKeys||[]).length) process.stderr.write('poi: two POIs share'
  + ' one key — ' + poiReport.duplicateCandidateKeys.map(k=>'"'+k+'"').join(', ')
  + '. They are far enough apart to be different places, but the key is'
  + ' "<category>:<name>", so a tier answer or internal.pois override keyed so cannot'
  + ' address one of them without the other. Key the answer "osm:<type>/<id>" (its candidate row names it),'
  + ' give one of them a poi.tiers "as", or a name of its own in OpenStreetMap.'+GUARD_NL);
/* A nameless POI is `miss` by default (OA-238). This town has said otherwise, so
 * the sheet carries a symbol with no name on purpose. Not a fault — it is the
 * customer's answer — but it is the one case where the sheet disagrees with the
 * default, and a divergence nobody can see is how a default stops meaning
 * anything. */
if((poiReport.namelessKeptByTier||[]).length) process.stderr.write('poi.tiers: '
  + poiReport.namelessKeptByTier.map(k=>'"'+k+'"').join(', ')
  + ' has no name and is drawn anyway, because this town classified it. A nameless POI'
  + ' defaults to "miss" since 2026-09-04 — it costs a full symbol box for a glyph with'
  + ' nothing beside it. Give it an "as" to name it, or "miss" to take the default.'+GUARD_NL);

// ---------- projection: planar -> PCA rotate -> fit ----------
// WHICH STOPS THE FRAME IS FITTED TO now lives in fit_set.js, with the Ramsey
// measurement that produced the off-path rule. The warning stays here so it sits
// with the other build messages, and so the module itself writes nothing.
const _fit = fitSet({ routes, atco2ll, ir: IR, intownCfg: ICFG, routePaths: RP, prefix: PREFIX, anchor: atco2ll[ANCHOR] });   // anchor: internalRoads.fitAround (plan T3)
const stopPts = partnerBoxFit({ PBOX: DESIGN.partnerBox, atco2ll, refuse, say: m=>console.error(m), core: _fit.stopPts.length }) || _fit.stopPts;  // OA-089
if (_fit.excluded) {
  process.stderr.write('fit: '+_fit.excluded+' core stop'+(_fit.excluded>1?'s':'')+' more than '
    +_fit.limit+' m from any drawn route line — excluded from the fit, which would otherwise '
    +'scale the map down to make room for stops it does not draw. '
    +'Set internalRoads.fitMaxOffPath to change the distance, or 0 to disable.'+GUARD_NL);
}
// The whole lat/lon -> page-mm pipeline is projection.js: planar, PCA rotation,
// the centre fisheye, any detail lenses, and the fit into the frame. It returns
// only what the drawing code below actually asks for -- measured, the
// intermediate steps (planar, rot, tform0, compress, lens, tform) are never
// called downstream, and every later mention of them is a comment.
const _proj = projection({ stopPts, atco2ll, ANCHOR, IR, ZOOM, OV, FIXED_ORIENTATION,
                           FOOTER_SAFE, FOOTER_PLATE_TOP, DESIGN });
const { XY, MX0, MX1, MY0, MY1, sc, theta, APPLIED_ROTATION_DEG, CPF, R1, LENSES } = _proj;
/* design.landmarkRule (buses-data plan T5): candidates, scores and a per-sheet budget in landmark_rule.js; every symbol then gives way. */
const LMR = DESIGN.landmarkRule ? landmarkRule({ pois, elements: POI_ELS.flat(),
  stopLL: [...new Set(Object.values(routes).flat())].map(a => atco2ll[a]).filter(Boolean), today: new Date().toISOString().slice(0, 10) }) : null;
if(LMR) pois.splice(0, pois.length, ...LMR.kept);
const LMB = LMR && landmarkBudget({ frame: { x0: MX0, y0: MY0, x1: MX1, y1: MY1 } }), lmAdmit = LMB ? (e => LMB.admit(e.p, ...XY(e.p.ll))) : undefined;
const GIVES_WAY = LMR ? ((p, o) => !(o && (o.pos || o.move))) : givesWay;
if(EDK) console.error('VIEWPORT '+JSON.stringify(_proj.viewport));
// ---- stop-position overrides (page mm), two layers so editing one route never
//      moves another route that shares the stop -----------------------------------
// BASE layer: stops[ATCO].pos moves the physical stop for EVERY route through it.
const baseOv={};
for(const a in (OV.stops||{})){ const o=OV.stops[a]; if(o&&o.pos) baseOv[a]=[o.pos.x,o.pos.y]; }
const baseXY=a=> baseOv[a] ? baseOv[a] : XY(atco2ll[a]);
// PER-ROUTE layer: routeStops[route][ATCO].pos + align[] straighten runs (route-scoped).
const routeOv={};                                       // routeOv[route][ATCO] = [x,y]
const setR=(r,a,xy)=>{ (routeOv[r]=routeOv[r]||{})[a]=xy; };
const rpos=(r,a)=> (routeOv[r]&&routeOv[r][a]) ? routeOv[r][a] : baseXY(a);
for(const r in (OV.routeStops||{})){ const m=OV.routeStops[r]||{};
  for(const a in m){ if(m[a]&&m[a].pos) setR(r,a,[m[a].pos.x,m[a].pos.y]); } }
for(const al of (OV.align||[])){
  const seq=routes[al.route]; if(!seq) continue;
  // explicit selected stops; legacy {from,to} (no stops[]) expands to the route-order span
  let list = (al.stops&&al.stops.length) ? al.stops.filter(a=>seq.indexOf(a)>=0)
    : (function(){ const i0=seq.indexOf(al.from), i1=seq.indexOf(al.to); if(i0<0||i1<0) return [];
        const lo=Math.min(i0,i1),hi=Math.max(i0,i1); return seq.slice(lo,hi+1); })();
  list = list.slice().sort((x,y)=>seq.indexOf(x)-seq.indexOf(y));
  if(list.length<2) continue;
  let A=rpos(al.route,list[0]), B=rpos(al.route,list[list.length-1]);
  if(al.snap){ const dx=B[0]-A[0],dy=B[1]-A[1],L=Math.hypot(dx,dy);
    const step=al.snap*Math.PI/180; const ang=Math.round(Math.atan2(dy,dx)/step)*step;
    B=[A[0]+Math.cos(ang)*L, A[1]+Math.sin(ang)*L]; }
  if(al.mode==='even'){                                  // distribute evenly along the line
    for(let i=0;i<list.length;i++){ const t=i/(list.length-1);
      setR(al.route,list[i],[A[0]+(B[0]-A[0])*t, A[1]+(B[1]-A[1])*t]); }
  } else {                                               // 'project' (default): keep natural spacing
    const ux=B[0]-A[0], uy=B[1]-A[1], LL=Math.hypot(ux,uy)||1, ex=ux/LL, ey=uy/LL;
    setR(al.route,list[0],A); setR(al.route,list[list.length-1],B);
    for(let i=1;i<list.length-1;i++){ const P=rpos(al.route,list[i]);
      const d=(P[0]-A[0])*ex+(P[1]-A[1])*ey; setR(al.route,list[i],[A[0]+ex*d, A[1]+ey*d]); }
  }
}
const XYS=a=> baseXY(a);            // base accessor (anchor / road labels share one position)

// ---------- svg helpers ----------
const { W, H, svgOpen } = require(_dep('page.js'));
let s=''; const out=x=>{s+=x+'\n';};
// The eight primitives every mark on this sheet is made of live in
// svg_primitives.js, along with the design.badgeFit reasoning. They append
// through `out` and return measurements, so the document stays here.
const { esc, gk, badgeHalfW, badgeXW, badgeXWs, badge, badgeStack } = svgPrimitives({
  out, palette: C, textOn: TXT, badgeLabel: blab, font: FONT,
  badgeFit: BADGE_FIT, editorKeys: EDK, routeTags: DESIGN.routeTags === true,  // OA-551
});

// ---- linear features: paths + labels (honour overrides.features[key]) ----
// The geometry and the ink are in linear_features.js; siting the NAME is in
// feature_labels.js, and its factory is called 900 lines below this one because
// it needs the auto-label solver, which does not exist yet.
const { featOv, featStyle, featSegs, drawFeature } = linearFeatures({
  out, gk, OV, FEATURE_STYLES, RAIL_CHEQUER, XY,
});

// ---- label de-collision: reserved boxes + greedy placement ----
// In label_placer.js, which owns the shared `placed` list every pass on this
// sheet reserves into, both placers, and — as a lodger — the route-ink
// contrast floor.
const { placed, iconBoxes, hit, overlaps, overlapsNoIcons, overlapsRound, LAB, reserve, whatBlocks, whatBlocksInk, placeLabel, labelRequest, inkOnWhite } = labelPlacer({
  out, esc, Labeller, DESIGN, V2, IR, MX0, MY0, MX1, MY1, FOOTER_PLATE_TOP,
});
// Where a POI's symbol lands, and whether it is drawn at all — split out of poiMark so
// the icon-reservation pre-pass and the drawing pass cannot disagree about either.
const POI_HALF=2.1;                             // icon(p.cat,x,y,2.1) => a 4.2 mm box
function poiSite(p){
  const k=p.cat+':'+p.name; const o=poiOverride(OV.pois,p);
  if(o.hide){ poiCulled.set(k,'hide'); return null; }   // suppress this POI entirely
  let [x,y]=XY(p.ll);
  if(o.pos){ x=o.pos.x; y=o.pos.y; } else if(o.move){ x+=o.move.dx; y+=o.move.dy; }
  if(IR && (x<MX0+1||x>MX1-1||y<MY0+1||y>MY1-1) && !o.pos && !o.move){ poiCulled.set(k,'frame'); return null; } // off-frame under roads model
  if(inCore([x,y])){ poiCulled.set(k,'core'); return null; }   // coreBox: the centre is deliberately blank
  poiCulled.delete(k);
  const u=poiUid.get(p)||k, n=poiNudge.get(u); if(n){ x+=n[0]; y+=n[1]; }   // u: placer id (OA-250); n: spreadIcons
  if(OPTIN_OFF.has(u)) return null;           // an opt-in symbol with no clear spot (OA-522)
  return {k,u,o,x,y};
}
const poiBox=new Map();                         // poi key -> its reserved icon box (design.reserveIcons)
const poiNudge=new Map();                       // poi key -> [dx,dy] from spreadIcons
const OPTIN_OFF=new Set(), BADGE_MARKS=[], STRANDED=[];      // OA-522: opt-in symbols left off; every badge noteBadge() drew
/* WHY poiSite() REFUSED A POI, recorded above rather than re-derived (OA-250
 * item 2): a second function asking the same three questions would be free to
 * drift from them, which is why poiSite exists at all. Written on every call and
 * cleared on a success, so it says what the LAST call decided. */
const poiCulled=new Map();                      // poi key -> 'hide' | 'frame' | 'core'
/*
 * design.spreadIcons — pull fused symbols apart.
 *
 * Two 4.2 mm symbols whose centres are 1 mm apart read as one unidentifiable blob,
 * and the reader loses both. The 2026-08-15 baseline counted 110 such pairs across
 * the 31 sheets, 34 of them on High Wycombe's internal sheet alone. Nothing in the
 * engine had ever tried to separate them: a POI is drawn exactly where OSM puts it,
 * and in a town centre several land within a couple of metres of each other.
 *
 * This is the standard cartographic answer — displace, don't drop. A few rounds of
 * mutual repulsion, capped so a symbol never strays more than `spreadMax` mm from
 * its true position (default 2.6, about a block at these scales), and hand-placed
 * POIs (overrides pos/move) are pinned and never moved. The label follows its
 * symbol, because both read the same adjusted point.
 */
function spreadIcons(obs){
  const S=[]; const cap=(DESIGN.spreadMax!=null?DESIGN.spreadMax:2.6);
  const sep=(DESIGN.iconMinSep!=null?DESIGN.iconMinSep:3.2);
  for(const p of pois){ const s=poiSite(p); if(!s || GIVES_WAY(p,s.o)) continue;
    S.push({k:s.u, x0:s.x, y0:s.y, x:s.x, y:s.y, pinned:!!(s.o.pos||s.o.move)}); }
  for(let it=0; it<24; it++){
    let worst=0;
    for(let i=0;i<S.length;i++) for(let j=i+1;j<S.length;j++){
      const a=S[i], b=S[j];
      let dx=b.x-a.x, dy=b.y-a.y, d=Math.hypot(dx,dy);
      if(d>=sep) continue;
      worst=Math.max(worst, sep-d);
      // A deterministic push direction when two symbols are exactly coincident:
      // derive it from the pair's index, never from a random or hash.
      if(d<1e-6){ const ang=(i*7+j)*0.7853981633974483; dx=Math.cos(ang); dy=Math.sin(ang); d=1; }
      const push=(sep-d)/2*0.6, ux=dx/d, uy=dy/d;
      if(!a.pinned){ a.x-=ux*push; a.y-=uy*push; }
      if(!b.pinned){ b.x+=ux*push; b.y+=uy*push; }
    }
    worst=Math.max(worst, pushOffBoxes(S, obs, POI_HALF+0.2));   // OA-523: the anchor's square and name
    if(worst<0.02) break;
  }
  for(const s of S){                             // never stray far from the truth
    let dx=s.x-s.x0, dy=s.y-s.y0; const d=Math.hypot(dx,dy);
    const c=s.offBox?2*cap:cap; if(d>c){ dx=dx/d*c; dy=dy/d*c; }
    if(dx||dy) poiNudge.set(s.k,[dx,dy]);
  }
}
function reserveIcons(){
  for(const p of pois){ const s=poiSite(p); if(s && !GIVES_WAY(p,s.o)) reserveIcon(s); }
}
function reserveIcon(s){
  const b=[s.x-POI_HALF, s.y-POI_HALF, s.x+POI_HALF, s.y+POI_HALF];
  placed.push(b); iconBoxes.add(b); poiBox.set(s.u, b);
  // v2 also wants every symbol as an ANCHOR, labelled or not: the placer costs a
  // position that sits nearer someone else's symbol than its own, which is what
  // stops a name reading as if it belongs to the thing next door.
  // The anchor id must be the SAME id the label is queued under, or the placer
  // reads a POI's own symbol as a foreign one sitting 0 mm away and charges the
  // full ambiguity penalty to every candidate it has.
  if(LAB){ LAB.block(b, 'icon'); LAB.anchor(s.x, s.y, 'poi:'+s.u); }
}
// OA-522: an opt-in symbol gives way, placed LAST and clear of route ink, badges and all reserved (poi_select.js).
const optInFree=(x,y)=>{ const b=[x-POI_HALF, y-POI_HALF, x+POI_HALF, y+POI_HALF]; return inFrame([x,y]) && !inCore([x,y]) && !overlapsRound(b) && !BADGE_MARKS.some(m=>hit(b,[m.x-m.w, m.y-m.h, m.x+m.w, m.y+m.h])); };
const optInInkFree=(()=>{ let INK=null; return (x,y)=>{ if(!INK){ const pal=new Set(Object.values(C||{}).map(v=>String(v).toLowerCase())); INK=new Labeller({ page:[W,H] }).stampSvg(s, st=>pal.has(st)).ink; } return optInFree(x,y) && !INK.any([x-POI_HALF+0.3, y-POI_HALF+0.3, x+POI_HALF-0.3, y+POI_HALF-0.3]); }; })();   // route ink read once, shared by both looks
/* design.landmarkRule: a mustPlace label (an exit or gap caption, an on-sheet end's name) is solved after the symbols and may print over one
 * (Huntingdon's "to Chatteris", Yeadon's "Guiseley", T5). Under the rule the symbol gives way: none within such a label's reach of its anchor. */
const lmFree=(x,y)=>optInInkFree(x,y) && !(LAB?LAB.items:[]).some(t=>{ if(!t.mustPlace || !t.at) return false;
  const o=t.own||[t.at[0],t.at[1],t.at[0],t.at[1]], w=t.text.length*t.size*0.52+POI_HALF+1, h=t.size+POI_HALF+3;   // beside the badge stack it names
  return x>o[0]-w && x<o[2]+w && y>o[1]-h && y<o[3]+h; });
function placeOptIns(){
  const mine=pois.map(p=>({p,t:poiSite(p)})).filter(e=>e.t && GIVES_WAY(e.p,e.t.o)); if(!mine.length) return;
  const off=placeOptInSymbols(mine, { free:LMR?lmFree:optInInkFree, admit:lmAdmit, ...(LMR?{reach:LM_REACH}:{}), place:(e,at)=>{ optInNudge(poiNudge,e,at); reserveIcon(poiSite(e.p)); if(LMB) LMB.take(e.p, ...XY(e.p.ll)); } });
  for(const e of off){ OPTIN_OFF.add(e.t.u); STRANDED.push(e); }
  if(LMB) for(const e of mine) if(LMB.refused.has(e.p)) OPTIN_OFF.add(e.t.u);   // over the budget: left off, not stranded
}
// OA-559: once every label is queued, a NAMED symbol left off is seated where it unseats no label and its own name seats (poi_select.js). Route ink is allowed unless a map sets design.strandedOnInk:false (Godmanchester Co-op Cambridge Road v1.30 seated two pubs on the X3 ribbon; Beaconsfield's The Chiltern and Ely's The High Flyer are seated on ink on purpose).
const seatStranded=()=>optInNote(seatStrandedSymbols(STRANDED, { free:LMR ? lmFree : DESIGN.strandedOnInk===false ? optInInkFree : optInFree, ctx:{ LAB, labelRequest, poiBox, notToScale:RJ.notToScale, half:POI_HALF },
  admit:lmAdmit, ...(LMR?{reach:LM_REACH}:{}), seat:(e,at)=>{ optInNudge(poiNudge,e,at); OPTIN_OFF.delete(e.t.u); reserveIcon(poiSite(e.p)); poiMark(e.p); if(LMB) LMB.take(e.p, ...XY(e.p.ll)); } }).map(e=>e.p.name||e.p.cat));
/* The `must` tier (poi.tiers — OA-202, and the key OA-066 had been waiting for).
 * Three things follow from a customer saying a place matters, and they are one
 * decision rather than three switches: the name is PRINTED whatever the category
 * — a pharmacy is not in the auto-name set, and a local who says `must` about one
 * means the name — it enters at `priority: 10`, so it is seated before the
 * longest-name-wins heuristic reaches the crowded corners, and it carries
 * `mustPlace`, which relaxes the hard grid rather than dropping the label to keep
 * a symbol pristine.
 *
 * `mustPlace` IS NOT A VETO. The placer can still seat nothing — a candidate box
 * outside the frame is refused whether or not the grid is relaxed — so the report
 * at the foot of this file NAMES any `must` it dropped. A customer's answer that
 * failed in silence is worse than one we never asked for. */
const MUST = new Set();
const POI_DRAWN=new Set();                      // every POI whose symbol poiMark drew (design.keyDrawnOnly)
function poiMark(p){
  const s=poiSite(p); if(!s) return;
  POI_DRAWN.add(p);
  const {k,u,o,x,y}=s;
  out(gk('poi',k,icon(p.cat,x,y,2.1,ICON_INK,ICON_SET)));
  const auto = printsName(p);   // the rule lives in poi_select.js — it had two copies
  const must = p.tier==='must' && !!p.name;
  const showName = o.force===true || must || (auto && o.force!==false);
  if(!showName) return;
  const opt = {id:'poi:'+u, priority:labelPriority(p)};   // a pub's name seats last (poi_select.js)
  if(must){ opt.priority=10; opt.mustPlace=true; MUST.add('poi:'+u); }
  placeLabel(x,y,p.name,2.5,'#222',false,poiLabelOverride(o.label,RJ.notToScale),poiBox.get(u)||null,opt);
}

out(svgOpen(W, H));
out(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);
out(`<clipPath id="map"><rect x="${MX0}" y="${MY0}" width="${MX1-MX0}" height="${MY1-MY0}"/></clipPath>`);

// linear features (river / road / railway / canal) — drawn under the route lines
out(`<g clip-path="url(#map)">`);
for(const f of FEATURES) drawFeature(f);
// ============================================================================
// ROUTE DRAWING — two models.
// internalRoads: context roads -> road skeleton -> road-following route lines
//   (corridor-bundled, tails cut at the frame) -> stop ticks on the lines.
// classic: straight chords between stops (internalBundle fan-out) + ticks.
// ============================================================================
let rseq={};                      // classic model's filtered sequences (old termini block)
let TRIM=null, SKEL=null;         // internalRoads artefacts used later (arrows/badges/labels)
let CORUN=null;                   // MEMR: r -> {segIdx:[routes physically co-running there]}
const TRUNKCFG=TS.trunkConfig(IR&&IR.trunkSegments); let TRUNKS=null;   // OA-549, opt-in: trunk_segments.js says why
const trunkOf=(r,si)=>(TRUNKS&&TRUNKS.hidden[r]&&TRUNKS.hidden[r][si])||null, inTrunk=(r,tr,i)=>trunkOf(r,segIdxOf(tr,i));
const inFrame=p=>p[0]>=MX0&&p[0]<=MX1&&p[1]>=MY0&&p[1]<=MY1;

// ---- the ladder in page space: the coreBox rectangle and the stop-tick set --
// Neither could be computed with the config above: CORE needs the projection,
// and THINKEEP needs the laneKey the config read returned. complexity_ladder.js.
const { CORE, inCore, clipOutCore } = coreBoxGeometry({ CBOX, ANCHOR, atco2ll, XY, refuse });
const THINKEEP = thinKeep({ THIN, order, routes, laneKey, ANCHOR });
const keepStop = a => !THINKEEP || THINKEEP.has(a);
// r -> the endpoints of the runs actually DRAWN, so a terminus badge is never
// planted on a stub that clipOutCore threw away. Null without a coreBox.
const CORERUNS = CORE ? {} : null;
// Map an index in TRIM[r].pts back to the SOURCE polyline segment index, so the
// badge logic can ask CORUN who co-runs at that point. pts = sh.slice(s0,e+1)
// with the frame-cut points spliced on, so the shift is s0 minus the leading cut.
const segIdxOf=(tr,i)=>{ if(!tr||!tr.sh) return i;
  const j=(tr.draw?tr.draw.s0:0) + i - (tr.startCut?1:0);
  return Math.max(0, Math.min(tr.sh.length-2, j)); };
// The internalCorridors members actually co-running with r at that segment, in
// family order. Without the key this is always [r] — one badge, as before.
const famAt=(r,si)=>{ if(!CORR || !CORR.lead[r]) return [r];
  const fam=CORR.fam[CORR.lead[r]] || [r];
  const here=(CORUN && CORUN[r] && CORUN[r][si]) || [r];
  return fam.filter(m=>m===r || here.includes(m)); };
// Which route draws the badge for a bundled group: the first family member
// present. Every other member returns null there and stays silent, so the shared
// line carries ONE stack — but a member alone on a divergent branch is its own
// group leader and still badges its branch.
const badgeGroup=(r,si)=>{ const g=famAt(r,si); return g[0]===r ? g : null; };
if(IR){
  // -- project matched polylines to page space
  const RPP={};                                  // r -> {P:[[x,y]..], E:[token|null]}
  for(const r of order){ const e=RP.routes[r]; if(!e||!e.pts||e.pts.length<2)continue;
    RPP[r]={ P:e.pts.map(ll=>XY(ll)), E:e.edges||[] }; }
  const canonOf=t=>{ const i=t.indexOf('>'); const a=t.slice(0,i), b=t.slice(i+1); return (+a<+b)?(a+'|'+b):(b+'|'+a); };
  const dirOf=t=>{ const i=t.indexOf('>'); return (+t.slice(0,i) < +t.slice(i+1)) ? 1 : -1; };
  // -- corridor membership: which routes use each (canonical) road edge
  const eRoutes={};
  for(const r of order){ const o=RPP[r]; if(!o)continue;
    for(const t of o.E){ if(!t)continue; const c=canonOf(t);
      if(!(eRoutes[c]=eRoutes[c]||[]).includes(r)) eRoutes[c].push(r); } }
  // -- geometric corridor membership (page-space), independent of OSM edge id.
  //    The map-matcher sometimes puts routes that share ONE physical road onto
  //    DIFFERENT canonical edge ids (parallel ways, a split node, the stop
  //    vertex). Grouping lanes by edge id (eRoutes) then misses them, so they
  //    draw on the same centreline and the last colour hides the rest (and they
  //    re-converge at every such boundary). Regroup by geometry instead: two
  //    projected segments belong to the same lane-bundle if they are near-
  //    coincident (close midpoints + near-parallel), regardless of edge id.
  //    MEM[r][i] = routes sharing route r's segment i (incl. r), sorted by draw
  //    order -> a stable lane index. Used for BOTH the casing width and the
  //    per-route lane offset below. Tunable via internalRoads.corridor{dist,angle}.
  const COR = IR.corridor||{};
  const CD = COR.dist!=null?COR.dist:2.4;                     // max lateral mm to co-bundle
  const CA = Math.cos((COR.angle!=null?COR.angle:22)*Math.PI/180); // max bearing deviation
  const orderIdx={}; order.forEach((r,k)=>{orderIdx[r]=k;});
  // design.laneRibbon — the ribbon-cable lane order (OA-176 4.21, 2026-09-04):
  // smoothed headings, short-beside-long pairing, 'continue' chain edges, an
  // alongside reference and mitred vertices, all in lane_normals.js and each
  // documented there. OPT-IN, absent ⇒ byte-identical, inert without the field.
  const RIBBON = DESIGN.laneRibbon===true && DESIGN.laneOrientation!==false;
  const RIBBON_W = 1.0;                                        // mm either side of a segment's midpoint
  // ...and its second half (4.24, 2026-09-05): a route's own return leg is folded
  // onto its out leg BEFORE anything reads the polyline, so a retrace is one line
  // and has no second line to be a corridor neighbour of. lane_normals.js says why.
  let FOLDED=0;
  if(RIBBON) for(const r of order){ const o=RPP[r]; if(!o)continue;
    const f=LN.foldRetrace(o.P,{dist:CD,cosAngle:CA,w:RIBBON_W}); o.P=f.points; FOLDED+=f.moved.length;
    if(process.env.DBG_LANES) for(const m of f.moved) console.error(`FOLD ${r}	k=${m.k}	onto=${m.i}	d=${m.d.toFixed(2)}	from=${m.from[0].toFixed(2)},${m.from[1].toFixed(2)}	to=${m.to[0].toFixed(2)},${m.to[1].toFixed(2)}	fr=${inFrame(m.from)?1:0}`); }
  const SEG=[];
  for(const r of order){ const o=RPP[r]; if(!o)continue; const Pp=o.P;
    const H=RIBBON?LN.smoothHeadings(Pp,RIBBON_W):null;
    for(let i=0;i<Pp.length-1;i++){ const a=Pp[i],b=Pp[i+1];
      const dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy); if(L<1e-6)continue;
      const [ux,uy]=H?H[i]:[dx/L,dy/L];
      SEG.push({r,i,ax:a[0],ay:a[1],ux,uy,L,mx:(a[0]+b[0])/2,my:(a[1]+b[1])/2}); } }
  const pSeg=(px,py,s)=>{ let t=(px-s.ax)*s.ux+(py-s.ay)*s.uy; if(t<0)t=0; else if(t>s.L)t=s.L;
    const cx=s.ax+s.ux*t, cy=s.ay+s.uy*t; return Math.hypot(px-cx,py-cy); };
  // MEMR = ROUTE-level membership (who physically co-runs here).
  // MEM  = LANE-level membership (MEMR with each internalCorridors family
  //        collapsed to its lead) — this is what sizes the casing and picks the
  //        lane offsets, so a bundled family occupies ONE lane. Without
  //        internalCorridors laneList() is the identity and MEM === MEMR.
  const laneList = CORR
    ? (a=>[...new Set(a.map(laneKey))].sort((x,y)=>orderIdx[x]-orderIdx[y]))
    : (a=>a);
  const MEM={}, MEMR={};
  // CORPAIRS: the same near-parallel-and-overlapping pairs, kept as indices for
  // lane_normals.js's orientation field. Collected HERE because this loop
  // already runs the comparison over every pair of segments on the sheet, and
  // running it a second time in the module would double the most expensive pass
  // in the generator.
  //
  // The same-route skip moved from the top of the loop to just before set.add:
  // membership must still ignore a route co-running with itself, but ORIENTATION
  // must not — a reference route doubling back on itself is 104 of the 233
  // measured lane flips. Adding s.r to a set that already contains it is a
  // no-op, so MEM and MEMR are unchanged by the move.
  const CORPAIRS=[];
  for(let si=0;si<SEG.length;si++){ const s=SEG[si]; const set=new Set([s.r]);
    for(let ui=0;ui<SEG.length;ui++){ if(ui===si)continue; const u=SEG[ui];
      if(Math.abs(s.ux*u.ux+s.uy*u.uy)<CA)continue;             // not near-parallel
      if(pSeg(s.mx,s.my,u)>CD || pSeg(u.mx,u.my,s)>CD){         // a mid far from the other
        // the reciprocal midpoint test cannot pair a short segment with a long
        // one (lane_normals.js, liesAlongside); under the ribbon key a segment
        // lying wholly beside the other still pairs
        if(!RIBBON || !(LN.liesAlongside(s,u,CD)||LN.liesAlongside(u,s,CD))) continue; }
      if(ui>si) CORPAIRS.push([si,ui]);                         // each pair once
      if(u.r===s.r)continue;
      set.add(u.r); }
    const here=[...set].sort((x,y)=>orderIdx[x]-orderIdx[y]);
    (MEMR[s.r]=MEMR[s.r]||{})[s.i]=here;
    (MEM[s.r]=MEM[s.r]||{})[s.i]=laneList(here); }
  CORUN=MEMR;                    // published for the badge logic further below
  if(TRUNKCFG) TRUNKS=TS.findTrunks({order,RPP,MEM,MEMR,cfg:TRUNKCFG,CD,gap:IR.gap});
  const segIdxByRoute={};                          // r -> its own SEG indices
  for(let si=0;si<SEG.length;si++){ (segIdxByRoute[SEG[si].r]=segIdxByRoute[SEG[si].r]||[]).push(si); }
  // design.laneOrientation — opt in to the corridor orientation field.
  //
  // OFF (absent, the default) is exactly the behaviour that shipped before
  // 2026-08-26: refDir returns its nearest segment's raw heading, sign and all.
  // Byte-identical, per invariant 2, and every built map stays on it.
  //
  // ON gives the corridor one agreed direction, which is what stops a lane
  // bundle mirroring around its centreline where the reference route doubles
  // back or the bundle's reference changes identity. It is opt-in rather than
  // unconditional for an honest reason: it demonstrably repairs the site a
  // reader reported on St Neots Town Centre, and across the other 110 measured
  // sites nothing here can yet say whether the redrawn sheet is better or
  // worse. quality_metrics.js cannot see a lane mirror at all, so there is no
  // instrument to settle it with. Until there is, the key is adopted one map at
  // a time on the evidence of a rendered crop.
  // The two edge kinds go in SEPARATE arguments, and that is not cosmetic.
  // orientSegments counts a conflict only over `lateral`; a chain edge is a
  // BRIDGE, applied when it joins two components nothing else connects and
  // dropped when both ends already share one. Until 2026-08-27 this call
  // concatenated the chain pairs INTO the lateral argument and passed [] as the
  // chain, so every cycle-closing chain edge was counted as a conflict on its
  // way past. The drawn artwork was never affected -- union() returns without
  // merging when the roots already match, so the edge was skipped either way,
  // and all 17 maps with an internal sheet render byte-identically under both
  // forms -- but the NUMBER was a mixture of two populations and no gate could
  // be built on it. As reported: 160 on High Wycombe, 85 on St Ives, non-zero
  // on 14 of 17 maps. Lateral only: 50 on St Ives, ZERO on the other sixteen.
  // That second number is the one that means "this corridor has no consistent
  // orientation to find", and it is what the S4 warning below reads.
  const ORIENT=DESIGN.laneOrientation!==false
    ? LN.orientSegments(SEG,CORPAIRS,LN.chainPairs(SEG,{cosAngle:-1}),{chainRel:RIBBON?'continue':'heading'})
    : {sign:null,components:0,conflicts:0,bridges:0};
  // UNCONDITIONAL since 2026-08-30 (OA-118), and re-worded from `LANEFIELD …` to
  // the `measure: ` prefix build_log.js now classifies as MEASURED. Three things
  // about this one line are the whole of that row's answer.
  //
  // It goes to a stream something READS. It was behind DBG_LANES, which means the
  // number existed on every build and was recorded on none — and two separate
  // attempts were then made to infer the same quantity from the drawn page, both
  // disproved on rendered crops. `conflicts === 0` says the corridor has a
  // consistent orientation and therefore no lane mirrors, by construction.
  //
  // `on=` is the half that makes the zero mean anything. With laneOrientation off,
  // ORIENT is a stub of zeroes, so `conflicts=0` alone cannot tell "computed and
  // clean" from "never computed" — a false zero of exactly the shape OA-126 names.
  //
  // The old wording had NO COLON, so it was not a message head: had it ever
  // reached the log, build_log.js's parse() would have glued it onto the end of
  // whatever message came before it.
  console.error(`measure: lanes on=${DESIGN.laneOrientation!==false} segs=${SEG.length} lateral=${CORPAIRS.length} components=${ORIENT.components} bridges=${ORIENT.bridges} conflicts=${ORIENT.conflicts} flipped=${ORIENT.sign?ORIENT.sign.reduce((a,b)=>a+(b<0?1:0),0):0} ribbon=${RIBBON} folded=${FOLDED}`);
  // A LATERAL conflict means two segments running alongside each other were
  // given contradictory directions and the corridor has no consistent
  // orientation to find -- so some lane bundles here keep the old mirrored
  // behaviour whatever the key says. It cannot be resolved, only reported.
  //
  // WARN, not BLOCKING: the sheet is not wrong, it is a sheet the automatic
  // repair cannot fully reach. St Ives is the only built map that reports any
  // -- 50 of them -- and it declines the key for exactly this reason. The
  // other sixteen report zero, which is what lets this start green instead of
  // arriving red and being muted. Chain edges are NOT counted; see the note
  // on the orientSegments call above for why that distinction is the whole
  // reason this warning can exist at all.
  if(ORIENT.conflicts>0) console.error('lanes: '+ORIENT.conflicts+' corridor adjacencies on this sheet '
    +'disagree about which way their street runs, so design.laneOrientation cannot straighten every lane '
    +'bundle here. Every other built map reports zero. Look at the lanes where two streets meet at both '
    +'ends before shipping; set design.laneOrientation:false to keep the pre-2026-08-26 behaviour instead.');
  // reference direction for a lane-bundle at a point: the local heading of the
  // bundle's lowest-order route (r0), ORIENTED TO ITS CORRIDOR by
  // lane_normals.js. Using ONE shared reference per location (not each route's
  // own per-segment heading) is what stops two routes digitised in opposite
  // directions along one street taking opposite normals and swapping sides.
  //
  // Picking r0's nearest segment is not on its own enough, and until 2026-08-26
  // that was all this did. Nearest-by-midpoint says nothing about DIRECTION, so
  // the reference heading reversed wherever r0 doubled back on itself, or
  // wherever a change of bundle membership made some other route the reference
  // -- 111 in-frame sites across the eighteen built maps, each one mirroring a
  // whole bundle around its centreline so its lanes crossed for no visible
  // reason. The sign now comes from the corridor's own orientation field, which
  // no polyline's digitisation direction can move. See lane_normals.js.
  const refDir=LN.makeRefDir(SEG,segIdxByRoute,ORIENT.sign,RIBBON?{cosAngle:CA}:{});
  // (r, polyline index) -> SEG index, for the ribbon key's fallback: when r0 has
  // no segment alongside, the route's OWN oriented heading is the normal's axis.
  const segAt={}; for(let si=0;si<SEG.length;si++){ (segAt[SEG[si].r]=segAt[SEG[si].r]||{})[SEG[si].i]=si; }
  // -- context roads (named side streets, very light) under everything
  if(IR.contextRoads){
    for(const w of RG.ways){ if(!w.tags.name)continue;
      const pp=w.geometry.map(ll=>XY(ll));
      out(`<path d="${pp.map((p,i)=>(i?'L':'M')+p[0].toFixed(2)+' '+p[1].toFixed(2)).join(' ')}" fill="none" stroke="${IR.contextColor}" stroke-width="${IR.contextWidth}"/>`);
    }
  }
  // -- road skeleton (grey casing) + keyRoads are drawn LOWER DOWN, after the
  //    TRIM pass computes each route's drawn/in-frame index range: the casing
  //    width is sized to the routes whose *trimmed* line actually spans a
  //    segment, not the raw geometric bundle (item 4c, 2026-07-04) -- so a
  //    shared corridor slims where fewer colours are in view. SKEL is populated
  //    there and consumed by the road-label block further below.
  // -- per-route offset polylines (parallel lanes within each corridor)
  const SH={};
  for(const r of order){ const o=RPP[r]; if(!o)continue; const Pp=o.P,E=o.E;
    const ro=(OV.routeOffsets||{})[r]||{dx:0,dy:0};
    const v=[];
    for(let i=0;i<Pp.length-1;i++){ let sx=0,sy=0;
      const arr=(MEM[r]&&MEM[r][i])||null;                      // geometric lane-bundle here
      // laneKey(r), not r: a bundled family shares ONE lane, so its members all
      // take the same offset and overdraw into a single visible line here. Where
      // they diverge this segment simply has no sibling and they separate again.
      if(arr && arr.length>1){ const so=(arr.indexOf(laneKey(r))-(arr.length-1)/2)*IR.gap;
        let ox=Pp[i+1][0]-Pp[i][0], oy=Pp[i+1][1]-Pp[i][1];    // own heading (fallback)
        // ribbon key: the SMOOTHED own heading, so the axis the parallel filter
        // and the fallback use is the street's and not a junction node's jitter
        if(RIBBON && segAt[r] && segAt[r][i]!=null){ ox=SEG[segAt[r][i]].ux; oy=SEG[segAt[r][i]].uy; }
        // normal from the bundle's reference route (arr[0]) local heading, so ALL
        // lanes share one smoothly-varying normal here -> no side-swaps on curves,
        // no pinch at stops. r0's heading is continuous along its own polyline, so
        // NO hemisphere flip is needed (a flip would reverse lane order mid-curve,
        // i.e. make co-running lines cross over) -- use the raw perpendicular.
        let [dx0,dy0]=refDir(arr[0],(Pp[i][0]+Pp[i+1][0])/2,(Pp[i][1]+Pp[i+1][1])/2,ox,oy);
        // ribbon key: r0 had no segment alongside this one (its lead is a family
        // member's, or it turned off) — take the route's own heading, oriented
        // by its own sign, which is on-axis and corridor-consistent by construction
        if(RIBBON && !refDir.last.parallel && ORIENT.sign){ const si=segAt[r]&&segAt[r][i];
          const sg=(si!=null?ORIENT.sign[si]:1)||1; dx0=ox*sg; dy0=oy*sg; }
        const L=Math.hypot(dx0,dy0)||1; const nx=-dy0/L, ny=dx0/L;
        sx=nx*so; sy=ny*so;
        // DBG_LANES=1: one line per bundled segment -- the lane offset actually
        // applied, the bundle it came from, and WHICH segment of the reference
        // route supplied the normal. A lane order that mirrors between two
        // neighbouring segments is a sign flip in that one vector, and this is
        // the only place it can be seen; the drawn SVG shows the consequence.
        if(process.env.DBG_LANES){ const rl=refDir.last||{};
          console.error(`LANE ${r}	seg=${i}	mid=${((Pp[i][0]+Pp[i+1][0])/2).toFixed(2)},${((Pp[i][1]+Pp[i+1][1])/2).toFixed(2)}`
            +`	bundle=[${arr.join(',')}]	k=${arr.indexOf(laneKey(r))}	so=${so.toFixed(2)}`
            +`	r0=${arr[0]}	r0seg=${rl.at}	r0dir=${(rl.ux||0).toFixed(3)},${(rl.uy||0).toFixed(3)}`
            +`	r0sign=${rl.sign}	r0dist=${(rl.dist||0).toFixed(2)}	n=${nx.toFixed(3)},${ny.toFixed(3)}`
            +`	own=${(ox/(Math.hypot(ox,oy)||1)).toFixed(3)},${(oy/(Math.hypot(ox,oy)||1)).toFixed(3)}`
            +`	fr=${inFrame([(Pp[i][0]+Pp[i+1][0])/2,(Pp[i][1]+Pp[i+1][1])/2])?1:0}`); }
        }
      // ribbon key: a segment folded to a point (the tip of a retrace) has no
      // bundle and would offset 0, notching the lane at the tip; it carries its
      // predecessor's offset so the two legs meet where they were drawn
      else if(RIBBON && !arr && i>0){ [sx,sy]=v[i-1]; }
      v.push([sx,sy]); }
    SH[r]=Pp.map((p,i)=>{ let sx,sy;
      if(i===0){[sx,sy]=v[0];} else if(i===Pp.length-1){[sx,sy]=v[v.length-1];}
      else if(RIBBON){ [sx,sy]=LN.laneVertex(v[i-1],v[i],{                 // mitre: lanes keep their gap round a corner,
        la:Math.hypot(Pp[i][0]-Pp[i-1][0],Pp[i][1]-Pp[i-1][1]),            // held to the segments it sits between
        lb:Math.hypot(Pp[i+1][0]-Pp[i][0],Pp[i+1][1]-Pp[i][1]) }); }
      else { sx=(v[i-1][0]+v[i][0])/2; sy=(v[i-1][1]+v[i][1])/2; }
      return [p[0]+sx+ro.dx, p[1]+sy+ro.dy]; });
    if(DESIGN.laneTrim===true) SH[r]=LN.trimSwallowtails(SH[r],Pp.map(p=>[p[0]+ro.dx,p[1]+ro.dy]),{trace:process.env.DBG_LANES&&(c=>console.error(`TRIM ${r}	seg=${c.i}..${c.j}	at=${c.at[0].toFixed(2)},${c.at[1].toFixed(2)}	fr=${inFrame(c.at)?1:0}`))}).points; // OA-176 4.14, opt-in: lane_normals.js says why
  }
  // -- cut each route at the frame: keep from the last entry before its first
  //    in-frame stop to the first exit after its last in-frame stop; remember
  //    the cut points + outward directions for the terminus arrows.
  const frameCut=(p,q)=>{ let t=1;
    if(q[0]<MX0&&q[0]!==p[0]) t=Math.min(t,(MX0-p[0])/(q[0]-p[0]));
    if(q[0]>MX1&&q[0]!==p[0]) t=Math.min(t,(MX1-p[0])/(q[0]-p[0]));
    if(q[1]<MY0&&q[1]!==p[1]) t=Math.min(t,(MY0-p[1])/(q[1]-p[1]));
    if(q[1]>MY1&&q[1]!==p[1]) t=Math.min(t,(MY1-p[1])/(q[1]-p[1]));
    return [p[0]+(q[0]-p[0])*t, p[1]+(q[1]-p[1])*t]; };
  const unit=(a,b)=>{ const L=Math.hypot(b[0]-a[0],b[1]-a[1])||1; return [(b[0]-a[0])/L,(b[1]-a[1])/L]; };
  TRIM={};
  for(const r of order){ const sh=SH[r]; if(!sh)continue; const st=(RP.routes[r]||{}).stopT||{};
    const params=[];
    for(const a in st){ const o=st[a]; if(o.i>=sh.length-1)continue;
      const p=[sh[o.i][0]+(sh[o.i+1][0]-sh[o.i][0])*o.t, sh[o.i][1]+(sh[o.i+1][1]-sh[o.i][1])*o.t];
      if(inFrame(p)) params.push(o.i+o.t); }
    if(!params.length){ TRIM[r]={pts:sh, draw:{s0:0,e:sh.length-1}}; continue; }
    const lo=Math.min(...params), hi=Math.max(...params);
    let s0=0, e=sh.length-1, startCut=null, endCut=null;
    for(let kk=Math.max(0,Math.floor(hi)); kk<sh.length-1; kk++){
      if(inFrame(sh[kk]) && !inFrame(sh[kk+1])){ endCut={p:frameCut(sh[kk],sh[kk+1]), d:unit(sh[kk],sh[kk+1])}; e=kk; break; } }
    for(let kk=Math.min(sh.length-1,Math.ceil(lo)); kk>0; kk--){
      if(inFrame(sh[kk]) && !inFrame(sh[kk-1])){ startCut={p:frameCut(sh[kk],sh[kk-1]), d:unit(sh[kk],sh[kk-1])}; s0=kk; break; } }
    const pts=sh.slice(s0,e+1);
    if(startCut) pts.unshift(startCut.p);
    if(endCut) pts.push(endCut.p);
    // off-map continuation arrows for routes whose matched path ENDS inside the
    // frame but whose full chain carries on (e.g. a village just over the river)
    const cont=RP.routes[r]||{};
    if(!endCut && cont.contEnd && pts.length>=2 && inFrame(pts[pts.length-1]))
      endCut={p:pts[pts.length-1], d:unit(pts[pts.length-2],pts[pts.length-1])};
    if(!startCut && cont.contStart && pts.length>=2 && inFrame(pts[0]))
      startCut={p:pts[0], d:unit(pts[1],pts[0])};
    const gapCuts=DESIGN.gapExits===true ? findGapCuts(sh,s0,e,inFrame,frameCut,unit) : [];   // OA-515, opt-in: frame_gaps.js says why
    TRIM[r]={pts, startCut, endCut, gapCuts, stopParams:params, sh, st, draw:{s0,e}};
    if(process.env.DBG_TRIM) console.error('TRIM '+r+': vtx '+sh.length+' lo '+lo.toFixed(1)+' hi '+hi.toFixed(1)
      +' s0 '+s0+' e '+e+' startCut '+(startCut?startCut.p.map(v=>v.toFixed(1)):'-')
      +' endCut '+(endCut?endCut.p.map(v=>v.toFixed(1)):'-')
      +' last '+sh[sh.length-1].map(v=>v.toFixed(1))+' lastIn '+inFrame(sh[sh.length-1]));
  }
  // -- road skeleton (grey casing): every edge a bus uses. Casing width is sized
  //    to the routes whose *trimmed* in-frame line actually spans each segment,
  //    not the raw geometric bundle -- so a shared corridor slims back down where
  //    fewer colours are in view (item 4c, 2026-07-04). Reuses MEM (lane bundle)
  //    + TRIM.draw (each route's drawn index range). Drawn here (post-TRIM) so
  //    TRIM exists; nothing is emitted between the pre-TRIM code and here, so an
  //    all-drawn corridor renders byte-identically to the old always-full formula.
  const segDist=(M,a,b)=>{ const dx=b[0]-a[0],dy=b[1]-a[1],L2=dx*dx+dy*dy;
    let tt=L2?((M[0]-a[0])*dx+(M[1]-a[1])*dy)/L2:0; tt=tt<0?0:tt>1?1:tt;
    const cx=a[0]+dx*tt, cy=a[1]+dy*tt; return Math.hypot(M[0]-cx,M[1]-cy); };
  // does route s's DRAWN (trimmed, in-frame) centreline pass within CD of M?
  const drawnCovers1=(s,M)=>{ const o2=RPP[s], tr=TRIM[s]; if(!o2||!tr||!tr.draw)return false;
    const P=o2.P, dr=tr.draw; for(let j=dr.s0;j<dr.e && j<P.length-1;j++){ if(segDist(M,P[j],P[j+1])<=CD)return true; } return false; };
  // MEM now holds LANE keys, so ask "is ANY member of this lane drawn here?" —
  // a family whose lead has been trimmed away but whose sibling still runs must
  // keep its casing. Identity when internalCorridors is absent.
  const drawnCovers = CORR
    ? ((s,M)=>((CORR.fam[s]||[s]).some(m=>drawnCovers1(m,M))))
    : drawnCovers1;
  SKEL=[];                                       // [{c,p,q,name}] for road labels
  const eSeen=new Set();
  let _wmax=0, _capped=0; const CAS=[];
  for(const r of order){ const o=RPP[r]; if(!o)continue; const Pp=o.P,E=o.E;
    for(let i=0;i<E.length;i++){ const t=E[i]; if(!t)continue; const c=canonOf(t);
      if(eSeen.has(c))continue; eSeen.add(c);
      // Of the geometric bundle MEM[r][i] (edge-id bundle as fallback), keep only
      // the routes whose TRIMMED line actually spans this segment; the casing must
      // cover exactly those drawn lanes. Each bundle member occupies lane offset
      // (k-(nb-1)/2)*gap along the SAME normal the lanes use (refDir of bundle[0]),
      // so: width = drawn span + stroke + pad, and the casing is CENTRED on the
      // drawn lanes' midpoint (offset perpendicular by mid) -- otherwise a corridor
      // showing only its outer lane would either overrun a centreline-anchored
      // casing or leave bare grey on the empty side. When every bundle route is
      // drawn, mid=0 and span=(nb-1)*gap, i.e. the old always-full casing exactly.
      const bundle=(MEM[r]&&MEM[r][i])?MEM[r][i]:laneList(eRoutes[c]), nb=bundle.length;
      const M=[(Pp[i][0]+Pp[i+1][0])/2,(Pp[i][1]+Pp[i+1][1])/2];
      let loO=Infinity,hiO=-Infinity;
      for(let k2=0;k2<nb;k2++){ if(!drawnCovers(bundle[k2],M))continue;
        const off=(k2-(nb-1)/2)*IR.gap; if(off<loO)loO=off; if(off>hiO)hiO=off; }
      const drawn=hiO>=loO, mid=drawn?(loO+hiO)/2:0, span=drawn?(hiO-loO):0;
      // skeletonMaxW -- a ceiling on the casing, in mm. Absent => no ceiling, which
      // is every map built before 2026-08-23, byte for byte.
      //
      // WHY A CEILING IS NOT A FUDGE. The casing is sized by the drawn lanes, and a
      // lane is a DRAWING artefact: nine services on one corridor stack to
      // 8*gap + stroke + pad = 23.7 mm whatever the road is like underneath. On the
      // St Ives Bus Station place map that is 62 metres of ground -- six lanes of
      // motorway -- for a market-town street about ten metres wide. So past a point
      // the casing stops describing a road and starts describing the stack.
      //
      // AND IT IS WORSE AT A JUNCTION, which is what gets reported. A segment is
      // credited with every bundle member whose line passes within corridor.dist of
      // its MIDPOINT, so where eight routes converge on an interchange all eight
      // count -- but they are converging, not running parallel, so the ink does not
      // fill the width they are credited with. Each such segment is only a
      // millimetre or two long and carries a ROUND cap, so a 23.7 mm stroke paints a
      // 23.7 mm disc; a cluster of them fuses into one lobe. Rendered on its own the
      // St Ives knot was a single grey amoeba with clear white inside it. Reported
      // as "a lot of curved grey road casing around the central knot" (Peter,
      // 2026-08-23) -- and "curved" is the diagnosis: those are cap arcs.
      //
      // Clamping the WIDTH clamps the cap radius with it, which is what removes the
      // lobe. Set it to about what the widest real road in the frame measures on the
      // page; below the ceiling nothing changes at all.
      const wRaw=span + IR.stroke + IR.skeletonPad;
      let w=wRaw; if(trunkOf(r,i)) w=Math.min(w,TRUNKCFG.width+IR.skeletonPad);   // OA-549: the casing under a trunk is the ribbon's
      if(IR.skeletonMaxW!=null && w>IR.skeletonMaxW){ w=+IR.skeletonMaxW; _capped++; }
      const [rdx,rdy]=refDir(bundle[0],M[0],M[1],Pp[i+1][0]-Pp[i][0],Pp[i+1][1]-Pp[i][1]);
      const Ln=Math.hypot(rdx,rdy)||1, nX=-rdy/Ln*mid, nY=rdx/Ln*mid;
      const p0x=Pp[i][0]+nX, p0y=Pp[i][1]+nY, p1x=Pp[i+1][0]+nX, p1y=Pp[i+1][1]+nY;
      if(wRaw>_wmax)_wmax=wRaw;      // the UNCAPPED maximum, so DBG_CASE can size the cap
      // DBG_CASE=2: per-segment casing report (road name, geometric bundle size,
      // drawn lanes, final width, centre offset) -- companion to DBG_TRIM/DBG_LABELS.
      if(process.env.DBG_CASE==='2' && inFrame(M)){ const nm=(RP.edgeWay[c]&&RP.edgeWay[c].name)||'?';
        const dn=bundle.filter(s=>drawnCovers(s,M)).length;
        console.error('CASE '+nm+' bundle='+nb+' drawn='+dn+' w='+w.toFixed(2)+' mid='+mid.toFixed(2)); }
      SKEL.push({c, p:Pp[i], q:Pp[i+1], name:(RP.edgeWay[c]&&RP.edgeWay[c].name)||null});
      CAS.push({x0:p0x, y0:p0y, x1:p1x, y1:p1y, w});
    } }
  // internalRoads.casingSmooth (OA-064): narrow a segment to the length-weighted median
  // width of the casing within k x its own width, so a junction's discs stop fusing
  // into a lobe; casing_width.js has the measurement. Default 1 since 2026-09-28; 0 opts out.
  const _ks = IR.casingSmooth===true ? 1 : +IR.casingSmooth;
  const casW = _ks>0 ? smoothCasingWidths(CAS, _ks) : CAS.map(g=>g.w);
  // internalRoads.caseDrawnLanes (OA-518, opt-in): casing_width.js says why; SKEL above is unchanged
  if(IR.caseDrawnLanes===true) drawnLaneCasings(TRIM, order, IR, clipOutCore).forEach(p=>out(p)); else
  CAS.forEach((g,j)=>out(`<path d="M${g.x0.toFixed(2)} ${g.y0.toFixed(2)}L${g.x1.toFixed(2)} ${g.y1.toFixed(2)}" fill="none" stroke="${IR.skeleton}" stroke-width="${casW[j].toFixed(2)}" stroke-linecap="round"/>`));
  if(process.env.DBG_CASE) console.error('CASE max casing width '+_wmax.toFixed(2)+' mm (uncapped)'
    + (IR.skeletonMaxW!=null ? '; skeletonMaxW '+IR.skeletonMaxW+' mm clamped '+_capped+' segment(s)' : ''));
  // -- keyRoads: named roads drawn at skeleton weight regardless of bus usage
  //    today (e.g. a real-world corridor continuation whose stretch nearest a
  //    junction happens to be unused). Same RG.ways name-lookup technique the
  //    road-label block below uses for roadLabelInclude, but emitting a SKEL
  //    casing (drawn), not just a label-position entry. Safe to overlap an
  //    already-used stretch of the same road: same opaque skeleton colour, so
  //    a duplicate draw is visually a no-op.
  for(const n of (IR.keyRoads||[])){
    const kw=IR.stroke+IR.skeletonPad;
    for(const way of RG.ways){ if(way.tags.name!==n)continue;
      for(let i=0;i<way.geometry.length-1;i++){ const p=XY(way.geometry[i]), q=XY(way.geometry[i+1]);
        if(p[0]===q[0]&&p[1]===q[1])continue;
        // keep only the frame-relevant stretch: an OSM way often runs far out
        // into the countryside beyond the map frame, and including that whole
        // length would swamp the (length-weighted) road-label centroid below.
        if(!inFrame(p)&&!inFrame(q))continue;
        SKEL.push({c:'key:'+n+':'+way.geometry[i].join(',')+'>'+way.geometry[i+1].join(','), p, q, name:n});
        out(`<path d="M${p[0].toFixed(2)} ${p[1].toFixed(2)}L${q[0].toFixed(2)} ${q[1].toFixed(2)}" fill="none" stroke="${IR.skeleton}" stroke-width="${kw.toFixed(2)}" stroke-linecap="round"/>`);
      } }
  }
  /* design.cornerRadius (plan §3.2) — one corner radius on the route lines.
   *
   * §3.2 said "the internal-diagram engine mixes sharp and rounded corners on the
   * same sheet". Measured, that is not what happens: EVERY route path in every
   * model is drawn with stroke-linejoin="round", so every corner is rounded — but
   * only by the stroke's own half-width, 0.85 mm on a 1.7 mm line. At a 60-90°
   * turn that reads as a mitre, not as a drawn curve, which is what a tube map
   * uses. So the item is real and the diagnosis of it was not.
   *
   * It is aimed at the diagram and the schematic, where the turn profile says
   * corners are EVENTS: 76-78% of vertices turn less than 2° and 6-9% turn more
   * than 45°. On a geographic sheet turning is continuous instead (the buckets
   * are flat, ~20% each) because the line is following a real road, and there is
   * no corner to round — which is why the fillet is clamped to half of each
   * adjacent segment. On 1.2 mm road segments that clamp reduces it to almost
   * nothing on its own, so the same key is safe on every model.
   */
  const CORNER = CORNER_RADIUS;
  const CORNER_MIN_TURN = DESIGN.cornerMinTurn!=null ? DESIGN.cornerMinTurn : 30;
  function pathD(pts){
    if(!(CORNER>0) || pts.length<3)
      return pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(2)+' '+p[1].toFixed(2)).join(' ');
    let d='M'+pts[0][0].toFixed(2)+' '+pts[0][1].toFixed(2);
    for(let i=1;i<pts.length-1;i++){
      const A=pts[i-1], B=pts[i], C=pts[i+1];
      const ax=A[0]-B[0], ay=A[1]-B[1], cx=C[0]-B[0], cy=C[1]-B[1];
      const la=Math.hypot(ax,ay), lc=Math.hypot(cx,cy);
      if(!la||!lc){ d+='L'+B[0].toFixed(2)+' '+B[1].toFixed(2); continue; }
      // turn = how far the direction changes AT B (0 = straight on)
      const turn=Math.abs(((Math.atan2(cy,cx)-Math.atan2(-ay,-ax)+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI)*180/Math.PI;
      if(turn<CORNER_MIN_TURN){ d+='L'+B[0].toFixed(2)+' '+B[1].toFixed(2); continue; }
      const t=Math.min(CORNER, la/2, lc/2);
      const p1=[B[0]+ax/la*t, B[1]+ay/la*t], p2=[B[0]+cx/lc*t, B[1]+cy/lc*t];
      d+='L'+p1[0].toFixed(2)+' '+p1[1].toFixed(2)
        +'Q'+B[0].toFixed(2)+' '+B[1].toFixed(2)+' '+p2[0].toFixed(2)+' '+p2[1].toFixed(2);
    }
    const L=pts[pts.length-1];
    return d+'L'+L[0].toFixed(2)+' '+L[1].toFixed(2);
  }
  // -- route lines
  const RLINES=[];
  for(const r of order){ const tr=TRIM[r]; if(!tr||tr.pts.length<2)continue;
    // coreBox: draw the runs OUTSIDE the box as subpaths of one path element, so
    // each end stops flush on the boundary. No box => one run, byte-identical.
    const runs=TRUNKS ? [].concat(...TS.laneRuns(tr.pts,i=>inTrunk(r,tr,i),TRUNKCFG,fw(r)).map(clipOutCore)) : clipOutCore(tr.pts); if(!runs.length)continue;
    if(TRUNKS) TS.markExits(TRUNKS.trunks,r,runs,TRUNKCFG);   // a route seen leaving a trunk in its colour needs no stack there
    if(CORERUNS) CORERUNS[r]=[].concat(...runs.map(rn=>[rn[0],rn[rn.length-1]]));
    const d=runs.map(rn=>pathD(rn)).join(' ');
    RLINES.push({r,d}); }
  /* design.routeCasing (plan §3.1) — a white casing under every route line.
   *
   * It has to be its own PASS over the whole set, not a casing drawn with each
   * route: per-route, the next route's casing erases the previous route's colour
   * wherever they run close, which is most of a bundle. All the casings, then all
   * the colours.
   *
   * What it does and does not fix, measured before building it: on a GEOGRAPHIC
   * sheet the grey road skeleton (#e4e4e4) already separates a route from the
   * white page, so the casing's job there is at crossings and against the icons
   * and interchange bars drawn over the lines. On the DIAGRAM and SCHEMATIC the
   * skeleton is deliberately near-white (the hand-made leaflet draws colours
   * straight onto white), and the 2.4 mm lane pitch already leaves 0.7 mm of
   * white between parallel lanes — so there the casing buys nothing BETWEEN
   * lanes and everything where two routes cross.
   */
  const CASE = ROUTE_CASING_ON ? ((DESIGN.routeCasing&&DESIGN.routeCasing.mm!=null)?DESIGN.routeCasing.mm:0.35) : 0;
  if(CASE>0) for(const L of RLINES)
    out(`<path d="${L.d}" fill="none" stroke="${(DESIGN.routeCasing&&DESIGN.routeCasing.color)||'#ffffff'}" stroke-width="${(fw(L.r)+CASE*2).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  for(const L of RLINES)
    out(gk('route',L.r,`<path d="${L.d}" fill="none" stroke="${C[L.r]}" stroke-width="${fw(L.r)}"${fdash(L.r)} stroke-linecap="${fcap(L.r)}" stroke-linejoin="round"/>`));
  // internalCorridors `style` — THE SHARED SECTION DRAWN ONCE (OA-176 4.24,
  // 2026-09-05). A styled family keeps every member's colour (complexity_ladder.js)
  // and takes one lane, so where its members co-run their solid lines lie on one
  // centreline and the last in draw order hides the rest. That stretch is drawn
  // once more here, on top, from the group LEADER's geometry — the members'
  // polylines coincide to 0.01 mm on 81 of Ramsey's 82 shared segments, measured
  // 2026-09-05 — as n colour blocks tiling one period (alternate) or n touching
  // parallels centred on the lane (parallel). Each member's phase is written into
  // its dash array (lane_normals.js alternation() says why). Where a member runs
  // alone nothing is drawn here: its own solid line already is. A tier's dash
  // (frequencyTiers.dash) is not carried onto the shared stretch.
  if(CORR && CORR.style) for(const r of order){ const tr=TRIM[r]; if(!tr||tr.pts.length<2)continue;
    const st=CORR.lead[r] && CORR.style[CORR.lead[r]]; if(!st)continue;
    const runs=LN.sharedRuns(tr.pts.length-1, i=>{ const g=famAt(r,segIdxOf(tr,i)); return (g[0]===r && g.length>1 && !inTrunk(r,tr,i)) ? g : null; });
    for(const run of runs){ const g=run.group;
      for(const rn of clipOutCore(tr.pts.slice(run.i0, run.i1+2))){ if(rn.length<2)continue;
        if(st.kind==='alternate'){ const W=Math.max(...g.map(fw)), d=pathD(rn);
          g.forEach((m,j)=>out(gk('shared',g[0]+'/'+m,`<path d="${d}" fill="none" stroke="${C[m]}" stroke-width="${W}" stroke-dasharray="${LN.alternation(g.length,j,st.block)}" stroke-linecap="butt" stroke-linejoin="round"/>`)));
        } else { const tot=g.reduce((a,m)=>a+fw(m),0); let at=-tot/2;
          for(const m of g){ const o=at+fw(m)/2; at+=fw(m);
            out(gk('shared',g[0]+'/'+m,`<path d="${pathD(LN.offsetPolyline(rn,o))}" fill="none" stroke="${C[m]}" stroke-width="${fw(m)}" stroke-linecap="round" stroke-linejoin="round"/>`)); } }
      } } }
  // OA-549: each trunk once, over the lanes it hides, as one neutral ribbon (trunk_segments.js)
  if(TRUNKS) for(const t of TRUNKS.trunks){ t.w=TRUNKCFG.width; t.runs=[].concat(...t.polys.map(clipOutCore)).filter(rn=>rn.length>1); if(!t.runs.length)continue; const d=t.runs.map(pathD).join(' ');
    for(const [c,w] of [['#fff',t.w+2*TRUNKCFG.casing],[TRUNKCFG.color,t.w]]) out(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w.toFixed(2)}" stroke-linecap="butt" stroke-linejoin="round"/>`); }
  // -- stop ticks ON the route lines (one per physical stop, first route wins;
  //    stops[ATCO].pos override moves the tick)
  const tickSeen=new Set();
  // internalDiagram: curated stops — only keepStops + stops near a drawn POI
  // (the hand-drawn convention: "only main stops or stops near places of
  // interest are shown"). ID absent => filter never engages (gate-safe).
  const IDKEEP = ID ? new Set(ID.keepStops||[]) : null;
  const IDPOI = ID ? pois.map(pp=>{ const o2=poiOverride(OV.pois,pp); if(o2.hide)return null;
    const q=XY(pp.ll); if(o2.pos){q[0]=o2.pos.x;q[1]=o2.pos.y;} else if(o2.move){q[0]+=o2.move.dx;q[1]+=o2.move.dy;} return q; }).filter(Boolean) : null;
  const IDPD = (ID && ID.poiStopDist!=null) ? ID.poiStopDist : 8;
  for(const r of order){ const tr=TRIM[r]; if(!tr||!tr.sh)continue;
    for(const a in tr.st){ if(tickSeen.has(a))continue; const o=tr.st[a]; if(o.i>=tr.sh.length-1)continue;
      let p=baseOv[a] || [tr.sh[o.i][0]+(tr.sh[o.i+1][0]-tr.sh[o.i][0])*o.t, tr.sh[o.i][1]+(tr.sh[o.i+1][1]-tr.sh[o.i][1])*o.t];
      if(!baseOv[a] && trunkOf(r,o.i)) p=TS.squeeze(p,trunkOf(r,o.i),TRUNKCFG,fw(r));   // OA-549: a stop on a trunk is on its ribbon
      if(!inFrame(p))continue; if(inCore(p))continue; if(!keepStop(a))continue; tickSeen.add(a);
      if(IDKEEP && !IDKEEP.has(a) && !IDPOI.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<=IDPD)) continue;
      out(gk('stop',a,`<circle cx="${p[0].toFixed(2)}" cy="${p[1].toFixed(2)}" r="0.8" fill="#fff" stroke="#555" stroke-width="0.4"/>`)); } }
} else {
// route lines.  Default = original per-route diagonal nudge (byte-identical when
// "internalBundle" is absent).  Opt-in routes.json "internalBundle":{gap:0.9} fans
// co-running routes into closely-parallel lines (perpendicular per-segment offset).
const BUNDLE = RJ.internalBundle || null;                        // {gap} or falsy
const BGAP = (BUNDLE&&BUNDLE.gap)||0.9;
for(const r of order){ if(!routes[r])continue;
  rseq[r]=routes[r].filter(a=>atco2ll[a]||(routeOv[r]&&routeOv[r][a])||baseOv[a]); }
const segRoutes={};                                             // "a|b" -> [routes sharing the segment]
if(BUNDLE){ for(const r of order){ const sq=rseq[r]||[];
  for(let i=0;i<sq.length-1;i++){ const a=sq[i],b=sq[i+1], key=a<b?a+'|'+b:b+'|'+a;
    const lst=(segRoutes[key]=segRoutes[key]||[]);
    // internalCorridors: one lane per family (deduped). Without it, keep the
    // original unconditional push — a route that traverses the same stop pair
    // twice legitimately claims two ranks, and deduping would move its line.
    if(CORR){ const lk=laneKey(r); if(!lst.includes(lk)) lst.push(lk); }
    else lst.push(r); } } }
let idx=0;
for(const r of order){ if(!routes[r])continue;
  const ro=(OV.routeOffsets||{})[r]||{dx:0,dy:0};                 // lateral spread off a shared corridor
  const sq=rseq[r]; const seq=sq.map(a=>rpos(r,a));
  if(seq.length<2)continue;
  let poly;
  if(BUNDLE){                                                    // perpendicular fan-out of shared runs
    const v=[];                                                  // per-segment offset vector
    for(let i=0;i<sq.length-1;i++){ const a=sq[i],b=sq[i+1], key=a<b?a+'|'+b:b+'|'+a;
      const list=segRoutes[key]||[r], cnt=list.length, rank=list.indexOf(CORR?laneKey(r):r);
      const so=(rank-(cnt-1)/2)*BGAP;
      const dx=seq[i+1][0]-seq[i][0], dy=seq[i+1][1]-seq[i][1], L=Math.hypot(dx,dy)||1;
      v.push([-dy/L*so, dx/L*so]); }
    poly=seq.map((p,i)=>{ let sx,sy;
      if(i===0){[sx,sy]=v[0];} else if(i===seq.length-1){[sx,sy]=v[i-1];}
      else {sx=(v[i-1][0]+v[i][0])/2; sy=(v[i-1][1]+v[i][1])/2;}
      return [p[0]+sx+ro.dx, p[1]+sy+ro.dy]; });
  } else { const off=(idx-3)*0.6;
    poly=seq.map(p=>[p[0]+off+ro.dx, p[1]+off+ro.dy]); }
  // coreBox: keep only the runs outside the box (one run, unchanged, without it)
  const runs=clipOutCore(poly); if(!runs.length){ idx++; continue; }
  const d=runs.map(rn=>rn.map((p,i)=>(i?'L':'M')+p[0].toFixed(2)+' '+p[1].toFixed(2)).join(' ')).join(' ');
  out(gk('route',r,`<path d="${d}" fill="none" stroke="${C[r]}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.95"/>`)); idx++; }
// stop ticks (one per physical stop at its base position)
const seen=new Set();
for(const r in routes) for(const a of routes[r]){ if(seen.has(a)||!atco2ll[a]||!keepStop(a))continue; seen.add(a);
  const[x,y]=XYS(a); if(inCore([x,y]))continue;
  out(gk('stop',a,`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="0.85" fill="#fff" stroke="#555" stroke-width="0.45"/>`));}
// per-route divergence ticks: only where a route pulled a shared stop off the base (no-op without overrides)
for(const r in routeOv) for(const a of (routes[r]||[])){ if(!atco2ll[a]&&!baseOv[a])continue;
  const rp=routeOv[r][a]; if(!rp)continue; const bp=baseXY(a);
  if(Math.abs(rp[0]-bp[0])<0.01 && Math.abs(rp[1]-bp[1])<0.01)continue;
  out(gk('stop', r+':'+a, `<circle cx="${rp[0].toFixed(2)}" cy="${rp[1].toFixed(2)}" r="0.85" fill="#fff" stroke="#555" stroke-width="0.45"/>`));}
}
// ---- coreBox: the box itself, drawn last inside the clipped map group so it
//      covers the road skeleton, context roads and any linear feature crossing
//      the centre. The route lines were already cut at its boundary, so nothing
//      of a route is hidden underneath — each one visibly runs TO the box.
if(CORE){
  const w=CORE.x1-CORE.x0, h=CORE.y1-CORE.y0;
  const ts=CBOX.textSize||(CORE.sublabel?4.0:4.6);
  out(gk('corebox','core',
    `<rect x="${CORE.x0.toFixed(2)}" y="${CORE.y0.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" rx="${Math.min(6,Math.min(w,h)/3).toFixed(2)}" fill="${CBOX.fill||'#ffffff'}" stroke="${CBOX.stroke||'#444444'}" stroke-width="0.9"/>`));
  const cx=(CORE.x0+CORE.x1)/2, cy=(CORE.y0+CORE.y1)/2;
  if(CORE.label) out(`<text x="${cx.toFixed(2)}" y="${(cy+(CORE.sublabel?-0.6:ts*0.36)).toFixed(2)}" font-family="Arial" font-weight="bold" font-size="${ts}" fill="#111" text-anchor="middle">${esc(CORE.label)}</text>`);
  if(CORE.sublabel) out(`<text x="${cx.toFixed(2)}" y="${(cy+ts*0.95).toFixed(2)}" font-family="Arial" font-size="${(ts*0.66).toFixed(2)}" fill="#555" text-anchor="middle">${esc(CORE.sublabel)}</text>`);
  reserve(CORE.x0-0.5,CORE.y0-0.5,CORE.x1+0.5,CORE.y1+0.5,'the core box');
}
// ---- design.partnerBox (OA-534): another sheet's coreBox, dashed, blanking nothing. complexity_ladder.js
//      says why it is exact. The label asks POI sites (drawn, not all reserved yet) and route ink, as placeOptIns does.
let PB_INK=null; const PB_INKF=()=>PB_INK||(PB_INK=new Labeller({ page:[W,H] }).stampSvg(s, st=>new Set(Object.values(C||{}).map(v=>String(v).toLowerCase())).has(st)).ink);
drawPartnerBox({ PARTNER: partnerBoxGeometry({ PBOX: DESIGN.partnerBox, atco2ll, XY, refuse }), PB: DESIGN.partnerBox, out, gk, esc, reserve, textWidth: FONT.textWidth, say: m=>console.error(m),
  blocked: b=>!inFrame([b[0],b[1]]) || !inFrame([b[2],b[3]]) || overlaps(b) || PB_INKF().any(b) || pois.some(p=>{ const t=poiSite(p); return t && hit(b,[t.x-POI_HALF,t.y-POI_HALF,t.x+POI_HALF,t.y+POI_HALF]); }) });
out(`</g>`);

// ---- reserve protected areas so labels avoid them ----
// design.exitCaptionsInPanel (OA-416): the labeller learns the panel's real height just
// before the solve, so a "to X" caption (only) may use the empty column below it.
const EXIT_IN_PANEL = !!(LAB && DESIGN.exitCaptionsInPanel);
function panelDeps(sink){ return {
  out: sink, esc, badge, badgeXWs, icon,
  OV, RJ, DESIGN, INTDESC, FONT,
  PANEL_SCALE_ON, PRINT_SAFE, FOOTER_SAFE, FOOTER_PLATE_TOP,
  CORR, CPAL, laneKey, TRIM, panelOrder, order,
  FRAME: { x0: MX0, y0: MY0, x1: MX1, y1: MY1 },   // a line wholly outside it draws nothing (Siddick's 30)
  // design.keyDrawnOnly (the drafter's, plan T3): the Key earns a row from a symbol
  // DRAWN on this sheet, not from a POI the pull found -- Matlock's listed a hospital,
  // a library and a theatre, every one of them outside the frame. Absent => as before.
  pois: DESIGN.keyDrawnOnly===true ? pois.filter(p=>POI_DRAWN.has(p)) : pois,
  FTIER, FTIER_LABEL, IR, ICON_INK, ICON_SET, MINORITY: readMinorityNotes(DIR, { atco2name, override: RJ.minorityNote }),
}; }
reserve(197,0,297,210,'the services panel', !EXIT_IN_PANEL);
reserve(0,0,86,26,'the title block');
// ---- the north arrow --------------------------------------------------------
// DEFAULT ON for internalRoads; internalRoads.northArrow:false suppresses it, and
// {x,y,len,angle} positions it by hand. The whole device — its angle, its
// footprint, the blank-space search that sites it and the drawing itself — is in
// north_arrow.js, which explains why those three happen at three different
// moments in this file. `NORTH.at` is the resolved base point and it MOVES.
const NORTH = northArrow({ IR, theta });

/* ---- design.scaleBar: a scale bar, or an honest refusal to draw one ---------
 *
 * §4.6 of the design-quality plan asked for "a scale bar on the geographic
 * sheets and a 'diagram — not to scale' note on the diagram and schematic
 * variants". Measuring the projection before building it moved the line between
 * those two cases, so read this before changing anything here.
 *
 * THE GEOGRAPHIC SHEETS ARE NOT TO A SINGLE SCALE EITHER. Every town runs the
 * radial fisheye in `compress()`: true scale inside `focus.coreKm`, then
 * `focus.comp` beyond it. Measured across all eight towns on 2026-08-15, comp is
 * between 0.30 and 0.50 — so the page scale STEPS BY A FACTOR OF 2 TO 3.3 at the
 * core boundary, and two towns carry a detail lens on top of that. An
 * unqualified bar would be right in the middle of the sheet and wrong by 3x at
 * the edges, which is the difference between a fifteen-minute walk and a
 * forty-five-minute one. It would be worse than no bar at all.
 *
 * What saves the device is that the core is not a small disc: fitted to the
 * frame it is 34-71 mm in radius on a 190x162 mm map, so the true-scale zone
 * covers most of the PAGE even though most of the CONTENT lies outside it. So
 * the bar is drawn, sized from the core scale, and labelled `town centre scale`
 * whenever the town is actually fisheyed. A town with comp >= 1 and no lens gets
 * the bar with no qualifier, because then it really is one scale.
 *
 *   sc is page mm per unit of `planar()`, whose unit is one degree of latitude
 *   (isotropic — planar() scales longitude by cos(lat0)), i.e. 111.32 km.
 *
 * On a schematic or diagram sheet the pre-stage sets `notToScale`, and no bar is
 * drawn at any size: those coordinates are solved onto a tube-map grid and carry
 * no real-world distance at all. They get the words instead.
 *
 * Opt-in, absent => byte-identical. Needs labels.engine:"v2" for the blank-space
 * search, so the five place sheets (still on v1) ignore it until Phase 8.
 */
const SCALE_STEPS = [50,100,200,250,500,1000,2000,5000];   // metres
const FISHEYED = !!(IR && (CPF<1 || R1!==null || LENSES.length));
const NOT_TO_SCALE = !!RJ.notToScale;
// The bar: the largest round distance whose bar is at most 32 mm, and at least
// 14 mm so it is worth printing. Falls back to the shortest step.
const SCALE_M = NOT_TO_SCALE ? null : (function(){
  const mmPerM = sc/111320;
  const fit = SCALE_STEPS.filter(m=>m*mmPerM<=32 && m*mmPerM>=14);
  return fit.length ? fit[fit.length-1] : null;
})();
const SCALE_LEN  = SCALE_M ? SCALE_M*sc/111320 : 0;
const SCALE_TEXT = SCALE_M ? (SCALE_M>=1000 ? (SCALE_M/1000)+' km' : SCALE_M+' m') : '';
// "town centre scale" names the part of the sheet the bar is true at — EXCEPT on
// a coreBox town, where the centre is precisely what is not drawn. High Wycombe
// carries coreBox radius 600, so rung 2 replaces everything inside 600m with a
// labelled box and there are no roads in there at all; the caption then points
// at the one region of the page with no map on it. Found by printing the sheet
// and reading the words (2026-08-16): §4.6 asked whether the bar was honest
// about the fisheye and never asked whether the thing it names is on the page.
// On such a town the bar is true of the ring OUTSIDE the box, so say that.
// notToScale carries WHICH sort of sheet this is, so the two expert outputs stop calling
// themselves the same thing: the tube-map diagram really is a diagram, the octolinear sheet
// is a straightened street map and now says "Simplified", matching the name it goes by in
// the portal. `true` (the old value, and any unrecognised string) keeps the old wording.
const SCALE_NOTE = NOT_TO_SCALE ? (RJ.notToScale === 'schematic' ? 'Simplified — not to scale'
                                                                : 'Diagram — not to scale')
  : (FISHEYED ? ((PRINT_SAFE!=null && CBOX) ? 'scale outside the town centre box' : 'town centre scale') : '');
const SCALE_ON   = !!(SCALE_BAR_ON && (SCALE_M || NOT_TO_SCALE));
// Footprint: the distance above the bar, the bar, the qualifier below it. `bx,by`
// is the bar's LEFT END, so the box is asymmetric — which is what lets the search
// push the device right up against a frame corner.
// Widths from real Arial metrics, and — the part that was wrong — from where the
// text is actually ANCHORED. With a bar the caption is drawn CENTRED on the bar's
// midpoint, so a caption wider than the bar sticks out on BOTH sides; the box
// only ever grew rightwards from `bx`. It did not matter while the caption was
// "town centre scale" and about as wide as the bar. It mattered the moment
// printSafe replaced that with "scale outside the town centre box" on a coreBox
// town: the search put the device against the left frame and High Wycombe printed
// its caption 0.42mm OFF the page — a new instance of the exact defect this key
// exists to fix, created by the fix. Character-count estimates (*1.25, *1.5) are
// gone with it; font_metrics.js is right there.
//
// GATED, and it has to be. The corrected footprint moves the device, so it is
// not byte-identical without the key: measured across all eight towns with
// printSafe removed, High Wycombe and Ramsey both DIFFER (the other six do not).
// Invariant 2 says absent config means absent change, and a bug fix is not an
// exemption from it — it is a change like any other, and every town already
// carries printSafe, so gating costs nothing real. Caught by testing the ungated
// path directly: the byte gates could not see it, because every committed S4 now
// has the key, so the gate only ever exercises one side of this branch.
const scaleNoteW = ()=> SCALE_NOTE ? FONT.textWidth(SCALE_NOTE,2.4,false) : 0;
const scaleWLegacy = ()=> Math.max(SCALE_LEN, SCALE_NOTE.length*1.25, SCALE_TEXT.length*1.5);
function scaleBox(bx,by){
  const top = by-(SCALE_M?5.2:3.6), bot = by+(SCALE_NOTE?4.4:1.6);
  if(PRINT_SAFE==null) return [bx-1.5, top, bx+scaleWLegacy()+1.5, bot];
  if(SCALE_M){
    const cx = bx + SCALE_LEN/2;                      // both caption and distance are centred here
    const half = Math.max(SCALE_LEN, scaleNoteW(), FONT.textWidth(SCALE_TEXT,2.8,false))/2;
    return [cx-half-1.5, top, cx+half+1.5, bot];
  }
  return [bx-1.5, top, bx+Math.max(scaleNoteW(),FONT.textWidth(SCALE_TEXT,2.8,false))+1.5, bot];
}
function drawScaleDevice(spotSearch){
  if(!SCALE_ON) return;
  const got = spotSearch(scaleBox, (IR&&IR.scaleBar&&IR.scaleBar.x)!=null?IR.scaleBar.x:null,
                                   (IR&&IR.scaleBar&&IR.scaleBar.y)!=null?IR.scaleBar.y:null, 0.02);
  if(got.x===null){
    refuse('scaleBar: no clear spot found on this sheet — not drawn. '
      +'Set design.scaleBar:false on this town, or make room.\n');
    return;
  }
  const bx=got.x, by=got.y;
  if(SCALE_M){
    // A plain bar with end serifs, in the footer's own grey so it reads as
    // apparatus rather than as map content.
    out(`<path d="M${bx.toFixed(2)} ${by.toFixed(2)}h${SCALE_LEN.toFixed(2)}" stroke="#666" stroke-width="0.5" fill="none"/>`);
    for(const t of [0,SCALE_LEN]) out(`<path d="M${(bx+t).toFixed(2)} ${(by-1.6).toFixed(2)}v3.2" stroke="#666" stroke-width="0.5"/>`);
    out(`<text x="${(bx+SCALE_LEN/2).toFixed(2)}" y="${(by-2.6).toFixed(2)}" font-family="Arial" font-size="2.8" fill="#666" text-anchor="middle">${esc(SCALE_TEXT)}</text>`);
  }
  // "Diagram — not to scale" is a statement about the whole sheet, so it takes the
  // same grey as the towns' own map notes, which it usually sits beside. "town
  // centre scale" is an annotation ON the bar and stays lighter than it.
  if(SCALE_NOTE) out(`<text x="${(bx+(SCALE_M?SCALE_LEN/2:0)).toFixed(2)}" y="${(by+(SCALE_M?4.0:0)).toFixed(2)}" font-family="Arial" font-style="italic" font-size="2.4" fill="${SCALE_M?'#999':'#555'}"${SCALE_M?' text-anchor="middle"':''}>${esc(SCALE_NOTE)}</text>`);
  reserve(...scaleBox(bx,by),'the scale bar');
}
// The footer's backing plate is drawn LAST and covers whatever is beneath it, but no
// placer knew it was there: 9 of the 31 sheets measured on 2026-08-15 had a label
// printed and then erased by it. Shortening the frame (above) keeps the map out of the
// band; this keeps the placers — which work in page mm, outside the clip — out too.
if(FOOTER_SAFE) reserve(0,FOOTER_PLATE_TOP,297,210,'the footer plate');
// design.printSafe also keeps the PLACER out of the trim margin. Fixing the
// footer alone would have left the worse half untouched: the print check found
// the credit at 3mm on every sheet, but also six sheets with a map label tighter
// still — High Wycombe's exit stack at 1.54mm, St Neots' wrapped fishery name at
// 1.81mm — and those come from the placer, which has never known the page has
// edges. Reserved as four strips rather than by clamping candidate boxes so it
// costs one rule and works for leader lines and two-line wraps alike.
if(PRINT_SAFE!=null){
  reserve(0,0,PRINT_SAFE,210,'the print-safe margin'); reserve(297-PRINT_SAFE,0,297,210,'the print-safe margin');
  reserve(0,0,297,PRINT_SAFE,'the print-safe margin'); reserve(0,210-PRINT_SAFE,297,210,'the print-safe margin');
}
/* ---- features[].labelPos:"auto" — a feature label that sites itself ---------
 *
 * WHY. A linear feature's label is hand-placed, in page mm, against geometry the
 * town has no control over: the projection, the fisheye and the frame all move
 * when the data is refreshed, and the label does not move with them. Every one of
 * the seven stranded labels found on 2026-08-16 had been put on its feature by
 * hand at some point — Ramsey's write-up even records the river name as having
 * been "moved onto the river it names" — and then the ground moved underneath it.
 * Ramsey's ended up 84mm away, High Wycombe's railway name 75mm, Beaconsfield's
 * A355 108mm, and St Ives' river name under the footer plate where it was refused
 * outright. A hand-set constant cannot survive a moving projection; the guard that
 * caught them is necessary but it only ever produces more hand-set constants.
 *
 * WHAT IT DOES. `"labelPos": "auto"` sites the label on the feature's own ink:
 * along the LONGEST run of it that lands inside the map frame, offset clear of the
 * line, on a box that collides with nothing already reserved. It is geometry, not
 * a search over the finished drawing — the reserve pass has to know where the
 * label will be BEFORE the point-label placer runs, or every map label would treat
 * the space as free (which is the bug labelReserve exists to stop).
 *
 * The three preferences, in the order they matter: near the middle of the visible
 * run (a name at a clipped end reads as belonging to whatever is beyond the edge),
 * on a stretch running across the page rather than up it (a horizontal name beside
 * a vertical line points at nothing in particular), and tight to the ink.
 *
 * Opt-in per feature. Absent the string, labelPos is the {x,y} it has always been
 * and the output is byte-identical.
 */
const AUTOPOS = {};                       // feature key -> {x,y,anchor,box}
// TWO WAYS IN, because one of them cannot reach every case. A feature says
// `"labelPos": "auto"` for itself; `design.featureLabelAuto` says it for the whole
// sheet. The sheet-wide key exists for March, which carries no features[] at all —
// its river comes from the engine's own legacy fallback, so there is nothing in its
// config to hang a per-feature key on, and its "River Nene (old course)" was 42mm
// from the river with no way to say otherwise short of inventing a features[] whose
// geometry file that town does not have. Absent both keys, nothing changes.
const isAuto = f => f && (f.labelPos === 'auto' || !!DESIGN.featureLabelAuto);
// ---- feature NAMES: four guards, three about legibility and one about meaning
// In feature_labels.js. Built here rather than beside linearFeatures() because
// AUTOPOS and isAuto are the two things it cannot be given any earlier.
const drawFeatureLabel = featureLabels({
  out, esc, refuse, warn: m=>console.error(m), featOv, featSegs, isAuto, autoPos: AUTOPOS,
  inCore, MX0, MY0, MX1, MY1, FOOTER_SAFE, FOOTER_PLATE_TOP,
});
// Occupancy read straight off the SVG built so far, on the SAME test the point-label
// placer uses: a route colour, or any stroke both wide and dark. A pale river or road
// casing is deliberately NOT ink by that measure — a river name is meant to lie along
// its own water, and refusing to cross it would leave a winding river unnameable on a
// sheet this size. Route lines and railways are another matter, and this is what stops
// the name landing on one. Built once, lazily, because stamping the whole SVG is not free.
let AUTOINK = null;
function autoInk(){
  if(AUTOINK) return AUTOINK;
  const palette = new Set(Object.values(C||{}).map(v=>String(v).toLowerCase()));
  AUTOINK = new Labeller({ page:[297,210] });
  AUTOINK.stampSvg(s, (stroke,w)=> palette.has(String(stroke).toLowerCase()) || (w>=1.2 && rawLumHex(stroke)<0.62));
  return AUTOINK;
}
function autoFeatureLabel(f, txt, sz){
  // Anchors of every point label still waiting to be placed (v1 has no queue, so the
  // crowding term simply falls away and the other three preferences decide).
  const QANCH = (LAB && LAB.items ? LAB.items : []).filter(it=>it.at).map(it=>it.at);
  const SAMPLE = 1.0;                     // mm between candidate anchors along the ink
  const inFrame = q => q[0]>=MX0 && q[0]<=MX1 && q[1]>=MY0 && q[1]<=MY1;
  // Resample every segment and cut it into maximal runs that stay inside the frame.
  const runs = [];
  for(const seg of featSegs(f)){
    let cur = [];
    for(let i=0;i<seg.length-1;i++){
      const a=seg[i], b=seg[i+1], vx=b[0]-a[0], vy=b[1]-a[1], L=Math.hypot(vx,vy);
      const n = Math.max(1, Math.ceil(L/SAMPLE));
      for(let k=0;k<n;k++){
        const q=[a[0]+vx*k/n, a[1]+vy*k/n];
        if(inFrame(q)) cur.push(q); else { if(cur.length>1) runs.push(cur); cur=[]; }
      }
    }
    if(cur.length>1) runs.push(cur);
  }
  if(!runs.length) return null;
  const runLen = r => { let L=0; for(let i=1;i<r.length;i++) L+=Math.hypot(r[i][0]-r[i-1][0], r[i][1]-r[i-1][1]); return L; };
  const run = runs.reduce((a,b)=> runLen(b)>runLen(a) ? b : a);
  const w = FONT.textWidth(txt, sz, false), mid = (run.length-1)/2;
  // Clear of the feature's OWN stroke, not of an arbitrary 2.4mm: a river band is
  // 3mm of ink and the first cut put the name's x-height straight through it, so
  // "River Nene (Old Course)" read with a stripe across the middle word.
  const CLR = ((featStyle(f)||{}).width||1)/2 + sz*0.45 + 0.6;
  let best = null;
  for(let i=0;i<run.length;i++){
    const a = run[Math.max(0,i-2)], b = run[Math.min(run.length-1,i+2)];
    const dx=b[0]-a[0], dy=b[1]-a[1], L=Math.hypot(dx,dy) || 1;
    const nx=-dy/L, ny=dx/L;                              // unit normal to the ink
    const vert = Math.abs(dy/L);                          // 0 = across the page, 1 = up it
    // Eight rungs, not four. The ladder has to be able to step a name right off a
    // WIDE dark feature: a chequer railway is 2.6mm of casing under a 3mm label box,
    // so the first few rungs are still on it and the ink test rejects them all —
    // Beaconsfield's "Chiltern Main Line" simply vanished with a short ladder.
    for(let oi=0; oi<8; oi++){
      const d = CLR + oi*1.6;
      for(const side of [-1, 1]){
        const cx = run[i][0] + nx*d*side, cy = run[i][1] + ny*d*side + sz*0.35;
        const box = [cx-w/2-0.5, cy-sz*FONT.CAP_HEIGHT-0.5, cx+w/2+0.5, cy+sz*FONT.DESCENDER+0.5];
        if(box[0]<MX0+1 || box[2]>MX1-1 || box[1]<MY0+1 || box[3]>MY1-1) continue;
        if(inCore([cx,cy]) || inCore([box[0],box[1]]) || inCore([box[2],box[3]])) continue;
        if(overlaps(box)) continue;
        const cov = autoInk().ink.cover(box);
        if(cov > 0) continue;
        // Fourth preference, and the one the first cut lacked: keep OUT OF THE WAY of
        // the point labels that have not been solved yet. This box is reserved, so
        // wherever it lands a stop or POI name loses its first choice — Huntingdon
        // dropped "Child and Family Centre" and two others to gain one river name.
        // The queue is right here (LAB.items are added, not yet solved), so prefer a
        // stretch of the feature with nothing waiting to be named near it.
        // Counting the anchors the box would SIT ON matters more than distance to the
        // nearest one: a stop or POI whose anchor falls inside the reserved box has lost
        // its own spot and its neighbours' fallbacks at once, which is how Beaconsfield
        // paid for two correct feature names with "Waitrose" and "St Michael's Hall".
        let sits = 0, near = Infinity;
        for(const a of QANCH){
          if(a[0]>=box[0]-3 && a[0]<=box[2]+3 && a[1]>=box[1]-3 && a[1]<=box[3]+3) sits++;
          near = Math.min(near, Math.hypot(a[0]-cx, a[1]-cy));
        }
        const crowd = sits*14 + (near===Infinity ? 0 : Math.max(0, 14-near)*0.8);
        const score = Math.abs(i-mid)*SAMPLE*0.2 + vert*25 + oi*2 + crowd;
        if(!best || score < best.score) best = { x:cx, y:cy, anchor:'middle', box, score };
      }
    }
  }
  return best;
}
for(const f of FEATURES){ const ov=featOv(f);           // linear-feature label areas
  if(ov.hide || (ov.label&&ov.label.hide)) continue;
  // labelPos:"auto" claims its box in its own pass further down, once every other
  // device has claimed one — see "resolve labelPos:auto". Its labelReserve, if the
  // town still carries one, describes a position the engine no longer chooses, so
  // it is deliberately not reserved here.
  if(isAuto(f)) continue;
  if(f.labelReserve){ reserve(...f.labelReserve,'a feature labelReserve box'); continue; }
  // A feature label is hand-placed (labelPos) and drawn at the very END of the
  // file, so without labelReserve nothing knows it is there and a map label lands
  // underneath it — High Wycombe printed "to Widmer End & Great Missenden" straight
  // through "Chiltern Main Line". labelReserve is per-town config nobody remembers
  // to write; with real font metrics the box can just be measured. v2 only, so no
  // existing sheet moves without asking.
  if(V2 && f.labelPos && (f.label || (ov.label&&ov.label.text))){
    const lov=ov.label||{}; const txt=lov.text!=null?lov.text:f.label;
    const sz=f.labelSize||4;
    let lx=f.labelPos.x+((ov.move&&ov.move.dx)||0), ly=f.labelPos.y+((ov.move&&ov.move.dy)||0);
    if(lov.pos){ lx=lov.pos.x; ly=lov.pos.y; } else if(lov.offset){ lx+=lov.offset.dx; ly+=lov.offset.dy; }
    const w=FONT.textWidth(txt,sz,false), anc=lov.anchor||'start';
    const x0 = anc==='start'?lx : anc==='end'?lx-w : lx-w/2;
    reserve(x0-0.5, ly-sz*FONT.CAP_HEIGHT-0.5, x0+w+0.5, ly+sz*FONT.DESCENDER+0.5,'the "'+txt+'" feature label');
  }
}
// design.reserveIcons: POI symbols are drawn LAST (`pois.forEach(poiMark)`, below the
// road names and the terminus badges) but were never reserving a box, so a symbol
// routinely landed on a label placed earlier in the file and painted over it — St Ives
// printed "Waitrose" as "Wa▮▮se" under the library icon for months, and the 2026-08-15
// baseline counted 190 labels sitting on a foreign symbol across the 31 shipped sheets.
// Claiming the boxes here, before the first label is placed, is what stops it. Absent
// the key nothing is reserved and every placer behaves exactly as it did.
const ANCHOR_SQ=(atco2ll[ANCHOR]||baseOv[ANCHOR]) && !(CORE && inCore(XYS(ANCHOR))) && !(ID && (ID.interchanges||[]).some(ic=>ic.atco===ANCHOR)) ? XYS(ANCHOR) : null;
const ANCHOR_BOX=ANCHOR_SQ && [ANCHOR_SQ[0]-2, ANCHOR_SQ[1]-2, ANCHOR_SQ[0]+2.6+FONT.textWidth(ANCHOR_LABEL,3.0,true)+0.5, ANCHOR_SQ[1]+2];
if(SPREAD_ICONS) spreadIcons(ANCHOR_BOX?[ANCHOR_BOX]:[]);
if(DESIGN.reserveIcons) reserveIcons();
// Central interchange / bus-station label (the ANCHOR) drawn + reserved first
// (suppressed when internalDiagram draws a lozenge for the anchor instead)
// (also suppressed by a coreBox that CONTAINS the anchor — the box IS the interchange then;
//  a box recentred with `at` leaves it drawn: test/corebox_anchor.test.js, buses-data OA-549)
if(ANCHOR_SQ){const[x,y]=ANCHOR_SQ;
  const _a=[`<rect x="${x-1.7}" y="${y-1.7}" width="3.4" height="3.4" rx="0.5" fill="#111"/>`,
    `<rect x="${x-1.0}" y="${y-1.0}" width="2.0" height="2.0" rx="0.3" fill="#fff"/>`,
    `<text x="${x+2.6}" y="${y+1.0}" font-family="Arial" font-weight="bold" font-size="3.0" fill="#111" stroke="#fff" stroke-width="0.7" paint-order="stroke">${esc(ANCHOR_LABEL)}</text>`].join('\n');
  out(gk('stop',ANCHOR,_a));
  // MEASURED, NOT GUESSED (2026-08-30, OA-148). This reserved to x+24 whatever the
  // town's interchange is called — a 26 mm constant in front of a label that starts
  // 2.6 mm right of the anchor and is as long as its name. "Huntingdon Bus Station"
  // measures 34.33 mm at size 3 bold, so 12.93 mm of it was drawn in space nothing
  // had claimed, and Huntingdon's schematic duly printed a route badge inside it.
  // font_metrics.js has held real Arial advance widths since labeller.js was written.
  reserve(...ANCHOR_BOX, 'an "'+ANCHOR_LABEL+'" interchange label');
}

/* ---- HAND-PLACED INK CLAIMS ITS SPACE HERE (2026-08-30, OA-148 / OA-124) -----
 *
 * Two things on this sheet are positioned by a person and not by a placer: a
 * `mapNotes` entry, and an `internalDiagram.interchanges` lozenge. Both used to
 * be DRAWN at their hand-authored position and only then reserve() their box —
 * so every pass that ran before them believed that space was empty, and every
 * pass that ran after them was told about a collision that had already happened.
 * Six of the thirteen labels-over-badges on the board were map notes and three
 * were lozenges: the Beaconsfield school-services block over a frame-exit badge,
 * Ely Co-op's AJ2 footnote (the same overlap OA-124 recorded as damage from the
 * lane flip), St Ives' Morrisons note, and the St Ives / St Neots station
 * lozenges with a route badge printed inside them.
 *
 * The position is still the author's — the engine cannot know where a note about
 * three routes stopping at Morrisons belongs, and a station lozenge marks a stop
 * and has nowhere else to be. What changes is WHEN the space is claimed: here,
 * with the icons and the interchange label, before a single badge or road name
 * has been placed. That is the same move labeller.js makes for a `fixed` label,
 * and the same one the feature-label auto pass makes at the end of this phase.
 *
 * And when the space was already taken by something claimed even earlier — the
 * panel, the footer plate, the core box — it says so, by name, on stderr. A note
 * that lands on the services panel cannot be fixed by anything in this file.
 */
const SEARCHED_NOTES=[];                        // OA-437 A1: notes with no x, y or `at`, placed after the labels (note_place.js)
const MAPNOTES=[];                            // resolved layout; drawn with the map, below
for(const n of (RJ.mapNotes||[])){
  if(n.x==null && n.y==null && !n.at){ SEARCHED_NOTES.push(n); continue; }
  let x,y;
  if(n.at && (atco2ll[n.at]||baseOv[n.at])){ const p=XYS(n.at); x=p[0]; y=p[1]; } else { x=n.x||0; y=n.y||0; }
  x+=(n.dx||0); y+=(n.dy||0);
  const sz=n.size||2.4, anc=n.anchor||'start';
  const charW=sz*0.52;
  // Word-wrap long notes to the space actually available in the note's own direction
  // (to the page edge on the open side of its anchor), instead of drawing one long line
  // that runs off the page or gets clipped by the footer band. Short notes that already
  // fit on one line are unaffected (lines.length===1, same output as before).
  /* `w` — THE NOTE'S OWN WRAP WIDTH, in mm (2026-08-30, OA-181).
   *
   * Without it the only lever a config author has over where a note wraps is its
   * `x`, because `avail` is the distance from `x` to the page edge on the note's
   * open side. That works when the note starts in the middle of the sheet and
   * fails completely when it starts at the margin: Ely Co-op's AJ2 footnote is
   * authored at x=6, which is the LARGEST avail there is, so its 120 characters
   * ran 130 mm across the sheet and through a frame-exit badge, and there is no
   * smaller x. The only lever left was to split one sentence into several
   * mapNotes entries and hand-position each, which is more hand-authored ink of
   * exactly the kind OA-181 is about. Absent => the distance to the edge, and
   * every note on the board wraps where it wraps today.
   */
  const avail = n.w!=null ? n.w
              : anc==='start' ? (294-6-x) : anc==='end' ? (x-6) : Math.min(x-6,294-6-x)*2;
  const maxChars = Math.max(20, Math.floor(avail/charW));
  const words=String(n.text).split(' '); const lines=[]; let cur='';
  for(const wd of words){ if((cur+' '+wd).trim().length>maxChars){ lines.push(cur.trim()); cur=wd; } else cur+=' '+wd; }
  if(cur.trim()) lines.push(cur.trim());
  const lineGap=n.lineGap||sz*1.35;
  // Catch the mistake that bit Beaconsfield Simpson Centre + Waitrose (2026-08-11): a
  // mapNotes entry authored with a y so low it sits under the footer's backing plate,
  // which is drawn on top later and visually swallows it. The engine can't know where
  // it's SAFE to put a note (that depends on the town's route geometry), so it doesn't
  // try to auto-relocate — it just warns loudly, the same way the panelCols row-pitch
  // check does below, so the next occurrence is a build-time warning instead of a
  // silent visual bug someone has to spot in a rendered JPG.
  const lastLineY = y + (lines.length-1)*lineGap;
  if (lastLineY > FOOTER_PLATE_TOP - 2) {
    process.stderr.write('mapNotes: "'+String(n.text).slice(0,40)+(n.text.length>40?'\u2026':'')+'" ends at y='+lastLineY.toFixed(1)+', inside/near the footer plate (top '+FOOTER_PLATE_TOP.toFixed(1)+') \u2014 it will be hidden or look clipped. Move its y up (see Beaconsfield Simpson Centre/Waitrose routes.json for the fix).\n');
  }
  const rows=lines.map((ln,i)=>{
    const ly=y+i*lineGap;
    // Measured, not `ln.length*charW` — the same correction as the anchor label and
    // the road names. The WRAP above still counts characters, deliberately: changing
    // it would re-flow every note on the board, and it is a separate question from
    // whether the box we claim is the box we draw.
    const w=FONT.textWidth(ln,sz,false);
    const bx = anc==='start'?x : anc==='end'?x-w : x-w/2;
    return { ln, ly, box:[bx-0.4,ly-sz,bx+w+0.4,ly+1] };
  });
  /* ASK ABOUT EVERY LINE FIRST, THEN CLAIM THEM (2026-08-30, OA-181).
   *
   * Warning and reserving in one loop makes a wrapped note report ITSELF: line 2
   * is measured against a page on which line 1 has just been claimed, and
   * consecutive lines overlap by design — the box is cap-height plus descender
   * plus padding, which is a little more than the 1.35x leading between them. Ely
   * Co-op's AJ2 footnote wrapped to two lines the moment it was given a `w` and
   * immediately said it was "drawn across a map note", naming itself. A note's
   * own lines are one block by construction and are not a collision. */
  const blocking=rows.map(r=>whatBlocksInk(r.box));
  for(let i=0;i<rows.length;i++){
    const r=rows[i], on=blocking[i];
    if(on.length) process.stderr.write('mapNotes: "'+String(n.text).slice(0,40)+(n.text.length>40?'\u2026':'')+'" is drawn at '+x.toFixed(1)+','+r.ly.toFixed(1)+' across '+on.slice(0,3).join(', ')+(on.length>3?' and '+(on.length-3)+' more':'')+' \u2014 a note is placed by hand and the engine will not move it. Adjust its x/y (or dx/dy) in routes.json.\n');
    reserve(r.box[0],r.box[1],r.box[2],r.box[3],'a map note');
  }
  MAPNOTES.push({ n, x, sz, anc, rows });
}
const LOZENGES=[];                              // internalDiagram interchange stations
if(ID && IR) for(const ic of (ID.interchanges||[])){
  const a2=ic.atco; if(!(atco2ll[a2]||baseOv[a2]))continue;
  const [x,y]=XYS(a2); if(inCore([x,y]))continue;      // coreBox replaces it
  const label=ic.label||atco2name[a2]||'';
  const sz=ic.size||3.0, w=(ic.w!=null?ic.w:label.length*sz*0.58+5), h=ic.h!=null?ic.h:5.4;
  const box=[x-w/2-0.5,y-h/2-0.5,x+w/2+0.5,y+h/2+0.5];
  const on=whatBlocksInk(box);
  if(on.length) process.stderr.write('internalDiagram.interchanges: the "'+label+'" lozenge is drawn at '+x.toFixed(1)+','+y.toFixed(1)+' across '+on.slice(0,3).join(', ')+' \u2014 a lozenge marks its stop and has nowhere else to go, so whatever is under it has to move.\n');
  reserve(box[0],box[1],box[2],box[3],'an "'+label+'" interchange lozenge');
  LOZENGES.push({ ic, x, y, w, h, label, sz, fill: ic.fill||'#1e7a46' });
}
// design.placePointer (buses-data OA-509): the red arrow at a place map's marker claims its bearing here; place_pointer.js.
const POINTER=pointerOn(DESIGN,RJ) ? placePointer({ on:true, sq:ANCHOR_SQ, symbols:LAB?LAB.anchors:[], inkCover:inkFromSvg(s,C,rawLumHex,Labeller), overlaps, reserve,
  nameBox:ANCHOR_SQ&&[ANCHOR_SQ[0]+2.6, ANCHOR_SQ[1]+1.0-3.0*FONT.CAP_HEIGHT, ANCHOR_SQ[0]+2.6+FONT.textWidth(ANCHOR_LABEL,3.0,true), ANCHOR_SQ[1]+1.0+3.0*FONT.DESCENDER],
  frame:{x0:MX0,y0:MY0,x1:MX1,y1:MY1}, footerTop:FOOTER_PLATE_TOP, warn:m=>process.stderr.write(m+'\n') }) : null;

// The eight compass keys labeller.js knows, 45° apart, anticlockwise from East in
// PAGE coordinates (y points down, so North is -y). `inboardKeys` snaps a
// direction to the nearest of them and returns the shortlist the exit device
// uses: that point, then its ±45° neighbours, then its ±90° ones. The two
// outboard positions and the opposite one are deliberately absent — see
// design.exitDevice below.
const COMPASS8=['E','NE','N','NW','W','SW','S','SE'];
/* THE PREPOSITION ON A FRAME-EXIT CAPTION, and why it is not always 'to'.
 *
 * A route that runs both ways down the same streets leaves the frame once, and 'to X'
 * is the whole truth about that tail: the bus goes to X along it and comes back from X
 * along it. A ONE-WAY LOOP leaves the frame TWICE, by different roads, and only one of
 * those tails is a departure. Ramsey's X31 arrives past Marriotts Drove and leaves past
 * Daintree Road; captioning both 'to Peterborough' tells a reader standing at the first
 * one that they can catch a bus to Peterborough there, and they cannot. The Ramsey
 * reader who found the loop said so in the same message (OA-175 §3) and was right — it
 * could not be settled then, because the line stopped halfway and an arrow sat where
 * the drawing had ended rather than where the bus goes.
 *
 * So a configured terminus label may carry its own preposition, and one that does is
 * printed as written. This is deliberately a WORDING rule and not a geometry one: which
 * tail of a loop is the arrival is a fact about the timetable, the config author has it,
 * and no amount of looking at the polyline recovers it. Nothing else changes — no
 * committed label in the estate begins with 'to ' or 'from ' (88 of them, checked
 * 2026-08-31 across all 8 towns), so every sheet built before this is byte-identical.
 */
const exitCaption = s => /^(?:to|from)\s/i.test(String(s)) ? String(s) : 'to ' + s;
function inboardKeys(ox,oy){
  // `ox,oy` is the OUTWARD direction of the exit. Index 0 is that direction; +2 is
  // 90° anticlockwise from it, +4 straight back inboard, +6 90° clockwise.
  const i=((Math.round(Math.atan2(-oy,ox)/(Math.PI/4))%8)+8)%8;
  // The shortlist sweeps the inboard HALF, starting at the left of travel and
  // ending at the right, and the three outboard positions are simply absent.
  //
  // Straight inboard (+4) is deliberately in the MIDDLE of that sweep, not at the
  // front, and this is the whole lesson of §2.5: inboard along the axis is where
  // the route line is. The line does not stop at the badge, it carries on to the
  // frame, so the one position that reads best on a diagram — destination, badge,
  // arrow — is the one position guaranteed to be on a ribbon. Tried first it cost
  // 21 defects across the eight towns, nearly all of them "label over route ink".
  return [2,6,3,5,4].map(k=>COMPASS8[(i+k)%8]);
}
// ---- road-name labels: placement lives in road_labels.js ------------------
// The road-label block further down calls it at its own place in the draw order;
// internalRoads.roadLabelPin calls it HERE, before any badge along a line is placed
// (OA-176). A pinned name is placed and RESERVED now and painted later with the
// others, so the paint order does not change. Absent key => byte-identical.
const { roadNameAgg, placeRoadName } = (IR && SKEL) ? roadLabels({ IR, SKEL, RG, XY, FONT, iconBoxes, overlaps, overlapsNoIcons, inFrame, inCore, reserve, esc }) : {};
const ROAD_PINNED=new Map();
if(IR && SKEL && (IR.roadLabelPin||[]).length){
  const {agg,ren}=roadNameAgg();
  for(const n of IR.roadLabelPin){
    if(!agg[n]){ process.stderr.write(`roadLabelPin: no road named "${n}" is drawn or in roads_geo, so nothing is pinned`+GUARD_NL); continue; }
    const r=placeRoadName(n,agg[n],ren); ROAD_PINNED.set(n,r);
    if(process.env.DBG_LABELS) console.error('  '+(r.ok?'pinned  ':'PIN-SKIP('+(r.anyInFrame?'overlap':'off-frame')+')')+' '+n);
  }
}

// ---- internalRoads: terminus arrows at the frame cuts + badges along lines --
if(IR && TRIM){
  const TL=RJ.terminiLabels||{};
  const aplaced=[];
  // terminal badge where a route simply ENDS in town (not continuing, not circular)
  //
  // OA-023: THIS PASS USED TO DRAW IMMEDIATELY AND HAD NO SPACING TEST OF ANY
  // KIND, so two routes ending at the same place stamped two discs on the same
  // spot. Measured 2026-08-28 with the OA-021 badge-overprint measure: of the 57
  // badge-on-badge overprints across the 46 committed sheets, **34 involve a
  // 2.6 mm badge, and 2.6 mm is this function's radius and nothing else's** (the
  // sprinkled pass draws at 2.4, the frame-cut terminus rows at 3.0) — St Neots
  // alone stacked five of them, 18/66/65/C2/193, inside one 10x6 mm patch beside
  // the bus station. So the fix is not a nudge: co-located ends are ONE fact
  // about the town and want one badge stack, which is the convention badgeStack()
  // already exists for and the convention the frame-cut path below has used since
  // 2026-07-04. termBadge() therefore COLLECTS; drawing happens once, after.
  const TBOL=0.6;                              // == quality_metrics.js T.badgeOverlapMm
  const termEvents=[];
  // Every badge stack this block draws, as a BOX. Until 2026-08-28 the only
  // record was `bplaced`, a list of bare centres, which cannot answer "would
  // this stack overlap that one" because a stack's height is its member count
  // and a stadium's width is its printed label. Both passes below need the box.
  const bboxes=[];
  // `r` is the badge RADIUS this mark was drawn at — 2.6 in-town, 2.4 sprinkled,
  // 3.0 frame-cut — and it is what makes the test below exact rather than merely
  // conservative.
  const noteBadge=(x,y,w,h,r)=>{ const m={x,y,w,h,r}; bboxes.push(m); BADGE_MARKS.push(m); };
  /* THE EXACT GAP BETWEEN TWO BADGE MARKS, which is the same arithmetic
   * quality_metrics.js scores by since 2026-08-28 (OA-060).
   *
   * Every mark this file draws is a rounded rectangle: a disc when the key is
   * narrow, a stadium when design.badgeFit widens it, a tall rounded box when
   * badgeStack pitches several vertically. The corner radius is the badge radius
   * in all three cases, so the true separation is the gap between the two CORE
   * rectangles less the two radii — and that degenerates to the radial test for
   * two discs and the box test for two stadiums on one line.
   *
   * The plain box test this replaces was CONSERVATIVE, not wrong, and being
   * conservative had a price: it moves ink to avoid collisions the measure does
   * not score. Two r=2.4 discs on a diagonal 5.1mm apart have clear paper between
   * them and overlapping bounding boxes, so the placer walked a badge away from a
   * perfectly good spot and, on Godmanchester Ermine Street, took the label
   * "Godley Green" off the sheet with it — a named place lost to avoid a defect
   * that was not there. */
  const badgeGap=(a,b)=>{
    const dx=Math.max(0, Math.abs(a.x-b.x)-((a.w-a.r)+(b.w-b.r)));
    const dy=Math.max(0, Math.abs(a.y-b.y)-((a.h-a.r)+(b.h-b.r)));
    return Math.hypot(dx,dy)-(a.r+b.r);
  };
  const badgeClash=(x,y,w,h,r)=>bboxes.some(b=>-badgeGap(b,{x,y,w,h,r}) > TBOL);
  // name: an on-sheet end's own name, drafted configs only (frame_gaps.js sheetEndNames, queueSheetEndNames).
  const termBadge=(p,r,grp,name)=>{
    if(inCore(p)) return;                                      // coreBox owns the centre
    // and never on an end whose run was dropped as a stub (see clipOutCore)
    if(CORERUNS && !(CORERUNS[r]||[]).some(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<0.05)) return;
    const anc=(atco2ll[ANCHOR]||baseOv[ANCHOR])?XYS(ANCHOR):null;
    if(anc && Math.hypot(p[0]-anc[0],p[1]-anc[1])<8) return;   // not at the interchange knot
    termEvents.push(name ? {p,r,grp:grp||[r],name} : {p,r,grp:grp||[r]});
  };
  // Draw the collected in-town terminus badges, merging any that would print on
  // each other. Single-link clustering in `order` sequence, so it is deterministic.
  //
  // THE MERGE TEST IS A BOX TEST, NOT A RADIAL ONE, and that is the lesson OA-021
  // paid for in the opposite direction. There, a radial test on a stadium badge
  // INVENTED defects; here a radial test would MISS them, because two discs at
  // dx=5.0, dy=5.0 are 7.07 mm apart — outside any sane radius — and still overlap
  // by 0.2 mm on both axes, which is exactly what the measure counts. So this uses
  // the measure's own rule, `badgeOverlapMm` and all, and the two cannot disagree
  // about what an overprint is.
  const termHalf=(e)=>({                       // the box this event WOULD draw
    w: 2.6 + badgeXWs(e.grp,2.6),
    h: (e.grp.length-1)/2*5.7 + 2.6,           // badgeStack pitches at rad*2+0.5
  });
  function drawTermBadges(){
    const cls=[];
    for(const e of termEvents){
      const he=termHalf(e);
      const cl=cls.find(c=>c.some(m=>{
        const hm=termHalf(m);
        return (he.w+hm.w)-Math.abs(m.p[0]-e.p[0]) > TBOL
            && (he.h+hm.h)-Math.abs(m.p[1]-e.p[1]) > TBOL; }));
      if(cl) cl.push(e); else cls.push([e]);
    }
    for(const ms of cls){
      // A CLUSTER OF ONE MUST BE BYTE-IDENTICAL to the old code, or every sheet
      // with a lone terminus badge re-renders for nothing: the mean of one point
      // is that point, and dedupe of one group is that group. Same idiom, and the
      // same reason, as the frame-cut cluster below.
      let px=0,py=0; for(const m of ms){ px+=m.p[0]; py+=m.p[1]; }
      px/=ms.length; py/=ms.length;
      const list=[], seen=new Set();
      for(const m of ms) for(const g of m.grp) if(!seen.has(g)){ seen.add(g); list.push(g); }
      // AND CLEAR OF EVERYTHING ALREADY DRAWN, not just of its own kind. Merging
      // co-located terminus events (above) fixed this pass against itself and left
      // it blind to the frame-cut rows, which are drawn BEFORE it and are now in
      // `bboxes`. Same shape as the guaranteed-badge pass: prefer a clear spot,
      // fall through to the forced one. The offsets are small and tried nearest
      // first, because this badge means "the route ends HERE" and a badge nudged
      // far enough to be clear is a badge that has stopped saying that.
      let bpx=px, bpy=py;
      /* IT IS STILL BADGES AGAINST BADGES, AND THAT IS A DECISION (OA-176).
       *
       * This paragraph used to say that the pass had been widened to consult
       * `overlaps` and so avoided symbols, notes and lozenges. **It had not**, and
       * the line under it has always read `badgeClash`. The widening was built on
       * 2026-08-30, measured board-wide, and reverted the same day because it cost
       * 10 HARD and three printed labels — seven of the ten on High Wycombe
       * internal alone — to remove a handful of visible overlaps: a forced badge
       * nudged clear of a symbol lands where a label wanted to be, and on a
       * saturated sheet the placer drops that label rather than moving it. The code
       * went back and the prose did not, which is worse than no comment: a reader
       * tracing why the C2 terminus badge sits inside St Neots' Church Street
       * lozenge reads this, believes the pass already avoids one, and looks
       * elsewhere. It did exactly that on 2026-08-30 (OA-181).
       *
       * ONE NARROW WIDENING DOES PAY, AND IT IS THE LOZENGE (2026-08-30, OA-181).
       * An `internalDiagram.interchanges` lozenge is the one obstacle here that is
       * (a) large — St Neots' *Church Street (Market Square)* is 55.46 mm wide,
       * (b) opaque, so a badge under it is not merely crowded but INVISIBLE, and
       * (c) already claimed in the claim phase, before anything competes. The C2
       * terminus disc sat 5.5 mm inside that lozenge's left end and no reader
       * could see the route number at all. Three sheets on the estate carry a
       * lozenge, so this is nothing like the board-wide widening above: measured
       * on the same instrument, it costs nothing anywhere else. `probe()` still
       * forces if all twenty-five spots are taken, so no badge is ever lost. */
      const LOZ=LOZENGES.map(z=>[z.x-z.w/2-0.5, z.y-z.h/2-0.5, z.x+z.w/2+0.5, z.y+z.h/2+0.5]);
      const onLozenge=(cx,cy,w,h)=>LOZ.some(o=>!(cx+w<o[0]||cx-w>o[2]||cy+h<o[1]||cy-h>o[3]));
      const freeAt=(cx,cy,w,h)=>!badgeClash(cx,cy,w,h,2.6) && !onLozenge(cx,cy,w,h);
      const probe=(w,h)=>{
        if(freeAt(px,py,w,h)) return true;
        for(const d of [4.5,7,9.5]) for(let k=0;k<8;k++){
          const a=k*Math.PI/4, cx=px+Math.cos(a)*d, cy=py+Math.sin(a)*d;
          if(inCore([cx,cy])||!inFrame([cx,cy])) continue;
          if(freeAt(cx,cy,w,h)){ bpx=cx; bpy=cy; return true; }
        }
        return false;
      };
      probe(2.6+badgeXWs(list,2.6), (list.length-1)/2*5.7+2.6);
      const bs=badgeStack(bpx,bpy,list,2.6);
      noteBadge(bpx,bpy,2.6+bs.xw,bs.h,2.6);
      reserve(bpx-2.8-bs.xw,bpy-bs.h-0.2,bpx+2.8+bs.xw,bpy+bs.h+0.2,
              'the '+list.join('/')+' terminus badge');
      queueSheetEndNames(ms, bpx, bpy, bs, { C, LAB, inkOnWhite, placeLabel });
    }
  }
  // -- consolidate frame-cut termini into ONE box per exit cluster (item 5,
  //    2026-07-04): nearby cut points used to each place an independent
  //    arrow+badge+label, which just overlapped/jittered (e.g. St Ives A/B
  //    both leaving via the same Cambridge corridor, ~3mm apart). Gather every
  //    non-suppressed cut as an event, single-link-cluster events within
  //    `terminiClusterDist` mm (default 7, the old jitter threshold), then draw
  //    ONE arrow + one badge/label box per cluster: same-destination members
  //    share a row and ONE "to X" text; different destinations stack as
  //    separate rows. A cluster of one reduces to exactly the old per-route
  //    arrow+badge+label (same maths, same draw order) -- byte-identical output
  //    for any route whose cut has no neighbour within range.
  const CLD = IR.terminiClusterDist!=null ? IR.terminiClusterDist : 7;
  const events=[];
  for(const r of order){ const tr=TRIM[r]; if(!tr)continue;
    const lt=((IR.termini||{})[r])||{};
    // Which "to X" each cut carries: frame_gaps.js cutLabels() has the rule, the
    // single-tail swap (66/C2/193, 2026-07-20) and why internalRoads.terminiLiteral
    // turns it off for a drafted config (buses-data Phase 1 re-run, Chard's 95).
    const {start:startLab, end:endLab}=cutLabels(lt,tr,TL[r],IR.terminiLiteral===true);
    if(tr.endCut   && lt.end  !==false) events.push({r,cut:tr.endCut,  label:endLab});
    if(tr.startCut && lt.start!==false) events.push({r,cut:tr.startCut,label:startLab});
    if(tr.gapCuts && tr.gapCuts.length) events.push(...gapEvents(r,tr.gapCuts,CLD,{label:gapLabel(lt,tr,TL[r]),stops:tr.stopParams}));
  }
  const clusters=[];
  for(const e of events){
    const cl=clusters.find(c=>c.some(m=>Math.hypot(m.cut.p[0]-e.cut.p[0],m.cut.p[1]-e.cut.p[1])<CLD));
    if(cl && e.gap && cl.some(m=>m.r===e.r)) continue;   // a gap device beside its own route's badge adds nothing
    if(cl) cl.push(e); else clusters.push([e]);
  }
  const BS=6.6, RH=7.0;                        // badge pitch (side-by-side) / row pitch (stacked) --
                                                // badges are 3.0mm radius (6mm dia.), so pitch must
                                                // clear that or adjacent/stacked badges overlap and
                                                // hide each other (caught visually, not by the gate).
  for(const ms of clusters){
    let px=0,py=0,dx=0,dy=0;
    for(const m of ms){ px+=m.cut.p[0]; py+=m.cut.p[1]; dx+=m.cut.d[0]; dy+=m.cut.d[1]; }
    const n=ms.length; px/=n; py/=n;
    /* A CLUSTER'S OUTWARD DIRECTION CAN CANCEL TO ZERO, and nothing noticed for
     * eight weeks. The direction is the SUM of its members' cut vectors, so a
     * cluster holding two routes that leave through the same point in opposite
     * directions sums to (0,0) — and `Math.hypot(0,0)||1` is 1, so the guard that
     * looks like it handles this divides zero by one and returns zero.
     *
     * Everything downstream then multiplies by it. March's schematic has shipped
     * an exit marker reading exactly
     *     <path d="M34.09 162.73 L34.09 162.73 L34.09 162.73 Z" fill="#555"/>
     * — an arrowhead with no area, an off-map continuation a reader cannot see —
     * and the badge de-collision below was equally inert, because every candidate
     * position it tried was `bx - dx*6*k` with dx zero, i.e. the same spot eight
     * times over. That is how a 0.95mm overprint survived a search designed to
     * clear it: the search ran, and could not move.
     *
     * Falling back to "outward from the middle of the frame" is right rather than
     * merely non-zero: a frame cut is on the edge by definition, so the vector from
     * the centre to the cut genuinely points off the page, which is what the
     * arrowhead and the inboard walk-back both mean by outward. */
    let dl=Math.hypot(dx,dy);
    if(dl<1e-6){
      dx=px-(MX0+MX1)/2; dy=py-(MY0+MY1)/2; dl=Math.hypot(dx,dy);
      if(dl<1e-6){ dx=1; dy=0; dl=1; }      // a cut at the exact centre cannot happen
    }
    dx/=dl; dy/=dl;
    const nx=-dy, ny=dx;
    const cols=[...new Set(ms.map(m=>C[m.r]||'#888'))], col=cols.length===1?cols[0]:'#555';
    out(`<path d="M${(px+dx*2.6).toFixed(2)} ${(py+dy*2.6).toFixed(2)} L${(px-dx*0.5+nx*1.6).toFixed(2)} ${(py-dy*0.5+ny*1.6).toFixed(2)} L${(px-dx*0.5-nx*1.6).toFixed(2)} ${(py-dy*0.5-ny*1.6).toFixed(2)} Z" fill="${col}"/>`);
    let bx=px-dx*5, by=py-dy*5;
    // The walk-back used to happen HERE, against `aplaced` — a list of bare cluster
    // CENTRES, tested radially at 7mm. Two things were wrong with it and both are
    // the same mistake: a badge row is a box, not a point, and its size is not known
    // until `rowHalf`/`colHalf` are computed twenty lines below. So a wide row was
    // tested as though it were a solo disc, and the frame clamp that follows could
    // shove it straight back into the neighbour it had just stepped away from. It is
    // now done after both, and against the same box register every other badge pass
    // uses. See the walk-back below.
    // The cut point sits ON the frame, so a badge centred near it straddles the edge and
    // renders half-clipped ("905" printed as "05" at the right edge in St Neots v1.1).
    // Keep the whole 3.0 mm badge inside the drawing frame.
    const groups=[], gi2={};                   // same "to X" text -> one shared row
    for(const m of ms){ const k=m.label||''; if(!(k in gi2)){ gi2[k]=groups.length; groups.push({label:m.label,ms:[]}); } groups[gi2[k]].ms.push(m); }  require(_dep('exit_rows.js')).capExitRows(groups, DESIGN.exitRowsMax);   // design.exitRowsMax: see exit_rows.js
    // A row is centred on bx and spreads (n-1)/2*BS each way, so clamping the
    // CENTRE to the frame is not enough once a bundled family puts 3+ badges in
    // one row: High Wycombe's six-badge "to Loudwater & Beaconsfield" row ran
    // 13 mm off the right edge and printed over the Services panel. Widen the
    // clamp by the row's own half-width. A solo badge keeps the original 3.4 mm
    // margin exactly; a multi-badge row is pulled fully inside the frame (St Ives'
    // 2-badge "to Cambridge" row moves 2.1 mm — re-rendered at v6.8).
    // design.badgeFit: a pill is wider than the 6.0mm disc BS was sized for, so a
    // row of them at the 6.6mm pitch would overlap. Widen the pitch — and the
    // clamps derived from it — by the widest extra in THIS cluster, so a cluster
    // of ordinary discs keeps 6.6 and 3.4 exactly.
    const CXW=badgeXWs(ms.map(m=>m.r),3.0), BSx=BS+2*CXW;
    const rowHalf=Math.max(3.4, ((Math.max(...groups.map(g=>g.ms.length))-1)/2)*BSx+3.4+CXW);
    // And the SAME argument vertically, which was missed: a cluster with several
    // distinct "to X" texts draws one row per group at by ± (n-1)/2 * RH, so
    // clamping the centre alone lets the outermost row escape the frame. It had
    // happened — Huntingdon's 4-group cluster put route 9's badge at y=197.7 on a
    // frame ending at 192.2, i.e. 5.5 mm INSIDE the footer plate, where it was
    // painted and then covered. Nothing complained: badges are drawn outside the
    // map's clip group, the byte gate is deterministic, and the footer-text metric
    // skipped badge digits (dominant-baseline="central"). Clamp by the column's
    // own half-height too.
    const colHalf=Math.max(3.4, ((groups.length-1)/2)*RH+3.4);
    const clampRow=()=>{ bx=Math.min(Math.max(bx,MX0+rowHalf),MX1-rowHalf);
                         by=Math.min(Math.max(by,MY0+colHalf),MY1-colHalf); };
    clampRow();
    /* Move this row until it clears every badge already on the page, re-clamping
     * after each try — the clamp is what makes this a search rather than a single
     * test, and it is also what defeats the obvious version.
     *
     * INBOARD FIRST, along the route's own outward vector reversed, which keeps the
     * row pointing at the exit it describes. That alone was not enough and March
     * showed why: two clusters both exiting near the bottom-left corner are both
     * PINNED there by the frame clamp, so every backward step is undone on the way
     * out and five tries change nothing. Measured on the committed sheet, they sat
     * 5.05mm apart with 0.95mm of one disc under the other, and the row was unmoved
     * by the inboard search.
     *
     * So the corner's remaining freedom is used: SIDEWAYS, along the frame edge, on
     * the perpendicular this cluster already computes for its arrowhead. A row that
     * has slid along the edge still sits beside the cut it belongs to.
     *
     * Both searches are bounded and then it is forced, deliberately. An unreadable
     * badge is worse than a crowded one, and a row that has walked 30mm from its cut
     * has stopped describing that exit at all. */
    if(badgeClash(bx,by,rowHalf,colHalf,3.0)){
      const bx0=bx, by0=by;
      let done=false;
      for(let k=1;k<=5 && !done;k++){
        bx=bx0-dx*6*k; by=by0-dy*6*k; clampRow();
        done=!badgeClash(bx,by,rowHalf,colHalf,3.0);
      }
      for(let k=1;k<=4 && !done;k++) for(const s of [1,-1]){
        if(done) break;
        bx=bx0+nx*s*4*k; by=by0+ny*s*4*k; clampRow();
        done=!badgeClash(bx,by,rowHalf,colHalf,3.0);
      }
      if(!done){ bx=bx0; by=by0; clampRow(); }
    }
    aplaced.push([bx,by]);
    let bxMin=Infinity,bxMax=-Infinity,byMin=Infinity,byMax=-Infinity;
    const pendingTermini=[], clusterMarks=[];
    groups.forEach((g,gidx)=>{
      const ry=by+(gidx-(groups.length-1)/2)*RH;
      let lastX=bx; const rowMarks=[];
      g.ms.forEach((m,i)=>{ const bxi=bx+(i-(g.ms.length-1)/2)*BSx; badge(bxi,ry,m.r,3.0); lastX=bxi;
        // REGISTERED, as of 2026-08-28 (OA-147). Until now this pass drew badges and
        // told `bboxes` nothing, so the two passes that read that register — the
        // in-town terminus badges below and the guaranteed-badge pass after them —
        // could not see a single frame-cut badge and stamped straight through them.
        // Five of the seven badge overprints left on the internal sheets were one
        // 3.0mm frame-cut badge under one 2.6mm in-town one, including St Neots'
        // diagram where two of them share a centre EXACTLY.
        noteBadge(bxi,ry,3.0+CXW,3.0,3.0); { const mk=[bxi-3.2-CXW,ry-3.2,bxi+3.2+CXW,ry+3.2]; clusterMarks.push(mk); rowMarks.push(mk); } // OA-302: ownMarks / leaderFrom, see labeller.js
        bxMin=Math.min(bxMin,bxi); bxMax=Math.max(bxMax,bxi); byMin=Math.min(byMin,ry); byMax=Math.max(byMax,ry); });
      if(!g.label) return;
      // A "to X" shared by 2+ differently-coloured routes (e.g. 18 + 905 both to
      // Cambridge) is drawn in BLACK so it clearly applies to every route in the
      // cluster, not just one (Peter's ask 2026-07-20). A solo route keeps its
      // own colour.
      // ...and a solo route's colour is darkened to a legible ink first — see inkOnWhite().
      const col=g.ms.length===1?inkOnWhite(C[g.ms[0].r]||'#333'):'#111';
      // SOLO rows used to go through placeLabel anchored ON the badge centre, which
      // printed the text straight over its own badge ("65to Buckden", "905to Bedford",
      // and at the frame edge a clipped "05to Cambridge") because the badge was not
      // reserved until after the label was placed. St Neots, with five solo terminus
      // badges, made it obvious. Solo and multi rows now share the same path: reserve
      // the row's badges first, then pick a row-level spot beside/above/below them.
      {
        // MULTI-badge row: the legacy anchor-on-last-badge placement either
        // runs off the page (right candidate at the frame edge) or prints the
        // text straight over a sibling badge (the left 'end' candidate --
        // caught visually: "to Cambridge" covered B's badge; badges were
        // never reserved, so placeLabel thought the spot was clear). Reserve
        // the row's badges first, then try row-level spots (right / left /
        // above / below the WHOLE row) so text can never cover a badge.
        // Solo rows keep the legacy call below unchanged (byte-identical).
        const rx0=bx+(0-(g.ms.length-1)/2)*BSx, rx1=lastX;
        g.ms.forEach((m,i)=>{ const bxi=bx+(i-(g.ms.length-1)/2)*BSx;
          reserve(bxi-3.2-CXW,ry-3.2,bxi+3.2+CXW,ry+3.2,'the '+m.r+' frame-exit badge'); });
        const text=exitCaption(g.label), sz=2.7, w=text.length*sz*0.52;
        if(LAB){
          // v2: a destination label is the single most useful string on the sheet —
          // it is the answer to "where does this bus go?" — so it is queued at the
          // top priority and gets first pick of the space around its badge row.
          // Queued, not added: the cluster reserves a box around ALL its rows after
          // this loop, and a label whose `own` exemption is smaller than that box
          // finds every candidate blocked by its own badges. St Ives' "to Boxworth"
          // was dropped for exactly that reason on the first v2 run.
          /* design.exitDevice (plan §2.5) — one off-map continuation, drawn the
           * same way every time. The arrowhead and the badge row were already
           * consistent; the DESTINATION was not, because the free placer picks
           * whatever is cheapest per instance and "cheapest per instance" is
           * exactly what makes seven instances look like seven designs. On St
           * Ives the text sat right of the badge, left of it, above it and above-
           * left, three of the seven on leader lines.
           *
           * The device: the text goes INBOARD — on the side the route arrives
           * from, so the sheet reads destination, badge, arrowhead, off the page,
           * every time. The direction is the cluster's own outward vector
           * reversed and snapped to the nearest compass point, so it stays tied
           * to the LINE rather than to the page, and the shortlist degrades
           * ±45° then ±90° without ever crossing to the outboard side, where the
           * text would sit between the badge and the frame and read backwards.
           * No leaders: a leader on a device this short is a sign the text is in
           * the wrong place, not a way of getting it to the right one. */
          const only = DESIGN.exitDevice ? inboardKeys(-dx,-dy) : null;
          pendingTermini.push({ id:'term:'+gidx+':'+g.ms.map(m=>m.r).join('-')+'@'+bx.toFixed(1)+','+ry.toFixed(1),
            at:[(rx0+rx1)/2, ry], leaderFrom:rowMarks, text, size:sz, fill:col, priority:20, wrap:false, mustPlace:true,
            ...(EXIT_IN_PANEL?{bounds:{x0:1, y0:1, x1:297-(PRINT_SAFE!=null?PRINT_SAFE:1), y1:FOOTER_PLATE_TOP-0.4}}:LAB&&DESIGN.exitInFrame?{bounds:{x0:MX0, y0:MY0, x1:MX1, y1:MY1}}:{}), // exitInFrame (OA-561)
            ...(only?{only, leader:false}:{}), ...(DESIGN.exitAvoidsInk?{maxInk:0.02}:{}) }); // exitAvoidsInk (OA-561)
          return;
        }
        const rcands=[[rx1+3.7+CXW,ry+0.9,'start'],[rx0-3.7-CXW,ry+0.9,'end'],[bx,ry-4.4,'middle'],[bx,ry+5.4,'middle']];
        for(const [lx,ly,anc] of rcands){
          const tb = anc==='start'?lx : anc==='end'?lx-w : lx-w/2;
          const bb=[tb-0.4,ly-sz,tb+w+0.4,ly+1];
          if(IR && (bb[0]<1 || bb[2]>MX1+2)) continue;
          if(overlaps(bb)) continue;
          placed.push(bb);
          out(`<text x="${lx.toFixed(2)}" y="${ly.toFixed(2)}" font-family="Arial" font-size="${sz}" fill="${col}" text-anchor="${anc}" stroke="#fff" stroke-width="0.7" paint-order="stroke">${esc(text)}</text>`);
          break;
        }
      }
    });
    reserve(bxMin-3.5-CXW,byMin-3.5,bxMax+3.5+CXW,byMax+3.5);            // reserve, or it can't place
    // NOTE the asymmetry with the reserve above, which IS widened by CXW: `own` is
    // the label's EXEMPTION from its own badges, so widening it with the pills
    // would buy the label permission to sit on them. Measured on Ramsey: widened,
    // "to St Ives" and "to Huntingdon" both came inside and printed over the
    // ribbon (3 -> 5 defects); left alone, one of them keeps a clean spot (3 -> 4)
    // and neither is dropped, because both are mustPlace.
    if(LAB) for(const t of pendingTermini)
      LAB.add(Object.assign({own:[bxMin-3.6,byMin-3.6,bxMax+3.6,byMax+3.6], ownMarks:clusterMarks}, t));
  }
  // OA-549: a badge grid at each end of every trunk, naming every route in it (trunk_segments.js)
  if(TRUNKS) TS.placeStacks(TRUNKS.trunks, TRUNKCFG, { inFrame, inCore, badgeClash, overlaps, hit, badge, badgeXWs, noteBadge, reserve, out,
    symbols:pois.map(poiSite).filter(Boolean).map(q=>[q.x-POI_HALF,q.y-POI_HALF,q.x+POI_HALF,q.y+POI_HALF]),
    ink:new Labeller({ page:[W,H] }).stampSvg(s, (st,w)=>new Set(Object.values(C).concat(TRUNKCFG.color).map(v=>String(v).toLowerCase())).has(String(st).toLowerCase())||(w>=0.5&&rawLumHex(st)<0.62)).ink });
  for(const r of order){ const tr=TRIM[r]; if(!tr)continue;
    const closed = tr.pts.length>2 && Math.hypot(tr.pts[0][0]-tr.pts[tr.pts.length-1][0], tr.pts[0][1]-tr.pts[tr.pts.length-1][1])<2, nm=sheetEndNames(((IR.termini||{})[r])||{},tr,IR.sheetEndNames===true);
    if(!closed){
      if(!tr.endCut   && tr.pts.length>=2 && inFrame(tr.pts[tr.pts.length-1])){
        const g=badgeGroup(r,segIdxOf(tr,tr.pts.length-2));
        if(g) termBadge(tr.pts[tr.pts.length-1],r,g,nm.end); }
      if(!tr.startCut && tr.pts.length>=2 && inFrame(tr.pts[0])){
        const g=badgeGroup(r,segIdxOf(tr,0));
        if(g) termBadge(tr.pts[0],r,g,nm.start); }
    }
  }
  drawTermBadges();                            // OA-023: collect, merge, then draw
  // small route badges sprinkled along each visible line
  const bplaced=aplaced.slice();
  const badged=new Set();          // routes that got at least one badge anywhere
  const soloEligible=new Set();    // routes seen drawing ALONE (own colour, own line)
  for(const r of order){ const tr=TRIM[r]; if(!tr||tr.pts.length<2)continue;
    let acc=0, next=(IR.badgeEvery)*0.55;
    for(let i=0;i<tr.pts.length-1;i++){
      const L=Math.hypot(tr.pts[i+1][0]-tr.pts[i][0], tr.pts[i+1][1]-tr.pts[i][1]);
      while(acc+L>=next){
        const t=(next-acc)/L;
        const p=[tr.pts[i][0]+(tr.pts[i+1][0]-tr.pts[i][0])*t, tr.pts[i][1]+(tr.pts[i+1][1]-tr.pts[i][1])*t];
        next+=IR.badgeEvery;
        if(!inFrame(p))continue;
        if(inCore(p))continue;                       // coreBox: nothing inside the box
        if(inTrunk(r,tr,i))continue;                 // OA-549: a trunk's stacks name it
        // On a bundled corridor only the group leader badges, and it badges the
        // WHOLE stack; a sibling that has left the bundle badges its own branch.
        const grp=badgeGroup(r,segIdxOf(tr,i));
        if(!grp)continue;
        if(grp.length===1) soloEligible.add(r);
        // the group's extra width has to be known BEFORE the draw, because the two
        // tests below decide whether this spot gets a badge at all.
        const gxw=badgeXWs(grp,2.4);
        if(bplaced.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<9+gxw))continue;
        const gh=grp.length===1?2.3:(grp.length-1)/2*5.3+2.3;
        if(overlapsRound([p[0]-2.3-gxw,p[1]-gh,p[0]+2.3+gxw,p[1]+gh]))continue;   // a symbol is a disc (OA-470)
        bplaced.push(p); const bs=badgeStack(p[0],p[1],grp,2.4);
        noteBadge(p[0],p[1],2.4+bs.xw,bs.h,2.4);
        for(const g of grp) badged.add(g);
        reserve(p[0]-2.5-bs.xw,p[1]-bs.h-0.1,p[0]+2.5+bs.xw,p[1]+bs.h+0.1,
                'the '+grp.join('/')+' route badge');
      }
      acc+=L;
    }
  }
  // ---- GUARANTEED badge for a line whose colour no longer identifies it ------
  // Rung 3 (corridorPalette) deliberately gives several drawn lines one colour,
  // and a rung-1 family that diverges does the same on its branches. The normal
  // pass drops a badge rather than overlap something — fine when colour still
  // says which route this is, fatal when it doesn't. So for those lines only,
  // place one badge regardless of collision: an unidentifiable line is a worse
  // defect than a crowded one. Gated on the keys, so no existing town changes.
  if(CPAL || CORR){
    for(const r of order){
      if(badged.has(r)) continue;
      const shared = colourShared(r) || (CORR && CORR.lead[r] && !CORR.style[CORR.lead[r]] && soloEligible.has(r)); // a styled family's colours still identify it
      if(!shared) continue;
      const tr=TRIM[r]; if(!tr||tr.pts.length<2) continue;
      // walk to the mid-point of the drawn line, then outwards, for the first
      // spot that is on the page and outside the core box
      const segs=[]; let tot=0;
      for(let i=0;i<tr.pts.length-1;i++){
        const L=Math.hypot(tr.pts[i+1][0]-tr.pts[i][0], tr.pts[i+1][1]-tr.pts[i][1]);
        if(L){ segs.push({i,L,at:tot+L/2}); tot+=L; } }
      if(!segs.length) continue;
      segs.sort((a,b)=>Math.abs(a.at-tot/2)-Math.abs(b.at-tot/2));
      // TWO PASSES, AND THE GUARANTEE IS UNCHANGED. This pass exists because an
      // unidentifiable line is a worse defect than a crowded one, so it has always
      // placed its badge regardless of collision — but it took the FIRST spot on the
      // list and never asked whether a later one was clear, which is a different
      // thing from being willing to force. Measured 2026-08-28 on High Wycombe: it
      // stamped a 3-badge stack and a 2-badge stack 0.6mm apart, interleaved, and a
      // reader can identify NEITHER line — 8 of the board's overprints, from the one
      // pass whose whole purpose is to make a line identifiable. So: prefer a spot
      // that clashes with no badge already drawn; if there is no such spot, fall
      // through and force exactly as before. Nothing that got a badge stops getting
      // one, which is the property this pass is here to hold.
      let done=false;
      for(const avoid of [true,false]){
        if(done) break;
        for(const s of segs){
          const p=[(tr.pts[s.i][0]+tr.pts[s.i+1][0])/2, (tr.pts[s.i][1]+tr.pts[s.i+1][1])/2];
          if(!inFrame(p)||inCore(p)||inTrunk(r,tr,s.i)) continue;
          const grp=badgeGroup(r,segIdxOf(tr,s.i)) || [r];
          if(avoid){
            // Badges against badges, as drawTermBadges() does (this claimed the wider set until 2026-08-30 and
            // never used it); the second pass still forces, so a line that needs identifying still gets a badge.
            const gxw=badgeXWs(grp,2.4), gh=(grp.length-1)/2*5.3+2.3;
            if(badgeClash(p[0],p[1],2.4+gxw,gh,2.4)) continue;
            // Nor, by its drawn extent, on the anchor's own name (OA-531): High Wycombe Town Centre's 102/103/104/
            // 105/M40/X74 stack printed over "Oxford Street" at five badgeEvery pitches of six. Forcing is unchanged.
            if(ANCHOR_BOX && p[0]-2.4-gxw<ANCHOR_BOX[2] && p[0]+2.4+gxw>ANCHOR_BOX[0] && p[1]-gh-0.1<ANCHOR_BOX[3] && p[1]+gh+0.1>ANCHOR_BOX[1]) continue;
          }
          const bs=badgeStack(p[0],p[1],grp,2.4);
          noteBadge(p[0],p[1],2.4+bs.xw,bs.h,2.4);
          for(const g of grp) badged.add(g);
          bplaced.push(p); reserve(p[0]-2.5-bs.xw,p[1]-bs.h-0.1,p[0]+2.5+bs.xw,p[1]+bs.h+0.1,
                                   'the '+grp.join('/')+' identifying badge');
          done=true; break;
        }
      }
    }
  }
}

// ---- internalCorridors: divergence report (no SVG output; CORR-gated) -------
// Bundling asserts that a family runs together. The geometry keeps that honest
// by itself — members separate where they diverge, because nothing merged their
// coordinates — but a family whose members only share half their length is a bad
// bundle even so: most of the sheet is then two SAME-COLOURED lines going
// different ways, which is worse than two colours. Measure it and say so.
//
// The measure is the SAME one complexity_score.js uses to PROPOSE a family:
// mutual overlap of ~111 m cells on the raw matched lat/lon paths, warn below
// 0.6 (its --overlap default). The tool that suggests a bundle and the tool that
// draws it must not disagree about what "co-running" means.
//
// Two measures were tried first and are wrong; recording them so they are not
// re-invented. (a) The lane-bundling test (CORUN / corridor.dist 2.4 mm ≈ 65 m
// at map scale) is right for "should these share a casing" but far too generous
// here — in a dense core it makes almost every route a neighbour of every other.
// (b) Page-space coincidence of the DRAWN lines is circular: bundling is exactly
// what removes the lane offset between members, so measuring after it inflates
// every family towards 1.0 (two unrelated High Wycombe routes read 0.70).
if((CORR || CPAL || TRUNKS) && RP && RP.routes){
  const CELL=0.001;                                   // ~111 m of latitude
  let laMin=90, laMax=-90;
  for(const k of Object.keys(RP.routes)) for(const p of (RP.routes[k].pts||[])){
    if(p[0]<laMin)laMin=p[0]; if(p[0]>laMax)laMax=p[0]; }
  const cellLo = CELL/Math.cos((laMin+laMax)/2*Math.PI/180);
  const cellsOf = r => { const e=RP.routes[r]; if(!e||!e.pts||e.pts.length<2) return null;
    const s=new Set(); for(const p of e.pts) s.add(Math.floor(p[0]/CELL)+','+Math.floor(p[1]/cellLo));
    return s; };
  const rep={ town:RJ.town, measure:'mutual 111m-cell overlap of the matched paths (as complexity_score.js --overlap)',
    sharedMin:0.6, families:[] };
  for(const lead of Object.keys(CORR ? CORR.fam : {})){
    const fam=CORR.fam[lead], cells={}, members=[];
    for(const m of fam) cells[m]=cellsOf(m);
    for(const m of fam){ const A=cells[m];
      if(!A){ members.push({route:m, drawn:false}); continue; }
      // worst pairwise overlap against the family: a member has to co-run with
      // EVERY sibling, not just the one it happens to share a street with
      let worst=1, worstWith=null;
      for(const o of fam){ if(o===m||!cells[o])continue;
        let inter=0; for(const c of A) if(cells[o].has(c)) inter++;
        const f=inter/A.size; if(f<worst){ worst=f; worstWith=o; } }
      members.push({ route:m, drawn:true, cells:A.size,
        sharedFraction:+worst.toFixed(3), weakestAgainst:worstWith });
    }
    const weak=members.filter(x=>x.drawn && x.sharedFraction<rep.sharedMin).map(x=>x.route);
    rep.families.push({ lead, routes:fam, members, weakMembers:weak });
    console.log('  corridor '+fam.join('/')+(CORR.style[lead]?' ('+CORR.style[lead].kind+', colours kept)':'')+'  '+members.map(x=>x.route+' '
      +(x.drawn?Math.round(x.sharedFraction*100)+'%':'not drawn')).join('  '));
    if(weak.length && !CORR.style[lead]) console.error('CORRIDOR WARNING '+fam.join('/')+': '+weak.join(', ')
      +' co-run with the family over <'+Math.round(rep.sharedMin*100)+'% of their route — the rest '
      +'is now a second same-coloured line going somewhere else, which is worse than two colours. '
      +'Reconsider this bundle.');
  }
  // ---- rung 3: what the colour scheme now says ------------------------------
  // With corridorPalette the palette no longer identifies a route, so the honest
  // number to report is DISTINCT COLOURS, not lines — that is the ~12 ceiling
  // the whole ladder exists to respect. complexity_score.js counts the same way.
  const drawnRoutes=order.filter(r=>TRIM && TRIM[r] && TRIM[r].pts && TRIM[r].pts.length>=2);
  const distinct=new Set(drawnRoutes.map(r=>C[r])).size;
  rep.colours={ drawnLines:drawnRoutes.length, distinctColours:distinct,
    ambiguity:+(distinct?drawnRoutes.length/distinct:0).toFixed(2),
    corridorPalette:!!CPAL };
  if(CPAL){
    // A colour group makes a WEAKER claim than a bundle — "these lines are the
    // same corridor", not "these lines are one line" — so it is measured the same
    // way and judged by a lower bar. Half is the bar with a meaning: below it,
    // MOST of each line is going somewhere else, and a reader following the hue is
    // wrong more often than right. Between 0.5 and the bundle's 0.6 the group is
    // thin and worth looking at on the sheet, which is why the numbers print on
    // every build rather than only when something trips (Phase 7, item 3).
    // Nothing here draws: measured after the artwork, reported beside it.
    rep.colourShareMin=0.5;
    rep.colourGroups=Object.keys(CPAL.fam).map(lead=>{
      const grp=CPAL.fam[lead], cells={};
      for(const m of grp) cells[m]=cellsOf(m);
      const members=grp.map(m=>{ const A=cells[m];
        if(!A) return {route:m, drawn:false};
        let worst=1, worstWith=null;
        for(const o of grp){ if(o===m||!cells[o]) continue;
          let inter=0; for(const c of A) if(cells[o].has(c)) inter++;
          const f=inter/A.size; if(f<worst){ worst=f; worstWith=o; } }
        return {route:m, drawn:true, cells:A.size, sharedFraction:+worst.toFixed(3), weakestAgainst:worstWith};
      });
      const weak=members.filter(x=>x.drawn && x.sharedFraction<rep.colourShareMin).map(x=>x.route);
      console.log('  colour group '+grp.join('/')+'  '+members.map(x=>x.route+' '
        +(x.drawn?Math.round(x.sharedFraction*100)+'%':'not drawn')).join('  '));
      if(weak.length) console.error('CORRIDOR WARNING colour group '+grp.join('/')+': '+weak.join(', ')
        +' share the corridor over less than half their length, so most of each line wears a hue that '
        +'belongs to a route going somewhere else. Give it its own hue, or drop it from corridorPalette.');
      return {lead, routes:grp, members, weakMembers:weak};
    });
    // The check that matters most for rung 3. corridorPalette does not, on its
    // own, reduce how many colours a town uses — it makes the SHARING MEANINGFUL.
    // High Wycombe v1.0's real disease was 12 hues spread arbitrarily over 31
    // routes: colour repeated, but repeated at random. So flag any hue used by
    // two DIFFERENT corridor groups — an accidental clash, which reads to a
    // reader exactly like a corridor and is not one.
    const grpOf=r=>(CPAL.lead[r]) || (CORR&&CORR.lead[r]) || r;
    const byColour={};
    for(const r of drawnRoutes){ (byColour[C[r]]=byColour[C[r]]||new Set()).add(grpOf(r)); }
    const clashes=Object.keys(byColour).filter(c=>byColour[c].size>1)
      .map(c=>({colour:c, groups:[...byColour[c]]}));
    rep.colourClashes=clashes;
    for(const cl of clashes) console.error('CORRIDOR WARNING colour '+cl.colour+' is shared by '
      +'unrelated groups ('+cl.groups.join(', ')+') — a reader will read them as one corridor. '
      +'Give each corridor its own hue, or group them in corridorPalette.');
  }
  if(TRUNKS) rep.trunks=TS.trunkReport(TRUNKS.trunks, r=>laneKey(r));   // OA-549: S6 checks each stack against its trunk
  fs.writeFileSync(DIR+'/corridors_report.json', JSON.stringify(rep,null,2));
  console.log('corridors: '+rep.families.length+' bundled famil'+(rep.families.length===1?'y':'ies')
    +(CPAL?', '+Object.keys(CPAL.fam).length+' colour group(s)':'')
    +' — '+drawnRoutes.length+' lines in '+distinct+' colours; corridors_report.json written');
  if(distinct>12) console.error('CORRIDOR WARNING '+distinct+' distinct colours still exceeds the ~12 '
    +'usable colour-blind-safe hues — colour cannot identify a line. Group more corridors '
    +'(corridorPalette) or curate more services.');
}

// ---- internalDiagram: one-way loop arrows + interchange lozenges (ID-gated) --
if(ID && IR && TRIM){
  // direction-of-travel arrowheads along a one-way loop route (e.g. a town
  // circular): the diagram abstracts geography away, so travel direction must
  // be shown explicitly — the hand-drawn leaflet does exactly this.
  const AEV = ID.loopArrowEvery!=null ? ID.loopArrowEvery : 34;
  for(const r of (ID.loopArrows||[])){ const tr=TRIM[r]; if(!tr||tr.pts.length<2)continue;
    let acc=0, next=AEV*0.5;
    for(let i=0;i<tr.pts.length-1;i++){
      const a2=tr.pts[i], b2=tr.pts[i+1];
      const L=Math.hypot(b2[0]-a2[0],b2[1]-a2[1]); if(!L){continue;}
      while(acc+L>=next){
        const t=(next-acc)/L; next+=AEV;
        const p=[a2[0]+(b2[0]-a2[0])*t, a2[1]+(b2[1]-a2[1])*t];
        if(!inFrame(p)) continue;
        const ux=(b2[0]-a2[0])/L, uy=(b2[1]-a2[1])/L, px2=-uy, py2=ux, ah=2.0, aw=1.35;
        out(`<path d="M${(p[0]+ux*ah).toFixed(2)} ${(p[1]+uy*ah).toFixed(2)}L${(p[0]-ux*ah*0.45+px2*aw).toFixed(2)} ${(p[1]-uy*ah*0.45+py2*aw).toFixed(2)}L${(p[0]-ux*ah*0.45-px2*aw).toFixed(2)} ${(p[1]-uy*ah*0.45-py2*aw).toFixed(2)}Z" fill="${C[r]||'#333'}" stroke="#fff" stroke-width="0.35"/>`);
      }
      acc+=L;
    }
  }
  // interchange lozenges — tube-style station boxes (Bus Station, Park & Ride).
  // Positioned, measured, warned about and RESERVED in the claim phase, far above;
  // this paints them, on top of the lines they mark.
  for(const L of LOZENGES){
    out(`<rect x="${(L.x-L.w/2).toFixed(2)}" y="${(L.y-L.h/2).toFixed(2)}" width="${L.w.toFixed(2)}" height="${L.h.toFixed(2)}" rx="${(L.h/2).toFixed(2)}" fill="${L.fill}" stroke="#fff" stroke-width="0.7"/>`);
    out(`<text x="${L.x.toFixed(2)}" y="${(L.y+L.sz*0.36).toFixed(2)}" font-family="Arial" font-weight="bold" font-size="${L.sz}" fill="#fff" text-anchor="middle">${esc(L.label)}</text>`);
  }
}

// ---- road-name labels ----
if(IR && SKEL){
  // labels along the USED road geometry (length-weighted centroid + axial mean
  // angle per road name); roadLabelInclude forces a road in (from roads_geo if
  // no bus uses it), roadRename maps OSM names to display names.
  const {agg,incl,ren}=roadNameAgg();
  const names=Object.entries(agg).sort((a,b)=>b[1].len-a[1].len);
  const chosen=[];
  for(const e of names){ if(incl.includes(e[0])) chosen.push(e); }
  for(const e of names){ if(chosen.length>=IR.roadLabelMax)break; if(!chosen.includes(e)) chosen.push(e); }
  if(process.env.DBG_LABELS) console.error('chosen ('+chosen.length+'/'+IR.roadLabelMax+'): '+chosen.map(e=>e[0]).join(', '));
  for(const [n,a] of chosen){
    // A name pinned before the badges prints where it was reserved; one that found
    // no room then gets the ordinary pass, so a pin never loses a name that would
    // otherwise have printed.
    let r=ROAD_PINNED.get(n); const pinned=!!(r&&r.ok);
    if(!pinned) r=placeRoadName(n,a,ren);
    if(r.ok) out(r.svg);
    if(process.env.DBG_LABELS) console.error('  '+(pinned?'pinned  ':r.ok?'placed  ':'SKIP('+(r.anyInFrame?'overlap':'off-frame')+')')+' '+n);
  }
} else {
// classic: group stops by road (from stop names), label along route direction
const roadSuffix=/(Road|Way|Lane|Street|Drive|Hill|Rise)$/;
const roadGroups={};
for(const a in atco2name){ if(!atco2ll[a]||!a.startsWith(PREFIX))continue;
  let nm=(atco2name[a]||'').replace(/\s*\(.*?\)/g,'').trim();
  const m=nm.match(roadSuffix); if(!m)continue;
  // road name = trailing two words ending with suffix
  const parts=nm.split(' '); const road=parts.slice(Math.max(0,parts.length-2)).join(' ');
  (roadGroups[road]=roadGroups[road]||[]).push(a);
}
// orientation lookup from the orientation route (town circular / longest route)
const ORISEQ = routes[ORI]||[];
const loop=ORISEQ.map(a=>(atco2ll[a]||baseOv[a]||(routeOv[ORI]&&routeOv[ORI][a]))?rpos(ORI,a):null);
function dirAt(xy){ let best=1e9,ang=0; for(let i=0;i<loop.length-1;i++){ if(!loop[i]||!loop[i+1])continue;
  const mx=(loop[i][0]+loop[i+1][0])/2,my=(loop[i][1]+loop[i+1][1])/2; const d=Math.hypot(mx-xy[0],my-xy[1]);
  if(d<best){best=d;ang=Math.atan2(loop[i+1][1]-loop[i][1],loop[i+1][0]-loop[i][0]);}} return ang; }
const roads=Object.entries(roadGroups).filter(([r,as])=>as.length>=2)
  .sort((a,b)=>b[1].length-a[1].length).slice(0,9);
for(const [road,as] of roads){
  const xys=as.map(a=>XYS(a)); const cx=xys.reduce((s,p)=>s+p[0],0)/xys.length, cy=xys.reduce((s,p)=>s+p[1],0)/xys.length;
  let ang=dirAt([cx,cy])*180/Math.PI; if(ang>90)ang-=180; if(ang<-90)ang+=180;
  const w=road.length*2.5*0.5, b=[cx-w/2-1,cy-2,cx+w/2+1,cy+2];
  if(overlaps(b))continue; reserve(...b);
  out(`<text x="${cx.toFixed(2)}" y="${cy.toFixed(2)}" font-family="Arial" font-size="2.5" fill="#666" text-anchor="middle" transform="rotate(${ang.toFixed(1)} ${cx.toFixed(2)} ${cy.toFixed(2)})" stroke="#fff" stroke-width="0.8" paint-order="stroke">${esc(road)}</text>`);
}
}

// POIs (on top of lines)
{ placeOptIns(); pois.forEach(poiMark); const note=seatStranded(); if(note) process.stderr.write(note+GUARD_NL);
  if(LMR) fs.writeFileSync(DIR+'/landmarks.json', JSON.stringify(landmarkReport(LMR, LMB, pois.filter(p=>POI_DRAWN.has(p)), pois.filter(p=>!POI_DRAWN.has(p) && poiCulled.get(p.cat+':'+p.name)===undefined)),null,2)); }

// ---- map notes — drawn here, on top of the map; CLAIMED far above ----------
// The layout, the wrap, the footer warning and the reservation all happened in the
// claim phase. This pass only paints, so the box that was reserved and the glyphs
// that are drawn cannot disagree — the same reason labeller.js renders its own text.
for(const m of MAPNOTES) for(const r of m.rows){
  out(`<text x="${m.x.toFixed(2)}" y="${r.ly.toFixed(2)}" font-family="Arial" font-size="${m.sz}" font-style="italic" fill="${m.n.color||'#333'}" text-anchor="${m.anc}" stroke="#fff" stroke-width="0.7" paint-order="stroke">${esc(r.ln)}</text>`);
}

// ---- terminus destination badges (opt-in: routes.json "internalTermini":true + "terminiLabels") ----
// For each route that leaves town, put a route badge + "to <dest>" at the endpoint farthest
// from the central interchange (the out-of-town end). Absent config => no output (byte-identical).
// (internalRoads replaces this with frame-cut arrows above.)
if(RJ.internalTermini && !IR){ const TL=RJ.terminiLabels||{};
  const anc=(atco2ll[ANCHOR]||baseOv[ANCHOR])?XYS(ANCHOR):null;
  const tplaced=[];                         // placed terminus badge centres (avoid overlap)
  for(const r of order){ if(!TL[r]||!rseq[r]||rseq[r].length<2)continue; const sq=rseq[r];
    const e0=rpos(r,sq[0]), e1=rpos(r,sq[sq.length-1]);
    const endFirst = anc && Math.hypot(e0[0]-anc[0],e0[1]-anc[1])>Math.hypot(e1[0]-anc[0],e1[1]-anc[1]);
    const k = endFirst?0:sq.length-1; let p=(endFirst?e0:e1).slice();
    // nudge off any nearby already-placed terminus, perpendicular to the last segment
    const adj = rpos(r, sq[k===0?1:sq.length-2]);
    const dx=p[0]-adj[0], dy=p[1]-adj[1], L=Math.hypot(dx,dy)||1, nx=-dy/L, ny=dx/L;
    const txw=badgeXW(r,3.0);
    let t=0; while(tplaced.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<6.5+txw) && t<8){ p=[p[0]+nx*4, p[1]+ny*4]; t++; }
    tplaced.push(p);
    badge(p[0],p[1],r,3.0); placeLabel(p[0],p[1],exitCaption(TL[r]),2.7,inkOnWhite(C[r]||'#333'),false,null); }
}

// ---- resolve labelPos:"auto" ------------------------------------------------
// LAST of the claim phase, and that ordering is the whole of it. An auto feature
// label has to know where the POI symbols, terminus badges, route badges, map notes
// and page devices ended up — resolving it in the early reserve pass (the first cut)
// put Beaconsfield's A355 on a symbol and cost the schematic a road name, because at
// that point none of those had claimed anything. Here everything has, and the ink is
// the finished drawing. It still runs BEFORE the point-label solve, so the box it
// takes is one the map labels then work around, exactly as labelReserve's does.
for(const f of FEATURES){
  if(!isAuto(f)) continue;
  const ov=featOv(f); if(ov.hide || (ov.label&&ov.label.hide)) continue;
  const lov=ov.label||{}; const txt=lov.text!=null?lov.text:f.label;
  if(!txt) continue;
  const got = autoFeatureLabel(f, txt, f.labelSize||4);
  if(got){ AUTOPOS[f.key]=got; reserve(...got.box,'the "'+txt+'" feature label'); }
  else refuse('feature: label "'+txt+'" is set to labelPos:"auto", but no spot along its '
    +'drawn ink is both clear of other ink and big enough for the name — it was not drawn. '
    +'Shorten the label, or place it by hand with labelPos:{x,y}.');
}

// ---- labels.engine:"v2": solve and draw every queued point label at once ------
// This is the two-phase draw. Everything above has finished claiming space —
// route ribbons, casings, the river and railway, POI symbols, route badges, stop
// ticks, road names, map notes, the core box, the panel and the footer plate — so
// the placer is working against the finished drawing rather than against a partial
// list of text boxes. The ink comes off the SVG this file has already built, which
// cannot drift from what is drawn the way a parallel bookkeeping list would.
if(LAB){
  const palette=new Set(Object.values(C||{}).map(v=>String(v).toLowerCase()));
  LAB.stampSvg(s, (stroke,w)=> palette.has(stroke) || (w>=1.2 && rawLumHex(stroke)<0.62));

  /*
   * Find the north arrow a blank corner.
   *
   * This has to happen HERE, between stamping the ink and solving the labels: any
   * earlier and there is no ink to avoid, any later and the labels have already
   * taken the blank space. So the arrow gets first pick of whatever is empty, and
   * the labels then work around it — which is the right order, because the arrow
   * can go anywhere and a label cannot.
   *
   * "Anywhere" is not quite true: a compass belongs at the edge of a sheet, not
   * floating in the middle of it, so among the positions that are completely
   * clear of ink and of every reserved box the one nearest a frame corner wins.
   * A configured {x,y} is honoured when it is clear — a town that has hand-placed
   * its arrow keeps it — and overruled, with a note, when it is not.
   */
  // A SECOND, broader occupancy just for these searches. LAB.ink is deliberately
  // narrow — route ribbons and dark features, the things a label must not sit
  // on — and by that measure the River Great Ouse is empty space, which is how
  // the first cut of this parked St Neots' compass in the middle of the river.
  // For a page device, anything drawn counts except the two pale road tiers,
  // which cover the whole sheet and would leave nowhere at all. Built lazily and
  // shared, because stamping the whole SVG a second time is not free.
  let NAV = null;
  const nav = ()=>{
    if(NAV) return NAV;
    const paleRoads = new Set([ (IR&&IR.skeleton)||'#e4e4e4', (IR&&IR.contextColor)||'#f0f0f0' ]
      .map(v=>String(v).toLowerCase()));
    NAV = new Labeller({ page:[297,210] });
    NAV.stampSvg(s, (stroke,w)=> w>=1.2 && stroke!=='none' && !paleRoads.has(stroke)
      && stroke!=='#fff' && stroke!=='#ffffff');
    return NAV;
  };
  /*
   * The blank-space search, shared by every free-floating page device.
   *
   * `boxOf(x,y)` is the device's whole footprint at that anchor. Returns the
   * clear position nearest a frame corner, or null if the sheet has none. A
   * preferred {x,y} is honoured when it is clear enough (`tol`), so a town that
   * has hand-placed a device keeps it, and is overruled otherwise.
   *
   * Written for the compass; the scale bar is the second caller, which is why it
   * is a function rather than the inline loop it started as.
   *
   * `veto(b)` — an EXTRA obstacle the search knows nothing about, optional and
   * absent for both original callers, so their answers are byte-identical. It
   * exists because the compass is sited BEFORE the labels are solved (which is
   * right — see north_arrow.js's header) and re-sited afterwards if one landed on
   * it, and at that second moment the placed label boxes are the thing to avoid.
   * They are not in `LAB.hard`, which holds what was reserved, not what was
   * placed.
   */
  const spotSearch = (boxOf, wantX, wantY, tol, veto)=>{
    const clearAt = (bx,by)=>{ const b=boxOf(bx,by);
      if(b[0]<MX0+1||b[2]>MX1-1||b[1]<MY0+1||b[3]>MY1-1) return null;
      if(LAB.hard.any(b)) return null;
      if(veto && veto(b)) return null;
      return nav().ink.cover(b); };
    const want = (wantX!=null) ? clearAt(wantX, wantY) : null;
    if(wantX!=null && want!==null && want<=tol) return { x:wantX, y:wantY, auto:false, want };
    const cnr=[[MX0,MY0],[MX1,MY0],[MX0,MY1],[MX1,MY1]];
    let best=null;
    for(let by=MY0+2; by<=MY1-2; by+=1) for(let bx=MX0+2; bx<=MX1-2; bx+=1){
      const cov = clearAt(bx,by);
      if(cov===null || cov>0) continue;
      const d = Math.min(...cnr.map(c=>Math.hypot(bx-c[0],by-c[1])));
      if(!best || d<best.d-1e-9) best={bx,by,d};
    }
    return best ? { x:best.bx, y:best.by, auto:true, want } : { x:null, y:null, auto:false, want };
  };
  if(NORTH.on) NORTH.site(spotSearch, reserve, m=>process.stderr.write(m));
  if(SCALE_BAR_ON) drawScaleDevice(spotSearch);
  // A silent dry run of the panel gives its endY; the real call below repeats its stderr.
  if(EXIT_IN_PANEL){ const say=process.stderr.write; let P=null; process.stderr.write=()=>true;
    try { P=drawServicesPanel(panelDeps(()=>{})); } finally { process.stderr.write=say; }
    LAB.block([197,0,297,(P && P.endY!=null ? P.endY : 210)+3],'the services panel'); }
  if(process.env.DBG_LABELS) for(const r of LAB.solve()){
    console.error('  '+(r.placed?'placed':'UNPLACED').padEnd(9)
      +(r.placed?(r.pos||'fixed').padEnd(6)+(r.leader?'leader ':'       '):'      ')
      +'at '+(r.it.at?r.it.at.map(v=>v.toFixed(1)).join(','):'-').padEnd(14)
      +(r.placed?'-> '+r.x.toFixed(1)+','+r.y.toFixed(1)+'  ':'')+r.it.text);
  }
  out(LAB.svg());
  // ...and is ink the place index must stop at (whatBlocksInk reads `placed`).
  if(EXIT_IN_PANEL) for(const r of LAB.solve())
    if(r.placed && r.b && /^term:/.test(r.id) && r.b[2] > MX1+2) reserve(r.b[0], r.b[1], r.b[2], r.b[3], 'an exit caption');
  /* THE COMPASS GETS A SECOND LOOK, NOW THAT THE LABELS ARE DOWN (OA-124).
   *
   * `site()` runs before the solve and takes the blank corner nearest a frame
   * edge, and north_arrow.js's header defends that ordering: the arrow can go
   * anywhere and a label cannot, so the arrow should pick first. What it cannot
   * see from there is a `mustPlace` destination caption, which is costed heavily
   * for entering a reserved box and never DROPPED for it — a destination is the
   * answer to the question the sheet exists to answer. So the arrow claims the
   * corner, and "to Chatteris" is printed straight through the N anyway, which is
   * the collision OA-124 has carried on Ely Co-op internal since 2026-08-27 and
   * the one moving Beaconsfield's note block produces a second time.
   *
   * Nothing here overrules the first pass. It fires only when a label has actually
   * landed on the arrow, it searches with those label boxes vetoed, and it moves
   * only if a clear spot exists — so a saturated sheet keeps exactly the output it
   * has today, and a hand-pinned arrow is never moved at all. */
  if(NORTH.on){
    const LB = LAB.solve().filter(r=>r.placed && r.b).map(r=>r.b);
    const hitsLabel = b => LB.some(o=>!(b[2]<o[0]||b[0]>o[2]||b[3]<o[1]||b[1]>o[3]));
    NORTH.resite((boxOf,wx,wy,tol)=>spotSearch(boxOf,wx,wy,tol,hitsLabel),
                 hitsLabel, m=>process.stderr.write(m));
  }
  // OA-437 A1: the searched notes, now that the river, the labels and the exit captions are all down.
  { const LB = LAB.solve().filter(r=>r.placed && r.b).map(r=>r.b);
    placeSearchedNotes({ notes:SEARCHED_NOTES, frame:{x0:MX0,y0:MY0,x1:MX1,y1:MY1}, footerTop:FOOTER_PLATE_TOP, svg:s, IR, Labeller, esc, reserve, overlaps,
      measure:(ln,z)=>FONT.textWidth(ln,z,false), labelBoxes:LB, warn:m=>process.stderr.write(m) }).forEach(out); }
  // design.exitDevice: a continuation that could not take any of its five inboard
  // positions took a foreign one instead, and that is the sheet quietly going back
  // to seven designs. Nothing measures it — the text IS placed and it is not over
  // ink — so say so, and name the remedy, which is space around the badge row
  // (terminiClusterDist, or a shorter destination), never a per-town nudge.
  if(DESIGN.exitDevice){
    const off=LAB.solve().filter(r=>r.placed && r.offDevice && /^term:/.test(r.id));
    if(off.length) process.stderr.write('exitDevice: '+off.length+' continuation'+(off.length>1?'s':'')
      +' could not take an inboard position and sits outboard ('
      + off.map(r=>'"'+r.it.text+'" '+r.pos).join(', ') + '). Make room by the badge row.\n');
  }
  // A label the placer could not fit leaves NO trace in the SVG, which is why the
  // Phase 0 baseline could not measure silent drops at all. Write them down.
  //
  // WRITTEN AFTER THE INDEX PASS, NOT HERE (2026-08-30, OA-078). The list this
  // file reports is "what the sheet does not say", and since the index pass a
  // label with no room for its name can still be identified by a number. Reporting
  // the pre-index list would name things the sheet now DOES say, and reporting only
  // the post-index list without saying so would quietly shrink a ratcheted measure.
  // Both are written, both are named on stderr, and the index needs the panel's
  // bottom edge to know how many rows it can hold — so the whole report moves to
  // after drawServicesPanel(). See writeLabelReports() near the foot of this file.
}

// title
// Title colour defaults to the orientation route's colour, as it always has.
// `internalTitleColor` overrides it — needed once a town colours by CORRIDOR
// (rung 3), because the orientation route then wears a shared corridor hue that
// has nothing to do with the sheet's identity (High Wycombe's title turned red
// when 32A joined the Booker–Micklefield corridor). Absent => byte-identical.
out(`<text x="6" y="16" font-family="Arial" font-weight="bold" font-size="11" fill="${RJ.internalTitleColor||C[ORI]}">Buses within ${esc(RJ.town)}</text>`);
// The subtitle carries the DATA's validity (routes.json `validFrom`), which is a
// different claim from the footer's cross-check date — see CHECKED_AT above. It
// fell back to a hardcoded 'June 2026' until 2026-08-28, the same fault as the
// footer's: a literal in the generator is identical on every map it draws, so it is
// wrong everywhere but where it was written. Absent => draw no subtitle at all
// rather than a confident wrong month. Byte-identical on all 20 maps, every one of
// which sets validFrom; this only changes what a map that FORGETS it would say.
if(RJ.validFrom) out(`<text x="6" y="23" font-family="Arial" font-size="5" fill="#444">(from ${esc(RJ.validFrom)})</text>`);
for(const f of FEATURES) drawFeatureLabel(f);
if(POINTER) out(POINTER.svg);                   // last on the map, so nothing paints over it

// ---------- right service panel ----------
// The whole right-hand column is in services_panel.js: the Services list in its
// four layouts, the pictogram Key, the frequency-tier rows and the fare note. It
// draws through `out` and returns nothing — no name it declares is read below.
const PANEL = drawServicesPanel(panelDeps(out));

/* ---- THE NUMBERED PLACE INDEX (2026-08-30, OA-078) -------------------------
 *
 * 288 labels across the 52 committed sheets could not be placed, and every one of
 * them left its ICON on the map: an anonymous trolley, an anonymous mortarboard,
 * a park with no name. The reader cannot tell what it is and cannot tell that
 * anything is missing either, which is why this was invisible for a month and why
 * `unplaced.json` had to be invented to see it at all.
 *
 * `labeller.js`'s indexPass() offers each of them a NUMBER instead of its name,
 * placed by the same solver against the same ink, and hands back the rows to
 * print. This block prints them, in the panel column under whatever the Services
 * panel finished with. It is the "somewhere for a displaced name to go" that
 * OA-176 said the badge-avoidance widening needed before it could pay.
 *
 * HOW MANY IT ASKS FOR IS THE SPACE IT HAS, and that is deliberate. High Wycombe
 * drops 53 names on one sheet and no A4 panel column holds 53 rows; a block that
 * silently listed the first 20 would read as a complete index and be a lie. So the
 * capacity is measured, the pass is asked for exactly that many, and the remainder
 * is named on stderr as a count — which is a sheet saying out loud that it is the
 * wrong size, and the argument OA-089 (a multi-sheet town) has been waiting for.
 *
 * `design.placeIndex:false` turns it off for a map that would rather keep the
 * whitespace. Nothing else changes: a sheet with no dropped labels emits not one
 * byte of this. */
const PIDX = DESIGN.placeIndex;
const IDXROWS = [];
if(LAB && PIDX!==false && PANEL && PANEL.endY!=null){
  const cfg = (PIDX && typeof PIDX==='object') ? PIDX : {};
  const SZ = cfg.size!=null ? cfg.size : 2.5;         // the index row's type size
  const PITCH = cfg.pitch!=null ? cfg.pitch : SZ*1.36;
  const HEADSZ = cfg.headSize!=null ? cfg.headSize : 3.4;
  const NUMW = cfg.numWidth!=null ? cfg.numWidth : 5.4;   // the number gutter
  const X0 = PANEL.x, X1 = PANEL.x1;
  /* SPACED ON THE PANEL'S OWN RHYTHM, not on a number chosen here (2026-08-30).
   *
   * `gapDown(from, air, rise)` is `from*DESC + air + rise`: the baseline-to-
   * baseline distance that leaves `air` mm of clear space between one line's
   * descenders and the topmost ink of the next. It is what sets `Services` above
   * its first badge and `Key` above its first pictogram, and this heading is the
   * third instance of the same thing.
   *
   * The first cut put the first entry 1.8 mm below the heading's baseline, which
   * is `SZ * CAP` — the entry's cap-height alone, with the heading's descender
   * and every millimetre of air left out. Under a 3.4 mm heading that is HALF the
   * 3.4 mm pitch between the entries, so the heading read as the first item of
   * its own list. Peter found it on the shipped sheets; the arithmetic says 5.71
   * against 1.8. The gap ABOVE the heading was 2 mm tight for the same reason and
   * is now `AIR_ABOVE_HEAD` like the Key's, so the two headings match. */
  const RH = PANEL.rhythm;
  /* EVERY y HERE IS A BASELINE, because gapDown() returns a baseline-to-baseline
   * distance and the first attempt at this measured from the top of the heading's
   * box instead. That put the first entry 5.71 - 3.4 = 2.31 mm below the heading
   * rather than 5.71 — barely more than the 1.8 it was replacing, and invisible in
   * the arithmetic, which was correct. It took a 300 dpi crop of the panel to see
   * that nothing had really moved. */
  const HEADBASE = (cfg.gap!=null) ? PANEL.endY + cfg.gap + HEADSZ
                 : PANEL.endY + RH.gapDown(2.9, RH.AIR_ABOVE_HEAD, HEADSZ*RH.CAP);
  const first = HEADBASE + RH.gapDown(HEADSZ, RH.AIR_BELOW_HEAD, SZ*RH.CAP);  // baseline of row 1
  const TOP = HEADBASE - HEADSZ;                       // top of the heading's box, for the probe
  const BOT = FOOTER_PLATE_TOP - 2.0;
  /* HOW MANY ROWS FIT IS WALKED, NOT DIVIDED, AND IT ASKS whatBlocksInk (OA-078).
   *
   * The panel column is not empty below the Key. High Wycombe authors FOUR mapNotes
   * at x=200 — "Also serving High Wycombe, not on this map:" and the three lines
   * under it — which is a deliberate footnote inside the panel and is exactly why
   * label_placer.js's CHROME list exempts the panel from the note warning. Dividing
   * the distance to the footer plate would have printed the index straight through
   * them; on the day this was written High Wycombe's index happened to be seven rows
   * and stopped two millimetres short, which is luck and not a design.
   *
   * So the capacity is counted a row at a time and stops at the first row that lands
   * on real ink. `whatBlocksInk` is the right question rather than `overlaps`,
   * because `overlaps` says yes to the services-panel box itself — reserve(197,0,
   * 297,210) — which is the column this block is deliberately drawn in. The probe
   * uses the FULL column width even when two columns are about to be used, which
   * makes it conservative in the only direction that matters. */
  const rowBox=(y)=>[X0-0.5, y-SZ, X1, y+1];
  let perCol=0;
  if(!whatBlocksInk([X0-0.5, TOP, X1, TOP+HEADSZ+0.5]).length){
    for(let y=first; y<=BOT; y+=PITCH){ if(whatBlocksInk(rowBox(y)).length) break; perCol++; }
  }
  if(perCol >= 2){
    /* ASK FOR THE MOST THE BLOCK COULD HOLD, THEN USE THE FEWEST COLUMNS THAT HOLD
     * WHAT CAME BACK. The column count decides how much width a name gets, and
     * every column past the first is width taken away from every entry — so
     * splitting a five-row list into two columns buys nothing and costs an
     * ellipsis. Beaconsfield is the case: five entries, sixteen rows of room, and
     * *St Mary and All Saints CofE Primary* was shortened to fit a half-width
     * column that existed only because the code chose the columns before it knew
     * how many rows there would be. The order below is the whole fix. */
    /* THE DEFAULT IS THE LEGIBILITY FLOOR, 2.4 mm (OA-213) — it was 2.3, which is
     * below it, and no town overrides `placeIndex.marker`, so that one constant was
     * 27% of every hard defect on the board. `max` is the block's CAPACITY and the
     * pass now fills it (OA-187): it used to be spent on candidates the map had no
     * room for, which is how High Wycombe reported free rows and unnumbered names
     * in the same sentence. */
    const rows = LAB.indexPass({ size: (cfg.marker!=null?cfg.marker:2.4), max: perCol*2 });
    const COLS = (cfg.cols!=null) ? cfg.cols : (rows.length > perCol ? 2 : 1);
    const COLW = (X1-X0)/COLS, NAMEW = COLW - NUMW - 2.0;
    if(rows.length){
      out(LAB.indexSvg());                             // the markers, on the map
      out(`<text x="${X0}" y="${HEADBASE.toFixed(2)}" font-family="Arial" font-weight="bold" font-size="${HEADSZ}" fill="#111">${esc(cfg.heading||'Numbered on the map')}</text>`);
      const cut=[];
      /* A NAME TOO LONG FOR ITS COLUMN IS SHORTENED, AND SAID SO. Ellipsis is a
       * poor answer and it is the least poor one available: the alternatives are
       * a second line (which makes the capacity depend on the layout that depends
       * on the capacity) and a name printed across the column boundary. The full
       * string is in indexed.json either way, and every shortened one is named on
       * stderr so a town can shorten it deliberately in its own config.
       *
       * TWO SHORTENED NAMES MUST NOT READ THE SAME. Market Harborough's items 3 and 4,
       * "Market Harborough Leisure Centre" and "Market Harborough Leisure Centre
       * Playing Fields", both printed as "Market Harborough Leisure Cen\u2026" (buses-data
       * plan, third sample, 30 November 2026), so the numbers named nothing. Two
       * steps, both only when a name does not fit: a leading town name the title
       * already gives is dropped first, and if two names still shorten to one text,
       * each is cut in the MIDDLE so its distinguishing end survives. */
      const TOWN_LEAD = new RegExp('^'+String(RJ.town||'').replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s+', 'i');
      const shorten = (s, mid) => {
        if(FONT.textWidth(s,SZ,false) <= NAMEW) return s;
        if(RJ.town && TOWN_LEAD.test(s) && s.replace(TOWN_LEAD,'').split(/\s+/).length>=2) s=s.replace(TOWN_LEAD,'');
        if(FONT.textWidth(s,SZ,false) <= NAMEW) return s;
        if(!mid){ let t=s; while(t.length>4 && FONT.textWidth(t+'\u2026',SZ,false) > NAMEW) t=t.slice(0,-1); return t.replace(/[ ,.]+$/,'')+'\u2026'; }
        let a=Math.ceil(s.length/2), b=a;
        while(a>2 && FONT.textWidth(s.slice(0,a).trimEnd()+'\u2026'+s.slice(b).trimStart(),SZ,false) > NAMEW){ if(a>s.length-b) a--; else b++; }
        return s.slice(0,a).trimEnd()+'\u2026'+s.slice(b).trimStart();
      };
      const SHOWN = rows.map(r=>shorten(r.text,false));
      for(let i=0;i<SHOWN.length;i++) for(let j=i+1;j<SHOWN.length;j++)
        if(SHOWN[i]===SHOWN[j] && rows[i].text!==rows[j].text){ SHOWN[i]=shorten(rows[i].text,true); SHOWN[j]=shorten(rows[j].text,true); }
      rows.forEach((r,i)=>{
        const c = Math.floor(i/perCol), rx = X0 + c*COLW;
        const y = first + (i - c*perCol)*PITCH;
        const t = SHOWN[i];
        if(t!==r.text) cut.push(r.text);
        out(`<text x="${(rx+NUMW-1.2).toFixed(2)}" y="${y.toFixed(2)}" font-family="Arial" font-weight="bold" font-size="${SZ}" fill="#111" text-anchor="end">${r.n}</text>`);
        out(`<text x="${(rx+NUMW).toFixed(2)}" y="${y.toFixed(2)}" font-family="Arial" font-size="${SZ}" fill="#222">${esc(t)}</text>`);
        IDXROWS.push({ n:r.n, text:r.text, id:r.id, at:r.at });
      });
      if(cut.length) process.stderr.write('placeIndex: '+cut.length+' name'+(cut.length>1?'s':'')
        +' too long for the index column and shortened with an ellipsis ('
        + cut.slice(0,3).map(t=>'"'+t+'"').join(', ') + (cut.length>3?', ...':'')
        + '). The full text is in indexed.json.\n');
      /* WHICH CONSTRAINT BIT, because the two have opposite remedies. A sheet that
       * filled the block is asking for more panel, or for a smaller Key, or — on
       * High Wycombe, which drops fifty-three — for the multi-sheet town OA-089 has
       * been arguing for. A sheet that did NOT fill it has names the placer could
       * not fit even as two digits, which is a map-density problem and no amount of
       * index will touch it. Reporting "n still unnamed" without saying which would
       * send the reader at the wrong one. */
      const left = LAB.stillUnplaced().length;
      if(left && rows.length >= perCol*2) process.stderr.write('placeIndex: the index block is FULL at '
        + rows.length + ' row' + (rows.length>1?'s':'') + ' (' + COLS + ' column' + (COLS>1?'s':'')
        + ' of ' + perCol + ') and ' + left + ' more name' + (left>1?'s are':' is')
        + ' still unnamed. This sheet is carrying more than an A4 panel can index.\n');
      else if(left) process.stderr.write('placeIndex: ' + left + ' name' + (left>1?'s':'')
        + ' could not be numbered either — the map has no room beside those symbols even '
        + 'for two digits, and the index block still has '
        + (perCol*2 - rows.length) + ' free row' + ((perCol*2-rows.length)===1?'':'s') + '.\n');
    }
  } else if(LAB.unplaced().length){
    /* NAME WHAT IS IN THE WAY, because "no room" has two completely different causes
     * and they have opposite remedies. High Wycombe Aldi has 18.6 mm of clear
     * distance below its Key and five hand-authored notes sitting in it; Ely Co-op
     * has minus ten, because its Key genuinely reaches the footer plate. A message
     * that reported only the arithmetic sent a reader to shorten a Key that was not
     * the problem. */
    // De-duplicated: five map notes in a row are one answer to "what is in the way",
    // not five, and "a map note, a map note, a map note and 2 more" reads as a bug.
    const inTheWay = [...new Set(whatBlocksInk([X0-0.5, TOP, X1, Math.max(TOP+HEADSZ+0.5, BOT)]))];
    process.stderr.write('placeIndex: this sheet drops '+LAB.unplaced().length+' label'
      +(LAB.unplaced().length>1?'s':'')+' and there is no room for an index in the panel column. '
      + (inTheWay.length
          ? 'The space below the Key is taken by ' + inTheWay.slice(0,3).join(', ')
            + (inTheWay.length>3 ? ' and '+(inTheWay.length-3)+' more' : '') + '.'
          : 'The Key reaches the footer plate: ' + (BOT-first).toFixed(1) + 'mm are left below it.')
      +' Move or shorten it if you would rather have the index, or set '
      +'design.placeIndex:false to say the whitespace is deliberate.\n');
  }
}

/* Both label reports, once the index is settled. `unplaced.json` is the RESIDUE —
 * what this sheet still does not say — and `indexed.json` is what it says by
 * number instead of by name. Splitting them is the only honest way to write either:
 * the drop count is ratcheted in the quality ledger, so folding an indexed label
 * into it silently would buy a target with a definition change. */
if(LAB){
  const still = LAB.stillUnplaced();
  if(still.length){
    try{ fs.writeFileSync(DIR+'/unplaced.json', JSON.stringify(still,null,2)); }catch(e){}
  } else { try{ fs.unlinkSync(DIR+'/unplaced.json'); }catch(e){} }
  if(IDXROWS.length){
    try{ fs.writeFileSync(DIR+'/indexed.json', JSON.stringify(IDXROWS,null,2)); }catch(e){}
  } else { try{ fs.unlinkSync(DIR+'/indexed.json'); }catch(e){} }
  const all = LAB.unplaced().length;
  if(all) process.stderr.write('labels: '+all+' could not be placed; '+IDXROWS.length
    +' of them numbered in the place index, '+still.length+' still unnamed'
    + (still.length ? ' -> unplaced.json (' + still.slice(0,6).map(u=>'"'+u.text+'"').join(', ')
        + (still.length>6?', ...':'') + ')' : '') + '\n');
  /* A `must` the placer could not seat. Measured against LAB.unplaced() — every
   * label the placer dropped — and NOT against `still`, because a `must` that
   * survived only as an index ordinal did not get what the customer asked for
   * either. mustPlace has no veto, so this warning is the only thing standing
   * between a classified POI and an answer that failed without saying so. */
  if(MUST.size){
    const lost = LAB.unplaced().filter(u=>MUST.has(String(u.id)));
    if(lost.length) process.stderr.write('poi.tiers: '+lost.length+' of '+MUST.size
      +' "must" POI'+(lost.length>1?'s were':' was')+' still not placed on this sheet — '
      + lost.map(u=>'"'+u.text+'"').join(', ')
      + '. mustPlace relaxes the hard grid; it cannot invent space. Give it an'
      + ' internal.pois pos/move override, shorten it with a tiers "as", or take'
      + ' something else off the sheet.'+GUARD_NL);
  }
}

/* A TIER THAT MATCHED AND WAS THEN CULLED BY THIS SHEET (OA-250 item 2). The
 * rule and the sentence are poi_select.js's; the REASON is poiSite()'s, and is
 * the only part of it this file owns. Per-sheet, because the cull is: a pack's
 * candidates are not any one sheet's, and the schematic inherits this one's. */
const _culled = culledAfterTiersNote(culledAfterTiers(pois, k => poiCulled.get(k)));
if(_culled) process.stderr.write(_culled + GUARD_NL);

// ---- north arrow: the line, the arrowhead and the N (north_arrow.js) --------
// Last, so it sits on top of everything; sited earlier, in the labels block, so
// it lands on blank paper rather than through a terminus badge.
if (NORTH.on) NORTH.draw(out);

// footer band: attribution note + version + BusMaps.uk (shared across all four map types — footer.js)
const _ver = process.env.LEAFLET_VERSION || RJ.version;
out(footerBand({ ...FOOTER_OPTS, version: _ver, validFrom: RJ.validFrom || 'Summer 2026', validSuffix: PUB && PUB.validSuffix }));

// Optional "coming soon" / validity stamp (opt-in via routes.json "stamp"; absent => byte-identical).
function stampNote(cfg,x,y,align){
  if(!cfg) return;
  const notes=Array.isArray(cfg.notes)?cfg.notes:(cfg.notes?[cfg.notes]:[]);
  if(!notes.length && !cfg.asOf) return;
  const HS=3.4,NS=3.0,AS=2.6,lh=3.7,pad=1.8;
  const rows=[]; if(notes.length) rows.push([cfg.heading||'Coming soon',HS,'#b30000',true]);
  notes.forEach(n=>rows.push([n,NS,'#222',false]));
  if(cfg.asOf) rows.push(['Timetable correct as at '+cfg.asOf,AS,'#666',false]);
  const wmm=Math.max(...rows.map(r=>r[0].length*(r[1]*0.56)))+pad*2, hmm=pad*2+lh*rows.length;
  const bx=align==='end'?x-wmm:x, anc=align==='end'?'end':'start', tx=align==='end'?x-pad:x+pad;
  out(`<rect x="${bx.toFixed(2)}" y="${(y-HS-pad+0.3).toFixed(2)}" width="${wmm.toFixed(2)}" height="${hmm.toFixed(2)}" rx="1.4" fill="#fff" fill-opacity="0.9" stroke="#b30000" stroke-width="0.4"/>`);
  let cy=y;
  rows.forEach((r,i)=>{ if(i) cy+=lh; out(`<text x="${tx.toFixed(2)}" y="${cy.toFixed(2)}" font-family="Arial"${r[3]?' font-weight="bold"':''} font-size="${r[1]}" fill="${r[2]}" text-anchor="${anc}">${esc(r[0])}</text>`); });
}
{ const at=(RJ.stamp&&RJ.stamp.internalAt)||[6,196]; stampNote(RJ.stamp, at[0], at[1], 'start'); }
{ const wm=require(_dep('page.js')).draftWatermark(RJ.unreviewedDraft && !PUB); if(wm) out(wm); }   // routes.json unreviewedDraft (page.js): drawn LAST, over everything
out('</svg>');
if(THINKEEP){
  const all=new Set([].concat(...Object.values(routes)));
  console.log('stopThinning: '+THINKEEP.size+' of '+all.size+' stops keep a tick'
    +' (minLines '+(THIN.minLines!=null?THIN.minLines:2)+(THIN.termini!==false?' + termini':'')+')');
}
fs.writeFileSync(DIR+'/internal.svg', s);
console.log('internal.svg', s.length, 'bytes; pois', pois.length, 'rotation°', APPLIED_ROTATION_DEG.toFixed(1)
  + (FIXED_ORIENTATION!=null?' [fixedOrientation]':IR?' [internalRoads]':''));

/* ---- build-meta.json — the facts this build chose, in machine-readable form ---
 *
 * WRITTEN UNCONDITIONALLY, into `BUILD_META_DIR` when set and the CWD when not
 * (OA-206, 2026-08-31). It was opt-in until then, and the opt-in was the bug: the
 * ONLY caller that set the variable was rollout.js, so a HAND-BUILT S4 — the
 * documented `stage.js new S4` + `gen_internal.js` path, and the path a monthly
 * refresh takes — silently lost the one record of which way up the sheet was
 * drawn. PCA re-derives the rotation on every build, so a route added next month
 * can swing the whole sheet several degrees, and this file is how anyone would
 * notice. A generator that knows a fact should write the fact down on EVERY route
 * to the artefact, not only the one route that remembered to ask.
 *
 * WHAT THAT CHANGES FOR THE PORTAL, stated plainly because the note this replaces
 * promised the opposite. The portal spawns generators with `cwd: dataDir`
 * (`src/render/renderMap.js`), so a portal render now drops this sidecar into the
 * map's data dir. That is safe rather than merely tolerated: the sheet bytes are
 * untouched, so the P0 reproduce gate is unaffected; `sheetsInPayloadDir()` filters
 * a payload to `.svg` and cannot see it; and the write is inside the try/catch
 * below, so a read-only data dir degrades to a stderr line instead of a failed
 * render. `builtAt` is a timestamp, so this file is deliberately NOT part of any
 * byte comparison — only the artwork is.
 */
{
  const metaDir = process.env.BUILD_META_DIR || process.cwd();
  const meta = {
    generator: 'gen_internal.js',
    sheet: 'internal',
    builtAt: new Date().toISOString(),
    // The number to copy into design.fixedOrientation to reproduce THIS sheet's
    // angle. Rounded to 0.1° — the precision the config is written at, and far
    // finer than anything visible on a 300dpi A4 sheet.
    rotationDeg: Number(APPLIED_ROTATION_DEG.toFixed(1)),
    // How that angle was arrived at, so freeze_orientation.js can tell an angle
    // that was CHOSEN from one that merely fell out of this month's stop cloud.
    orientationSource: OV.rotationDeg != null ? 'overrides'
      : FIXED_ORIENTATION != null ? 'fixedOrientation'
      : (IR && IR.rotationDeg != null) ? 'internalRoads'
      : 'auto',
    fixedOrientation: DESIGN.fixedOrientation != null ? DESIGN.fixedOrientation : null,
  };
  try {
    fs.mkdirSync(metaDir, { recursive: true });
    fs.writeFileSync(path.join(metaDir, 'build-meta.json'),
      JSON.stringify(meta, null, 2) + '\n');
  } catch (e) {
    // Never fail a build over the metadata sidecar — it is a convenience for
    // tooling, not part of the artwork. Say so on stderr and carry on.
    process.stderr.write('buildMeta: could not write build-meta.json — ' + e.message + '\n');
  }
}

// ---- STRICT_GUARDS: report the refusals as an exit code ----------------------
// Last statement in the file, so the artwork above is already written: a build
// that refused something is still worth LOOKING at, it is just not worth
// publishing. exitCode rather than exit() so buffered stdout still flushes.
if (reportRefusals('refused to draw something this config asked for -- see the'
    + ' messages above. The sheet is incomplete and nothing on it says so.')) {
  process.exitCode = 1;
}
}

if (require.main === module) main();
module.exports = { main };
