/*
 * poi_select.js — which points of interest reach the internal sheet, and under
 * what name.
 *
 * CONTRACT. `selectPois(elementSets, poiCfg)` takes raw OpenStreetMap elements
 * (one array per source file, in the order they should be considered) and the
 * town's `routes.json` `poi` block, and returns the drawable list:
 * `[{ cat, name, ll:[lat,lon], osm? }, …]`, `osm` being the source element's
 * `<type>/<id>` wherever it had one (see osmId below). It reads no files, touches no globals and
 * makes no decisions about DRAWING — placement, icons, collision and the
 * overrides in `internal.pois` all stay with the caller. Extracted from
 * gen_internal.js on 2026-08-27 (OA-129 Phase 3); `classify` had exactly one
 * caller and still does.
 *
 * ORDER IS PART OF THE ANSWER. De-duplication keeps the FIRST of a colliding
 * pair, so the order elements arrive in decides which name and which coordinate
 * survive. That is why this takes an array of arrays rather than one flat list:
 * the caller's file order (osm.json, then osm2.json) is load-bearing, and
 * flattening it somewhere else would move it out of sight. Nothing here sorts.
 *
 * THE FILTERS, IN THE ORDER THEY RUN, because each one sees what the last left:
 *   1. classify   — an element with no recognised tag is not a POI at all. It
 *                   sorts by TAG ALONE: a switchable category that is off is
 *                   still classified, so a tier can bring one place of it in
 *                   (OA-517). Only the CUSTOMER's off switch drops it here.
 *   2. industrial — an unnamed estate is dropped; a named one that
 *                   industrialKeep does not keep is only DEFAULTED to miss.
 *   3. excludeName— one case-insensitive alternation over every category.
 *   4. unnamed greens — always dropped; a park called "Park" names nothing.
 *   5. tidy       — generic bracket/suffix strip, then per-town suffix rules,
 *                   then whole-name canonicalisation.
 *   6. de-duplicate by category plus either an identical NON-EMPTY name or a
 *      point within 60 m, which is what collapses the same shop mapped as node
 *      and building. Two blank names are not a match (OA-234) — they used to be,
 *      and the second unnamed chemist in a town was deleted at any distance.
 *      The first of a pair survives, unless it is unnamed and the second is
 *      not (OA-347): then the named one replaces it.
 *   7. tiers      — the customer's must / may / miss answer, plus rename, over a
 *      default that is `may` for a named POI and `miss` for a nameless one, or
 *      for any place in a category this map has off.
 *
 * WHO DECIDES WHETHER A PLACE IS DRAWN (buses-data OA-517, Peter 2026-09-29),
 * strongest first — the full statement is make-bus-leaflet's
 * references/landmark-precedence.md:
 *   1. the customer's category switch (overrides `internal.poiInclude`), both
 *      ways: off leaves every place of the category out whatever any tier says
 *      and takes it out of the chooser; on beats the map's poi.exclude and its
 *      industrialKeep.
 *   2. a per-place tier — the customer's poiTiers, then routes.json poi.tiers:
 *      must or may brings the place in, miss leaves it out.
 *   3. the map's poi.include / poi.exclude, and poi.industrialKeep.
 *   4. the engine default: DEFAULT_ON_CATS, and named-may / nameless-miss.
 * An `internal.pois` override's `force` is NOT on this list. It says "print
 * this place's name" and is read by the generator after selection; it never
 * brings a place in.
 * Tidying runs BEFORE de-duplication on purpose: two spellings of one name are
 * only duplicates once they have been tidied to the same string.
 *
 * TIERS — must / may / miss, and why they sit HERE (OA-202, 2026-08-31).
 * `poi.tiers` is an object keyed on the POI's identity, `"<cat>:<name>"`, the
 * same key `internal.pois` overrides use — or, for one place of a same-key pair,
 * `"osm:<type>/<id>"`, which wins over `<cat>:<name>` (OA-250; keyedAnswer()).
 * Each value is either the bare string
 * `"must"` / `"may"` / `"miss"`, or `{ "tier": "...", "as": "display name" }`.
 *
 *   miss  dropped RIGHT HERE, at selection. That timing is the whole saving and
 *         it is not interchangeable with the portal's render-time `hide`: a
 *         symbol dropped at selection never reserves its 4.2 x 4.2 mm box, never
 *         becomes a placer anchor, and never appears in ci-reference, the byte
 *         gate or the quality ledger. A render-time hide leaves all three
 *         describing a sheet nobody sees.
 *   must  kept, and marked `tier:'must'` for the caller. gen_internal.js turns
 *         that into `priority: 10, mustPlace: true` and prints the name whatever
 *         its category. It is a strong preference, NOT a veto — the placer can
 *         still fail to seat it, which is why gen_internal.js names any `must`
 *         it dropped rather than letting the answer fail in silence.
 *   may   drawn as it always was. The default for every NAMED POI nobody has
 *         classified, which is what keeps this block byte-neutral when absent.
 *
 * THE DEFAULT FOR A POI WITH NO NAME IS `miss` (OA-238, 2026-09-04), and it is
 * the one place this block is not byte-neutral when absent. `pharmacy`, `gp` and
 * — since OA-340 — `pub` can reach here nameless; every other category has a
 * fallback name from `classify()`, and a nameless symbol costs a full box for a
 * glyph nobody chose.
 * It is still listed in `report.candidates` so the local can name it or confirm
 * the miss; an explicit answer in `poi.tiers` overrides the default either way.
 *
 * KEYS ARE READ AFTER TIDYING AND AFTER DE-DUPLICATION — they are the identities
 * that actually reach the page, and the ones the worksheet asks about — and a
 * rename REPLACES the identity. `"as"` sets `p.name`, so from that point on the
 * POI's key, for `internal.pois`, for `unplaced.json`, for `indexed.json` and
 * for the byte gate, is the NEW name. One rule applied everywhere, rather than a
 * display string that drifts from the thing it names. See applyTiers() for why
 * the order is not negotiable, and for the collision a rename can still cause.
 *
 * A KEY THAT MATCHES NOTHING IS REPORTED, never ignored. Pass the optional third
 * argument and `report.unknownTierKeys` lists every key that named no selected
 * POI — a misremembered name, or one the tidy rules have already rewritten. A
 * classification nobody has ever seen take effect is worse than no
 * classification at all, because the customer believes it was applied.
 */
'use strict';

/**
 * The OSM tag combinations this engine draws, in precedence order — the first
 * match wins, so a leisure centre tagged as a school stays a school only if the
 * school test comes first. Returns [category, name] or null for "not a POI".
 * The switchable categories are OPT_IN_CATS, read through categoryOn(); every
 * other category is on for every town.
 *
 * PUBS WERE OPT-IN FROM 13 SEPTEMBER AND ARE ON BY DEFAULT FROM 28 SEPTEMBER.
 * Peter's review of that date kept the category switchable, so a town can still
 * switch them off, and turned the default round. Their labels are seated after
 * every other name (labelPriority() below), which is the answer to the crowding
 * the measurement found. The original reasoning follows, because it is why the
 * switch exists at all.
 *
 * WHY `pubs` WAS OPT-IN RATHER THAN A CATEGORY LIKE THE OTHERS (OA-340, Peter's
 * decision of 2026-09-13, taken on the measurement in
 * `Development Docs/pubs-as-landmarks-measured_2026-09-13.md`). Estate-wide the
 * category is 116 more named symbols on top of the 340 the eight town sheets
 * carry — +34%, and +50% on St Neots — onto pages where 98 labels already do not
 * fit. Branded-only is a defensible 15, but it decides WHICH pubs by a tag that
 * records a tenancy rather than a landmark. Opt-in is byte-inert on the day it
 * lands and puts the judgement where the must/may/miss design already puts it:
 * with the local adviser, who knows that St Neots navigates by three pubs and
 * not by twenty-one.
 */
