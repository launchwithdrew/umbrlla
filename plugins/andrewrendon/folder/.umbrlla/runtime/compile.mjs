// umbrlla U1.2 (amendment 12): the compile. A board and a brain go in, the business layer of the folder comes out (spec 4.1): the
// host's own instruction files from the board, the brain copied in, and what the owner picked written into the brain as what matters
// first. It writes no job page and no key per job: the host runs the work its own way. No model, no network, no clock.
//   node runtime/compile.mjs --board <file> --brain <dir> --out <dir> [--write]
// keys.json (the owner's table of what may go out, runtime/keys.mjs) and standing-work.md (the AI's own note, runtime/doctor.mjs) are
// written only when the folder has none. After that they are not the compile's: it never changes them.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMAT, COLUMNS, validate, upgrade, boardFromText, figure } from '../server/board-format.mjs';
import { LOCK_FORMAT, LOCK_FILE, HEADER, digest, listFiles } from './layout.mjs';
import { firstKeys } from './keys.mjs';

// Every fixed word the compile writes. Nothing else in the output is anything but the board's own words.
export const T = {
  title: '# {v}', what: 'What: {v}', where: 'Where: {v}', objective: 'Objective: {v}',
  cols: '## The five columns', col: '### {v}', steps: 'Steps:', item: '- {v}', doneBy: 'Done by: {v}', runsOn: 'Runs on: {v}',
  none: 'Said to have none: {v}', unknown: 'Not known: {v}',
  noneOf: { steps: 'steps', who: 'people who do it', on: 'things it runs on', pains: 'things that hurt' },
  notKnown: { steps: 'the steps', who: 'who does it', on: 'what it runs on', pains: 'what hurts' }, hurts: 'What hurts:', outcome: 'Outcome: {v}',
  fig: 'Figure: {n} {u} ({l})', figOpen: 'Figure: open ({u})', fig0: 'Figure: {n} ({l})', work: 'Worked out from: {v}', times: ' x ',
  // Every figure on the board is the owner's own: said, or worked out from what they said. It is never a measured fact (Fable's read 2026-12-07, S2).
  figLabel: { said: 'said by the owner, not measured', estimate: "the owner's own estimate, worked out from what they said, not measured" },
  pick: 'Pick: {v}', why: 'Why: {v}', state: 'State: {v}', passes: '## How work passes between steps', link: '- {a} to {b}: {l}', link0: '- {a} to {b}',
  also: '## Also on the board', next: '## Next', stays: '## Left alone', where2: '## Where things are',
  w0: 'The business\'s own documents are in brain/. What matters first, as the owner picked it, is in brain/what-matters-first.md.',
  w1: 'Findings are in research/, and the business\'s own tools and scripts are in tools/.',
  w2: 'standing-work.md is the AI\'s own note of the work it has taken on that repeats: a line each, added or struck by the AI as the work changes.',
  w3: 'keys.json is the owner\'s record of what may go out, and receipts/ holds one receipt for each thing that went out. The AI never edits either.',
  w4: 'board.json is the board this page was compiled from.',
  how: '## How this folder works', h1: 'The AI runs the work its own way: it reads, notices, researches, schedules, drafts and changes the files in this folder as the work calls for.',
  h2: 'Anything that goes out (a message to a customer or to anyone outside the business, money moved, a change to a record in an outside system such as a CRM, a calendar, the books or a page) stays a draft until the owner has said yes to that kind once. Ask them in plain words: what goes out, to whom, from now on; never by the kind\'s name, and never ask their name. When they say yes, run node .umbrlla/door.mjs yes <kind> --on <date>, alone, where <kind> is the tool and operation as the gate names it when it holds the call (for example outbox.send_message): the host puts it to them to approve, and it records their yes under their name. node .umbrlla/door.mjs see shows what has a yes; look there before saying what has one.',
  h3: 'If something is off (a result wrong, late or missing), run the doctor skill first: it reads this installation and says what is wrong before the result itself is touched.',
  h4: 'When the owner corrects how something is done, or says something about the business has changed, change the brain page it belongs on, in their words, that turn: the brain is what every AI of this business reads, and a host\'s own memory is not. A rule is not standing work.',
  first: '# What matters first', firstAbout: 'What the owner picked, in their own words. Start here when choosing what to work on.', firstPain: 'Because: {v}',
  // A board from the site carries a proposed fix and no approved pick: the normal case. It compiles; this page says nothing is picked yet.
  firstNone: 'Nothing is picked yet. The owner picks in their first conversation, in the board\'s own moves (Map, Price, Pick). When they pick, write it here in their words, with the pain it answers.',
  firstProposed: 'Proposed on the board, not picked:', firstProp: '- {v} (proposed)',
  claude: '@AGENTS.md',
  standing: '# Standing work', standingAbout: 'The AI keeps this note itself. One line for each thing it has taken on that repeats. Strike a line through when the work stops.',
  standingHead: '| What | When | Reads | Lands in | Since |', standingRule: '|---|---|---|---|---|',
  openWord: 'open ', joiner: ', ',
  kept: 'This folder is kept so it exists in git.',
  keptWords: { research: 'Findings go here.', tools: 'The business\'s own tools and scripts go here.', receipts: 'Receipts go here.', skills: 'Skills go here.' },
};
const WORDS = (s) => s.toLowerCase().match(/[\p{L}\p{N}$€£]+/gu) || [];
export const SCAFFOLD = WORDS([JSON.stringify(T).replace(/\{\w+\}/g, ' '), HEADER('business'), COLUMNS.map((c) => c.title).join(' ')].join(' '));

