'use strict';
// Reader for Larian LSF binary resources (BG3, versions 5-7). Produces a plain tree:
//   node = { name, attrs: { key: { type, value } }, children: [node] }
const { decompress } = require('./lspk');

const T = { None: 0, Byte: 1, Short: 2, UShort: 3, Int: 4, UInt: 5, Float: 6, Double: 7, IVec2: 8, IVec3: 9, IVec4: 10,
  Vec2: 11, Vec3: 12, Vec4: 13, Mat2: 14, Mat3: 15, Mat3x4: 16, Mat4x3: 17, Mat4: 18, Bool: 19, String: 20, Path: 21,
  FixedString: 22, LSString: 23, ULongLong: 24, ScratchBuffer: 25, Long: 26, Int8: 27, TranslatedString: 28,
  WString: 29, LSWString: 30, UUID: 31, Int64: 32, TranslatedFSString: 33 };
const TN = Object.fromEntries(Object.entries(T).map(([k, v]) => [v, k]));

function section(buf, pos, onDisk, uncomp, flags, chunkOk) {
  if (onDisk === 0 && uncomp === 0) return [Buffer.alloc(0), pos];
  if (uncomp === 0) return [buf.subarray(pos, pos + onDisk), pos + onDisk]; // stored
  const raw = buf.subarray(pos, pos + onDisk);
  const method = flags & 0x0f;
  const chunked = chunkOk && method === 2 && raw.readUInt32LE(0) === 0x184D2204;
  return [decompress(raw, method, uncomp, chunked), pos + onDisk];
}

function guid(b, o) {
  // .NET Guid layout + LSLib's BG3 byte swap of the last 8 bytes (pairs).
  const h = (i) => b[o + i].toString(16).padStart(2, '0');
  const p1 = h(3) + h(2) + h(1) + h(0), p2 = h(5) + h(4), p3 = h(7) + h(6);
  const p4 = h(9) + h(8), p5 = h(11) + h(10) + h(13) + h(12) + h(15) + h(14);
  return `${p1}-${p2}-${p3}-${p4}-${p5}`;
}

function cstr(b, o, len) { let e = o + len; while (e > o && b[e - 1] === 0) e--; return b.toString('utf8', o, e); }

function readValue(b, o, len, type) {
  switch (type) {
    case T.Byte: return b[o];
    case T.Int8: return b.readInt8(o);
    case T.Short: return b.readInt16LE(o);
    case T.UShort: return b.readUInt16LE(o);
    case T.Int: return b.readInt32LE(o);
    case T.UInt: return b.readUInt32LE(o);
    case T.Float: return b.readFloatLE(o);
    case T.Double: return b.readDoubleLE(o);
    case T.Bool: return b[o] !== 0;
    case T.ULongLong: return b.readBigUInt64LE(o).toString();
    case T.Long: case T.Int64: return b.readBigInt64LE(o).toString();
    case T.IVec2: case T.IVec3: case T.IVec4: { const a = []; for (let i = 0; i < len / 4; i++) a.push(b.readInt32LE(o + i * 4)); return a; }
    case T.Vec2: case T.Vec3: case T.Vec4: case T.Mat2: case T.Mat3: case T.Mat3x4: case T.Mat4x3: case T.Mat4: {
      const a = []; for (let i = 0; i < len / 4; i++) a.push(b.readFloatLE(o + i * 4)); return a; }
    case T.String: case T.Path: case T.FixedString: case T.LSString: case T.WString: case T.LSWString:
      return cstr(b, o, len);
    case T.UUID: return guid(b, o);
    case T.ScratchBuffer: return b.subarray(o, o + len).toString('base64');
    case T.TranslatedString: {
      const version = b.readUInt16LE(o); const hl = b.readInt32LE(o + 2);
      return { version, handle: cstr(b, o + 6, hl) };
    }
    case T.TranslatedFSString: return { raw: b.subarray(o, o + len).toString('base64') };
    default: return null;
  }
}