/*
 * THE 28 SEPTEMBER 2026 REVIEW (Peter's decisions, buses-data OA-500). Every
 * category below is one of three things, and this list is the whole answer:
 *   A  always drawn: supermarket, GP, pharmacy, library, museum, town hall,
 *      community centre, leisure, school, park, and the four the review added,
 *      hospital, theatre or arts centre, cinema, college or university.
 *   switchable: OPT_IN_CATS, read through categoryOn(). `pubs` and `stations`
 *      are ON unless a town switches them off (DEFAULT_ON_CATS); `allotments`,
 *      `postoffices` and `industrial` (B) are OFF unless a town switches them on.
 *   C  not fetched and not drawn: market places, places of worship, dentists,
 *      hotels, police, care homes, toilets, nature reserves, golf, cemeteries,
 *      retail parks. They have no line here on purpose.
 * The four new A categories go AFTER `park`, so an element that matched an older
 * category still matches it: a college that is also tagged a sports centre stays
 * a leisure centre, exactly as it was drawn before the review.
 */
/*
 * BY TAG ALONE SINCE OA-517 (Peter, 2026-09-29). Until then every switchable
 * category below was read through categoryOn() and an off one returned null, so
 * no tier could ever reach it: High Wycombe Aldi's hand-chosen Tannery Road
 * estate went when OA-500 turned estates off by default. Whether a category is
 * on is now answered AFTER classification — the customer's off switch in
 * selectPois(), everything else as a default in applyTiers(), where a tier can
 * overrule it. `poiCfg` is accepted for the callers that still pass it and is
 * not read.
 */
function classify(t, poiCfg) {
  if(t.shop==='supermarket') return ['shop', t.name||'Supermarket'];
  if(t.amenity==='pharmacy')  return ['pharmacy', t.name||''];
  if(t.amenity==='doctors')   return ['gp', t.name||''];
  if(t.amenity==='library')   return ['library', t.name||'Library'];
  /* The pull asked for `amenity=museum` and this read only `tourism=museum`, so a
   * drafted town lost every museum OpenStreetMap tags the first way. Both now. */
  if(t.tourism==='museum'||t.amenity==='museum') return ['museum', t.name||'Museum'];
  if(t.amenity==='townhall')  return ['townhall', t.name||'Town Hall'];
  if(t.amenity==='community_centre') return ['community', t.name||'Community Centre'];
  if(t.leisure==='sports_centre'||t.leisure==='fitness_centre') return ['leisure', t.name||'Leisure'];
  if(t.amenity==='school')    return ['school', t.name||'School'];
  if(t.leisure==='park'||t.leisure==='recreation_ground') return ['park', t.name||'Park'];
  /* The four A categories the review added. `hospital` and `theatre` were in the
   * pull and dropped here in silence; `cinema` and `college` were not fetched. */
  if(t.amenity==='hospital')  return ['hospital', t.name||'Hospital'];
  if(t.amenity==='theatre'||t.amenity==='arts_centre') return ['theatre', t.name||'Theatre'];
  if(t.amenity==='cinema')    return ['cinema', t.name||'Cinema'];
  if(t.amenity==='college'||t.amenity==='university') return ['college', t.name||'College'];
  if(t.landuse==='allotments') return ['allotments', t.name||'Allotments'];
  /* A post office counter inside a supermarket is tagged on the supermarket and is
   * drawn as one, by the first line above; this finds the ones that stand alone. */
  if(t.amenity==='post_office') return ['postoffice', t.name||'Post Office'];
  /* Below the named categories on purpose: a pub that OpenStreetMap ALSO tags as
   * a community centre or a restaurant-with-rooms is the thing that tag says
   * first, and a town that switched pubs on did not thereby ask for its village
   * hall to be redrawn as one. The fallback is deliberately blank rather than
   * 'Pub': a nameless pub is a bare glyph nobody chose, so OA-238's
   * nameless-`miss` default keeps it off the page while still offering it in the
   * chooser — see the `noName` rule below. */
  if(t.amenity==='pub') return ['pub', t.name||''];
  /* OA-453, the third opt-in: a railway station, which every reader knows and no
   * sheet could mark — St Neots East named its station with a hand-pinned note.
   * Switchable for the same reason as pubs, and on by default like them since the
   * 28 September review: whether a station is worth its box is a local answer. A
   * `halt` is a small station and counts; `station=miniature` is a park railway
   * and does not. The fallback is BLANK, like the pub's, so an unnamed station is
   * offered in the chooser and kept off the page by OA-238's nameless default. */
  if((t.railway==='station'||t.railway==='halt') && t.station!=='miniature') return ['station', stationName(t.name)];
  /* Industrial estates became switchable, off by default, in the 28 September
   * review. `poi.industrialKeep` still decides WHICH estates, once they are on —
   * as a default a tier can overrule (OA-517). */
  if(t.landuse==='industrial') return ['industrial', t.name||'Industrial Estate'];
  return null;
}

/*
 * A STATION'S PRINTED NAME (buses-data OA-500). OpenStreetMap names a station
 * after its town — every station in the estate's pulls on 2026-09-28 was, High
 * Wycombe, March and St Neots — so on the town's own sheet the bare name reads
 * as a PLACE label, not a landmark. That was tolerable while a town had to switch
 * stations on and could rename it with `as`; with stations on by default it would
 * print on every sheet, so the word goes on here. A name that already says what
 * it is keeps its own words, and a blank one stays blank so OA-238's nameless
 * default still keeps it off the page.
 */
function stationName(name){
  if(!name) return '';
  return /\b(station|halt|parkway)\b/i.test(name) ? name : name + ' Station';
}

/*
 * WHICH CATEGORIES PRINT A NAME, in one place (OA-212, 2026-09-01).
 *
 * The other categories — pharmacy, GP, library, museum, townhall, industrial —
 * draw a symbol the Key explains and nothing more. That matters to a customer
 * far more than it looks: a symbol with no name costs exactly the same 4.2 mm
 * square as one with a name, so "symbol only" is the sentence that makes a
 * `miss` an obvious answer rather than a loss.
 *
 * IT LIVES HERE BECAUSE IT HAD ALREADY BEEN COPIED. The rule was written out
 * twice — `gen_internal.js` decides `auto` with it, and `poi_worksheet.js` kept
 * a hand-typed `AUTO_NAMED` beside it to print *symbol only* in the worksheet.
 * Two copies of one rule, in two files, with nothing comparing them; the
 * landmark chooser would have been a third. `park` carries a second clause —
 * an unnamed green is called "Park" and names nothing — and that clause was in
 * both copies too.
 */
/* `pub` is here because the whole point of the category is *the Wetherspoon* —
 * a pub symbol with no name beside it is no use to anybody navigating by it
 * (OA-340). It is also an auto-named category with a BLANK fallback, so
 * `noName` below reads an unnamed pub as unnamed and leaves it off the page.
 * `station` (OA-453) is the other, for the same reason: a station symbol is
 * worth its box because it says WHICH station.
 * The five categories the 28 September review added (hospital, theatre, cinema,
 * college, post office) are SYMBOL-ONLY, like the library and the museum: they
 * cost a box and no label on pages where labels already do not fit, and a local
 * who wants the name printed says `must`, which prints it whatever the category. */
