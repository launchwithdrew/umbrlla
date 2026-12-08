#!/usr/bin/env node
// The trail: who changed what, answered from the boards alone (M6.1, station 12). A boards folder holds a board file for each change of the business's
// picture, create-only (none is ever edited), so every change is the difference between one file and the next. This lists them. Claude runs this in
// the business's own account; it reads only the files it is given, prints, writes nothing and makes no request of any kind.
//
//   node trail.mjs --boards <a boards folder>                          every change, oldest first
//   node trail.mjs who --boards <a boards folder> --thing "<a label or an id>"   the changes of that one thing, oldest first
//   Exit 0 the trail; 1 words (no board file, a file that is not a board, or no such thing in the folder); 3 not used right.
//
// trailOf(folder) -> { folder, files: [{ file, day }], changes: [{ day, file, from, thing: { key, id, label }, what, who, source }] }
//   A thing is what a board gives a claim key to (the format's claimKeys): a box (node:<id>), a pain, a pick, an arrow (link:<from>><to>), the board's own
//   name, what, where and objective, and a line of next or stays. It is found by its id, its key, or any label it has had.
//   A change is a thing added, removed, or a field of it different in the newer file (a box's label, note, mark, kind, unknown, job and the columns it is in;
//   a pain's words, outcome, figure, column and box; a pick's what, why, label, pain and each part of its Build record; an arrow's label and mark); when
//   nothing of a thing changed but the claim on it did, the claim. Its day is the newer file's day.
//   Who comes only from what the boards record, never from what is likely:
//     claim  the claim on the thing in the newer file, when it is new there or differs from the one in the older file: its `by`. An unchanged claim says who
//            said it before; it is never read as who made this change. A thing removed has no claim in the newer file.
//     mark   a mark { by, on } in a pick's Build record that is new or different in the newer file: its `by` (the person's label in the newer file).
//   Otherwise who is null, and the trail says "not recorded".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate, foldKey, COLUMNS } from '../bring-in-the-board/board-format.mjs';
import { boardFiles } from '../show-the-board/process.mjs';

export class TrailRefused extends Error { constructor(m) { super(m); this.name = 'TrailRefused'; } }
const refuse = (m) => { throw new TrailRefused(m); };
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const list = (x) => (Array.isArray(x) ? x : []);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const colOf = (b, k) => (isObj(b.columns) && isObj(b.columns[k]) ? b.columns[k] : { steps: [], who: [], on: [] });
const isMark = (v) => isObj(v) && typeof v.by === 'string' && typeof v.on === 'string';

// every thing on a board by its claim key: { id, label, kind, fields: { name: value }, build: { path: leaf } (a pick's Build record, flattened) }
function thingsOf(b) {
  const out = new Map();
  const put = (key, id, label, kind, fields, build) => out.set(key, { key, id, label, kind, fields, build: build || {} });
  const boxFields = (n, place) => ({ label: n.label, kind: n.kind, note: n.note, mark: n.mark, unknown: n.unknown, job: n.job, ...place });
  for (const c of COLUMNS) for (const n of list(colOf(b, c.key).steps)) put('node:' + n.id, n.id, n.label, 'box', boxFields(n, { column: c.key }));
  for (const [f, w, what] of [['people', 'who', 'works in'], ['things', 'on', 'used in']]) for (const n of list(b[f])) put('node:' + n.id, n.id, n.label, 'box', boxFields(n, { [what]: COLUMNS.filter((c) => list(colOf(b, c.key)[w]).includes(n.id)).map((c) => c.key).join(', ') }));
  for (const l of list(b.tray && b.tray.lanes)) for (const n of list(l.nodes)) put('node:' + n.id, n.id, n.label, 'box', boxFields(n, { column: 'tray' }));
  for (const p of list(b.pains)) put('pain:' + p.id, p.id, p.words, 'pain', { words: p.words, outcome: p.outcome, figure: p.figure, column: p.column, box: p.box });
  for (const k of list(b.picks)) put('pick:' + k.id, k.id, k.what, 'pick', { what: k.what, why: k.why, label: k.label, pain: k.pain }, leaves(k.build));
  for (const l of list(b.links)) put(`link:${l.from}>${l.to}`, `${l.from}>${l.to}`, l.label, 'arrow', { label: l.label, mark: l.mark });
  for (const k of ['name', 'what', 'where', 'objective']) if (typeof b[k] === 'string' && (b[k] || k === 'objective')) put(k, k, b[k], 'board', { [k]: b[k] });
  for (const f of ['next', 'stays']) for (const x of list(b[f])) put(`${f}:${x}`, `${f}:${x}`, x, 'line', {});
  return out;
}
// a Build record flattened to its leaves: { 'job.starts': text, 'job.confirmed': a mark, 'counts[c1].n': 4 }; a mark is one leaf
function leaves(r, at = '', out = {}) {
  if (r === undefined) return out;
  if (isMark(r)) out[at] = r;
  else if (Array.isArray(r) && r.length && r.every((x) => isObj(x) && typeof x.id === 'string')) r.forEach((x) => leaves(x, `${at}[${x.id}]`, out));
  else if (isObj(r) && Object.keys(r).length) for (const k of Object.keys(r)) leaves(r[k], at ? `${at}.${k}` : k, out);
  else out[at] = r;
  return out;
}
const showV = (v) => (v === undefined ? '(nothing)' : isObj(v) && typeof v.label === 'string' && typeof v.n === 'number' ? `${v.label} ${v.n} ${v.unit || ''}`.trim() : typeof v === 'string' ? `"${v}"` : JSON.stringify(v));

