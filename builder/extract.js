'use strict';
// Builds the PARTY object for index.html from a BG3 save.
//   node extract.js <save.lsv> <prev-party.json> <out-party.json>
// prev-party.json is the PARTY currently on the site (see inject.js --dump); it supplies curated text
// (item wiki entries, quest descriptions, proficiency notes, appearance names) and is never trusted for save data.
const fs = require('fs');
const path = require('path');
const S = require('./lib/save');
const M = require('./lib/lsmf');
const LU = require('./lib/levelups');
const T = require('./data/tables');
const N = require('./data/names');

const [lsv, prevPath, outPath] = process.argv.slice(2);
if (!lsv || !prevPath || !outPath) { console.error('usage: node extract.js <save.lsv> <prev-party.json> <out-party.json>'); process.exit(1); }
const ctx = S.load(lsv);
const prev = JSON.parse(fs.readFileSync(prevPath, 'utf8'));
const curated = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'curated.json'), 'utf8'));
const warnings = [];
const warn = (m) => { warnings.push(m); };
const G = ctx.G, F = ctx.facts, b = G.body;
const strip = S.strip;

// ---------- roster ----------
const ccStats = M.index(G, 'game.character_creation.v1.CharacterCreationStatsComponent');
const avatars = new Set((F.DB_Avatars || []).map((r) => strip(r[0])));
const team = new Set([...(F.DB_PartOfTheTeam || []), ...(F.DB_IsOrWasInParty || [])].map((r) => strip(r[0])));
const partyNow = new Set((F.DB_PartyMembers || []).map((r) => strip(r[0])));
const roster = []; // { id, guid, uuid, osi, name }
for (const [guid, recs] of ccStats) {
  const name = M.str(G, recs[0].off + 56).trim();
  const e = ctx.ents[guid]; if (!e) continue;
  const uid = e.uuid || e.tpl; // origin companions use their story GUID as the template id
  const osi = ctx.nm[uid] || '';
  const isAvatar = avatars.has(osi);
  const isCompanion = /^S_Player_/.test(osi) && team.has(osi);
  if (!isAvatar && !isCompanion) continue;
  const id = name.split(' ')[0].toLowerCase().replace(/[^a-z]/g, '');
  roster.push({ id, guid, uuid: uid, osi, osiFull: `${osi}_${uid}`, name, isAvatar });
}
const byOsi = {}; const byUuid = {}; const byGuid = {};
for (const r of roster) { byOsi[r.osi] = r; byUuid[r.uuid] = r; byGuid[r.guid] = r; }
const who = (v) => { if (typeof v !== 'string') return null; const u = S.uuidOf(v); if (u && byUuid[u]) return byUuid[u]; return byOsi[strip(v)] || null; };
const avatarIds = roster.filter((r) => r.isAvatar).map((r) => r.id);

// ---------- helpers ----------
const one = (name, guid) => { const m = M.index(G, name).get(guid); return m ? m[0] : null; };
const idx = {};
const I = (name) => (idx[name] = idx[name] || M.index(G, name));
const nameOf = (osiName) => N.displayName(strip(osiName));
const prettySpell = N.prettySpell;

// ---------- items / inventories ----------
const memberOf = new Map(); // inventory guid -> [{ slot, item }]
for (const r of M.records(G, 'game.inventory.v0.MemberComponent')) {
  const p = M.u64(G, r.off); const inv = M.refGuid(G, M.u64(G, p)); const slot = b.readInt16LE(p + 8);
  if (!memberOf.has(inv)) memberOf.set(inv, []); memberOf.get(inv).push({ slot, item: M.recGuid(G, r) });
}
const stackOf = I('game.inventory.v0.NewStackComponent');
function stackAmount(item) {
  const r = stackOf.get(item); if (!r) return null;
  const st = M.u64(G, r[0].off);
  const amts = M.vec(G, st + 16, 8).map((o) => b.readUInt32LE(o + 4));
  return amts.reduce((a, x) => a + x, 0);
}
const tplOf = (item) => { const e = ctx.ents[item]; return e ? e.tpl : null; };
const statsOf = (item) => { const e = ctx.ents[item]; return e ? e.stats : null; };
const usedTemplates = new Map(); // tpl -> stats id