const AUTO_NAMED_CATS = ['shop','leisure','school','park','community','allotments','pub','station'];

/** Does this POI's own name get printed beside its symbol, or is it symbol-only? */
function printsName(p){
  /* `p.name !== 'Park'` was this rule's first instance and OA-338 generalised it:
   * an unnamed green called *Park* names nothing, and neither does an unnamed
   * leisure centre called *Leisure*. One list, in `CATEGORY_LABELS`. */
  return AUTO_NAMED_CATS.includes(p.cat) && !unnamed(p.name);
}

/*
 * THE PLACER'S RANK FOR A POI'S NAME (buses-data OA-500, the 28 September
 * review). The labeller seats labels greedily in `priority` order, highest
 * first, then longest name first (labeller.js solve()), so a name queued lower is
 * seated only into the space every other name has left. Pubs went on by default
 * on that condition: when labels compete, a pub's name loses to a supermarket's,
 * and to a GP's or a pharmacy's where a `must` prints one (those enter at 10).
 * Every other POI keeps the default 0, which keeps every sheet with no pub on it
 * byte-identical.
 */
function labelPriority(p){
  return p && p.cat === 'pub' ? -1 : 0;
}

/*
 * Which half of a POI's hand-set `label` a sheet honours (buses-data OA-165,
 * decided by Peter 2026-09-21). `force` says DRAW THIS NAME and is about the
 * map's content, so it holds on every sheet and is not read here. `label.offset`
 * and `label.anchor` are a millimetre nudge chosen by eye against the GEOGRAPHIC
 * layout; the schematic has redrawn that geometry octolinearly, so the same nudge
 * lands somewhere unrelated — on High Wycombe Aldi it put the Aldi label on the
 * route 27 line against a stop. On the schematic both are dropped and the placer
 * seats the label itself; every other key survives, and a label left with nothing
 * in it is no label. Any other sheet gets the block unchanged.
 */
function poiLabelOverride(label, notToScale){
  if(!label || notToScale !== 'schematic') return label || null;
  const { offset, anchor, ...rest } = label;
  return Object.keys(rest).length ? rest : null;
}

/** Two points closer than 60 m are the same place mapped twice. */
/*
 * A CATEGORY LABEL IS NOT A NAME, and until 2026-09-13 three things treated it
 * as one (OA-338).
 *
 * `classify()` supplies one of these strings when OpenStreetMap has not named
 * the place. It exists so the sheet can print *Community Centre* under a symbol
 * rather than nothing, and it is a DISPLAY string — but it was also being used
 * as the de-duplication identity and as the does-this-have-a-name test, and in
 * both of those it asserts something the data never said. Two unnamed sports
 * centres are not the same sports centre because they are both called `Leisure`.
 *
 * This set is the whole population of that mistake and is derived from the
 * fallbacks in `classify()` above; `test/poi_select.test.js` holds it against
 * them, so a new category with a new fallback cannot quietly escape it.
 */
const CATEGORY_LABELS = new Set(['Supermarket','Library','Museum','Town Hall',
  'Community Centre','Leisure','School','Park','Allotments','Industrial Estate',
  'Hospital','Theatre','Cinema','College','Post Office']);

/** True when this POI has no name of its own — blank, or a label standing in for one. */
function unnamed(name){ return !name || CATEGORY_LABELS.has(name); }

const metresApart = (a,b) => Math.hypot((a[0]-b[0])*111000,(a[1]-b[1])*70000);

/*
 * IS THIS THE SAME PLACE MAPPED TWICE? Three answers, and each distance is a
 * measurement rather than a preference (OA-338, 2026-09-13).
 *
 *   no name on one side   the only evidence is position, so 60 m — a shop mapped
 *                         as a node AND as its building. This is the arm OA-234
 *                         restored for blank names, now reaching the labels too.
 *   the same real name    250 m, because one site is often mapped as two ways:
 *                         St Ivo Outdoor 82 m, Wycombe Preparatory 123 m,
 *                         Westwood Primary 178 m, High March 183 m are all one
 *                         place. Beyond that a shared name is a CHAIN — four
 *                         Boots in Wisbech, five libraries in High Wycombe — and
 *                         collapsing them deleted 32 real places from the estate.
 *   one name inside the   60 m. `Tesco` and `Tesco Extra` 39 m apart are one shop
 *   other                 under two spellings; `Superdrug` and `Boots` 24 m apart
 *                         are two chemists, and the sheet drew one of them.
 *
 * Two DIFFERENT names never collapse, at any distance. That is the rule that
 * puts Boots back on the St Neots sheet, and it is deliberately the loose end of
 * the three: where OpenStreetMap maps two parts of one site under two names, both
 * are now drawn. That is the right way round — a spurious symbol is visible on
 * the page and answerable with `miss` in the landmark chooser, and a deleted one
 * is neither.
 */
function sameThing(a, b){
  if(a.cat !== b.cat) return false;
  const d = metresApart(a.ll, b.ll);
  if(unnamed(a.name) || unnamed(b.name)) return d < 60;
  if(a.name === b.name) return d < 250;
  const x = a.name.toLowerCase(), y = b.name.toLowerCase();
  if(x.includes(y) || y.includes(x)) return d < 60;
  return false;
}

/*
 * osmId — the OpenStreetMap element a POI was built from, as `<type>/<id>`
 * (`node/123`, `way/456`), the form openstreetmap.org uses in its own URLs.
 *
 * THE STABLE KEY STARTS HERE (buses-data OA-250, Peter's ruling of 2026-09-26).
 * `<cat>:<name>` is the key every tier answer, `internal.pois` override and
 * portal `data-key` is written against, and two places sharing it cannot be
 * told apart — 14 keys collided across 6 maps on 2026-09-24. The element id is
 * the one identity that does not collide and does not move when somebody
 * renames the place. The S2 pull never lost it: all 46 committed ci-reference
 * osm.json/osm2.json files carry a typed, unique id on every element (measured
 * 2026-09-27). It was dropped HERE, by the `{cat,name,ll}` literal below.
 *
 * READ since step 2 (2026-09-27): a tier answer or an `internal.pois` override
 * may be keyed `osm:<type>/<id>` instead, through keyedAnswer() below. No map
 * writes one yet, so the sheets are byte-identical. An element with no typed id (a hand-made test fixture) gives
 * a record with no `osm` key at all, rather than `osm: null`, so the records
 * every existing caller compares are unchanged. A de-duplicated pair keeps the
 * id of whichever record survives, which is the one whose name and coordinate
 * are drawn.
 */
function osmId(e){
  return (e && typeof e.type === 'string' && e.id != null) ? e.type + '/' + e.id : null;
}

/*
 * keyedAnswer — the one lookup every key-addressed answer goes through: a tier
 * in `poi.tiers` and an `internal.pois` override (buses-data OA-250, step 2).
 *
 * `osm:<type>/<id>` FIRST, then `<cat>:<name>`. The element id is the key that
 * can tell a same-name pair apart, so where a map holds both for one place the
 * id is the more specific answer and wins; the other place of the pair still
 * reads the `<cat>:<name>` answer. Returns `{ key, v }` — the key that matched,
 * as the customer wrote it, and its value — or null.
 *
 * Nothing in the estate writes an `osm:` key on the day this lands, so every
 * lookup falls through to `<cat>:<name>` exactly as before and no sheet moves.
 * Own properties only: a JSON object's prototype has no key with a colon in it,
 * so this answers as `in` did for every key that can be written.
 */
