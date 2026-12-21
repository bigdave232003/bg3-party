'use strict';
// Reader for Larian LSPK packages (BG3 .lsv saves / .pak files, version 18).
// No dependencies: LZ4 block decoding is implemented here, zlib and zstd come from Node's zlib.
const fs = require('fs');
const zlib = require('zlib');

// LZ4 block format decoder (no frame header).
function lz4Block(src, outSize) {
  const out = Buffer.allocUnsafe(outSize);
  let s = 0, d = 0;
  while (s < src.length) {
    const token = src[s++];
    let lit = token >> 4;
    if (lit === 15) { let b; do { b = src[s++]; lit += b; } while (b === 255); }
    src.copy(out, d, s, s + lit); s += lit; d += lit;
    if (s >= src.length) break;
    const off = src[s] | (src[s + 1] << 8); s += 2;
    let len = token & 15;
    if (len === 15) { let b; do { b = src[s++]; len += b; } while (b === 255); }
    len += 4;
    let m = d - off;
    if (off >= len) { out.copy(out, d, m, m + len); d += len; }
    else { while (len--) out[d++] = out[m++]; }
  }
  return d === outSize ? out : out.subarray(0, d);
}

// LZ4 frame format (used for "chunked" LSF sections).
function lz4Frame(src) {
  let s = 0;
  if (src.readUInt32LE(0) !== 0x184D2204) throw new Error('bad LZ4 frame magic');
  s = 4;
  const flg = src[s], bd = src[s + 1]; s += 2;
  const blockIndep = (flg >> 5) & 1, blockCk = (flg >> 4) & 1, hasSize = (flg >> 3) & 1, contentCk = (flg >> 2) & 1, hasDict = flg & 1;
  if (hasSize) s += 8;
  if (hasDict) s += 4;
  s += 1; // header checksum
  const maxBlock = [0, 0, 0, 0, 64 << 10, 256 << 10, 1 << 20, 4 << 20][(bd >> 4) & 7];
  const parts = [];
  let history = Buffer.alloc(0);
  for (;;) {
    const sz = src.readUInt32LE(s); s += 4;
    if (sz === 0) break;
    const raw = (sz & 0x80000000) !== 0, n = sz & 0x7fffffff;
    const blk = src.subarray(s, s + n); s += n;
    if (blockCk) s += 4;
    let dec;
    if (raw) dec = Buffer.from(blk);
    else if (blockIndep) dec = lz4Block(blk, maxBlock);
    else {
      // Linked blocks: decode with up to 64 KB of previous output as dictionary.
      const dict = history.subarray(Math.max(0, history.length - 65536));
      const tmp = lz4BlockWithDict(blk, maxBlock, dict);
      dec = tmp;
    }
    parts.push(dec);
    if (!blockIndep) history = Buffer.concat([history.subarray(Math.max(0, history.length - 65536)), dec]);
  }
  return Buffer.concat(parts);
}

function lz4BlockWithDict(src, maxOut, dict) {
  const out = Buffer.allocUnsafe(dict.length + maxOut);
  dict.copy(out, 0);
  let s = 0, d = dict.length;
  while (s < src.length) {
    const token = src[s++];
    let lit = token >> 4;
    if (lit === 15) { let b; do { b = src[s++]; lit += b; } while (b === 255); }
    src.copy(out, d, s, s + lit); s += lit; d += lit;
    if (s >= src.length) break;
    const off = src[s] | (src[s + 1] << 8); s += 2;
    let len = token & 15;
    if (len === 15) { let b; do { b = src[s++]; len += b; } while (b === 255); }
    len += 4;
    let m = d - off;
    while (len--) out[d++] = out[m++];
  }
  return Buffer.from(out.subarray(dict.length, d));
}

// method: 0 none, 1 zlib, 2 lz4, 3 zstd (low nibble of Larian compression flags)
function decompress(buf, method, outSize, chunked) {
  switch (method) {
    case 0: return buf;
    case 1: return zlib.inflateSync(buf);
    case 2: return chunked ? lz4Frame(buf) : lz4Block(buf, outSize);
    case 3: return zlib.zstdDecompressSync(buf);
    default: throw new Error('unknown compression ' + method);
  }
}

function readPackage(file) {
  const d = fs.readFileSync(file);
  if (d.toString('latin1', 0, 4) !== 'LSPK') throw new Error('not an LSPK package');
  const ver = d.readUInt32LE(4);
  if (ver !== 18) throw new Error('unsupported LSPK version ' + ver);
  const listOff = Number(d.readBigUInt64LE(8));
  const numFiles = d.readUInt32LE(listOff);
  const compSize = d.readUInt32LE(listOff + 4);
  const ENTRY = 272;
  const list = lz4Block(d.subarray(listOff + 8, listOff + 8 + compSize), numFiles * ENTRY);
  const files = {};
  for (let i = 0; i < numFiles; i++) {
    const e = i * ENTRY;
    let name = list.toString('utf8', e, e + 256); name = name.slice(0, name.indexOf('\0') < 0 ? 256 : name.indexOf('\0'));
    const off = list.readUInt32LE(e + 256) + list.readUInt16LE(e + 260) * 0x100000000;
    const part = list[e + 262], flags = list[e + 263];
    const size = list.readUInt32LE(e + 264), usize = list.readUInt32LE(e + 268);
    if (part !== 0) throw new Error('multi-part packages not supported');
    files[name] = { off, size, usize, flags, read() {
      const raw = d.subarray(off, off + size);
      return decompress(raw, flags & 0x0f, usize, false);
    } };
  }
  return files;
}

module.exports = { readPackage, decompress, lz4Block, lz4Frame };