function inventories(guid) {
  const own = one('game.inventory.v0.OwnerComponent', guid); if (!own) return { equip: {}, bag: [], gold: 0 };
  const invs = M.vec(G, own.off, 8).map((o) => M.refGuid(G, M.u64(G, o)));
  const primary = M.refGuid(G, M.u64(G, own.off + 16));
  const equip = {}; const bag = []; let gold = 0;
  for (const inv of invs) {
    const members = (memberOf.get(inv) || []).slice().sort((x, y) => x.slot - y.slot);
    const isEquip = inv !== primary;
    for (const m of members) {
      const tpl = tplOf(m.item); if (!tpl) { warn(`item ${m.item} has no template`); continue; }
      usedTemplates.set(tpl, statsOf(m.item));
      if (isEquip) { equip[m.slot] = tpl; continue; }
      const amt = stackAmount(m.item);
      const isGold = /^OBJ_Gold/.test(statsOf(m.item) || '');
      if (isGold) gold += amt || 0;
      bag.push({ tpl, slot: m.slot, amount: amt && amt > 1 ? amt : null });
    }
  }
  return { equip, bag, gold };
}

// ---------- spells ----------
function spellbook(guid) {
  const r = one('game.spell.v3.SpellBookComponent', guid); if (!r) return { spells: [], features: [] };
  const ids = M.vec(G, r.off, 72).map((o) => M.str(G, M.u64(G, o) + 8));
  const spells = [], features = [], seen = new Set();
  const all = new Set(ids);
  for (const id of ids) {
    if (N.isVariant(id, all) || N.excludedSpell(id)) continue;
    const f = N.featureName(id);
    if (f) { if (!seen.has('f:' + f)) { seen.add('f:' + f); features.push(f); } continue; }
    if (N.excludedSpell(id)) continue;
    const n = prettySpell(id);
    if (seen.has(n)) continue; seen.add(n); spells.push(n);
  }
  return { spells, features, ids };
}

// ---------- deaths (kills / smashed) ----------
const kills = {}, smashed = {};
for (const B of [G, ...Object.values(ctx.levelBlobs)]) {
  for (const rec of M.records(B, 'game.death.v4.DeathComponent')) {
    const victim = M.recGuid(B, rec); const dd = M.u64(B, rec.off);
    const killer = M.refGuid(B, M.u64(B, dd)); const k = byGuid[killer]; if (!k) continue;
    if (killer === victim) continue;
    const e = ctx.ents[victim] || {};
    const osi = ctx.nm[e.tpl] || ctx.nm[e.uuid] || e.tpl || '';
    if (e.kind === 'item') (smashed[k.id] = smashed[k.id] || []).push(N.objectName(osi, e.stats));
    else (kills[k.id] = kills[k.id] || []).push(N.creatureName(osi));
  }
}

// ---------- story-derived per character ----------
function rowsFor(db, col, r) { return (F[db] || []).filter((row) => { const w = who(row[col]); return w && w.id === r.id; }); }
function funStats(r) {
  const spotted = rowsFor('DB_PerceptionSkillCheck', 0, r).filter((x) => x[2] === 1).map((x) => N.objectName(strip(x[1])));
  const lore = rowsFor('DB_KnowledgeSkillCheck', 0, r).filter((x) => x[3] === 1).length;
  const waypoints = rowsFor('DB_WaypointUnlocked', 1, r).length;
  const places = rowsFor('DB_WasInRegion', 0, r).length;
  const crimes = [], caught = [];
  for (const x of rowsFor('DB_Crime_WarningCount', 2, r)) {
    const lab = N.crimeWarning(x[1], x[3] ? nameOf(ctx.nm[S.uuidOf(x[3])] || x[3]) : null);
    crimes.push(`${lab} (caught, warned ×${x[0]})`); for (let i = 0; i < x[0]; i++) caught.push(lab);
  }
  for (const x of rowsFor('DB_CRIME_StoryActionHandled', 0, r)) {
    const vic = x[4] && x[4] !== 'NULL' ? nameOf(ctx.nm[S.uuidOf(x[4])] || x[4]) : null;
    crimes.push(N.crimeAction(x[1], vic));
  }
  const pairs = rowsFor('DB_CrimeBribes_PairEludes', 2, r);
  const vic = (v) => nameOf(ctx.nm[S.uuidOf(v)] || v);
  const ok = pairs.filter((x) => x[4] === 1);
  const talked = ok.filter((x) => x[0] === 'Persuade').map((x) => `Talked round ${vic(x[1])}`);
  const bribes = ok.filter((x) => x[0] === 'Bribe').map((x) => vic(x[1]));
  const eluded = ok.map((x) => (x[0] === 'Persuade' ? `Talked their way out with ${vic(x[1])}` : x[0] === 'Bribe' ? `Bribed their way out with ${vic(x[1])}` : `Slipped away from ${vic(x[1])}`));
  const tad = rowsFor('DB_GLO_Tadpoled_Count', 0, r)[0];
  return { spotted, lore, waypoints, places, crimes, caught, talked, bribes, eluded, tadpole: tad ? tad[1] : 0 };
}
function approval(r) {
  const out = {};
  for (const x of F.DB_ApprovalRating || []) { if (strip(x[0]) !== r.osi) continue; const w = who(x[1]); if (w && w.isAvatar) out[w.id] = x[2]; }
  return out;
}

