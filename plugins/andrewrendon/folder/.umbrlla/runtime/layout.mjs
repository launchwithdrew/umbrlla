// umbrlla U1.1: the layout of a business's folder (spec 4.1), its three layers, and a check that a folder keeps to both.
// Node built-ins only. No model, no network, no clock.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { COLUMNS, KINDS, MARKS, HOLDS, LABELS, OUTCOMES, RUNS, PARTS } from '../server/board-format.mjs';

export const LAYERS = ['base', 'trade', 'business'];
export const LOCK_FORMAT = 'umbrlla.lock/1';
export const LOCK_FILE = 'umbrlla.lock';
export const HEADER = (layer) => '<!-- umbrlla: layer=' + layer + '; generated from board.json -->';
export const digest = (data) => crypto.createHash('sha256').update(data).digest('hex');

// The layout. `layers` is every layer a file at that path may carry. `generated` is true (the compile writes it), false
// (never written by the compile) or 'either'. `**` is any depth, `*` is one name. umbrlla.lock itself is the manifest and has no row.
// `open` is a place written while the business runs (a finding, a tool, a receipt, a skill, the standing-work note). The AI may
// never write umbrlla.lock, so a file there with no row is the business's own, not generated. Base and trade files always come with a row.
export const LAYOUT = [
  { path: 'AGENTS.md', layers: ['business'], generated: true, required: true },
  { path: 'CLAUDE.md', layers: ['business'], generated: true, required: true },
  { path: 'board.json', layers: ['business'], generated: true, required: true },
  { path: 'brain/what-matters-first.md', layers: ['business'], generated: true },   // the owner's picks, written by the compile (amendment 12, U1.2)
  { path: 'brain/**', layers: ['business'], generated: false, open: true },   // the AI changes the brain freely, a new page too (12.3 rule 4)
  { path: 'standing-work.md', layers: ['business'], generated: false, open: true },   // the AI's own note of standing work (12.3 rule 5); the compile seeds it once
  { path: 'research/**', layers: ['business'], generated: 'either', open: true },
  { path: 'tools/**', layers: LAYERS, generated: 'either', open: true },   // the business's own; a fitted tool is a way the AI has, never the only one
  { path: 'keys.json', layers: ['business'], generated: false },
  { path: 'receipts/**', layers: ['business'], generated: 'either', open: true },
  { path: '.agents/skills/**', layers: LAYERS, generated: 'either', open: true },   // the release's skills (base, trade) and any the AI makes for itself
  { path: '.claude/settings.json', layers: ['business'], generated: false, open: true },   // U1.4: the hook that holds going out, written by runtime/claude-install.mjs
  { path: '.claude/skills/*/SKILL.md', layers: ['business'], generated: false, open: true },   // the host's copy of a folder skill (claude-install.mjs)
  { path: '.umbrlla/**', layers: LAYERS, generated: false, open: true },   // U6.1: the release's programs (base, trade), and the runtime's own records (door, gate, doctor, release)
  { path: '**', layers: ['business'], generated: 'either', open: true },   // anything else in the folder is the business's own (12.3 rule 2); kept last
];
const rx = (p) => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0001').replace(/\*/g, '[^/]+').replace(/\u0001/g, '.+') + '$');
export const rowFor = (p) => LAYOUT.find((r) => rx(r.path).test(p));

// every file under dir, as sorted paths with forward slashes
export function listFiles(dir, rel = '') {
  const out = [];
  if (!fs.existsSync(path.join(dir, rel))) return out;
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).sort((a, z) => (a.name < z.name ? -1 : 1))) {
    if (e.name === '.git') continue;
    const p = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) out.push(...listFiles(dir, p)); else out.push(p);
  }
  return out;
}

// A business fact is a string the board holds in its own words. Format words (ids, kinds, labels, outcomes) are not facts.
const NOT_FACT_KEYS = new Set(['id', 'pain', 'box', 'column', 'kind', 'mark', 'who', 'on', 'by', 'format']);
const VOCAB = new Set([].concat(COLUMNS.map((c) => c.title), KINDS, MARKS, HOLDS, LABELS, OUTCOMES, RUNS, PARTS).map((x) => x.toLowerCase()));
export function boardFacts(board) {
  const out = new Set();
  const walk = (v, key) => {
    if (typeof v === 'string') { if (!NOT_FACT_KEYS.has(key) && !VOCAB.has(v.toLowerCase())) for (const x of [v, v.split(',')[0].trim()]) if (x.length >= 6) out.add(x); }   // a label like "Rosa Vidal, owner" holds the name too
    else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], k);
  };
  walk(board, '');
  return [...out];
}