function keyedAnswer(map, p){
  if(!map || !p) return null;
  const own = k => Object.prototype.hasOwnProperty.call(map, k);
  if(p.osm && own('osm:' + p.osm)) return { key: 'osm:' + p.osm, v: map['osm:' + p.osm] };
  const k = p.cat + ':' + p.name;
  return own(k) ? { key: k, v: map[k] } : null;
}

/* A POI's `internal.pois` override (hide / pos / move), or {} — gen_internal.js
 * reads it twice and both must agree. `p` is the KEPT POI, so a tiers `as` has
 * already replaced its name; its element id does not move with a rename. */
function poiOverride(ovPois, p){
  const a = keyedAnswer(ovPois, p);
  return (a && a.v) || {};
}

function selectPois(elementSets, poiCfg, report) {
  const POI = poiCfg || {};
  /* LEVEL 1, THE CUSTOMER'S OFF SWITCH, IS THE ONLY SWITCH THAT DROPS HERE
   * (OA-517). It beats every tier, theirs and ours, and a category they have
   * switched off is not offered in the chooser place by place either — which is
   * what the portal's Landmarks page has always shown. Every other reason a
   * category is off is a DEFAULT, applied in applyTiers(). */
  const SW = customerSwitchOf(POI);
  let pois=[];
  for(const elements of elementSets){
    for(const e of (elements||[])){
      const t=e.tags||{}; const c=classify(t, POI); if(!c) continue;
      if(SW[CAT_SWITCH[c[0]]] === false) continue;
      const ll=e.lat!=null?[e.lat,e.lon]:(e.center?[e.center.lat,e.center.lon]:null); if(!ll) continue;
      const p={cat:c[0], name:c[1], ll};
      const id=osmId(e); if(id) p.osm=id;
      pois.push(p);
    }
  }
  /* industrial: an estate with no name of its own names nothing and is dropped,
   * always, like an unnamed green below. For a named one, poi.industrialKeep —
   * a list (array), "none", or (default) any named — is LEVEL 3 of OA-517's
   * order: the estates it does not keep are defaulted to `miss` in
   * applyTiers(), where a tier can still bring one in. It is read HERE, on the
   * name as OpenStreetMap spells it, because that is what every committed list
   * was written against and tidying has not run yet. A customer who switched
   * estates on has asked for them, and that beats our list (level 1). */
  const IND = POI.industrialKeep;
  pois = pois.filter(p => p.cat!=='industrial' || !!(p.name && p.name!=='Industrial Estate'));
  const notKept = new WeakSet();
  if(SW.industrial !== true){
    for(const p of pois){
      if(p.cat!=='industrial') continue;
      if(IND==='none' || (Array.isArray(IND) && !IND.includes(p.name))) notKept.add(p);
    }
  }
  // drop POIs whose name matches any excludeName pattern (case-insensitive, any cat)
  const EXN = POI.excludeName||[];
  if(EXN.length){ const exRe=new RegExp(EXN.join('|'),'i'); pois=pois.filter(p=>!exRe.test(p.name)); }
  // drop unnamed greens (always)
  pois = pois.filter(p=> !(p.cat==='park' && (p.name==='Park'||!p.name)));
  // tidy names: generic strip, then per-town tidy[] (suffix replaces), then canon[] (whole-name)
  const TIDY  = (POI.tidy ||[]).map(([re,to])=>[new RegExp(re),    to]);
  const CANON = (POI.canon||[]).map(([re,to])=>[new RegExp(re,'i'),to]);
  for(const p of pois){
    p.name = p.name.replace(/\s*\(.*?\)/g,'').replace(/\s*-\s*building$/i,'').trim();
    for(const [re,to] of TIDY) p.name = p.name.replace(re,to);
    for(const [re,to] of CANON) if(re.test(p.name)) p.name=to;
  }
  /* de-duplicate by cat+name, and collapse near-duplicate points (<60 m).
   *
   * `p.name &&` IS LOAD-BEARING (OA-234, 2026-09-04). Without it two POIs whose
   * names are both '' compare EQUAL by name, so the second unnamed pharmacy in a
   * town was deleted here at ANY distance whatever — it never became a candidate,
   * never reached the landmark chooser, never got a symbol and never got a key,
   * because there was no second POI. Measured directly rather than read: two
   * unnamed `amenity=pharmacy` 5.5 km apart came out as one, while two NAMED
   * supermarkets the same distance apart came out as two.
   *
   * The blank case belongs to `near()` alone, which is the question this arm was
   * always meant to be asking: 60 m means *the same place mapped twice*. Two
   * survivors then share the key `pharmacy:` — a real collision, and the one the
   * row was originally filed about — so applyTiers REPORTS it below rather than
   * this line hiding it. Measured over all 18 sheet-drawing maps' latest S2
   * sweeps on 2026-09-04: zero POIs un-deleted anywhere, so the fix is byte-inert
   * on today's estate and is here for the town that gets a second one.
   *
   * A NAMED newcomer REPLACES an unnamed incumbent (OA-347, 2026-09-25). Keeping
   * the first meant file order chose between two records of one place, and in
   * March it chose the nameless node over `George Campbell Leisure` 19 m away,
   * so the site went blank. The name is strictly more information than its twin
   * holds, so it wins, bringing its own coordinate. Every tie — both named, both
   * unnamed — still keeps the first. Measured over the 11 committed packs on
   * 2026-09-14: March is the only candidate list this changes. */
  const dedup=[];
  outer: for(const p of pois){
    for(let i=0; i<dedup.length; i++){
      const q=dedup[i];
      if(sameThing(q,p)){
        if(unnamed(q.name) && !unnamed(p.name)) dedup[i]=p;
        continue outer;
      }
    }
    dedup.push(p);
  }
  return applyTiers(dedup, POI, report, notKept);
}

/*
 * tiers — the customer's must / may / miss answer, applied LAST.
 *
 * AFTER de-duplication, not before, and that ordering is the whole reason this
 * is a function rather than three lines in the filter chain. De-duplication
 * keeps the FIRST of a colliding pair: a tier applied earlier could be attached
 * to the copy that is about to be thrown away, and the key would then be
 * recorded as APPLIED while nothing on the sheet had changed. Running here means
 * the keys this reads are exactly the identities that reach the page, which is
 * also exactly what the worksheet asks the customer about.
 *
 * A `miss` is no more expensive here than it would have been earlier — nothing
 * outside this module has seen the list yet, so a POI dropped on this line never
 * reserves its box, never becomes an anchor and never reaches ci-reference.
 */
