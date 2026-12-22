'use strict';
// Display names for internal ids (spells, creatures, objects, crimes). Overrides first, then generic prettifying.

const split = (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

// ---- people / creatures ----
const PEOPLE = {
  S_Player_Laezel: "Lae'zel", S_Player_ShadowHeart: 'Shadowheart', S_Player_Gale: 'Gale', S_Player_Astarion: 'Astarion',
  S_Player_Wyll: 'Wyll', S_Player_Karlach: 'Karlach', S_Player_Minsc: 'Minsc', S_Player_Jaheira: 'Jaheira', S_GLO_Halsin: 'Halsin',
  S_GLO_Volo: 'Volo', S_GLO_JergalAvatar: 'Withers', S_FOR_Courier_Dog: 'Scratch',
  S_PLA_ZhentDungeon_Zhent07: 'Zhentarim agent',
  S_GOB_GoblinPriest: 'Priestess Gut', S_GOB_GoblinKing: 'Dror Ragzlin', S_GOB_DrowCommander: 'Minthara',
  S_GOB_VoloGuard_000: "Volo's guard", S_WLD_PriestConqueringGod_001: 'Priest of the Absolute', S_GOB_GoblinPriestOgre: 'Polma', S_CRA_Escape_Mindflayer: 'Mind Flayer',
  S_PLA_DyingHyena_GnollPack_C_Fang_01: 'Gnoll',
};
const LEVEL = /^(S_)?(TUT|CRA|CHA|DEN|FOR|PLA|GOB|HAG|UND|SCL|MOO|SHA|CRE|WYR|LOW|BGO|CTY|GLO|CAMP|COL|HAV|INT|END|EPI|TWN|WLD)_/;
const NOISE = /^(Dying|Healthy|Dead|Escape|Ambush|Spawn|Melee|Ranger|Ranged|Caster|FL\d|A|B|C|D|GEN|REF|CONT|S)$/;
const PERSONALITY = /^(Brash|Wily|Arrogant|Brave|Able|Cunning|Mean|Sly)$/;
function clean(id) {
  let s = id.replace(/^S_/, '').replace(LEVEL, '').replace(LEVEL, '');
  let words = split(s).split(' ').filter((w) => w && !/^\d+$/.test(w) && !NOISE.test(w));
  words = words.map((w) => (w === 'Goblins' ? 'Goblin' : w === 'Mindflayer' ? 'Mind Flayer' : w));
  return words;
}
// Real names for named NPCs, looked up on bg3.wiki by fetch-names.js (cached).
let WIKI = {}; try { WIKI = require('./wiki-names.json'); } catch (e) { /* none yet */ }
const missingNames = new Set();
// Generic creatures, named the way the game shows them.
const KINDS = [
  [/GnollPack|_Gnoll(_|$)|Flind_Gnoll/, 'Gnoll'], [/Hyena/, 'Hyena'], [/Harpy/, 'Harpy'], [/Owl_?Bear(?!_Dad)/i, 'Owlbear'], [/Owlbear_Dad/, 'Owlbear Mate'],
  [/Bottomless_SpiderQueen/, 'Phase Spider Matriarch'], [/PhaseSpider/, 'Phase Spider'], [/Bottomless_Spider_|_Spider_\d/, 'Spider'], [/Ettercap/, 'Ettercap'],
  [/IntDevourer|Intellect_?Dev/, 'Intellect Devourer'], [/ZhentDungeon_Dog/, 'Zhentarim dog'], [/ZhentDungeon_Zhent|ZhentShipment_Agent|ZhentarimGuard/, 'Zhentarim agent'],
  [/Ambush_Goblins|PatrollingGoblin|DeadGoblin(?!Raider)/, 'Goblin'], [/GoblinRaider_Worg|_Worg/, 'Worg'], [/GoblinRaider_Bugbear/, 'Bugbear'], [/GoblinRaider/, 'Goblin Raider'],
  [/GoblinScout/, 'Goblin Scout'], [/Skeleton/, 'Skeleton'], [/Mindflayer/, 'Mind Flayer'], [/TieflingBackup/, 'Tiefling'], [/_Eye$/, 'Sharp-Eye goblin'],
];
function creatureName(osi) {
  if (PEOPLE[osi]) return PEOPLE[osi];
  if (WIKI[osi]) return WIKI[osi];
  for (const [re, n] of KINDS) if (re.test(osi)) return n;
  if (/^S_/.test(osi) && !(osi in WIKI)) missingNames.add(osi);
  let w = clean(osi).filter((x) => !PERSONALITY.test(x));
  if (w.includes('Hyena')) return 'Hyena';
  if (w.includes('Skeleton')) return 'Skeleton';
  if (w[0] === 'Goblin' && w.length > 1 && !/^(Raider|Scout|Boss|Shaman|Priest)$/.test(w[1]) && w.length === 2 && /^[A-Z]/.test(w[1]) && w[1] !== 'King') w = ['Goblin', w[1]];
  return w.join(' ') || osi;
}
function displayName(osi) { if (!osi) return ''; return PEOPLE[osi] || creatureName(osi); }

// ---- objects ----
const OBJECTS = {
  S_CHA_FL0_ButtonToSecretDoor: 'Secret door button', S_PLA_TavernInvestigation_RoomDoor3: 'Door',
  S_FOR_ThayanTurret_000: 'Trap Gargoyle Statue Turret', S_FOR_ThayanTurret_001: 'Trap Gargoyle Statue Turret',
  S_FOR_BookPressurePlate: 'Pressure Plate', S_FOR_BookTrapPressurePlate: 'Pressure Plate',
  PLT_Goblin_Platform_10_Explode: 'Goblin Platform', PUZ_PLT_CHA_CageBottom_Mesh_Explode: 'Cage Bottom', S_PLA_StuckHalfElfRubble: 'Rubble',
  S_PLA_ObstructionBoulder: 'Boulder', PUZ_Door_Sliding_Wall_Dungeon_Abbey: 'Secret sliding wall', S_PUZ_Door_Sliding_Wall_Dungeon_Abbey: 'Secret sliding wall',
  S_GOB_GoblinPriest_HiddenStash: "Gut's hidden stash", S_PLA_Dyinghyena_Container: 'Hyena den',
  S_GOB_TempleAccess_SconceHolder: 'Hidden sconce in the temple', CONT_GEN_Chest_Common_A_001: 'Hidden chest',
};
const BY_STATS = { OBJ_Barrel: 'Barrel', OBJ_Barrel_Filled_Oil: 'Oil Barrel', OBJ_Barrel_Filled_Water: 'Water Barrel', OBJ_Barrel_Filled: 'Water Barrel', OBJ_PressurePlate: 'Pressure Plate',
  OBJ_Door: 'Door', OBJ_Crate: 'Crate', OBJ_Cocoon_Spider: 'Spider Cocoon', OBJ_Barrel_Explosive: 'Explosive Barrel', OBJ_Barrel_Filled_Smokepowder: 'Smokepowder Barrel',
  OBJ_Barrel_Filled_Alcohol: 'Wine Barrel', OBJ_Candle: 'Candle', OBJ_Ladder: 'Ladder', OBJ_Torch: 'Torch', OBJ_Sack: 'Sack', OBJ_Bed: 'Bed', OBJ_Chair: 'Chair',
  OBJ_Stool: 'Stool', OBJ_Bench: 'Bench', OBJ_Signpost: 'Signpost' };
function objectName(osi, stats) {
  if (OBJECTS[osi]) return OBJECTS[osi];
  if (/Barrel_Alcohol/.test(osi)) return 'Wine Barrel';
  if (/BLD_Beam/.test(osi)) return 'Wooden beam';
  if (/Door_Sliding_Wall/.test(osi)) return 'Secret sliding wall';
  if (stats && BY_STATS[stats]) return BY_STATS[stats];
  if (/^CONT_Barrel_Oil/.test(osi)) return 'Oil Barrel';
  if (/^CONT_Barrel/.test(osi)) return 'Barrel';
  if (/^CONT_Crate/.test(osi)) return 'Crate';
  const w = clean(osi.replace(/^(CONT|PUZ|PLT|LTS|DUN|BLD|TOOL|FUR|DEC)_/g, '').replace(/^(CONT|PUZ|PLT|LTS|DUN|BLD|TOOL|FUR|DEC)_/g, ''))
    .map((x) => x.replace(/(\D)\d+$/, '$1')).filter((x) => !/^(Explode|Mesh|GEN|\d+H|\d+W|\d+D)$/.test(x));
  return w.join(' ') || osi;
}

// ---- crimes ----
const WARN = { Assault: (v) => `Assault on ${v}`, DEN_CapturedGoblinFree: () => 'Freeing the goblin prisoner', Trespassing: (v) => `Trespassing, spotted by ${v}`,
  Vandalise: (v) => `Vandalise on ${v}`, Theft: (v) => `Theft from ${v}`, Steal: (v) => `Theft from ${v}`, Murder: (v) => `Murder of ${v}` };
function crimeWarning(type, victim) { return (WARN[type] || ((v) => split(type) + (v ? ` on ${v}` : '')))(victim); }
const ACT = { Assault_Zero_Damage: (v) => `Assault (no damage) on ${v}`, Assault_FindSourceInvestigators: (v) => `Assault on ${v}`, Assault: (v) => `Assault on ${v}`,
  IncapacitatedAssault_WithInvestigation: (v) => `Attacking someone helpless on ${v}`, IncapacitatedAssault: (v) => `Attacking someone helpless on ${v}`,
  VandaliseNoOwner: () => 'Vandalism', Vandalise: () => 'Vandalism', Murder: (v) => `Murder of ${v}`, 
  Theft: (v) => (v ? `Theft from ${v}` : 'Theft'), Pickpocketing: (v) => `Pickpocketing ${v}`, Trespassing: () => 'Trespassing' };
function crimeAction(type, victim) {
  let f = ACT[type];
  if (!f && /^Murder/.test(type)) f = (v) => (v ? `Murder of ${v}` : 'Murder');
  if (!f && /^Assault_FindSourceInvestigators/.test(type)) f = ACT.Assault;
  if (!f && type === 'ItemDestroy') f = (v) => (v ? `Item destroy on ${v}` : 'Destroying property');
  if (!f) f = (v) => split(type.replace(/_(WithInvestigation|LowPrio|HighPrio)$/, '')) + (v ? ` on ${v}` : '');
  return f(victim);
}

// ---- spells ----
const FEATURES = {
  Target_BardicInspiration: 'Bardic Inspiration', Shout_SongOfRest: 'Song of Rest', Shout_ArcaneRecovery: 'Arcane Recovery',
  Shout_TurnUndead: 'Turn Undead', Target_BlessingOfTheTrickster: 'Blessing of the Trickster', Shout_InvokeDuplicity: 'Invoke Duplicity',
  Target_InvokeDuplicity: 'Invoke Duplicity', Shout_Hexblade_Bind: 'Bind Hexed Weapon', Target_HexbladesCurse: "Hexblade's Curse",
  Shout_WildShape: 'Wild Shape', Shout_WildShapeCombat: 'Wild Shape', Shout_StarryForm_Dragon: 'Starry Form: Dragon', Shout_StarryForm_Chalice: 'Starry Form: Chalice',
  Shout_StarryForm_Archer: 'Starry Form: Archer', Shout_Rage: 'Rage', Shout_Rage_Berserker: 'Rage', Shout_Rage_Frenzy: 'Frenzy', Shout_RecklessAttack: 'Reckless Attack',
  Target_RecklessAttack: 'Reckless Attack', Shout_SecondWind: 'Second Wind', Shout_ActionSurge: 'Action Surge',
  Shout_ArcaneRecovery_1: 'Arcane Recovery', Shout_ArcaneRecovery_2: 'Arcane Recovery', Shout_ArcaneRecovery_3: 'Arcane Recovery',
  Shout_Wildshape_Star_Archer: 'Starry Form: Archer', Shout_Wildshape_Star_Chalice: 'Starry Form: Chalice', Shout_Wildshape_Star_Dragon: 'Starry Form: Dragon',
  Shout_WildShape_Wolf_Dire: 'Wild Shape: Dire Wolf', Zone_BreathWeapon_Lightning: 'Lightning Breath',
};
function featureName(id) {
  if (FEATURES[id]) return FEATURES[id];
  let m = id.match(/^(?:Shout|Target)_WildShape(?:Combat)?_(\w+)$/); if (m) return 'Wild Shape: ' + split(m[1].replace(/_?Combat$/, '')).replace(/ Combat$/, '');
  m = id.match(/^Shout_PactOfTheBlade_Hexblade_(\w+)$/); if (m) return 'Pact Of The Blade Hexblade ' + split(m[1]);
  if (/^(Projectile|Cone|Zone)_LightningBreath/.test(id) || /^(Projectile|Cone|Zone)_\w*Breath_/.test(id)) return split(id.replace(/^(Projectile|Cone|Zone)_/, '').replace(/_\w+$/, '')) === 'Lightning Breath' ? 'Lightning Breath' : null;
  return null;
}
const EXCLUDE = new Set(['Projectile_Jump', 'Target_Dip', 'Shout_Hide', 'Target_Shove', 'Throw_Throw', 'Throw_ImprovisedWeapon', 'Shout_Dash', 'Target_Help', 'Shout_Disengage',
  'Target_MainHandAttack', 'Projectile_MainHandAttack', 'Target_UnarmedAttack', 'Target_Slash_New', 'Projectile_PiercingShot', 'Projectile_MobileShooting', 'Target_OpeningAttack',
  'Target_PommelStrike', 'Zone_Cleave', 'Projectile_HamstringShot', 'Target_Topple', 'Target_Lacerate', 'Target_ConcussiveSmash', 'Target_PiercingThrust', 'Rush_Rush',
  'Target_Flourish', 'Target_WeakeningStrike', 'Target_CripplingStrike', 'Target_DisarmingStrike', 'Target_Heartstopper', 'Target_Backbreaker', 'Shout_Brace_Melee',
  'Target_Tenacity', 'Target_Prepare', 'Target_RushAttack', 'Shout_DashBonusAction', 'Shout_Dash_CunningAction', 'Shout_Disengage_CunningAction', 'Shout_Hide_BonusAction',
  'Target_CripplingStrike_New', 'Zone_Sweep', 'Target_Smash', 'Target_Charger_Weapon', 'Target_HinderingSmash', 'Shout_WildShape_Dismiss_Starry',
  'Zone_StarryForm_Dragon_BreathWeapon', 'Shout_WildShape_Dismiss', 'Shout_FullSwing']);
function excludedSpell(id) { return EXCLUDE.has(id) || /^Shout_Bard_Perform/.test(id) || /^Target_.*_Weapon_Ability$/.test(id); }
const SPELLNAMES = { Target_CreateDestroyWater: 'Create or Destroy Water', Projectile_GuidingBolt: 'Guiding Bolt', Target_CureWounds: 'Cure Wounds',
  Shout_Shield_Wizard: 'Shield', Target_Command_Container: 'Command', Projectile_GuidingBolt_StarMap: 'Guiding Bolt (Star Map)',
  // spells granted by gear: "Spell · item" (the tooltip looks up the part before the dot)
  Target_MAG_GoblinShield_Heroism: 'Heroism · shield', Target_UNI_MistyStep_DrowCommander_Amulet: "Misty Step · Minthara's amulet",
  Target_GOB_CureWounds_SeluneAmulet: 'Cure Wounds · Selûne amulet', Target_FOR_ThayanCellar_SummonQuasit: 'Summon Quasit · Thayan cellar',
  Shout_MAG_Aid_Self: 'Aid · amulet', Target_DEN_DancingLights_ArabellaLocket: "Dancing Lights · Komira's Locket" };
// Variants and sub-choices of a spell the character already has ("Cure Wounds 2", "Disguise Self: Elf Female", "Command: Halt") add nothing to the list.
function isVariant(id, all) {
  const m = id.match(/^(.*?)_\d$/); if (m && (all.has(m[1]) || all.has(m[1].replace('Guilding', 'Guiding')))) return true;
  if (/^Shout_DisguiseSelf_/.test(id)) return all.has('Shout_DisguiseSelf');
  if (/^Target_Command_(?!Container)/.test(id)) return all.has('Target_Command_Container');
  if (/^Target_(Create|Destroy)Water/.test(id)) return all.has('Target_CreateDestroyWater');
  if (/^Target_EnhanceAbility_/.test(id)) return all.has('Target_EnhanceAbility');
  if (/^Target_SpiritualWeapon_/.test(id)) return all.has('Target_SpiritualWeapon');
  return false;
}
function prettySpell(id) {
  if (SPELLNAMES[id]) return SPELLNAMES[id];
  const g = id.match(/^(?:Target|Projectile|Shout|Zone)_(?:MAG|UNI|GOB|FOR|DEN|PLA|CHA|UND|SCL|MOO|LOW|CTY|WYR|HAG|CRA|TUT)_(.+)$/);
  if (g) return split(g[1]);
  const s = id.replace(/^(Target|Projectile|Shout|Zone|Rush|Throw|Wall|Teleportation|Cone|Multicast|Storm)_/, '');
  return split(s);
}

module.exports = { isVariant, missingNames, creatureName, displayName, objectName, crimeWarning, crimeAction, featureName, excludedSpell, prettySpell, split };
