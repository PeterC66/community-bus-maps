/*
 * page.js — the sheet itself: how big it is, and how an SVG for it opens.
 *
 * WHY. Every sheet this engine draws is A4 LANDSCAPE at 300 dpi, and until
 * 2026-09-02 that fact was written out as bare literals in a dozen places:
 * `const W = 297, H = 210` in four generators plus the labeller demo, and
 * `width="3508" height="2480"` in six files (codebase review 2026-09-01, engine
 * F15). None of them has ever disagreed, and that is the whole finding — a
 * number repeated twelve times is not a constant, it is twelve numbers that
 * happen to be equal, and the day one sheet has to be a different size the other
 * eleven look exactly like the ones that were meant to change.
 *
 * THE TWO PAIRS ARE NOT INTERCHANGEABLE, which is why both are here and named:
 *
 *   W, H            millimetres. This is the coordinate system EVERY generator
 *                   draws in — every x, y, radius and font size in this engine
 *                   is a millimetre on the finished sheet, which is what makes
 *                   `quality_metrics.js`'s 2.4mm print-legibility floor a real
 *                   measurement rather than a proxy.
 *   RASTER_W/H      pixels, and ONLY on the root <svg> element. 297mm x 210mm at
 *                   300 dpi is 3507.87 x 2480.31 px, rounded to 3508 x 2480.
 *                   render.js's header explains why they are declared at all:
 *                   sharp rasterises an SVG at its declared pixel size, so
 *                   declaring the print size here is what gets crisp text
 *                   instead of an upscaled 297px-wide bitmap.
 *
 * The rounding means RASTER_W / W is 11.8114 px/mm rather than exactly 300/25.4
 * = 11.81102 -- a third of a pixel across the whole sheet, which is why nothing
 * derives one pair from the other and both are written down.
 *
 * WHAT IS DELIBERATELY NOT HERE. The map FRAME (MX0/MX1/MY0/MY1), the geographic
 * constant 111.32, and the `pad = 0.0006` bbox margin are each repeated three or
 * four times too, and all of them live in `projection.js` and its two drifted
 * copies in diagram_internal.js / schematize_internal.js. Those copies have
 * ALREADY diverged from the module (engine F5: a hardcoded MY1 = 205 where
 * projection.js derives it from the footer plate), so consolidating them is a
 * behaviour change to be gated on its own, not a constants move -- it is Tier 4
 * of the same review. Moving them here would put a fix inside a commit whose
 * whole claim is that nothing moved.
 */
'use strict';

/* The page, in millimetres — the coordinate system every generator draws in. */
const W = 297, H = 210;

/* The page, in pixels, for the root <svg> only: A4 landscape at 300 dpi. */
const RASTER_W = 3508, RASTER_H = 2480;

/* svgOpen() -> the root element, identical on all four sheet types. Written out
 * four times before this, character for character, including the xmlns. */
function svgOpen(w = W, h = H) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${RASTER_W}" height="${RASTER_H}" viewBox="0 0 ${w} ${h}">`;
}

/*
 * routes.json `unreviewedDraft: true` -- a sheet that no person has checked says so.
 *
 * draft_town.py writes the key on every unattended draft and a person deletes it at
 * the real S1 pass. Its module docstring had promised since August that "every output
 * is watermarked as an unreviewed draft", and on the Phase 1 trial (buses-data,
 * 2026-11-28) none of the twenty sheet pairs was -- while each footer credited a
 * bustimes.org cross-check that had never run. A sheet that may tell a reader
 * something false must not look finished, so the mark is drawn LAST, over everything,
 * where no placer can move it and no override can hide it.
 *
 * Absent or false => '' and the footer notes unchanged: byte-identical for every map
 * that does not set it, which is every shipped map.
 */
const DRAFT_SOURCES_NOTE = 'Routes & stops: UK Bus Open Data Service (Open Government Licence v3.0) only — '
  + 'NOT yet checked against bustimes.org or the operators. Unreviewed draft.';