function applyTiers(pois, POI, report, notKept){
  const TIERS = POI.tiers || null;
  const rule = v => (typeof v === 'string' ? { tier: v, as: null }
                                           : { tier: (v && v.tier) || 'may', as: (v && v.as) || null });

  /* THE DEFAULT IS NOT ALWAYS `may` ANY MORE (OA-238, Peter's decision 2026-09-03).
   *
   * A POI with no name prints nothing beside its symbol — `classify()` supplies a
   * fallback name for every category except `pharmacy`, `gp`, `pub` and `station`,
   * so the population of this rule is a chemist, a surgery, or (since OA-340 and
   * OA-453, on a town that has switched them on) a pub or a station OpenStreetMap
   * has not named.
   * It costs the same 4.2 x 4.2 mm box and the same placer anchor as a named one,
   * for a bare glyph nobody chose. So it defaults to NOT DRAWN.
   *
   * IT IS STILL OFFERED, and that is the half that makes this Peter's answer
   * rather than the "just drop them" he was offered. It stays in
   * `report.candidates` — the list the portal's landmark chooser enumerates —
   * carrying `tier:'miss'`, so the person who lives there sees the row, can give
   * it a name with `as` (which promotes it, because `rule()` reads an object with
   * no explicit tier as `may`) or can confirm the `miss`. A POI absent from that
   * list could not be shown as missed and could never be turned back on, which is
   * the one-way control the block below already warns about.
   *
   * AN EXPLICIT ANSWER STILL WINS, in both directions. This is a DEFAULT, and a
   * town that has classified `"pharmacy:"` keeps whatever it said. High Wycombe
   * says `"may"`, which is why the estate loses two symbols under this change and
   * not three — see report.namelessKeptByTier below, which exists so that is
   * visible at build time rather than being something a reader has to know. */
  /* OA-338 WIDENS THIS TO THE CATEGORY LABELS, 2026-09-13, and the paragraph
   * above is why: it says the whole population of this rule is a chemist or a
   * surgery, because those are the only two categories `classify()` leaves
   * blank. That was true of the CODE and never of the RULE. An unnamed sports
   * centre reached here called `Leisure`, read as named, defaulted to `may` and
   * printed the word *Leisure* on the sheet beside its symbol — `leisure` is an
   * auto-named category — which is exactly the bare glyph nobody chose that this
   * default exists to stop, wearing a label to get past it. Wisbech has four
   * unnamed sports centres and printed *Leisure*; it is now offered four rows
   * in the chooser and prints none of them until somebody names one. */
  /* THE LABEL RULE APPLIES HERE ONLY TO A CATEGORY THAT PRINTS A NAME, and that
   * narrowing was bought by looking at the artwork rather than by reasoning
   * (OA-338, the estate rollout). Dropping every label-named POI took eleven
   * symbols off the estate: ten were `Leisure`, `Community Centre` and
   * `Allotments` -- auto-named categories where the label WAS the visible word,
   * and exactly what this default exists to stop. The eleventh was
   * Beaconsfield's town hall, and it was a plain regression.
   *
   * A symbol-only category prints nothing either way, so OA-238's argument --
   * `a bare glyph nobody chose` -- does not reach it: for a town hall, a library
   * or a museum the CATEGORY is the choice, the symbol is the information, and
   * whether OpenStreetMap happens to carry a name changes nothing a reader sees.
   * For pharmacy and gp, which reach here genuinely blank, the behaviour is
   * exactly what OA-238 decided and this line is unchanged. A `pub` reaches here
   * blank too but is auto-named, so it takes the first arm and is missed — which
   * is OA-340's own answer to *what does a nameless pub do*. A `station` (OA-453)
   * takes the same arm for the same reason.
   *
   * De-duplication still reads a label as no-name for EVERY category, which is
   * the other half of OA-338 and is not affected: two unnamed town halls 5 km
   * apart are two town halls. */
  const noName = p => (AUTO_NAMED_CATS.includes(p.cat) ? unnamed(p.name) : !p.name);
  /* A PLACE IN A CATEGORY THIS MAP HAS OFF DEFAULTS TO `miss` (OA-517) — off
   * by the engine default, by the map's poi.exclude, or an estate its
   * industrialKeep does not keep. It is a DEFAULT, so an explicit tier below
   * beats it in both directions, and the place is offered in
   * `report.candidates` as a miss so the chooser can bring it in. The
   * customer's own off switch never reaches here: selectPois() dropped it. */
  const offHere = p => {
    const sw = CAT_SWITCH[p.cat];
    return (!!sw && !categoryOn(POI, sw)) || (!!notKept && notKept.has(p));
  };
  const defaultRule = p => ({ tier: noName(p) || offHere(p) ? 'miss' : 'may', as: null });
  // `osm:<type>/<id>` before `<cat>:<name>` (OA-250) — see keyedAnswer().
  const answer = p => keyedAnswer(TIERS, p);
  const explicit = p => !!answer(p);
  const ruleFor = p => { const a = answer(p); return a ? rule(a.v) : defaultRule(p); };

  /* CANDIDATES — every identity that got this far, whatever its tier, filled
   * whether or not this town has classified anything.
   *
   * A `miss` LEAVES NO TRACE ANYWHERE DOWNSTREAM. That is the point of doing it
   * here rather than at render time, and it is also the reason a caller that
   * wants to OFFER the choice cannot read the answer back off the finished
   * sheet: until 2026-09-01 the portal enumerated a map's POIs by running the
   * generator and scraping `data-key` out of the SVG, so a POI somebody had
   * classified `miss` was absent from the list, could not be shown as missed,
   * and could never be turned back on. One-way controls are how a customer
   * comes to distrust the whole panel.
   *
   * So the list of what COULD be drawn is published here, beside the list of
   * what will be — same chain, same de-duplication, same tidy rules, no second
   * code path to drift. It is read before the rename below, because the key a
   * tier is written against is the identity as it stood BEFORE `as` replaced
   * it, and a chooser that offered the new name would write a key that matches
   * nothing. */
  if(report){
    report.candidates = pois.map(p => {
      const k = p.cat + ':' + p.name;
      const r = ruleFor(p);
      const c = { key:k, cat:p.cat, name:p.name, ll:p.ll, tier:r.tier, as:r.as, printsName:printsName(p) };
      // The chooser's future stable key (OA-250). The portal picks candidate
      // fields by name (src/routes/editor.js), so an extra one is inert there.
      if(p.osm) c.osm = p.osm;
      return c;
    });
    /* TWO CANDIDATES SHARING ONE KEY, which only became possible on 2026-09-04
     * (OA-234). Until then de-duplication deleted the second unnamed POI of a
     * category, so this list could not have had a duplicate in it — which is why
     * the measurement that reported "duplicate keys: none" for every town could
     * never have said anything else. Now the second one survives, and two POIs
     * keyed `pharmacy:` share an override key, a tier answer and a placer anchor
     * id. That is a real problem and it is REPORTED rather than silently
     * collapsed, because the alternative is the deletion this row removed.
     * `renameCollisions` below cannot cover it: it runs only for a town with a
     * `poi.tiers` block, and it looks at names AFTER renaming. */
    const seenK = new Set(), dupK = [];
    for(const p of pois){
      const k = p.cat + ':' + p.name;
      if(seenK.has(k)){ if(!dupK.includes(k)) dupK.push(k); } else seenK.add(k);
    }
    report.duplicateCandidateKeys = dupK;
    // A nameless POI that is drawn only because this town's config says so. Not a
    // fault — it is the customer's answer — but it is the one case where the sheet
    // disagrees with the default, so say which town and which key.
    report.namelessKeptByTier = pois.filter(p => !p.name && explicit(p) && ruleFor(p).tier !== 'miss')
                                    .map(p => answer(p).key);
  }

  const used = new Set();
  const kept = [];
  for(const p of pois){
    // No early return on a missing TIERS block any more: the nameless default
    // above has to apply to a town that has classified nothing, and Huntingdon
    // and St Neots — the two the estate loses a symbol on — are exactly that.
    /* The key is stamped onto the POI as well as counted. `as` REPLACES the
     * identity two lines below, so a caller holding the kept POI afterwards
     * cannot reconstruct which answer it came from — and the one thing a caller
     * has to be able to say about a classified place it then drops is which key
     * the customer wrote. `tierKey` is that key as they wrote it, before any
     * rename. It is read by gen_internal.js's culledAfterTiers block (OA-250
     * item 2) and by nothing else; it is not serialised anywhere.
     * Only the key that APPLIED counts as used: a `<cat>:<name>` answer whose
     * every place is answered by an `osm:` key took effect nowhere, and is
     * reported in unknownTierKeys like any other answer nobody saw land. */
    const a = answer(p);
    if(a){ used.add(a.key); p.tierKey = a.key; }
    const r = ruleFor(p);
    if(r.tier === 'miss') continue;                // never drawn, never reserved
    if(r.as) p.name = r.as;                        // a rename REPLACES the identity
    if(r.tier === 'must') p.tier = 'must';
    kept.push(p);
  }
  if(report && TIERS){
    // A key nobody matched is the failure this whole block exists to avoid: the
    // customer believes their answer was applied and no sheet ever changed.
    report.unknownTierKeys = Object.keys(TIERS).filter(k=>!used.has(k));
    // A rename can only collide AFTER the fact, because de-duplication has
    // already run on the old names. Two POIs sharing one key share an override
    // key and a placer anchor id, so say so rather than drawing them both.
    const seen = new Set(), dup = [];
    for(const p of kept){ const k=p.cat+':'+p.name; if(seen.has(k)) dup.push(k); else seen.add(k); }
    report.renameCollisions = dup;
    report.tierCounts = { must:0, may:0, miss:0 };
    for(const k of Object.keys(TIERS)){
      const t = rule(TIERS[k]).tier;
      if(report.tierCounts[t] != null) report.tierCounts[t]++;
    }
  }
  return kept;
}