// the changes between two boards (older, newer), in the order of the newer board's things and then the removed ones
function diff(older, newer, file, from, day) {
  const a = thingsOf(older), b = thingsOf(newer);
  const who = (id) => { const p = list(newer.people).find((x) => x.id === id); return p ? p.label : id; };
  const out = [];
  const keys = [...b.keys(), ...[...a.keys()].filter((k) => !b.has(k))];
  for (const key of keys) {
    const x = a.get(key), y = b.get(key);
    const base = { day, file, from, thing: { key, id: (y || x).id, label: (y || x).label } };
    const claimOld = isObj(older.claims) ? older.claims[key] : undefined, claimNew = isObj(newer.claims) ? newer.claims[key] : undefined;
    // who, from the claim: only when the claim is new or differs from the older file's, and names someone
    const byClaim = claimNew !== undefined && !same(claimOld, claimNew) && typeof claimNew.by === 'string' && claimNew.by.trim() ? claimNew.by : null;
    const entry = (what, w, source) => out.push({ ...base, what, who: w || null, source: w ? source : null });
    if (!y) { entry('removed', null); continue; }
    if (!x) { entry('added', byClaim, 'claim'); continue; }
    let changed = false;
    for (const f of Object.keys({ ...x.fields, ...y.fields })) {
      if (same(x.fields[f], y.fields[f])) continue;
      changed = true;
      const was = x.fields[f], now = y.fields[f];
      entry(was === undefined ? `${f} added: ${showV(now)}` : now === undefined ? `${f} removed (it was ${showV(was)})` : `${f} changed from ${showV(was)} to ${showV(now)}`, byClaim, 'claim');
    }
    // a pick's Build record: each mark that is new or different says who by its own by; the rest of a part is the claim's
    const parts = new Map();
    for (const p of new Set([...Object.keys(x.build), ...Object.keys(y.build)])) {
      const was = x.build[p], now = y.build[p];
      if (same(was, now)) continue;
      changed = true;
      if (isMark(now) || (isMark(was) && now === undefined)) {
        if (now === undefined) entry(`build.${p} removed`, null);
        else entry(`build.${p} ${was === undefined ? 'added' : 'changed'}: ${who(now.by)}, ${now.on}`, who(now.by), 'mark');
        continue;
      }
      const part = p.split(/[.[]/)[0], g = parts.get(part) || { part, names: [], added: 0, removed: 0, n: 0 };
      g.names.push(p.slice(part.length).replace(/^\./, '') || part); g.n++; if (was === undefined) g.added++; if (now === undefined) g.removed++;
      parts.set(part, g);
    }
    for (const g of parts.values()) entry(`build.${g.part} ${g.added === g.n ? 'added' : g.removed === g.n ? 'removed' : 'changed'}: ${g.names.join(', ')}`, byClaim, 'claim');
    // nothing of the thing changed, but what the board says about it did
    if (!changed && claimNew !== undefined && !same(claimOld, claimNew)) {
      const ks = [...new Set([...Object.keys(claimOld || {}), ...Object.keys(claimNew)])].filter((k) => !same((claimOld || {})[k], claimNew[k]));
      entry(`the claim on it changed (${ks.join(', ')})`, byClaim, 'claim');
    }
  }
  return out;
}

export function trailOf(folder) {
  const found = boardFiles(folder);
  if (!found.length) refuse(`There is no board file in ${folder ? path.basename(path.dirname(folder)) + '/' + path.basename(folder) : 'that folder'}: the trail is read from the boards, and there are none.`);
  const boards = found.map((f) => {
    let b; try { b = JSON.parse(fs.readFileSync(path.join(folder, f.file), 'utf8')); } catch { refuse(`${f.file} is not a board saved as JSON, so the trail cannot be read past it.`); }
    const v = validate(b);
    if (!v.ok) refuse(`${f.file} is not a valid board (${v.errors.slice(0, 2).join(' | ')}), so the trail cannot be read past it.`);
    return { ...f, board: b };
  });
  const changes = [];
  for (let i = 1; i < boards.length; i++) changes.push(...diff(boards[i - 1].board, boards[i].board, boards[i].file, boards[i - 1].file, boards[i].day));
  return { folder, files: boards.map((x) => ({ file: x.file, day: x.day })), things: boards.map((x) => [...thingsOf(x.board).values()]), changes };
}

const sayChange = (c) => `${c.day}  ${c.thing.key} "${c.thing.label}": ${c.what}. Who: ${c.who ? `${c.who} (${c.source === 'mark' ? 'a mark' : 'the claim on it'} in ${c.file})` : 'not recorded'}.`;

// the things a name can mean: by id, key or any label it has had
export function thingsNamed(trail, name) {
  const n = foldKey(name), hit = new Map();
  for (const all of trail.things) for (const t of all) if (foldKey(t.id) === n || foldKey(t.key) === n || foldKey(t.label) === n) hit.set(t.key, t);
  return [...hit.keys()];
}

function main(argv) {
  const opt = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 && i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[i + 1] : null; };
  const usage = () => { console.log('use: trail.mjs --boards <a boards folder> | trail.mjs who --boards <a boards folder> --thing "<a label or an id>" (the head of this file says how)'); process.exit(3); };
  const cmd = argv[0] && !argv[0].startsWith('--') ? argv[0] : null;
  if ((cmd && cmd !== 'who') || !opt('boards') || (cmd === 'who' && !opt('thing'))) usage();
  try {
    const t = trailOf(opt('boards'));
    const span = `${t.files.length} board${t.files.length === 1 ? '' : 's'}, ${t.files[0].day} to ${t.files.at(-1).day}`;
    if (!cmd) {
      console.log(`Trail of ${path.basename(path.dirname(path.resolve(opt('boards'))))}: ${span}, ${t.changes.length} change${t.changes.length === 1 ? '' : 's'}.`);
      for (const c of t.changes) console.log(sayChange(c));
      return;
    }
    const keys = thingsNamed(t, opt('thing'));
    if (!keys.length) { console.log(`There is no thing called "${opt('thing')}" in these boards (${span}), so the trail has nothing to say about it. Nothing is made up.`); process.exit(1); }
    const mine = t.changes.filter((c) => keys.includes(c.thing.key));
    console.log(`"${opt('thing')}": ${mine.length} change${mine.length === 1 ? '' : 's'} in ${span}, from the boards alone.`);
    for (const c of mine) console.log(sayChange(c));
    if (!mine.length) console.log(`It is on the boards and no board changed it (${t.files[0].file} to ${t.files.at(-1).file}).`);
  } catch (e) {
    if (e instanceof TrailRefused) { console.log(e.message); process.exit(1); }
    throw e;
  }
}
const direct = () => { try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && direct()) { try { main(process.argv.slice(2)); } catch (e) { console.error(e.stack); process.exit(3); } }
