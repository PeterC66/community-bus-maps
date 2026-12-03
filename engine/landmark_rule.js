/*
 * landmark_rule.js — which landmarks a drafted internal sheet draws, by one fixed
 * rule and no human decision (buses-data plan "Every English town, unattended",
 * part 4 "Landmarks without decisions", test T5).
 *
 * CONTRACT. `landmarkRule({ pois, elements, stopLL, today, cfg })`
 * takes the POIs selectPois() kept, the raw OpenStreetMap elements they came from
 * (for the tags selection throws away) and the lat/lon of every stop the sheet
 * draws, and returns
 *   { kept: [poi…] in score order, highest first, each with `lmScore`,
 *     leftOff: [{ p, reason }] }.
 * It reads no files and draws nothing. gen_internal.js applies it under
 * `design.landmarkRule`, which draft_town.py sets and no hand-built map does, so
 * no existing sheet moves.
 *
 * THE RULE, in the order it runs:
 *   1. A CANDIDATE is a kept POI that OpenStreetMap does not mark closed
 *      (`disused:*`, `was:*`, `abandoned:*`, or an `end_date` before today) and
 *      that stands within WALK_M of a drawn stop. The distance is straight-line:
 *      "about 500 m walk" in the plan, and a straight 500 m is a short walk in a
 *      town. It does for every town what The Shelfords' hand-written exclusion
 *      list did for one.
 *   2. A SCORE, the same everywhere: the category's band, plus the shape's size,
 *      plus a Wikidata or Wikipedia link, plus closeness to a drawn stop. Ties are
 *      broken by OpenStreetMap id, so every run is identical.
 *   3. PLACEMENT, in score order, highest first, by gen_internal.js: under the
 *      rule every symbol gives way (OA-522's placer, extended from the opt-in
 *      categories to all), so a symbol with no clear spot within 4 mm is left
 *      off and an overlap cannot be drawn.
 *   4. A BUDGET, asked before each symbol is placed (landmarkBudget): the frame
 *      is cut into CELL_MM squares, each holding at most PER_CELL placed symbols,
 *      and the sheet at most SHEET_CAP.
 */
'use strict';

/* The three figures of decision 7 in the plan, decided by Peter on 30 November 2026:
 * a 500 m walking limit, the rest as built, then frozen. T5 measured 500 m beside the
 * first cut's 400 m: it brought back 10 symbols over the twelve towns, among them
 * Chatteris' Tesco (431 m) and Whittlesey's Manor Leisure Centre, pool and sports hall
 * (431 to 450 m), with no overlap. */
const WALK_M = 500;
const CELL_MM = 15;
const PER_CELL = 2;
/* How far a symbol may move to find clear space. OA-522's 4 mm, set for pubs, and the
 * plan's first figure. Measured over the twelve towns (T5, 30 November 2026): 4 mm drew
 * 182 symbols, 6 mm 207 and 8 mm 225, with zero overlaps at 4 and 6 and two symbols
 * under a label at 8 (Beaconsfield, Huntingdon). 6 mm is about 100 m at a town's scale. */
const REACH_MM = 6;
/* The cap. Over the twelve towns (T5, 30 November 2026) it bound on three, High
 * Wycombe, Huntingdon and St Neots, each drawing 30 where today's sheets carry 135,
 * 53 and 53; the other nine drew 5 to 27 and never reached it. */
const SHEET_CAP = 30;

/* The category bands of the plan's part 4. A school is high when it teaches
 * secondary pupils, middle otherwise; a gym is low and a sports centre high. */
/* TOP, for a railway station alone (buses-data plan C16 item 9, engine 1.2). In the
 * "high" band a station competed with shops on size, and a supermarket's car park
 * outweighs a station building: Huntingdon Station, 46.3, was the thirty-first place
 * on its sheet and the cap left it off, though every hand-built map with a railway
 * draws its station and a bus map is where a reader looks for the change to the
 * train. 60 is above the most any other place can score (30 + 10 + 8 + 10 = 58), so a
 * station inside the walk limit is always placed first and never lost to the cap;
 * it can still be left off for space, like any symbol. The rule as the town page
 * states it ("scored by kind") is unchanged. */
const BAND = { top: 60, high: 30, middle: 20, low: 10 };
const HIGH = new Set(['hospital', 'townhall', 'library', 'shop', 'college', 'leisure', 'museum', 'theatre', 'cinema']);
const MIDDLE = new Set(['school', 'gp', 'pharmacy', 'community', 'postoffice']);
const W_SIZE = 10, W_WIKI = 8, W_NEAR = 10;

function secondary(tags, name) {
  const lv = String(tags['isced:level'] || '');
  if (/[23]/.test(lv)) return true;
  if (lv) return false;
  const n = String(tags.name || name || '');
  if (/\b(primary|infant|infants|junior|first|nursery|pre-?school)\b/i.test(n)) return false;
  return /\b(high|secondary|grammar|upper|sixth|college|academy|comprehensive)\b/i.test(n);
}

function band(p, tags) {
  if (p.cat === 'station') return 'top';
  if (p.cat === 'school') return secondary(tags, p.name) ? 'high' : 'middle';
  if (p.cat === 'leisure' && tags.leisure === 'fitness_centre') return 'low';
  if (HIGH.has(p.cat)) return 'high';
  if (MIDDLE.has(p.cat)) return 'middle';
  return 'low';                         // pub, park, allotments, industrial
}