/* A TIER THAT MATCHED AND WAS THEN CULLED BY THE SHEET (OA-250 item 2).
 *
 * `report.unknownTierKeys` catches the answer that matched nothing. This is the
 * opposite and quieter failure: the key DID match a real POI, so it is not
 * unknown, and the place then never became a label candidate on that sheet, so
 * it is not in `unplaced.json` either. It falls out between the two, and until
 * this function existed nothing anywhere said so. High Wycombe is the worked
 * case: the Library and the Museum were both marked `must` in the chooser on
 * 2026-09-02 and both sit inside that town's 600 m `coreBox`, which the
 * geographic sheet leaves blank — so the two places a visitor is most likely to
 * be walking to are the two the sheet cannot name.
 *
 * IT LIVES HERE AND NOT IN THE GENERATOR because the tier key is this module's
 * fact — `as` replaces the identity, so only `tierKey` still holds the key the
 * customer wrote — while the reason is the generator's, and is passed in. A
 * generator supplies `why`: a function from the POI's CURRENT key (after any
 * rename, which is what a frame test would have been given) to a short reason,
 * or a falsey value when the place was drawn.
 *
 * `hide` IS NOT REPORTED, and that exclusion is the point rather than an
 * oversight. It is an override the customer wrote themselves, in a file they
 * can read, saying exactly this: an answer that succeeded. The frame and the
 * core are decisions the ENGINE made about their answer, and those are the ones
 * they are owed a sentence about.
 *
 * Takes the KEPT list — a `miss` never reaches a sheet at all and its absence is
 * the answer working, not failing.
 *
 * ONE ROW PER KEY, not per POI. Where two places share a key — the collision
 * item 1 of OA-250 is about — there is still only ONE answer, written once, and
 * the customer is owed one sentence about it. High Wycombe carries three Boots
 * and would otherwise name the same key three times in a message already long
 * enough to go unread. A row is `must` if ANY of the places under that key was.
 *
 * SORTED, because a build message is read by a person and `must` is the thing
 * they answered hardest: the strongest answers first, and stable within that so
 * the line does not reshuffle between two builds of the same sheet. */
function culledAfterTiers(kept, why){
  const byKey = new Map();
  for(const p of kept){
    if(!p.tierKey) continue;                       // nobody classified this place
    const reason = why(p.cat + ':' + p.name);
    if(!reason || reason === 'hide') continue;
    const row = byKey.get(p.tierKey);
    if(row){ row.must = row.must || p.tier === 'must'; }
    else byKey.set(p.tierKey, { key: p.tierKey, why: reason, must: p.tier === 'must' });
  }
  const out = [...byKey.values()];
  out.sort((a,b) => (b.must - a.must) || 0);       // stable: insertion order within a tier
  return out;
}

/* The build message for the rows above, or '' when there are none — here rather
 * than in the generator because gen_internal.js is the file the line ratchet
 * holds, and a paragraph of prose about tiers is exactly the growth that rule
 * exists to push back into a module.
 *
 * CAPPED AT SIX, like the unplaced-labels line it sits beside. High Wycombe
 * culls 31 keys; a message naming all of them is a paragraph nobody reads and
 * the three that matter are buried in it. The `must`s are sorted first and the
 * count carries the rest. */
function culledAfterTiersNote(culled){
  if(!culled.length) return '';
  const musts = culled.filter(c=>c.must).length;
  const where = c => (c.why === 'core' ? 'inside the blank coreBox' : 'outside the frame');
  return 'poi.tiers: ' + culled.length + ' classified place' + (culled.length>1?'s':'')
    + ' matched a key and then fell off this sheet'
    + (musts ? ' — ' + musts + ' of them a "must"' : '') + ': '
    + culled.slice(0,6).map(c => '"'+c.key+'" ('+where(c)+(c.must?', a "must"':'')+')').join(', ')
    + (culled.length>6 ? ', and ' + (culled.length-6) + ' more' : '')
    /* `coreBox` BARE, with no `design.` in front of it: it is a top-level
     * routes.json key read through complexity_ladder.js, and the prefixed
     * spelling invented a 37th design key for the register gate to hunt — which
     * that gate caught in CI, from inside a string, and then again from inside
     * the comment that explained the first one. */
    + '. The answer was applied and the sheet still cannot show it. Widen or drop'
    + ' the coreBox, widen the frame, or tell whoever classified it that this'
    + ' place is off the edge of the town sheet.';
}

/* ONE PLACER IDENTITY PER POI, whatever its key (buses-data OA-250 item 1).
 *
 * The labeller files every result under the label's id, so two POIs queued as the
 * same `poi:<category>:<name>` came back as ONE record read twice: the second
 * caption printed on top of the first at byte-identical coordinates, the first
 * POI's own name was lost without appearing in unplaced.json, and its icon box and
 * spreadIcons nudge were the other one's. Nine captions on four committed sheets
 * were doubled that way (High Wycombe's Aldi and British Legion, St Neots' two
 * Lidls 2.9 km apart), measured 2026-09-17 and again 2026-09-24.
 *
 * The FIRST POI with a key keeps the key itself, so a sheet with no collision
 * moves no byte; the second is `<key>#2`, the third `<key>#3`, in the order
 * selectPois returned them — which is file order, so it is stable between builds.
 * This is the RENDER identity only: the override key, the tier answer and the
 * editor's data-key are still `<category>:<name>` and still address both places,
 * which is the half of OA-250 this does not close. A reader of `poi:` ids in
 * unplaced.json strips the `#n` to get back to the key (poi_worksheet.js).
 *
 * Returns a Map from each POI object to its id. */
function placerIds(pois){
  const seen = new Map(), ids = new Map();
  for(const p of pois){
    const k = p.cat + ':' + p.name, i = (seen.get(k) || 0) + 1;
    seen.set(k, i);
    ids.set(p, i === 1 ? k : k + '#' + i);
  }
  return ids;
}

