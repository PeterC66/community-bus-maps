// busmaps.uk/<town> -> the new site's page for that town (buses-data, the unattended plan, item 2).
//
// Every sheet the new pipeline draws prints `busmaps.uk/<town>` in its footer, and until the domain
// moves to the new site the portal answers that address. town-slugs.json is every qualifying place
// in the pipeline's town list, each as the engine's public_page() spells it.
//
// Asked only from the not-found handler, so no route or file of the portal's own can be shadowed.
// A 302 and not a 301: at go-live the same address serves the page itself, and a browser must not
// have remembered that it once went elsewhere.
import { readFileSync } from 'node:fs';

export const NEW_SITE = 'https://peterc66.github.io/busmaps/';
const SLUGS = new Set(JSON.parse(readFileSync(new URL('./town-slugs.json', import.meta.url), 'utf8')));

export function townRedirect(method, url) {
  if (method !== 'GET' && method !== 'HEAD') return null;
  const m = /^\/([A-Za-z0-9-]+)\/?(?:\?.*)?$/.exec(url);
  const slug = m && m[1].toLowerCase();
  return slug && SLUGS.has(slug) ? `${NEW_SITE}${slug}/` : null;
}