// ---------- characters ----------
const chars = {};
const prevChars = prev.chars || {};
const saveInfoChars = (ctx.saveInfo['Active Party'] || {}).Characters || [];
for (const r of roster) {
  const g = r.guid; const P0 = prevChars[r.id] || {};
  const st = one('game.stats.v3.StatsComponent', g);
  const stats = [0, 1, 2, 3, 4, 5].map((i) => b.readInt32LE(st.off + 8 + i * 4));
  const prof = b.readInt32LE(st.off + 32);
  const hpR = one('game.stats.v0.HealthComponent', g);
  const lvl = b.readInt32LE(one('game.stats.v0.LevelComponent', g).off);
  const xpR = one('game.experience.v0.ExperienceComponent', g);
  const cl = M.vec(G, one('game.stats.v0.ClassesComponent', g).off, 40);
  const clsU = M.guidAt(b, cl[0]), subU = M.guidAt(b, cl[0] + 16);
  const cls = T.CLASS[clsU] || (warn(`unknown class ${clsU} for ${r.id}`), P0.cls);
  const sub = subU === '00000000-0000-0000-0000-000000000000' ? undefined : (T.SUBCLASS[subU] || (warn(`unknown subclass ${subU} for ${r.id}`), P0.sub));
  const raceU = M.guidAt(b, one('game.race.v0.RaceComponent', g).off);
  const race = T.RACE[raceU] || (warn(`unknown race ${raceU} for ${r.id}`), P0.race);
  const bgR = one('game.character_creation.v0.BackgroundComponent', g);
  const bgKey = bgR ? T.BACKGROUND[M.guidAt(b, bgR.off)] : null;
  if (bgR && !bgKey) warn(`unknown background ${M.guidAt(b, bgR.off)} for ${r.id}`);
  const bgInfo = bgKey ? { key: bgKey, ...T.BACKGROUND_INFO[bgKey] } : P0.background;
  const lus = LU.levelUps(G, g);
  const skillPicks = (lus[0] || {}).skills || [];
  const expertise = lus.flatMap((l) => l.expertise);
  const feats = lus.filter((l) => l.feat !== '00000000-0000-0000-0000-000000000000').map((l) => ({ level: l.level, name: T.FEAT8[l.feat.slice(0, 8)] || (warn(`unknown feat ${l.feat} for ${r.id}`), 'Feat') }));
  const inv = inventories(g);
  const sb = spellbook(g);
  const si = saveInfoChars.find((c) => c.Origin === (r.isAvatar ? 'Generic' : r.osi.replace('S_Player_', '')) && (!r.isAvatar || c.Race === race && c.Classes[0].Main === cls));
  const c = { id: r.id, name: r.name, stats, prof, hp: b.readInt32LE(hpR.off), maxHp: b.readInt32LE(hpR.off + 4), level: lvl };
  if (xpR) c.xp = b.readInt32LE(xpR.off);
  if (partyNow.has(r.osi)) c.inParty = true;
  c.cls = cls; if (sub) c.sub = sub; c.race = race;
  if (si) c.subregion = si.Subregion;
  c.background = bgInfo; c.skillPicks = skillPicks; c.expertise = expertise; c.feats = feats;
  // proficiency notes are curated text; reuse while the build is unchanged
  const sameBuild = P0.cls === cls && P0.sub === sub && P0.race === race && P0.background && P0.background.key === (bgInfo && bgInfo.key);
  c.profs = sameBuild ? P0.profs : (curated.profs[r.id] || (warn(`no proficiency notes for ${r.id}`), P0.profs || null));
  if (!r.isAvatar) c.approval = approval(r);
  c.equip = inv.equip; c.bag = inv.bag; c.gold = inv.gold;
  c.spells = sb.spells; c.features = sb.features;
  c.appearance = P0.appearance || { skin: null, eyes: null, hair: null, extras: [] };
  c.kills = kills[r.id] || []; c.smashed = smashed[r.id] || [];
  c.romance = P0.romance || { stage: 0, with: [] };
  const fs_ = funStats(r);
  c.crimes = fs_.crimes; c.tadpole = fs_.tadpole; c.places = fs_.places; c.waypoints = fs_.waypoints; c.spotted = fs_.spotted; c.lore = fs_.lore;
  c.eluded = fs_.eluded; c.caught = fs_.caught; c.talked = fs_.talked; c.bribes = fs_.bribes; c.bribeAsked = P0.bribeAsked == null ? null : P0.bribeAsked; if (c.bribeAsked && c.bribeAsked.by === 'Irritated Tiefling') c.bribeAsked.by = 'Guex';
  // respec detection: same level but a different build than last refresh
  c._build = { stats, cls, sub, skillPicks, level: lvl };
  chars[r.id] = c;
}
// keep previous ordering, new characters after
const order = Object.keys(prevChars).filter((k) => chars[k]).concat(Object.keys(chars).filter((k) => !prevChars[k]));
const charsOrdered = {}; for (const k of order) charsOrdered[k] = chars[k];

