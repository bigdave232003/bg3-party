'use strict';
// Dev helper: dump LSMF records with pointer annotation.
// node explore.js <blob.bin> <typeName|substring> [entIndex|all] [max]
const fs = require('fs');
const M = require('./lib/lsmf');
const [file, tq, entQ = 'all', maxQ = '6'] = process.argv.slice(2);
const B = M.readBlob(fs.readFileSync(file));
const body = B.body;
const ranges = B.types.map((t) => [t.off, t.off + t.size * t.count, t]);
function typeAt(o) { for (const [s, e, t] of ranges) if (o >= s && o < e) return [t, (o - s) / t.size]; return null; }
function strAt(o) {
  let e = o; while (e < body.length && body[e] >= 32 && body[e] < 127 && e - o < 200) e++;
  return e - o >= 3 && (body[e] === 0) ? body.toString('latin1', o, e) : null;
}
function ann(v) {
  if (v > 0 && v < body.length) {
    const t = typeAt(v); if (t) return `-> ${t[0].name}[${t[1]}]`;
    const s = strAt(v); if (s) return `-> "${s}"`;
    return `-> heap@${v}`;
  }
  return '';
}
function dump(r) {
  const b = body.subarray(r.off, r.off + r.size);
  const lines = [];
  for (let k = 0; k < r.size; k += 8) {
    const w = b.subarray(k, Math.min(k + 8, r.size));
    let s = `  +${String(k).padStart(3)} ${w.toString('hex').padEnd(16)}`;
    if (w.length === 8) {
      const v = Number(body.readBigUInt64LE(r.off + k));
      const i0 = body.readInt32LE(r.off + k), i1 = body.readInt32LE(r.off + k + 4);
      const f0 = body.readFloatLE(r.off + k), f1 = body.readFloatLE(r.off + k + 4);
      s += `  i32 ${i0},${i1}  f ${+f0.toPrecision(5)},${+f1.toPrecision(5)} ${ann(v)}`;
      const ip = strAt(r.off + k); if (ip && k === 0) s += ` inline "${ip}"`;
    } else s += `  i32 ${w.length >= 4 ? body.readInt32LE(r.off + k) : w[0]}`;
    lines.push(s);
  }
  return lines.join('\n');
}
const t = B.byName[tq] || B.types.find((x) => x.name.includes(tq));
if (!t) { console.log('no type'); process.exit(1); }
console.log(t.name, 'size', t.size, 'count', t.count, 'off', t.off, t.ents ? 'mapped' : 'unmapped');
let recs = M.records(B, t.name);
if (entQ !== 'all') { const want = entQ.split(',').map(Number); recs = recs.filter((r) => want.includes(r.ent) || (!t.ents && want.includes(r.i))); }
for (const r of recs.slice(0, +maxQ)) { console.log(`#${r.i} ent ${r.ent}`); console.log(dump(r)); }
module.exports = { dump };
