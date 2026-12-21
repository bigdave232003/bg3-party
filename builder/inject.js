'use strict';
// Moves data between index.html and JSON files.
//   node inject.js --dump <index.html> <outdir>     writes party.json, journal.json, gallery.json, inbox-done.json from the page
//   node inject.js <index.html> [--party p.json] [--journal j.json] [--gallery g.json] [--inbox i.json]
//                                                  replaces those blocks in the page (line endings are kept)
// Each block is a top-level "var NAME = <json>" that starts at column 0 and ends at the next line starting with "};" or "];".
const fs = require('fs');
const path = require('path');

const BLOCKS = { party: 'PARTY', journal: 'JOURNAL', gallery: 'GALLERY', inbox: 'INBOX_DONE' };
const FILES = { party: 'party.json', journal: 'journal.json', gallery: 'gallery.json', inbox: 'inbox-done.json' };

function locate(lines, name) {
  const start = lines.findIndex((l) => l.startsWith(`var ${name} = `));
  if (start < 0) throw new Error(`var ${name} not found`);
  if (/[}\]];/.test(lines[start].slice(-3)) && lines[start].trim().endsWith(';') && !/[{[]\s*$/.test(lines[start])) return { start, end: start }; // one-liner
  let end = start + 1;
  while (end < lines.length && !/^[}\]];/.test(lines[end])) end++;
  if (end >= lines.length) throw new Error(`end of ${name} not found`);
  return { start, end };
}
function read(lines, name) {
  const { start, end } = locate(lines, name);
  const text = lines.slice(start, end + 1).join('\n').replace(`var ${name} = `, '');
  const json = text.slice(0, text.lastIndexOf(text.trimEnd().match(/[}\]];/)[0]) + 1);
  return JSON.parse(json);
}

const args = process.argv.slice(2);
if (args[0] === '--dump') {
  const [, html, outdir] = args;
  const lines = fs.readFileSync(html, 'utf8').split(/\r?\n/);
  fs.mkdirSync(outdir, { recursive: true });
  for (const [k, name] of Object.entries(BLOCKS)) {
    fs.writeFileSync(path.join(outdir, FILES[k]), JSON.stringify(read(lines, name), null, 1));
    console.log(`dumped ${name} -> ${path.join(outdir, FILES[k])}`);
  }
  process.exit(0);
}

const html = args[0];
if (!html) { console.error('usage: see top of inject.js'); process.exit(1); }
const raw = fs.readFileSync(html, 'utf8');
const eol = raw.includes('\r\n') ? '\r\n' : '\n';
let lines = raw.split(/\r?\n/);
for (let i = 1; i < args.length; i += 2) {
  const key = args[i].replace(/^--/, ''); const name = BLOCKS[key];
  if (!name) throw new Error('unknown block ' + args[i]);
  const data = JSON.parse(fs.readFileSync(args[i + 1], 'utf8'));
  const { start, end } = locate(lines, name);
  const tail = lines[end].replace(/^[}\]];/, ''); // keep any trailing comment on the closing line
  const body = JSON.stringify(data, null, 1).split('\n');
  body[0] = `var ${name} = ` + body[0];
  body[body.length - 1] += ';' + tail;
  lines = lines.slice(0, start).concat(body, lines.slice(end + 1));
  console.log(`replaced ${name} (${end - start + 1} lines -> ${body.length})`);
}
fs.writeFileSync(html, lines.join(eol));