function draftWatermark(on, w = W, h = H) {
  if (!on) return '';
  const cx = (w / 2).toFixed(2), cy = (h / 2).toFixed(2);
  return `<g pointer-events="none" transform="rotate(-24 ${cx} ${cy})" font-family="Arial" text-anchor="middle" fill="#c0392b">`
    + `<text x="${cx}" y="${cy}" font-size="30" font-weight="bold" fill-opacity="0.16">UNREVIEWED DRAFT</text>`
    + `<text x="${cx}" y="${(h / 2 + 11).toFixed(2)}" font-size="7" fill-opacity="0.32">Built by machine and not yet checked by a person — do not rely on it</text>`
    + `</g>`;
}

/*
 * routes.json `publicSheet` -- engine 1.0.1, the sheet the public catalogue publishes.
 *
 * buses-data's plan "Every English town, unattended", decision 3 and item C6: once
 * engine 1.0 met the bar for going public (1 December 2026), an unattended sheet stops
 * calling itself an UNREVIEWED DRAFT and says plainly what it is -- generated, dated,
 * not checked by a person -- with the licence and the town's page printed on it. Peter
 * agreed the wording on 1 December 2026 from a mock of three proving towns.
 *
 * It only ever applies together with `unreviewedDraft: true`: a person who checks a
 * sheet deletes that key at the S1 pass, and the footer must then stop saying "not
 * checked by a person" without anybody remembering a second key. draft_town.py writes
 * { page, release }; `stage.js stamps` adds `generated` (the build's date, from the S4
 * run folder's name, so the sheet stays a pure function of its config).
 *
 * WHAT A SHEET CARRIES, AND WHAT IT DOES NOT. Text drawn here is in every sheet, and
 * changing it means rebuilding every sheet; so this is only what should never need to
 * change. How reporting and rebuilds work belongs on the town page (plan, "The public
 * format"). The engine release is printed on purpose: the 2026-08-10 rule against an
 * engine number on a public sheet (footer.js) was about the portal's version pill, which
 * the catalogue does not have, and Peter agreed "engine 1.0.1" on the sheet.
 *
 * Absent => null, and every caller keeps its previous text: byte-identical.
 */
const PUBLIC_CHECK_TIMES = 'Check live times and fares with the operator or at bustimes.org.';

/*
 * THE STANDING LINE about buses the feed does not have (buses-data plan C15 item 4, engine 1.1).
 * The Bus Open Data Service carries what operators register; a dial-a-ride, a community bus or
 * a pre-book shopper bus is usually not there, so the engine never draws one, and a sheet that
 * says nothing about it reads as complete. Huntingdon's hand sheet names five such buses and its
 * first unattended sheet named none. Where buses-data's service-facts register knows a town's,
 * the drafter lists them in a map note as well (draft_town.py --feed-lacks); this line is on every
 * public sheet because it is true of every one. It rides on the date line, the footer's shortest.
 */
const PUBLIC_FEED_LACKS = 'Dial-a-ride and community buses not in the open data are not shown.';

function publicSheet(rj) {
  const p = rj && rj.unreviewedDraft && rj.publicSheet;
  if (!p) return null;
  for (const k of ['page', 'release', 'generated'])
    if (typeof p[k] !== 'string' || !p[k])
      throw new Error(`routes.json publicSheet.${k} is missing: draft_town.py writes page and release, `
        + '`stage.js stamps` writes generated -- refusing to draw a public sheet without it');
  // A sheet whose QR code points at its page (design.sheetUrl, plan C16 item 11, engine 1.2)
  // prints the address beside the code, bare: any label beside it ("Latest map, or report a
  // mistake:") made both footer notes wrap, five lines where there were three. So the date
  // line keeps the invitation and points at the code instead of repeating the address.
  // A sheet with no code keeps engine 1.0.1's wording.
  const coded = rj.design && rj.design.sheetUrl === p.page && rj.design.sheetQr !== false;
  return {
    sources: `Generated automatically on ${p.generated} from the Bus Open Data Service `
      + '(Open Government Licence v3.0) and OpenStreetMap. Not checked by a person.',
    checkTimes: PUBLIC_CHECK_TIMES,
    stamp: `Map: CC BY 4.0 · engine ${p.release}`,
    validSuffix: `Spotted a mistake? ${coded ? 'Scan the code' : p.page} · ${PUBLIC_FEED_LACKS}`,
  };
}

module.exports = { W, H, RASTER_W, RASTER_H, svgOpen, draftWatermark, DRAFT_SOURCES_NOTE, publicSheet, PUBLIC_CHECK_TIMES, PUBLIC_FEED_LACKS };