// ---------- items table ----------
const items = {};
const needWiki = [];
let wikiItems = {}; try { wikiItems = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'items.json'), 'utf8')); } catch (e) { /* none fetched yet */ }
for (const [tpl, stats] of usedTemplates) {
  if (prev.items && prev.items[tpl]) items[tpl] = prev.items[tpl];
  else if (wikiItems[tpl]) { const { _page, ...it } = wikiItems[tpl]; items[tpl] = Object.assign(it, (curated.items || {})[tpl] || {}); }
  else needWiki.push({ tpl, stats });
}

// ---------- withers ----------
const prevW = prev.withers || {};
const respecs = Object.assign({}, prevW.respecs || {});
for (const [id, c] of Object.entries(chars)) {
  const p = prevChars[id]; if (!p) continue;
  // a different first class or level-1 skill picks can only come from a respec, whatever the level;
  // other build changes count only at the same level (levelling up legitimately changes them)
  const always = p.cls !== c.cls || (p.skillPicks && p.skillPicks.length && JSON.stringify(p.skillPicks) !== JSON.stringify(c.skillPicks));
  const changed = always || (p.level === c.level && (p.sub !== c.sub || JSON.stringify(p.stats) !== JSON.stringify(c.stats)));
  if (changed) { respecs[id] = (respecs[id] || 0) + 1; warn(`respec detected for ${id}`); }
}
for (const c of Object.values(chars)) delete c._build;
const jergal = Object.keys(ctx.flags).filter((n) => /Jergal/.test(n) && S.flagOn(ctx, n)).sort();
const withers = Object.assign({}, prevW, {
  met: S.flagOn(ctx, 'GLO_Jergal_HasMet'), openedTomb: S.flagOn(ctx, 'CHA_Chapel_Event_OpenedJergalsTomb'),
  religionCheck: S.flagOn(ctx, 'CHA_Crypt_Event_JergalReligionCheckSuccess'), atCamp: S.flagOn(ctx, 'GLO_Jergal_State_JergalAtCamp') || prevW.atCamp,
  canRaise: S.flagOn(ctx, 'GLO_Jergal_State_CanResurrect'), discount: ((F.DB_GLO_Jergal_ResurrectionDiscount || [])[0] || [0])[0],
  flags: jergal, respecs,
});

// ---------- traps ----------
let trapTotal = 0, trapSpotted = 0;
for (const B of [G, ...Object.values(ctx.levelBlobs)]) for (const r of M.records(B, 'game.traps.v2.DisarmableComponent')) { trapTotal++; if (B.body[r.off + 16] === 0) trapSpotted++; }

// ---------- fights ----------
const combats = new Set([...(F.DB_Was_InCombat || []), ...(F.DB_DiedInCombat || [])].map((x) => x[1]));

