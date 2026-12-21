'use strict';
// Loads everything we need from a BG3 .lsv save into one context object.
const { readPackage } = require('./lspk');
const L = require('./lsf');
const M = require('./lsmf');
const O = require('./osiris');

function load(lsvPath) {
  const pkg = readPackage(lsvPath);
  const metaTree = L.parse(pkg['meta.lsf'].read());
  const md = L.kid(metaTree.roots[0], 'MetaData') || metaTree.roots[0].children.find((c) => c.name === 'MetaData');
  const saveInfo = JSON.parse(pkg['SaveInfo.json'].read().toString('utf8'));
  const globals = L.parse(pkg['Globals.lsf'].read());
  const levels = {};
  for (const n of Object.keys(pkg)) if (n.startsWith('LevelCache/')) levels[n.slice(11, -4)] = L.parse(pkg[n].read());
  const blobOf = (tree) => { const na = tree.roots.find((r) => r.name === 'NewAge'); return na ? M.readBlob(Buffer.from(na.attrs.NewAge.value, 'base64')) : null; };
  const G = blobOf(globals);
  const levelBlobs = {}; for (const [k, t] of Object.entries(levels)) { const b = blobOf(t); if (b) levelBlobs[k] = b; }
  const storyBuf = pkg['StorySave.bin'].read();
  const story = O.readStory(storyBuf);
  // Osiris "Name_uuid" strings -> name map (uuid -> name)
  const nm = {};
  { const x = Buffer.allocUnsafe(storyBuf.length); for (let i = 0; i < storyBuf.length; i++) x[i] = storyBuf[i] ^ 0xAD;
    const s = x.toString('latin1'); const re = /([A-Za-z0-9_]+)_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/g; let r;
    while ((r = re.exec(s))) if (!nm[r[2]]) nm[r[2]] = r[1]; }
  // Entities (characters and items) from Globals + level caches
  const ents = {};
  const addFactory = (tree, file) => {
    for (const [root, fac, cn] of [['Characters', 'CharacterFactory', 'Character'], ['Items', 'ItemFactory', 'Item']]) {
      const R = tree.roots.find((q) => q.name === root); if (!R) continue;
      const F = L.kid(R, fac); const cr = L.kids(L.kid(F, 'Creators'), 'Creator'); const ob = L.kids(L.kid(F, root), cn);
      cr.forEach((c, i) => { const o = ob[i]; ents[L.attr(c, 'Entity')] = { kind: root === 'Items' ? 'item' : 'char', file, tpl: L.attr(c, 'TemplateID'), uuid: L.attr(c, 'UUID'),
        cur: o && L.attr(o, 'CurrentTemplate'), stats: o && L.attr(o, 'Stats'), node: o }; });
    }
  };
  addFactory(globals, 'Globals');
  for (const [k, t] of Object.entries(levels)) addFactory(t, k);
  // Flags: name -> [{ owner, value }]
  const flags = {};
  const walkFlags = (tree, file) => {
    for (const root of tree.roots) for (const [n, p] of L.walk(root)) {
      if (n.name !== 'Object' || !p.includes('FlagMap') || p[p.length - 1] !== 'FlagContainerMap') continue;
      const k = L.attr(n, 'MapKey'); const v = L.attr(L.kid(n, 'FlagContainerMap'), 'Flags'); const name = nm[k] || k;
      (flags[name] = flags[name] || []).push({ file, owner: p.includes('Characters') ? 'char' : p.includes('Items') ? 'item' : 'global', value: v });
    }
  };
  walkFlags(globals, 'Globals'); for (const [k, t] of Object.entries(levels)) walkFlags(t, k);
  return { pkg, md: md ? L.plain(md, 0) : {}, saveInfo, globals, levels, G, levelBlobs, story, facts: story.facts, nm, ents, flags };
}

const strip = (s) => (typeof s === 'string' ? s.replace(/_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, '') : s);
const uuidOf = (s) => { const m = typeof s === 'string' && s.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/); return m ? m[1] : null; };
const flagOn = (ctx, name) => (ctx.flags[name] || []).some((f) => f.value === true);

module.exports = { load, strip, uuidOf, flagOn };
