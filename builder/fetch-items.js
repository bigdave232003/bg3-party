'use strict';
// Fill in item details from bg3.wiki for templates the site doesn't know yet, and download their icons.
//   node fetch-items.js <needwiki.json>        (written by extract.js next to its output)
// Results go to data/items.json (template uuid -> item entry in the PARTY.items format); icons to ../icons/items/<first8>.png.
// Items the wiki doesn't list get a plain entry named from their stats id, marked wiki:false.
const fs = require('fs');
const path = require('path');
const FILE = process.env.ITEMS_FILE || path.join(__dirname, 'data', 'items.json');
const ICONS = path.join(__dirname, '..', 'icons', 'items');
const cache = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
const need = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const API = 'https://bg3.wiki/w/api.php?format=json&';
const UA = { headers: { 'User-Agent': 'bg3-party-builder/1.0' } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(q) { for (let i = 0; i < 3; i++) { try { const r = await fetch(API + q, UA); return await r.json(); } catch (e) { await sleep(1000); } } throw new Error('wiki unreachable: ' + q); }

// ---- wikitext helpers ----
function templates(text, nameRe) { // top-level {{Name ...}} blocks with their params
  const out = []; let i = 0;
  while ((i = text.indexOf('{{', i)) >= 0) {
    let depth = 0, j = i;
    for (; j < text.length; j++) { if (text.startsWith('{{', j)) { depth++; j++; } else if (text.startsWith('}}', j)) { depth--; j++; if (!depth) break; } }
    const body = text.slice(i + 2, j - 1); const name = body.split('|')[0].trim();
    if (nameRe.test(name)) out.push(params(body));
    i = j + 1;
  }
  return out;
}
function params(body) { // split on | at depth 0
  const parts = []; let depth = 0, cur = '';
  for (let k = 0; k < body.length; k++) {
    if (body.startsWith('{{', k) || body.startsWith('[[', k)) { depth++; cur += body[k] + body[k + 1]; k++; continue; }
    if (body.startsWith('}}', k) || body.startsWith(']]', k)) { depth--; cur += body[k] + body[k + 1]; k++; continue; }
    if (body[k] === '|' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += body[k];
  }
  parts.push(cur);
  const p = {}; parts.slice(1).forEach((x) => { const m = x.match(/^\s*([^=]+?)\s*=([\s\S]*)$/); if (m) p[m[1].toLowerCase()] = m[2].trim(); });
  return p;
}
function plain(s) {
  if (s == null) return null;
  let t = String(s), prev;
  do {
    prev = t;
    t = t.replace(/\{\{([^{}|]+)((?:\|[^{}]*)?)\}\}/g, (m, name, rest) => {
      name = name.trim();
      const all = rest.split('|').slice(1);
      const named = {}; all.forEach((a) => { const mm = a.match(/^\s*([\w ]+?)\s*=(.*)$/); if (mm) named[mm[1]] = mm[2].trim(); });
      const args = all.filter((a) => !/^\s*[\w ]+=/.test(a)).map((a) => a.trim()).filter(Boolean);
      if (/bugs?$|^(clear|br|noexcerpt|nobr|tooltip|ref|sic)$/i.test(name)) return '';
      if (/^Dist$/i.test(name)) return named.m ? `${named.m} m` : args.join(' ');
      if (/^(DamageText|DamageInfo|Damage)$/i.test(name)) return args.join(' ');
      if (/^temp ?hp$/i.test(name)) return `${args[0] || ''} Temporary Hit Points`.trim();
      return args.length ? args[args.length - 1] : name.replace(/([a-z])([A-Z])/g, '$1 $2');
    });
  } while (t !== prev);
  return t.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'''?/g, '').replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/[ \t]+/g, ' ').trim() || null;
}
const yes = (v) => /^(yes|true|1)$/i.test(String(v || '').trim());

async function passiveText(name) {
  const d = await api('action=parse&prop=wikitext&redirects=1&page=' + encodeURIComponent(name));
  const t = d.parse && d.parse.wikitext['*']; if (!t) return '';
  const p = templates(t, /passive|feature|condition/i)[0] || {};
  return plain(p.description || p.summary || '') || '';
}
async function icon(file, tpl) {
  if (!file) return null;
  const out = path.join(ICONS, tpl.slice(0, 8) + '.png');
  if (fs.existsSync(out)) return `icons/items/${tpl.slice(0, 8)}.png`;
  const d = await api('action=query&prop=imageinfo&iiprop=url&iiurlwidth=144&titles=' + encodeURIComponent('File:' + file));
  const pg = Object.values(d.query.pages)[0]; const info = pg.imageinfo && pg.imageinfo[0]; if (!info) return null;
  let url = info.thumburl || info.url; url = url.replace(/\.webp$/, ''); // ask for the png thumbnail
  let r = await fetch(url, UA); if (!r.ok) r = await fetch(info.thumburl || info.url, UA); if (!r.ok) return null;
  fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  return `icons/items/${tpl.slice(0, 8)}.png`;
}

const PROP_ORDER = [['finesse', 'Finesse'], ['light', 'Light'], ['thrown', 'Thrown'], ['ammunition', 'Ammunition'], ['loading', 'Loading'], ['heavy', 'Heavy'],
  ['two-handed', 'Two-handed'], ['reach', 'Reach'], ['versatile', 'Versatile'], ['dippable', 'Dippable']];
function fallbackName(stats) {
  const s = String(stats || 'Item').replace(/^(OBJ|ARM|WPN|MAG|UNI|BOOK|GEN|LOOT|PUZ|ALCH|CONS|TOOL)_/g, '').replace(/^(OBJ|ARM|WPN|MAG|UNI|BOOK|GEN|LOOT)_/g, '');
  return s.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
}

const PAGE_TPL = { test: (n) => /^(weaponpage|equipmentpage|itempage|miscitempage|objectpage|bookpage|consumablepage)$/.test(n.replace(/[\s_]/g, '').toLowerCase()) };
async function candidates(tpl, stats) {
  // first by template uuid (exact item); failing that by stats id (same item, different copy of the template)
  const out = [];
  const byUuid = await api('action=query&list=search&srwhat=text&srlimit=5&srsearch=' + encodeURIComponent('"' + tpl + '"'));
  for (const h of byUuid.query.search) out.push({ title: h.title, match: (x) => (x.uuid || '').toLowerCase().includes(tpl) });
  if (stats && !/^(OBJ_Scroll|OBJ_Book|PUZ_Key|WPN_\w+|ARM_\w+|OBJ_Potion\w*)$/.test(stats) || stats && /^(OBJ_Scroll_|OBJ_Potion_)/.test(stats)) {
    const byStats = await api('action=query&list=search&srwhat=text&srlimit=5&srsearch=' + encodeURIComponent('"' + stats + '"'));
    for (const h of byStats.query.search) out.push({ title: h.title, match: (x) => [x.stats, x.uid].some((v) => { v = (v || '').replace(/<!--.*?-->/g, '').trim(); return v === stats || v.endsWith('_' + stats); }) });
  }
  // plain gear (WPN_Mace, ARM_Leather_Body): the family's page, first (common) variant
  const m = (stats || '').match(/^WPN_([A-Za-z]+)$/);
  if (m) out.push({ title: m[1].replace(/([a-z])([A-Z])/g, '$1 $2'), match: () => true });
  return out;
}
async function lookup(tpl, stats) {
  for (const hit of await candidates(tpl, stats)) {
    const d = await api('action=parse&prop=wikitext&page=' + encodeURIComponent(hit.title));
    const t = d.parse && d.parse.wikitext['*']; if (!t) continue;
    const p = templates(t, PAGE_TPL).find(hit.match);
    if (!p) continue;
    const isWeapon = 'damage' in p || 'weapon actions' in p;
    const rarity = (p.rarity || 'common').toLowerCase();
    const props = isWeapon ? PROP_ORDER.filter(([k]) => yes(p[k]) || (k === 'two-handed' && /two/i.test(p.handedness || '')) || (k === 'versatile' && p['versatile damage'])).map(([, n]) => n) : [];
    if (isWeapon && rarity !== 'common' && !/^\+/.test(p.enchantment || '') && !/^\d/.test(p.enchantment || '')) props.push('Magical');
    const ench = (p.enchantment || '').replace(/^\+/, '');
    const passives = [];
    for (const n of String(p.passives || '').split(/\s*,\s*/).map((x) => plain(x)).filter(Boolean)) { passives.push({ name: n, text: await passiveText(n) }); await sleep(150); }
    const type = p.type || (isWeapon ? 'Weapon' : 'Item');
    const ac = p['armour class'] || p['armour class bonus'] || (/^(Clothing|Robes?)$/i.test(p.type || '') ? '10' : null);
    const name = (p.name ? plain(p.name) : hit.title.replace(/ \(.*\)$/, ''));
    return {
      name, wiki: true, img: await icon(p.image || p.icon, tpl), rarity, type,
      ac: ac ? String(ac).replace(/^\+/, '') : null, acBonus: ac && /Shield/i.test(type) ? '+' + String(ac).replace(/^\+/, '') : null,
      damage: isWeapon && p.damage ? (ench && /^\d+$/.test(ench) && !/\+/.test(p.damage) ? `${p.damage} + ${ench}` : p.damage) : null, dtype: p['damage type'] || null,
      versatile: p['versatile damage'] ? (ench && /^\d+$/.test(ench) && !/\+/.test(p['versatile damage']) ? `${p['versatile damage']} + ${ench}` : p['versatile damage']) : null,
      props, actions: isWeapon ? String(p['weapon actions'] || '').split(/\s*,\s*/).map((a) => plain(a)).filter((a) => a && !/^(Prepare|Brace)\b/.test(a)) : [],
      weight: p['weight kg'] ? `${p['weight kg']} kg` : null, price: p.price ? `${p.price} gp` : null,
      quote: plain(p.quote), desc: null, special: plain(p.special) ? String(p.special).split('\n').map((l) => plain(l)).filter(Boolean).map((l) => '* ' + l.replace(/^\*\s*/, '')).join('\n') : null,
      passives: passives.length ? passives : null,
      stealthDis: yes(p['stealth disadvantage']) || /Heavy Armour/i.test(type) && !/Mithral/i.test(name),
      dexCap: /Medium Armour/i.test(type) ? '2' : /Heavy Armour/i.test(type) ? '0' : null, stats: p.stats || stats || null,
      _page: hit.title,
    };
  }
  return null;
}

(async () => {
  let done = 0, missed = [];
  for (const { tpl, stats } of need) {
    if (cache[tpl] && cache[tpl].wiki && !process.env.FORCE) continue;
    let it = null;
    try { it = await lookup(tpl, stats); } catch (e) { console.error(tpl, e.message); }
    if (!it) {
      missed.push(`${tpl} ${stats}`);
      it = { name: fallbackName(stats), wiki: false, img: null, rarity: 'common', type: 'Item', ac: null, acBonus: null, damage: null, dtype: null, versatile: null,
        props: [], actions: [], weight: null, price: null, quote: null, desc: null, special: null, passives: null, stealthDis: false, dexCap: null, stats: stats || null };
    }
    cache[tpl] = it; done++;
    console.log(`${tpl.slice(0, 8)} ${stats || ''} -> ${it.name}${it.wiki ? '' : '  (NOT ON WIKI)'}`);
    fs.writeFileSync(FILE, JSON.stringify(cache, null, 1));
    await sleep(200);
  }
  console.log(`fetched ${done}; not on wiki: ${missed.length}`); missed.forEach((m) => console.log('  ' + m));
})();