// ---------- quests ----------
const L = require('./lib/lsf');
const J = ctx.globals.roots.find((x) => x.name === 'Journal');
const cat = {}; for (const q of L.kids(L.kid(J, 'QuestCategories'), 'QuestCategory')) cat[L.attr(q, 'QuestID')] = L.attr(q, 'CategoryID');
const prevQ = {}; for (const q of [...((prev.quests || {}).active || []), ...((prev.quests || {}).completed || []), ...((prev.quests || {}).unknown || [])]) prevQ[q.id] = q;
const quests = { active: [], completed: [], unknown: [] };
const qlist = [];
for (const qp of L.kids(L.kid(L.kid(J, 'Quests'), 'Quests'), 'QuestsProgress')) {
  const id = L.attr(qp, 'MapKey'); const Q = L.kid(L.kid(qp, 'MapValue'), 'Quest');
  if (/^HIDDEN_|^ORI_COM_/.test(id)) continue;
  const steps = L.kids(Q, 'QuestUnlockedSteps').map((s) => L.attr(s, 'QuestUnlockedSteps'));
  // The journal shows a quest once it is unlocked. A few quests (origin stories, "Defeat the Goblins") stay "locked" yet show
  // once they have real progress; single-step locked ones are bookkeeping the player never sees (e.g. "GroveChanged").
  const shown = L.attr(Q, 'QuestUnlocked') || prevQ[id] || (steps.length >= 3 && cat[id] === 'CompletedQuests');
  if (!shown || !steps.length) continue;
  qlist.push({ id, step: steps[steps.length - 1], priority: L.attr(Q, 'Priority'), done: cat[id] === 'CompletedQuests' && !!L.attr(Q, 'QuestDisabled') });
}
const prevOrder = Object.keys(prevQ);
qlist.sort((x, y) => { const a = prevOrder.indexOf(x.id), c2 = prevOrder.indexOf(y.id); if (a >= 0 && c2 >= 0) return a - c2; if (a >= 0) return -1; if (c2 >= 0) return 1; return (y.priority || 0) - (x.priority || 0); });
for (const q of qlist) {
  const info = prevQ[q.id] || curated.quests[q.id];
  const parent = q.id.includes('_SUB_') ? q.id.split('_SUB_')[0] : null;
  if (!info) { warn(`no quest text for ${q.id}`); quests.unknown.push({ id: q.id, step: q.step }); continue; }
  const o = { id: q.id, title: info.title, main: !!info.main, parent: info.parent !== undefined ? info.parent : parent, desc: info.desc, step: q.step, img: info.img, wiki: info.wiki };
  (q.done ? quests.completed : quests.active).push(o);
}
// quests finished since the last refresh go to the top of the completed list (the page shows the first few as "recently completed")
const wasDone = new Set(((prev.quests || {}).completed || []).map((x) => x.id));
quests.completed.sort((x, y) => (wasDone.has(x.id) ? 1 : 0) - (wasDone.has(y.id) ? 1 : 0));

// ---------- location ----------
const leader = ctx.md.LeaderName;
const leaderSI = saveInfoChars.find((c) => c.Origin === 'Generic') || saveInfoChars[0] || {};
// the leader's real subregion (SaveInfo only says "CAMP_SUB" for anywhere you can rest, e.g. the Defiled Temple)
const leaderRow = roster.filter((r) => r.isAvatar && ctx.md.LeaderName && r.name.startsWith(ctx.md.LeaderName))[0] || roster.filter((r) => r.isAvatar)[0];
const curSub = leaderRow && (F.DB_Subregion_Current || []).filter((x) => S.uuidOf(x[0]) === leaderRow.uuid)[0];
const sub = curSub ? strip(curSub[1]) : (leaderSI.Subregion || '');
const location = (prev.location && prev.location.sub === sub) ? prev.location : (curated.places[sub] || (warn(`no place info for ${sub}`), { sub, name: sub, area: null, page: null, img: null }));

const party = {
  saveTime: +ctx.md.SaveTime, playSeconds: ctx.md.TimeStamp, leader, level: ctx.md.Level,
  difficulty: (ctx.saveInfo.Difficulty || [])[0], saveName: ctx.saveInfo['Save Name'],
  partyGold: Object.values(chars).reduce((a, c) => a + (c.gold || 0), 0),
  chars: charsOrdered, items, fights: combats.size, withers, traps: { spotted: trapSpotted, total: trapTotal }, quests, location,
};
fs.writeFileSync(outPath, JSON.stringify(party, null, 1));
fs.writeFileSync(outPath.replace(/\.json$/, '.needwiki.json'), JSON.stringify(needWiki, null, 1));
if (N.missingNames.size) console.log("names not looked up yet (run fetch-names.js):", [...N.missingNames].join(" "));
console.log(`wrote ${outPath}: ${Object.keys(chars).length} characters, ${Object.keys(items).length} known items, ${needWiki.length} need wiki lookups`);
if (warnings.length) console.log('WARNINGS:\n  ' + warnings.join('\n  '));