// checkFolder(dir): { ok, problems: [string], files: [{ path, layer, generated }] }
export function checkFolder(dir) {
  const problems = [], files = [];
  // Only a plain file is read: a named pipe would hold doctor until it is killed (builder 2's item, fixed as the gate was).
  const plain = (p) => { try { return fs.statSync(path.join(dir, p)).isFile(); } catch { return false; } };
  const read = (p) => { if (!plain(p)) throw new Error(p + ' is not a plain file'); return fs.readFileSync(path.join(dir, p), 'utf8'); };
  let lock = null;
  try { lock = JSON.parse(read(LOCK_FILE)); } catch (e) { problems.push(LOCK_FILE + ' is missing or is not JSON'); }
  if (lock && lock.format !== LOCK_FORMAT) problems.push(LOCK_FILE + ' format is not ' + LOCK_FORMAT);
  const rows = (lock && lock.files && typeof lock.files === 'object') ? lock.files : {};
  const present = listFiles(dir).filter((p) => p !== LOCK_FILE);
  let facts = [];
  try { facts = boardFacts(JSON.parse(read('board.json'))); } catch (e) { problems.push('board.json is missing or is not JSON'); }
  for (const r of LAYOUT) if (r.required && !present.includes(r.path)) problems.push(r.path + ' is required and is missing');
  for (const p of present) {
    const spot = rowFor(p);
    const row = Object.prototype.hasOwnProperty.call(rows, p) ? rows[p] : spot && spot.open ? { layer: 'business', generated: false } : null;
    if (!row) { problems.push(p + ' has no layer row in ' + LOCK_FILE); continue; }
    if (!spot) { problems.push(p + ' is not a place in the layout'); continue; }
    const layer = row.layer;
    if (!LAYERS.includes(layer)) { problems.push(p + ' has layer ' + JSON.stringify(layer) + ', which is not base, trade or business'); continue; }
    if (!spot.layers.includes(layer)) problems.push(p + ' is marked ' + layer + ', but this place holds only ' + spot.layers.join(' or '));
    if (spot.generated !== 'either' && spot.generated !== !!row.generated) problems.push(p + ' is marked ' + (row.generated ? 'generated' : 'not generated') + ', but this place is ' + (spot.generated ? 'always' : 'never') + ' generated');
    if (!plain(p)) { problems.push(p + ' is not a plain file'); continue; }
    const text = read(p);   // below: one lower-case word ("nothing") is a common word, not a fact (U6.2's rule)
    // Amendment 12, rule 4: a business file the compile wrote is the business's, and its AI changes it freely; the change is noted, not a fault.
    const changed = (!!row.generated || layer !== 'business') && digest(text) !== row.digest;
    if (changed && layer !== 'business') problems.push(p + ' is a ' + layer + ' file and was changed by hand; it changes only by release');
    if (row.generated && !changed && p.endsWith('.md') && text.split('\n')[0] !== HEADER(layer)) problems.push(p + ' is generated Markdown without its first-line layer comment');
    const released = layer !== 'business' && row.release && lock.base && row.release === lock.base.release && digest(text) === row.digest;   // U6.1: the release's own bytes; U6.3 scans the library
    if (layer !== 'business' && !released) for (const f of facts.filter((x) => !/^[a-z]+$/.test(x))) if (text.includes(f)) { problems.push(p + ' is a ' + layer + ' file and holds a business fact: ' + JSON.stringify(f)); break; }
    files.push({ path: p, layer, generated: !!row.generated, ...(changed ? { changed } : {}) });
  }
  for (const p of Object.keys(rows)) if (!present.includes(p)) problems.push(LOCK_FILE + ' has a row for ' + p + ', which is not in the folder');
  if (present.includes('board.json') && plain('board.json') && lock && lock.board !== digest(read('board.json'))) problems.push('board.json is not the board ' + LOCK_FILE + ' was compiled from');
  if (present.includes('CLAUDE.md') && plain('CLAUDE.md') && !/AGENTS\.md/.test(read('CLAUDE.md').split('\n').slice(1).join('\n'))) problems.push('CLAUDE.md does not point to AGENTS.md');
  return { ok: problems.length === 0, problems, files };
}