function parse(buf) {
  if (buf.toString('latin1', 0, 4) !== 'LSOF') throw new Error('not LSF');
  const ver = buf.readUInt32LE(4);
  let p = ver >= 5 ? 16 : 12;
  const m = {};
  m.strU = buf.readUInt32LE(p); m.strD = buf.readUInt32LE(p + 4); p += 8;
  if (ver >= 6) { m.keyU = buf.readUInt32LE(p); m.keyD = buf.readUInt32LE(p + 4); p += 8; } else { m.keyU = m.keyD = 0; }
  m.nodU = buf.readUInt32LE(p); m.nodD = buf.readUInt32LE(p + 4); p += 8;
  m.atrU = buf.readUInt32LE(p); m.atrD = buf.readUInt32LE(p + 4); p += 8;
  m.valU = buf.readUInt32LE(p); m.valD = buf.readUInt32LE(p + 4); p += 8;
  m.flags = buf[p]; p += 4; m.format = buf.readUInt32LE(p); p += 4;

  let strs, nods, atrs, vals;
  [strs, p] = section(buf, p, m.strD, m.strU, m.flags, false);
  [nods, p] = section(buf, p, m.nodD, m.nodU, m.flags, true);
  [atrs, p] = section(buf, p, m.atrD, m.atrU, m.flags, true);
  [vals, p] = section(buf, p, m.valD, m.valU, m.flags, true);

  // Names hash table
  const names = []; let q = 0; const nb = strs.readUInt32LE(q); q += 4;
  for (let i = 0; i < nb; i++) {
    const n = strs.readUInt16LE(q); q += 2; const bucket = [];
    for (let j = 0; j < n; j++) { const l = strs.readUInt16LE(q); q += 2; bucket.push(strs.toString('utf8', q, q + l)); q += l; }
    names.push(bucket);
  }
  const nm = (h) => names[h >>> 16][h & 0xffff];
  const long = m.format === 1;

  const nodes = [];
  const NS = long ? 16 : 12;
  for (let o = 0; o + NS <= nods.length; o += NS) {
    const h = nods.readUInt32LE(o);
    let parent, firstAttr;
    if (long) { parent = nods.readInt32LE(o + 4); firstAttr = nods.readInt32LE(o + 12); }
    else { firstAttr = nods.readInt32LE(o + 4); parent = nods.readInt32LE(o + 8); }
    nodes.push({ name: nm(h), attrs: {}, children: [], _p: parent, _a: firstAttr });
  }

  const AS = long ? 16 : 12;
  if (long) {
    const list = [];
    for (let o = 0; o + AS <= atrs.length; o += AS) {
      list.push({ h: atrs.readUInt32LE(o), tl: atrs.readUInt32LE(o + 4), next: atrs.readInt32LE(o + 8), off: atrs.readUInt32LE(o + 12) });
    }
    for (const n of nodes) {
      let i = n._a;
      while (i >= 0) { const a = list[i]; const type = a.tl & 0x3f, len = a.tl >>> 6;
        n.attrs[nm(a.h)] = { type: TN[type], value: readValue(vals, a.off, len, type) }; i = a.next; }
    }
  } else {
    let off = 0;
    for (let o = 0; o + AS <= atrs.length; o += AS) {
      const h = atrs.readUInt32LE(o), tl = atrs.readUInt32LE(o + 4), ni = atrs.readInt32LE(o + 8);
      const type = tl & 0x3f, len = tl >>> 6;
      if (ni >= 0 && nodes[ni]) nodes[ni].attrs[nm(h)] = { type: TN[type], value: readValue(vals, off, len, type) };
      off += len;
    }
  }

  const roots = [];
  for (const n of nodes) { if (n._p >= 0) nodes[n._p].children.push(n); else roots.push(n); delete n._p; delete n._a; }
  return { version: ver, roots };
}

// Helpers for walking the tree
function attr(n, k) { const a = n && n.attrs[k]; return a ? a.value : undefined; }
function kids(n, name) { return n ? n.children.filter((c) => c.name === name) : []; }
function kid(n, name) { return n ? n.children.find((c) => c.name === name) : undefined; }
function* walk(n, path = []) { yield [n, path]; for (const c of n.children) yield* walk(c, path.concat(n.name)); }
function plain(n, depth = 99) {
  const o = {}; for (const [k, v] of Object.entries(n.attrs)) o[k] = v.value;
  if (depth > 0 && n.children.length) o._ = n.children.map((c) => ({ [c.name]: plain(c, depth - 1) }));
  return o;
}

module.exports = { parse, attr, kids, kid, walk, plain, T };