/**
 * The categories a town can switch — the ones `classify()` reads through
 * categoryOn(). A customer's category switch may name these and nothing else;
 * every other category is on for every town and is answered one place at a time
 * with a tier. `postoffices` and `industrial` joined on 28 September 2026.
 */
const OPT_IN_CATS = ['allotments', 'pubs', 'stations', 'postoffices', 'industrial'];

/**
 * The switchable categories that are ON until a town switches them off (the 28
 * September 2026 review). The rest of OPT_IN_CATS are off until switched on.
 */
const DEFAULT_ON_CATS = ['pubs', 'stations'];

/**
 * Each switch's POI category, and the reverse. The switch is named in the
 * plural and the category in the singular (`pubs` draws `pub`), which is how
 * a key `pub:The Bell` is found to belong to the `pubs` switch. One copy,
 * here; poi_tiers_sync.js reads this rather than keep its own.
 */
const SWITCH_CAT = { allotments: 'allotments', pubs: 'pub', stations: 'station', postoffices: 'postoffice', industrial: 'industrial' };
const CAT_SWITCH = Object.fromEntries(Object.entries(SWITCH_CAT).map(([s, c]) => [c, s]));

/*
 * AN OPT-IN SYMBOL GIVES WAY (buses-data OA-522). A pub, a station, a post
 * office, allotments or an industrial estate is on the sheet because a category
 * is switched on, not because a reader navigates by it the way they do by the
 * supermarket or the hospital. So where one lands on route ink, on another symbol
 * or on a route badge, it moves to the nearest clear spot within OPT_IN_REACH mm
 * of where it stands, and where there is none it is left off — as an unplaceable
 * label already is. Found on March's first fresh pull (v2.67, withdrawn): ten pub
 * glasses stacked on the route bundle at March Town, one of them over the 56 badge.
 * Core categories keep exactly the placement they had.
 */
const OPT_IN_REACH = 4;
const isOptInSymbol = (cat) => Object.prototype.hasOwnProperty.call(CAT_SWITCH, cat);

/*
 * The nearest point to (x, y), within `reach` mm, at which `free(x, y)` holds:
 * the point itself first, then rings every 1 mm, each walked from due east
 * anticlockwise in steps that keep neighbouring candidates about 0.8 mm apart.
 * Deterministic — a fixed order and no tie left to the sort. Null when every
 * candidate is taken.
 */
function clearSpot(x, y, free, reach = OPT_IN_REACH) {
  if (free(x, y)) return [x, y];
  for (let r = 1; r <= reach + 1e-9; r += 1) {
    const n = Math.max(8, Math.ceil(2 * Math.PI * r / 0.8));
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * i / n;
      const px = x + r * Math.cos(a), py = y - r * Math.sin(a);
      if (free(px, py)) return [px, py];
    }
  }
  return null;
}

/*
 * HOW gen_internal.js APPLIES IT. An opt-in symbol takes no part in
 * spreadIcons() or reserveIcons(), so every core symbol keeps exactly the place
 * it had. It is placed LAST, just before the symbols are drawn, when the routes,
 * the badges, the road names, the notes and every core symbol have claimed their
 * space: `free(x, y)` there says whether a symbol at that point would be clear of
 * route ink (read off the SVG built so far, as the label placer reads it), of
 * every route badge and of everything reserved, and `place` reserves it, so its
 * name is placed round it like any other. The first cut placed them BEFORE the
 * badges, clear of the ink but hard against it, and on March's schematic the 56
 * badge then found its spot taken by a pub: a badge says which bus stops here,
 * and the pub is the one that gives way. Exempt, and placed as before: a symbol
 * put somewhere by hand (overrides `pos` or `move`), because somebody chose that
 * spot, and a `must`, because a customer said it matters.
 */
const givesWay = (p, o) => isOptInSymbol(p.cat) && p.tier !== 'must' && !(o && (o.pos || o.move));

/* Each site {p, t} in order: placed at its nearest free spot, or returned as left off. */
function placeOptInSymbols(sites, { free, place, reach = OPT_IN_REACH, admit }) {
  const off = [];
  for (const e of sites) {
    if (admit && !admit(e)) continue;   // design.landmarkRule's budget (landmark_rule.js), which records why
    const at = clearSpot(e.t.x, e.t.y, free, reach);
    if (at) place(e, at); else off.push(e);
  }
  return off;
}

/*
 * A NAMED symbol IS NOT LEFT OFF WHERE IT CAN BE SEATED WITHOUT COST (buses-data OA-559).
 * Leaving a symbol off took its name with it, and the place index numbers a name
 * beside its symbol, so a named pub with no clear spot vanished whole where an
 * unplaceable label is at least numbered: Beaconsfield's The Chiltern, and Ely
 * Co-op's The High Flyer. After every label is queued, a named symbol that was left
 * off gets a second look: the nearest spot within the reach that is clear of
 * everything reserved and of every badge (`free`, which may sit on route ink, the
 * lesser harm where the first look refused it, unless the map sets design.strandedOnInk:false
 * and then it is the first look's own test, ink included) AND at which `safe` says it unseats no
 * label the sheet already has. March's pubs, seated here without that test, cost it
 * Aldi and Heron Foods, and a pub is not worth a core name. Unnamed symbols have
 * nothing else to lose and stay off. Returns the sites still left off.
 */
function seatStrandedSymbols(sites, { free, ctx, seat, reach = OPT_IN_REACH, admit }) {
  const left = [];
  for (const e of sites) {
    if (admit && !admit(e)) continue;
    const named = !!(e.p && typeof e.p.name === 'string' && e.p.name.trim());
    const at = named ? clearSpot(e.t.x, e.t.y, (x, y) => free(x, y) && safe(ctx, e, x, y), reach) : null;
    if (at) seat(e, at); else left.push(e);
  }
  return left;
}

/* A symbol that costs a label, or whose own name would go unseated, is not worth it: the ledger counts an
 * unseated name as a defect. `ctx` is {LAB, labelRequest, poiBox, notToScale, half}; no LAB (labels engine v1)
 * places labels as it goes and has nothing to ask. */
function safe(ctx, e, x, y) {
  if (!ctx || !ctx.LAB) return true;
  const h = ctx.half;
  return !ctx.LAB.unseats([x - h, y - h, x + h, y + h], strandedNameRequest(e, x, y, ctx.labelRequest, ctx.poiBox, ctx.notToScale, h)).length;
}

/* Move a site's nudge so its symbol stands at `at` (the opt-in symbols are placed after spreadIcons). */
function optInNudge(poiNudge, { t }, at) {
  const n = poiNudge.get(t.u) || [0, 0];
  poiNudge.set(t.u, [n[0] + at[0] - t.x, n[1] + at[1] - t.y]);
}

/* The v2 request a stranded symbol's name would be queued as at (x, y), or null where no name is printed. Built
 * through the same labelRequest and the same rule as poiMark(), so the trial cannot disagree with the drawing. */
function strandedNameRequest(e, x, y, labelRequest, poiBox, notToScale, half) {
  const o = e.t.o;
  if (!(o.force === true || (printsName(e.p) && o.force !== false))) return null;
  return labelRequest(x, y, e.p.name, 2.5, '#222', false, poiLabelOverride(o.label, notToScale),
    poiBox.get(e.t.u) || [x - half, y - half, x + half, y + half], { id: 'poi:' + e.t.u, priority: labelPriority(e.p) });
}

/* The build note naming what was left off, or '' when nothing was. Prefixed
 * `poi:` so build_log.js reads it as its own WARN entry. */