function closedInOsm(tags, today) {
  if (Object.keys(tags).some(k => /^(disused|was|abandoned):/.test(k))) return true;
  const e = String(tags.end_date || '');
  return /^\d{4}(-\d\d(-\d\d)?)?$/.test(e) && e <= today;
}

/* Square metres of the element's bounds, when the pull gave them, else 0. A pull
 * that asks `out center` gives none; the score then rests on the other three. */
function sizeM2(el) {
  const b = el && el.bounds;
  if (!b) return 0;
  const lat = (b.minlat + b.maxlat) / 2 * Math.PI / 180;
  return Math.max(0, (b.maxlat - b.minlat) * 111320) * Math.max(0, (b.maxlon - b.minlon) * 111320 * Math.cos(lat));
}
/* 1,000 m² scores nothing, 100,000 m² (a park) half, 10 km² the whole weight. */
const sizeScore = (m2) => (m2 > 1000 ? Math.min(W_SIZE, W_SIZE * Math.log10(m2 / 1000) / 4) : 0);

const metres = (a, b) => Math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 111320 * Math.cos(a[0] * Math.PI / 180));

/* An OpenStreetMap id compared as a number within its type: node < way < relation. */
function idKey(p) {
  const m = /^(node|way|relation)\/(\d+)$/.exec(p.osm || '');
  return m ? ['node', 'way', 'relation'].indexOf(m[1]) * 1e15 + Number(m[2]) : Infinity;
}

const REASON = {
  closed: 'marked closed in OpenStreetMap',
  far: `more than ${WALK_M} m from any stop`,
  budget: 'other places nearby scored higher',
  cap: 'other places on the sheet scored higher',
  space: 'no clear space near the routes',
  noname: 'no name in OpenStreetMap',
};

function landmarkRule({ pois, elements, stopLL, today, cfg = {} }) {
  const walk = cfg.walkM || WALK_M;
  const byId = new Map();
  for (const e of elements || []) if (e && e.type && e.id != null) byId.set(e.type + '/' + e.id, e);
  const leftOff = [], kept = [];
  for (const p of pois) {
    const el = byId.get(p.osm), tags = (el && el.tags) || {};
    if (closedInOsm(tags, today)) { leftOff.push({ p, reason: 'closed' }); continue; }
    let d = Infinity;
    for (const s of stopLL) { const m = metres(p.ll, s); if (m < d) d = m; }
    if (d > walk) { leftOff.push({ p, reason: 'far', m: Math.round(d) }); continue; }
    const score = BAND[band(p, tags)] + sizeScore(sizeM2(el))
      + (tags.wikidata || tags.wikipedia ? W_WIKI : 0) + W_NEAR * (1 - d / walk);
    p.lmScore = Math.round(score * 100) / 100;
    kept.push(p);
  }
  kept.sort((a, b) => b.lmScore - a.lmScore || idKey(a) - idKey(b));
  return { kept, leftOff };
}

/* THE BUDGET COUNTS WHAT IS PLACED. A symbol that wins its cell and then finds no
 * clear spot gives the slot to the next one: spending it first left High Wycombe
 * with 12 symbols under a cap of 30 on the first T5 run. Cells are cut from the
 * frame's corner and a symbol is filed by where it truly stands, not where it was
 * nudged to. `admit(p, x, y)` asks, `take` spends, and every refusal is recorded. */
function landmarkBudget({ frame, cfg = {} }) {
  const cell = cfg.cellMm || CELL_MM, per = cfg.perCell || PER_CELL, cap = cfg.sheetCap || SHEET_CAP;
  const inCell = new Map(), refused = new Map();
  let placed = 0;
  const key = (x, y) => Math.floor((x - frame.x0) / cell) + ',' + Math.floor((y - frame.y0) / cell);
  return {
    admit(p, x, y) {
      const why = placed >= cap ? 'cap' : (inCell.get(key(x, y)) || 0) >= per ? 'budget' : null;
      if (why) refused.set(p, why); else refused.delete(p);
      return !why;
    },
    take(p, x, y) { const k = key(x, y); inCell.set(k, (inCell.get(k) || 0) + 1); placed++; refused.delete(p); },
    refused,
  };
}

/* The record gen_internal.js writes beside the sheet as landmarks.json: what was
 * drawn and what was left off, each with its reason in plain words and a link to
 * the place on openstreetmap.org, as the town's page will publish it. */
function landmarkReport(rule, budget, drawn, offForSpace) {
  const link = (p) => (p.osm ? 'https://www.openstreetmap.org/' + p.osm : null);
  const row = (p, reason) => ({ name: p.name || '', cat: p.cat, score: p.lmScore != null ? p.lmScore : null, osm: link(p), ...(reason ? { reason: REASON[reason] } : {}) });
  const off = rule.leftOff.map(e => ({ ...row(e.p, e.reason), ...(e.m != null ? { metres: e.m } : {}) }));
  for (const [p, why] of budget.refused) off.push(row(p, why));
  for (const p of offForSpace) if (!budget.refused.has(p)) off.push(row(p, 'space'));
  return {
    rule: { walkM: WALK_M, cellMm: CELL_MM, perCell: PER_CELL, sheetCap: SHEET_CAP },
    drawn: drawn.map(p => row(p)),
    leftOff: off,
  };
}

module.exports = { REACH_MM, landmarkRule, landmarkBudget, landmarkReport, band, closedInOsm, sizeM2, sizeScore, secondary, REASON, WALK_M, CELL_MM, PER_CELL, SHEET_CAP };
