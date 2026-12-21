'use strict';
// Minimal reader for BG3 Osiris story saves (StorySave.bin, "Osiris save file ... Version 1.8").
// Strings in the file are XOR 0xAD and null-terminated (the terminator is 0xAD after scrambling).
// We only need the databases (facts) and their names:
//   - names come from database nodes: [u32 nodeIndex][u32 dbRef][name\0][u8 numParams]
//   - databases section: [u32 index][u8 n][n x u16 type][u32 factCount] facts...
//     fact: [u8 n] then n values: [u8 0xff][u8 ?][u8 '0'][u16 type] payload
//       type 1 int32, 2 int64, 3 float, otherwise string-like: [u8 has] [scrambled string]
const SCR = 0xAD;

function readStr(d, p) {
  const e = d.indexOf(SCR, p);
  const b = Buffer.allocUnsafe(e - p);
  for (let i = p; i < e; i++) b[i - p] = d[i] ^ SCR;
  return [b.toString('utf8'), e + 1];
}

function readValue(d, p) {
  const a = d[p], tag = d[p + 2];
  if (a !== 0xff) throw new Error('bad value marker at ' + p);
  p += 3;
  const t = d.readUInt16LE(p); p += 2;
  if (tag === 0x31) { const v = d.readInt32LE(p); return [v, p + 4, t]; }
  switch (t) {
    case 0: return [null, p, t];
    case 1: return [d.readInt32LE(p), p + 4, t];
    case 2: return [d.readBigInt64LE(p).toString(), p + 8, t];
    case 3: return [d.readFloatLE(p), p + 4, t];
    default: {
      const has = d[p]; p += 1;
      if (!has) return [null, p, t];
      const [s, q] = readStr(d, p); return [s, q, t];
    }
  }
}

function tryParseDb(d, p) {
  const idx = d.readUInt32LE(p); const n = d[p + 4];
  if (n > 20) return null;
  const types = []; let q = p + 5;
  for (let i = 0; i < n; i++) { types.push(d.readUInt16LE(q)); q += 2; }
  const cnt = d.readUInt32LE(q); q += 4;
  if (cnt > 200000) return null;
  const facts = [];
  for (let f = 0; f < cnt; f++) {
    const nc = d[q]; q += 1;
    if (nc !== n) return null;
    const row = [];
    for (let c = 0; c < nc; c++) { const [v, q2] = readValue(d, q); row.push(v); q = q2; }
    facts.push(row);
  }
  return { index: idx, types, facts, end: q };
}

function findDbNames(d) {
  // Scan for scrambled "DB_" strings preceded by two u32s; keep the dbRef (second u32).
  const names = {};
  const pat = Buffer.from([0x44 ^ SCR, 0x42 ^ SCR, 0x5f ^ SCR]); // "DB_"
  let i = d.indexOf(pat);
  while (i >= 0) {
    if (i >= 8) {
      const ref = d.readUInt32LE(i - 4);
      const [name, e] = readStr(d, i);
      const nParams = d[e];
      if (ref > 0 && ref < 100000 && /^DB_[A-Za-z0-9_]+$/.test(name) && nParams <= 20 && d[i - 9] === 1) {
        if (!names[ref]) names[ref] = name;
      }
    }
    i = d.indexOf(pat, i + 3);
  }
  return names;
}

function readStory(d) {
  const header = d.toString('latin1', 1, d.indexOf(0, 1));
  const names = findDbNames(d);
  // Locate the databases section using a known anchor: the database whose name is DB_QuestDef_State.
  const refOf = Object.fromEntries(Object.entries(names).map(([k, v]) => [v, +k]));
  const anchorRef = refOf.DB_QuestDef_State;
  if (!anchorRef) throw new Error('DB_QuestDef_State node not found');
  // Find the anchor database header by searching for its index followed by a valid parse.
  let anchor = -1;
  const idxBuf = Buffer.alloc(4); idxBuf.writeUInt32LE(anchorRef);
  for (let i = d.indexOf(idxBuf); i >= 0; i = d.indexOf(idxBuf, i + 1)) {
    const r = (() => { try { return tryParseDb(d, i); } catch (e) { return null; } })();
    if (r && r.facts.length > 10) { anchor = i; break; }
  }
  if (anchor < 0) throw new Error('databases section not found');
  // Walk backwards: find the start of database 1 by stepping through candidate positions before the anchor.
  // Databases are contiguous and in index order, so we search backwards for each previous index whose parse ends exactly at the next start.
  const dbs = {};
  let start = anchor, idx = anchorRef;
  const MAXBACK = 3000000;
  while (idx > 1) {
    const want = idx - 1; const wb = Buffer.alloc(4); wb.writeUInt32LE(want);
    let found = -1;
    for (let i = d.lastIndexOf(wb, start - 9); i >= 0 && start - i < MAXBACK; i = d.lastIndexOf(wb, i - 1)) {
      let r = null; try { r = tryParseDb(d, i); } catch (e) { r = null; }
      if (r && r.end === start) { found = i; dbs[want] = r; break; }
    }
    if (found < 0) break;
    start = found; idx = want;
  }
  // Walk forwards from the anchor
  let p = anchor;
  for (;;) {
    let r = null; try { r = tryParseDb(d, p); } catch (e) { r = null; }
    if (!r) break;
    dbs[r.index] = r; p = r.end;
    if (d.readUInt32LE(p) !== r.index + 1) break;
  }
  const byName = {};
  for (const [ref, db] of Object.entries(dbs)) { const nm = names[ref] || `#${ref}`; db.name = nm; delete db.end; (byName[nm] = byName[nm] || []).push(db); }
  // flatten: name -> facts (merge if duplicate names)
  const facts = {};
  for (const [nm, list] of Object.entries(byName)) facts[nm] = list.flatMap((x) => x.facts);
  return { header, names, dbs, facts, firstIndex: idx };
}

module.exports = { readStory };
