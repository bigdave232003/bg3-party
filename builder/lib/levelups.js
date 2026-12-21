'use strict';
// Level-up history from the NewAge blob (game.progression.v3.LevelUpComponent -> LevelUpComponentData).
const M = require('./lsmf');

const SKILLS = ['Deception', 'Intimidation', 'Performance', 'Persuasion', 'Acrobatics', 'Sleight of Hand', 'Stealth', 'Arcana',
  'History', 'Investigation', 'Nature', 'Religion', 'Athletics', 'Animal Handling', 'Insight', 'Medicine', 'Perception', 'Survival'];
const ABILITIES = ['None', 'Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];

function typeAt(B, p) {
  for (const t of B.types) if (p >= t.off && p < t.off + t.size * t.count) return t;
  return null;
}
function enumVal(B, p) { return B.body.readUInt32LE(p); }

// Returns [{ level, cls, sub, feat, skills: [..], expertise: [..], spells: [..], passives: [..], abilities: [..] }]
function levelUps(B, guid) {
  const r = M.index(B, 'game.progression.v3.LevelUpComponent').get(guid);
  if (!r) return [];
  const LD = B.byName['game.character_creation.v3.LevelUpComponentData'];
  const out = [];
  for (const p of M.vec(B, r[0].off, 8)) {
    const o = M.u64(B, p);
    if (!(o >= LD.off && o < LD.off + LD.size * LD.count)) continue;
    const e = { level: out.length + 1, cls: M.guidAt(B.body, o), sub: M.guidAt(B.body, o + 16), feat: M.guidAt(B.body, o + 32),
      x48: M.guidAt(B.body, o + 48), skills: [], expertise: [], spells: [], passives: [], abilities: [] };
    const sel = M.u64(B, o + 72);
    for (let k = 0; k < 112; k += 16) {
      const s = M.u64(B, sel + k), en = M.u64(B, sel + k + 8);
      if (s > 1e12 || en > 1e12) continue;
      for (let q = s; q + 8 <= en; q += 8) {
        const ptr = M.u64(B, q); const t = typeAt(B, ptr); if (!t) continue;
        const name = t.name.split('.').pop();
        const slots = (elem) => M.vec(B, ptr + 24, elem);
        if (name === 'SkillSelector') e.skills.push(...slots(8).map((x) => SKILLS[enumVal(B, M.u64(B, x))]));
        else if (name === 'SkillExpertiseSelector') e.expertise.push(...slots(8).map((x) => SKILLS[enumVal(B, M.u64(B, x))]));
        else if (name === 'SpellSelector') e.spells.push(...slots(16).map((x) => M.str(B, x)));
        else if (name === 'PassiveSelector') e.passives.push(...slots(16).map((x) => M.str(B, x)));
        else if (name === 'AbilityBonusSelector' || name === 'AbilitySelector') e.abilities.push(name);
      }
    }
    out.push(e);
  }
  return out;
}

module.exports = { levelUps, SKILLS, ABILITIES };
