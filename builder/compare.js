'use strict';
// Compare two PARTY json files field by field (for checking a refresh).  node compare.js old.json new.json
const fs = require('fs');
const [a, b] = process.argv.slice(2).map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
const short = (v) => { const s = JSON.stringify(v); return s && s.length > 160 ? s.slice(0, 157) + '...' : s; };
function listDiff(x, y) {
  const cx = {}, cy = {}; (x || []).forEach((v) => { const k = JSON.stringify(v); cx[k] = (cx[k] || 0) + 1; }); (y || []).forEach((v) => { const k = JSON.stringify(v); cy[k] = (cy[k] || 0) + 1; });
  const add = [], rem = []; for (const k of Object.keys(cy)) for (let i = 0; i < cy[k] - (cx[k] || 0); i++) add.push(JSON.parse(k));
  for (const k of Object.keys(cx)) for (let i = 0; i < cx[k] - (cy[k] || 0); i++) rem.push(JSON.parse(k));
  return { add, rem };
}
for (const k of ['saveTime', 'playSeconds', 'leader', 'level', 'difficulty', 'saveName', 'partyGold', 'fights']) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) console.log(`${k}: ${short(a[k])} -> ${short(b[k])}`);
for (const k of ['traps', 'location']) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) console.log(`${k}: ${short(a[k])} -> ${short(b[k])}`);
const ids = new Set([...Object.keys(a.chars), ...Object.keys(b.chars)]);
for (const id of ids) {
  const x = a.chars[id], y = b.chars[id];
  if (!x) { console.log(`\n== ${id}: NEW`); continue; }
  if (!y) { console.log(`\n== ${id}: REMOVED`); continue; }
  const lines = [];
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
    const vx = x[k], vy = y[k];
    if (JSON.stringify(vx) === JSON.stringify(vy)) continue;
    if (Array.isArray(vx) || Array.isArray(vy)) { const d = listDiff(vx, vy); lines.push(`  ${k}: ${d.add.length ? '+' + short(d.add) : ''} ${d.rem.length ? '-' + short(d.rem) : ''}${!d.add.length && !d.rem.length ? ' (order only)' : ''}`); }
    else if (k === 'equip') { const s = new Set([...Object.keys(vx || {}), ...Object.keys(vy || {})]); for (const sl of s) if ((vx || {})[sl] !== (vy || {})[sl]) lines.push(`  equip[${sl}]: ${(a.items[(vx || {})[sl]] || {}).name || (vx || {})[sl]} -> ${(b.items[(vy || {})[sl]] || {}).name || (vy || {})[sl]}`); }
    else lines.push(`  ${k}: ${short(vx)} -> ${short(vy)}`);
  }
  console.log(`\n== ${id}` + (lines.length ? '\n' + lines.join('\n') : ' (no changes)'));
}
const qa = (q) => (q || []).map((x) => x.id + ':' + x.step);
console.log('\nquests active:', short(listDiff(qa(a.quests.active), qa(b.quests.active))));
console.log('quests completed:', short(listDiff(qa(a.quests.completed), qa(b.quests.completed))));
console.log('withers:', short(Object.fromEntries(Object.entries(b.withers).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(a.withers[k])))));
