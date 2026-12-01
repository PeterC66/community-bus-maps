/* design.exitRowsMax (buses-data plan, the fifth sample, 1 December 2026): at most
 * `max` destination rows at one exit of the internal sheet. East Farleigh's west exit
 * stacked five, "to Tunbridge Wells", "to Pembury", "to Five Oak Green", "to Larkfield"
 * and "to Kings Hill", each with its badges, down the frame edge. Above the cap the
 * rows served by fewest routes become one last row, its badges together and its caption
 * "to A, B & more" (or "to A & B"); the external sheet names every destination. The
 * drafter sets it; absent or not an integer of at least 2, `groups` is left as it is.
 *
 * `groups` is gen_internal.js's list of { label, ms } rows for one exit cluster, in
 * the order they were met; it is changed in place and returned. */
function capExitRows(groups, max) {
  if (!Number.isInteger(max) || max < 2 || groups.length <= max) return groups;
  const rank = groups.map((g, i) => ({ g, i })).sort((a, b) => b.g.ms.length - a.g.ms.length || a.i - b.i);
  const keep = new Set(rank.slice(0, max - 1).map(x => x.g));
  const rest = groups.filter(g => !keep.has(g)), names = rest.map(g => g.label).filter(Boolean);
  const label = names.length <= 2 ? names.join(' & ') : names.slice(0, 2).join(', ') + ' & more';
  const merged = { label: label || null, ms: rest.flatMap(g => g.ms) };
  groups.splice(0, groups.length, ...groups.filter(g => keep.has(g)), merged);
  return groups;
}

module.exports = { capExitRows };
