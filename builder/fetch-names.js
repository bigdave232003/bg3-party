'use strict';
// Look up real display names for named NPCs on bg3.wiki (NPC pages list their internal S_... name).
// node fetch-names.js S_GOB_RaiderBold S_GOB_Eye ...   (or: node fetch-names.js --from ../_build/party-new.needwiki.json)
// Results are cached in data/wiki-names.json as { osirisName: "Page title" | null }.
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, 'data', 'wiki-names.json');
const cache = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
let names = process.argv.slice(2);
if (names[0] === '--from') names = JSON.parse(fs.readFileSync(names[1], 'utf8')).names || [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');

(async () => {
  let n = 0;
  for (const name of names) {
    if (name in cache) continue;
    const url = 'https://bg3.wiki/w/api.php?action=query&list=search&srwhat=text&format=json&srlimit=5&srsearch=' + encodeURIComponent('"' + name + '"');
    let hit = null;
    try {
      const d = await (await fetch(url, { headers: { 'User-Agent': 'bg3-party-builder/1.0' } })).json();
      for (const x of d.query.search) {
        const snip = plain(x.snippet);
        // exact internal name must appear as a whole token, and the page must not be a list/banter page
        if (new RegExp('(^|[^A-Za-z0-9_])' + name + '([^A-Za-z0-9_]|$)').test(snip) && !/\//.test(x.title) && !/^(List|Category)/.test(x.title)) { hit = x.title; break; }
      }
    } catch (e) { console.error('failed', name, e.message); continue; }
    cache[name] = hit; n++;
    console.log(name, '->', hit);
    await sleep(250);
  }
  fs.writeFileSync(FILE, JSON.stringify(Object.fromEntries(Object.entries(cache).sort()), null, 1));
  console.log(`looked up ${n}, cache has ${Object.keys(cache).length}`);
})();
