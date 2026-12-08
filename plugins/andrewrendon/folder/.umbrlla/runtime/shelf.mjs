// umbrlla U2.1: the research shelf (spec 4.2). One finding is one file, research/<slug>.md, with a block of four fields first:
//
//   ---
//   about: tool Jobber            (tool, trade, price, competitor or other; then the name of the thing)
//   source: https://...           (a web address, or a path in this folder)
//   read: 2026-11-20              (the day it was read)
//   until: 2027-02-20             (the day after which it must be read again)
//   ---
//   The finding, in plain words.
//
//   readEntry(text)                     { ok: true, about: { kind, name }, source, read, until, finding } or { ok: false, problems: [...] }
//   entries(dir)                        every entry in <dir>/research, each with its path
//   stale(dir, today)                   the entries past their until date
// `today` is always passed in. Only the command line fills it in, when it is not given. Node built-ins only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDate } from './fit.mjs';

export const KINDS = ['tool', 'trade', 'price', 'competitor', 'other'];
const SLUG = /^[A-Za-z0-9][A-Za-z0-9._-]*\.md$/;
const need = (d) => { if (!isDate(d)) throw new Error('today must be a date, YYYY-MM-DD'); return d; };
const days = (a, z) => Math.round((Date.parse(z + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);

export function readEntry(text) {
  const m = /^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n([\s\S]*))?$/.exec(String(text));
  if (!m) return { ok: false, problems: ['it has no block of fields (about, source, read, until) between two --- lines at the top'] };
  const f = {}, problems = [];
  for (const l of m[1].split(/\r?\n/)) { const k = /^([a-z]+):[ \t]*(.*?)[ \t]*$/.exec(l); if (k && !(k[1] in f)) f[k[1]] = k[2]; }
  const [kind, ...rest] = (f.about || '').split(/\s+/), name = rest.join(' ');
  if (!f.about) problems.push('no about'); else if (!KINDS.includes(kind)) problems.push(`about starts with ${JSON.stringify(kind)}, which is not one of ${KINDS.join(', ')}`); else if (!name) problems.push('about names no thing');
  if (!f.source) problems.push('no source');
  else if (!/^https?:\/\/\S+$/.test(f.source) && (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(f.source) || f.source.startsWith('/') || f.source.split(/[\\/]/).includes('..'))) problems.push('source is neither a web address nor a path inside this folder');
  for (const k of ['read', 'until']) if (!f[k]) problems.push(`no ${k === 'read' ? 'read date' : 'until date'}`); else if (!isDate(f[k])) problems.push(`${k} ${JSON.stringify(f[k])} is not a real date (YYYY-MM-DD)`);
  if (isDate(f.read) && isDate(f.until) && f.until < f.read) problems.push(`until (${f.until}) is before read (${f.read})`);
  const finding = (m[2] || '').trim();
  if (!finding) problems.push('the finding itself is empty');
  return problems.length ? { ok: false, problems } : { ok: true, about: { kind, name }, source: f.source, read: f.read, until: f.until, finding };
}

export function entries(dir) {
  const d = path.join(dir, 'research');
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((n) => SLUG.test(n) && n !== 'README.md').sort().map((n) => {
    const e = readEntry(fs.readFileSync(path.join(d, n), 'utf8'));
    if (e.ok && !/^https?:/.test(e.source) && !fs.existsSync(path.join(dir, e.source))) return { path: 'research/' + n, ok: false, problems: [`source ${e.source} is not in this folder`] };
    return { path: 'research/' + n, ...e };
  });
}

export const stale = (dir, today) => entries(dir).filter((e) => e.ok && need(today) > e.until).map((e) => ({ path: e.path, about: e.about, read: e.read, until: e.until, daysOver: days(e.until, today) }));

// ---- the command line ----
if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {   // the real path: run through a link, a plain compare does nothing
  const [cmd, ...a] = process.argv.slice(2), get = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined);
  const root = get('--root'), today = get('--today') || new Date().toISOString().slice(0, 10);
  try {
    if (!root) throw new Error('Use: node runtime/shelf.mjs stale --root <folder> [--today YYYY-MM-DD]');
    if (cmd === 'stale') {
      const old = stale(root, today), bad = entries(root).filter((e) => !e.ok);
      for (const e of old) console.log(`old      ${e.path}  ran out ${e.until}, ${e.daysOver} days ago (${e.about.kind}: ${e.about.name})`);
      for (const e of bad) console.log(`refused  ${e.path}  ${e.problems.join('; ')}`);
      console.log(old.length || bad.length ? `${old.length} old, ${bad.length} refused (today is ${today})` : `none old, none refused (today is ${today})`);
      process.exit(old.length || bad.length ? 1 : 0);
    } else throw new Error('Use: node runtime/shelf.mjs stale --root <folder> [--today YYYY-MM-DD]');
  } catch (e) { console.error(e.message); process.exit(2); }
}
