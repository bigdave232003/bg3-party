'use strict';
// Reader for the "NewAge" LSMF blob inside BG3 saves (ECS component snapshot).
// Layout (worked out from the data; field names are not stored):
//   0x00 'LSMF', u8 ver, u8, u16; 0x08 u64 hash; 0x10 u64 bodySize; 0x18 u64 schemaSize;
//   0x20 u32 namesSize, u16 typeCount, u16 ?; 0x28 u64 0; 0x30 body[bodySize]; then schema.
//   schema = names blob (namesSize) + typeCount * 48-byte descriptors:
//     u64 nameOff, u32 nameLen, u32 ?, u64 hash, u32 elemSize, u32 version, u64 count, u64 dataOff (into body)
//   body[8..40] = core.v0.Level record: u64 entityArrayOff, u64 ?, u64 mapTableOff, u64 mapTableEnd
//   map table: 32-byte rows (unused rows are -1) { u64 start, u64 end, u64 typeIndex, u64 count, ... } -> u32 entity index per record
const fs = require('fs');

function readBlob(buf) {
  if (buf.toString('latin1', 0, 4) !== 'LSMF') throw new Error('not LSMF');
  const bodySize = Number(buf.readBigUInt64LE(0x10));
  const namesSize = buf.readUInt32LE(0x20), typeCount = buf.readUInt16LE(0x24);
  const body = buf.subarray(0x30, 0x30 + bodySize);
  const schema = buf.subarray(0x30 + bodySize);
  const names = schema.subarray(0, namesSize), desc = schema.subarray(namesSize);
  const types = [], byName = {};
  for (let i = 0; i < typeCount; i++) {
    const o = i * 48;
    const nameOff = Number(desc.readBigUInt64LE(o)), nameLen = desc.readUInt32LE(o + 8);
    const t = { index: i, name: names.toString('utf8', nameOff, nameOff + nameLen), size: desc.readUInt32LE(o + 24),
      version: desc.readUInt32LE(o + 28), count: Number(desc.readBigUInt64LE(o + 32)), off: Number(desc.readBigUInt64LE(o + 40)), ents: null };
    types.push(t); byName[t.name] = t;
  }
  const lvl = byName['core.v0.Level'];
  const entOff = Number(body.readBigUInt64LE(lvl.off));
  const mapOff = Number(body.readBigUInt64LE(lvl.off + 16)), mapEnd = Number(body.readBigUInt64LE(lvl.off + 24));
  const ent = byName['core.v0.EntityId'];
  const entities = [];
  for (let i = 0; i < ent.count; i++) entities.push(guidAt(body, ent.off + i * 16));
  for (let o = mapOff; o + 32 <= mapEnd; o += 32) {
    if (body.readBigInt64LE(o) === -1n) continue;
    const start = Number(body.readBigUInt64LE(o)), ti = Number(body.readBigUInt64LE(o + 16)), cnt = Number(body.readBigUInt64LE(o + 24));
    const t = types[ti]; if (!t) continue;
    t.ents = []; for (let k = 0; k < cnt; k++) t.ents.push(body.readUInt32LE(start + k * 4));
  }
  return { body, types, byName, entities, entOff, mapOff, mapEnd };
}

// GUID formatted the same way as lsf.js (so it matches Globals.lsf UUID strings)
function guidAt(b, o) {
  const h = (i) => b[o + i].toString(16).padStart(2, '0');
  return `${h(3)}${h(2)}${h(1)}${h(0)}-${h(5)}${h(4)}-${h(7)}${h(6)}-${h(9)}${h(8)}-${h(11)}${h(10)}${h(13)}${h(12)}${h(15)}${h(14)}`;
}
// Plain (RFC / resource-file) GUID formatting, as used for template and stats UUIDs in game data
function guidPlain(b, o) {
  const h = (i) => b[o + i].toString(16).padStart(2, '0');
  return `${h(3)}${h(2)}${h(1)}${h(0)}-${h(5)}${h(4)}-${h(7)}${h(6)}-${h(8)}${h(9)}-${h(10)}${h(11)}${h(12)}${h(13)}${h(14)}${h(15)}`;
}

// Records of a type: [{ i, ent, off }] where off is the byte offset of the record in body
function records(blob, name) {
  const t = blob.byName[name]; if (!t) return [];
  const out = [];
  for (let i = 0; i < t.count; i++) out.push({ i, ent: t.ents ? t.ents[i] : -1, off: t.off + i * t.size, size: t.size });
  return out;
}
function forEntity(blob, name, entIndex) { return records(blob, name).filter((r) => r.ent === entIndex); }
// Entity GUID of a record (components only)
function recGuid(blob, r) { return r.ent >= 0 ? blob.entities[r.ent] : null; }
// Resolve a pointer stored in a record to an entity GUID (pointers reference entries of core.v0.EntityId)
function refGuid(blob, ptr) {
  const t = blob.byName['core.v0.EntityId'];
  if (ptr < t.off || ptr >= t.off + t.count * 16 || (ptr - t.off) % 16) return null;
  return blob.entities[(ptr - t.off) / 16];
}
// Index: component name -> Map(guid -> [records])
function index(blob, name) {
  const m = new Map();
  for (const r of records(blob, name)) { const g = recGuid(blob, r); if (!g) continue; if (!m.has(g)) m.set(g, []); m.get(g).push(r); }
  return m;
}
const u64 = (blob, o) => Number(blob.body.readBigUInt64LE(o));
// [begin,end) vector of fixed-size elements -> element offsets
function vec(blob, o, elemSize) { const s = u64(blob, o), e = u64(blob, o + 8); const out = []; for (let p = s; p + elemSize <= e; p += elemSize) out.push(p); return out; }
// string: u64 ptr, u32 len
function str(blob, o) { const p = u64(blob, o), n = blob.body.readUInt32LE(o + 8); return p ? blob.body.toString('utf8', p, p + n) : ''; }

module.exports = { readBlob, records, forEntity, recGuid, refGuid, index, vec, str, u64, guidAt, guidPlain };