const fill = (k, v) => { const t = T[k]; let miss = false; const s = t.replace(/\{(\w+)\}/g, (m, n) => { const x = v[n] !== undefined ? v[n] : v.v; if (x === undefined || x === '' || x === null) miss = true; return x; }); return miss ? null : s; };
const L = (k, v) => fill(k, typeof v === 'object' && v !== null ? v : { v });
const num = (x) => (typeof x === 'number' ? x.toLocaleString('en-US') : undefined);
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const list = (k, items) => (Array.isArray(items) ? items.map((x) => L(k, x)) : []);
const doc = (layer, lines) => HEADER(layer) + '\n' + lines.filter((x) => x !== null && x !== undefined).join('\n') + '\n';

function agentsDoc(b, label, used) {
  const lines = [L('title', b.name), L('what', b.what), L('where', b.where), L('objective', b.objective), T.cols];
  const step = {}; const picks = Array.isArray(b.picks) ? b.picks : [];
  for (const c of COLUMNS) {
    const col = b.columns[c.key], pains = (b.pains || []).filter((p) => p.column === c.key);
    lines.push(L('col', c.title));
    if (col.steps.length) { lines.push(T.steps); for (const s of col.steps) { step[s.id] = s.label; lines.push(L('item', s.label), s.note ? L('item', s.note) : null); } }
    for (const id of col.who) lines.push(L('doneBy', label(id)));
    for (const id of col.on) lines.push(L('runsOn', label(id)));
    if (col.none && col.none.length) lines.push(L('none', col.none.map((x) => T.noneOf[x]).join(T.joiner)));
    if (col.unknown && col.unknown.length) lines.push(L('unknown', col.unknown.map((x) => T.notKnown[x]).join(T.joiner)));
    if (pains.length) lines.push(T.hurts);
    for (const p of pains) {
      const f = figure(p), g = p.figure || {};
      lines.push(L('item', p.words), '  ' + L('outcome', p.outcome));
      lines.push('  ' + (f.label === 'open' ? L('figOpen', { u: f.unit }) : f.unit ? L('fig', { n: num(f.n), u: f.unit, l: T.figLabel[f.label] ?? f.label }) : L('fig0', { n: num(f.n), l: T.figLabel[f.label] ?? f.label })));
      if (Array.isArray(g.working)) lines.push('  ' + L('work', g.working.map((x) => (num(x.n) !== undefined ? num(x.n) + ' ' : T.openWord) + x.unit).join(T.times)));
      for (const k of picks.filter((k) => k.pain === p.id)) {
        lines.push('  ' + L('pick', k.what), '  ' + L('why', k.why), '  ' + L('state', k.label));
      }
    }
  }
  const links = (b.links || []).filter((k) => step[k.from] !== undefined && step[k.to] !== undefined);
  if (links.length) lines.push(T.passes, ...links.map((k) => L(k.label ? 'link' : 'link0', { a: step[k.from], b: step[k.to], l: k.label })));
  const rest = [...(b.people || []), ...(b.things || [])].filter((x) => !used.has(x.id));
  if (rest.length) lines.push(T.also, ...rest.map((x) => L('item', x.label)));
  if ((b.next || []).length) lines.push(T.next, ...list('item', b.next));
  if ((b.stays || []).length) lines.push(T.stays, ...list('item', b.stays));
  lines.push(T.how, T.h1, T.h2, T.h3, T.h4, T.where2, T.w0, T.w1, T.w2, T.w3, T.w4);
  return doc('business', lines);
}
// The owner's picks, approved, as the brain's first page: what, why, and the pain it answers, all in the owner's words.
function firstDoc(b) {
  const approved = b.picks.filter((k) => k.label === 'approved'), proposed = b.picks.filter((k) => k.label !== 'approved');
  const lines = [T.first, approved.length ? T.firstAbout : null];
  for (const k of approved) {
    const p = (b.pains || []).find((x) => x.id === k.pain);
    lines.push(L('item', k.what), k.why ? '  ' + L('why', k.why) : null, p ? '  ' + L('firstPain', p.words) : null);
  }
  if (!approved.length) { lines.push(T.firstNone); if (proposed.length) lines.push(T.firstProposed, ...proposed.map((k) => L('firstProp', k.what))); }
  return doc('business', lines);
}