function optInNote(names, reach = OPT_IN_REACH) {
  if (!names.length) return '';
  return 'poi: ' + names.length + ' opt-in symbol' + (names.length > 1 ? 's' : '') + ' left off, because every spot within '
    + reach + ' mm of each is on route ink, a route badge, another symbol or a name already placed (OA-522): ' + names.join(', ') + '.';
}

/** The customer's category switch as mergePoiOverlay() recorded it, or {}. */
function customerSwitchOf(P){
  const s = P && P.customerSwitch;
  return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
}

/*
 * IS THIS SWITCHABLE CATEGORY ON FOR THIS TOWN? The one answer, read by
 * applyTiers() as the default for a place nobody has tiered, and exported so
 * the portal's Landmarks page can ask the same question rather than read
 * `poi.include` as if it were the whole answer. Since OA-517 it is a DEFAULT: a
 * tier on one place beats it, except where the answer came from the customer's
 * own switch, which beats the tier too (selectPois()).
 *
 *   customerSwitch  the customer's portal switch, as mergePoiOverlay() kept it
 *                apart. Wins over everything below (level 1 of OA-517's order).
 *   poi.exclude  switched OFF. Wins over everything, so a town can turn off a
 *                category that is on by default. Written by mergePoiOverlay()
 *                for a default-on category and never needed for the others.
 *   poi.include  switched ON, as it has always meant.
 *   otherwise    DEFAULT_ON_CATS decides.
 *
 * `poi.industrialKeep` does NOT switch estates on. On 2026-09-28 only St Ives
 * (a named list) and High Wycombe Aldi ("named") were drawing any, and both were
 * our own choices rather than a customer's, so Peter ruled they follow the new
 * default like every other map; industrialKeep still chooses WHICH estates once
 * a town has switched them on.
 */
function categoryOn(poiCfg, cat){
  const P = poiCfg || {};
  const sw = customerSwitchOf(P)[cat];
  if (typeof sw === 'boolean') return sw;
  if (Array.isArray(P.exclude) && P.exclude.includes(cat)) return false;
  if (Array.isArray(P.include) && P.include.includes(cat)) return true;
  return DEFAULT_ON_CATS.includes(cat);
}

/**
 * A town's `routes.json` poi block with the customer's overrides laid over it —
 * the ONE place that rule lives, so the generator and the portal's landmark
 * chooser cannot disagree about what a map would draw (buses-data OA-439, B1 of
 * the config tailoring audit).
 *
 * `ov` is the overrides file's `internal` object. Two keys are read:
 *
 *   poiTiers   { "<cat>:<name>": {tier, as?} } — merged per key over poi.tiers,
 *              the overrides winning (OA-212; this is the block that used to be
 *              written inline in gen_internal.js).
 *   poiInclude { "<opt-in category>": true | false } — the category switch.
 *              `true` adds the category to poi.include and `false` removes it,
 *              so a customer can switch pubs OFF on a town whose pack switched
 *              them on as well as on where it did not. Where removing it from
 *              poi.include is not enough — a DEFAULT_ON_CATS category — `false`
 *              also adds it to poi.exclude, and `true` takes it back out. A
 *              category that is off without one never gets one.
 *              THE ANSWER IS ALSO KEPT AS GIVEN, in `customerSwitch`
 *              ({ "<category>": true | false }), because OA-517 ranks it above
 *              every tier and our own include / exclude below them: folded into
 *              poi.exclude alone, a customer's "off" could not be told from
 *              ours, and a tier would bring the place back. A key outside
 *              OPT_IN_CATS, or a value that is not a boolean, is ignored here:
 *              the portal's safeSubset.js refuses it with a reason before it is
 *              ever saved, and a generator is the wrong place to explain one.
 *
 * ABSENT, THIS RETURNS `base` ITSELF, untouched and unallocated, which is what
 * keeps every map with no answer byte-identical — the same promise the inline
 * block made.
 */
function mergePoiOverlay(base, ov) {
  const b = base || {};
  const o = ov || {};
  const tiers = o.poiTiers && typeof o.poiTiers === 'object' && Object.keys(o.poiTiers).length ? o.poiTiers : null;
  const sw = o.poiInclude && typeof o.poiInclude === 'object' && !Array.isArray(o.poiInclude) ? o.poiInclude : null;
  const touches = sw && OPT_IN_CATS.some((c) => typeof sw[c] === 'boolean');
  if (!tiers && !touches) return b;
  const out = Object.assign({}, b);
  if (tiers) out.tiers = Object.assign({}, b.tiers || {}, tiers);
  if (touches) {
    let inc = Array.isArray(b.include) ? b.include.slice() : [];
    let exc = Array.isArray(b.exclude) ? b.exclude.slice() : [];
    // Each switch writes the least that makes categoryOn() give its answer: an
    // include entry only where the category would otherwise be off, an exclude
    // entry only where it would otherwise be on.
    const now = (c) => categoryOn(Object.assign({}, b, { include: inc, exclude: exc }), c);
    for (const c of OPT_IN_CATS) {
      if (sw[c] === true) {
        exc = exc.filter((x) => x !== c);
        if (!now(c)) inc.push(c);
      }
      if (sw[c] === false) {
        inc = inc.filter((x) => x !== c);
        if (now(c)) exc.push(c);
      }
    }
    out.include = inc;
    // Only written when there is something in it, or when the pack had one.
    if (exc.length || Array.isArray(b.exclude)) out.exclude = exc;
    out.customerSwitch = Object.fromEntries(OPT_IN_CATS.filter((c) => typeof sw[c] === 'boolean').map((c) => [c, sw[c]]));
  }
  return out;
}

/**
 * pushOffBoxes — one round of pushing symbols off boxes painted UNDER them (buses-data
 * OA-523). A town sheet's central square and its name are drawn before the symbols
 * and the symbols are painted last, so a supermarket on the central stop covered the
 * square on March's fresh pull and a town hall covered half the town's name, on this
 * and five other towns, with no check able to see it. spreadIcons() calls this in each
 * round of its repulsion: every unpinned symbol whose `h`-inflated box overlaps a box
 * in `boxes` moves out across the nearest edge, and is marked `offBox` so the caller
 * lets it stray twice the usual cap (March's town hall needed 4.2 mm against 2.6).
 * Returns the deepest overlap it found, which the caller's convergence test reads.
 */
function pushOffBoxes(S, boxes, h) {
  let worst = 0;
  for (const s of S) {
    if (s.pinned) continue;
    for (const [x0, y0, x1, y1] of boxes) {
      const pen = [s.x - x0 + h, x1 + h - s.x, s.y - y0 + h, y1 + h - s.y], m = Math.min(...pen);
      if (m <= 0) continue;
      worst = Math.max(worst, m); s.offBox = true;
      const i = pen.indexOf(m);
      if (i === 0) s.x -= m; else if (i === 1) s.x += m; else if (i === 2) s.y -= m; else s.y += m;
    }
  }
  return worst;
}

module.exports = { classify, selectPois, placerIds, keyedAnswer, poiOverride, mergePoiOverlay, OPT_IN_CATS, DEFAULT_ON_CATS, SWITCH_CAT, CAT_SWITCH, OPT_IN_REACH, isOptInSymbol, clearSpot, givesWay, placeOptInSymbols, seatStrandedSymbols, strandedNameRequest, optInNudge, optInNote, pushOffBoxes, categoryOn, labelPriority, applyTiers, culledAfterTiers, culledAfterTiersNote, sameThing, unnamed, CATEGORY_LABELS, AUTO_NAMED_CATS, printsName, poiLabelOverride };