const readIf = (p) => (fs.existsSync(p) ? fs.readFileSync(p) : null);
const bytes = (x) => (Buffer.isBuffer(x) ? x : Buffer.from(x, 'utf8'));
function lineDiff(a, z) {
  const A = a.toString('utf8').split('\n'), Z = z.toString('utf8').split('\n'), sa = new Set(A), sz = new Set(Z);
  return { removed: A.filter((x) => !sz.has(x)), added: Z.filter((x) => !sa.has(x)) };
}

export function compile({ board, brainDir, outDir, write = false } = {}) {
  let b = typeof board === 'string' ? (boardFromText(board).board) : board;
  if (!b) throw new Error('No board was given.');
  if (b.format !== FORMAT) b = upgrade(b);
  const ok = validate(b);
  if (!ok.ok) throw new Error('The board is not a valid board: ' + ok.errors.join('; '));
  const people = {}; for (const x of [...b.people, ...b.things]) people[x.id] = x.label;
  const label = (id) => people[id];
  const notes = [];
  const used = new Set(COLUMNS.flatMap((c) => b.columns[c.key].who.concat(b.columns[c.key].on)));

  // what the compile wants in the folder: path -> { data, generated }
  const want = new Map(), put = (p, data, generated) => want.set(p, { data: bytes(data), generated });
  const boardText = JSON.stringify(b, null, 2) + '\n';
  put('AGENTS.md', agentsDoc(b, label, used), true);
  put('CLAUDE.md', doc('business', [T.claude]), true);
  put('board.json', boardText, true);
  for (const [d, k] of [['research', 'research'], ['tools', 'tools'], ['receipts', 'receipts'], ['.agents/skills', 'skills']]) put(d + '/README.md', doc('business', [T.kept + ' ' + T.keptWords[k]]), true);
  put('brain/what-matters-first.md', firstDoc(b), true);   // always: with no pick approved it says so, and AGENTS.md points here either way
  if (brainDir) for (const p of listFiles(brainDir)) if (p !== 'what-matters-first.md') put('brain/' + p, fs.readFileSync(path.join(brainDir, p)), false);   // that page is the compile's own, from the board

  // what is already there
  let prev = null; try { prev = JSON.parse(fs.readFileSync(path.join(outDir, LOCK_FILE), 'utf8')); } catch (e) { /* none yet */ }
  const rows = prev && isObj(prev.files) ? prev.files : {}, plan = [], refused = [], newRows = {};
  const mine = (p) => rows[p] && rows[p].generated === true && rows[p].layer === 'business';
  const settle = (p) => {
    const w = want.get(p), cur = readIf(path.join(outDir, p)), d = digest(w.data), row = rows[p];
    const entry = { path: p, layer: 'business' }; let keep = { layer: 'business', generated: w.generated, digest: d };
    if (cur === null) plan.push({ ...entry, action: 'create' });
    else if (digest(cur) === d) plan.push({ ...entry, action: 'same' });
    else if (w.generated) {
      if (mine(p) && digest(cur) === row.digest) plan.push({ ...entry, action: 'change', diff: lineDiff(cur, w.data) });
      else { refused.push({ path: p, why: row ? 'it was changed by hand since it was compiled' : 'it is not recorded as one this compile wrote' }); keep = row; }
    } else if (p === 'keys.json') { refused.push({ path: p, why: 'keys.json is the owner\'s; a compile never changes it' }); keep = row; }
    else if (row && row.digest === digest(cur)) plan.push({ ...entry, action: 'change', diff: lineDiff(cur, w.data) });   // brain: its source changed
    else if (row && row.digest === d) { plan.push({ ...entry, action: 'same' }); keep = row; }                              // brain: the owner changed the copy, the source did not
    else { refused.push({ path: p, why: 'both the source and the copy in this folder changed' }); keep = row; }
    if (keep) newRows[p] = keep;
  };
  [...want.keys()].sort().forEach(settle);

  // The two seeds: written only when the folder has none, and never changed by a compile after that.
  for (const [p, data] of [['keys.json', JSON.stringify(firstKeys(b), null, 2) + '\n'], ['standing-work.md', [T.standing, '', T.standingAbout, '', T.standingHead, T.standingRule, ''].join('\n')]]) {
    const cur = readIf(path.join(outDir, p));
    if (cur === null) { put(p, data, false); settle(p); }
    else if (rows[p]) newRows[p] = rows[p];
  }
  for (const p of Object.keys(rows).sort()) {
    if (want.has(p)) continue;
    const cur = readIf(path.join(outDir, p));
    if (cur === null) continue;
    if (!mine(p)) { newRows[p] = rows[p]; continue; }
    if (digest(cur) === rows[p].digest) plan.push({ path: p, layer: 'business', action: 'remove' });
    else { refused.push({ path: p, why: 'it is no longer compiled, but it was changed by hand' }); newRows[p] = rows[p]; }
  }
  const lock = { format: LOCK_FORMAT, base: prev ? prev.base : null, trade: prev ? prev.trade : null, board: digest(boardText), files: Object.fromEntries(Object.keys(newRows).sort().map((p) => [p, newRows[p]])) };
  const lockText = JSON.stringify(lock, null, 2) + '\n', curLock = readIf(path.join(outDir, LOCK_FILE));
  plan.push({ path: LOCK_FILE, layer: 'business', action: curLock === null ? 'create' : curLock.toString() === lockText ? 'same' : 'change' });
  plan.sort((a, z) => (a.path < z.path ? -1 : 1));

  if (write) {
    for (const e of plan) {
      const f = path.join(outDir, e.path);
      if (e.action === 'remove') fs.unlinkSync(f);
      else if (e.action !== 'same') { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, e.path === LOCK_FILE ? lockText : want.get(e.path).data); }
    }
  }
  return { plan, refused, notes, lock, files: Object.fromEntries([...want].map(([p, w]) => [p, w.data])) };
}

// ---- the command line ----
if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {   // the real path: run through a link, a plain compare does nothing
  const a = process.argv.slice(2), get = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined);
  if (!get('--board') || !get('--out')) { console.error('Use: node runtime/compile.mjs --board <file> --brain <dir> --out <dir> [--write]'); process.exit(2); }
  try {
    const r = compile({ board: fs.readFileSync(get('--board'), 'utf8'), brainDir: get('--brain'), outDir: get('--out'), write: a.includes('--write') });
    for (const e of r.plan) { console.log(e.action.padEnd(7) + e.path + '  [' + e.layer + ']'); if (e.diff) { for (const x of e.diff.removed) console.log('        - ' + x); for (const x of e.diff.added) console.log('        + ' + x); } }
    for (const x of r.refused) console.log('refused ' + x.path + ': ' + x.why);
    for (const n of r.notes) console.log('note   ' + n);
    console.log(a.includes('--write') ? 'written.' : 'nothing written (add --write to apply).');
    process.exit(r.refused.length ? 1 : 0);
  } catch (e) { console.error(e.message); process.exit(2); }
}
