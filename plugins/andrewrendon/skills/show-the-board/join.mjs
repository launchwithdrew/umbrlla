#!/usr/bin/env node
// The board that joins the departments of a company (M6.1, station 12). A company with two departments keeps a board each, in each department's own
// Jobs folder. This makes the one board that holds both: a new board in the same format (andrewrendon.board/2), that the format's own validate takes.
// Claude runs this in the business's own account; it reads the files it is given, writes one file only when it is given the company's Jobs folder,
// and makes no request of any kind. A joined board is made, never edited by hand.
//
//   node join.mjs --dept <short name>=<the department's Jobs folder> --dept <short name>=<...> [--dept ...] --jobs <the company's own Jobs folder> [--today yyyy-mm-dd] [--name "<name>"]
//       reads the newest board in each <Jobs>/boards and saves the joined board as <company Jobs>/boards/joined/<yyyy-mm-dd>-board.json, create-only, by the
//       boards' own naming rule (a second on a day ends -2). Never in boards/ itself: that folder holds the counted board, which count.mjs, process.mjs,
//       trail.mjs and keeping.mjs read as the newest board, and a joined board (its ids prefixed) must never become that.
//   node join.mjs --dept <short>=<Jobs folder> --dept <short>=<Jobs folder> [--name "<name>"]
//       prints the joined board as JSON and writes nothing.
//   node join.mjs --dept <short>=<Jobs folder> --dept <short>=<Jobs folder> --for "<a person's label>" [--jobs <the company's own Jobs folder>]
//       a person's part of the company (companyPartFor): for each department that has the person (by the format's foldKey, and not as the owner) their part by
//       part.mjs, with that department's <Jobs>/boards/parts.json, and the join of those parts; saved as <company Jobs>/boards/joined/parts/<the label, in letters and
//       digits>/<yyyy-mm-dd>-board.json by the same rule, or printed. Never a part taken from the joined board: its columns hold every department's steps.
//       A person in no department, or the owner in every one, is refused.
//   Exit 0 a joined board; 1 a refusal (it says why, and nothing is written); 3 not used right. What was left out is said on stderr.
//
// What the joined board holds (joinOf([{ name, board }, ...]); name is the department's short name: lowercase letters and digits):
//   ids       every box, pain and pick id is the short name followed by the id it had, and every place an id is written is rewritten with it: a column's
//             who and on, a pain's column box, a pick's pain, a link's ends, a claim's key and what it names (conflicts, maybe), and the people and marks
//             of a pick's Build record (job.who, fit.approver, every by).
//   columns   each of the five holds the steps of every department, in the order the departments were given.
//   boxes     a person or a thing that is in two departments under the same label (the format's foldKey) is one box, with the id of the first department
//             that has it, named by every column either department named it in. A person who is the owner in one and not in the other is refused. The box keeps
//             the first department's label, note, mark and job; a note or mark the first leaves empty is taken from the next; it is unknown only while both say so.
//   claims    each claim goes with its thing. Where two departments both make a claim on a box they share, the later date is kept (the first on a tie): a
//             board holds one saying per key; two sayings about one thing are kept by keep-the-record's hold and the owner's settling, not on the board.
//   links     the same arrow (ends, label, mark) once. none and unknown on a column stay only when every department said so and the joined column is still empty.
//   left out  objective, tray and carry (optional in the format), and the claims on a department's own name, what, where and objective: they describe the
//             department's board, not the company's. name, what and where are the departments' own, joined, unless --name gives the name.
//   next, stays  every department's lines, each once.
// Over a limit of the format (LIMITS2), or an id that would be over 24 characters, or two ids that become one: refused, naming it. The boards given are never changed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate, claimKeys, foldKey, COLUMNS, FORMAT, LIMITS2 } from '../bring-in-the-board/board-format.mjs';
import { newestBoardFile } from './process.mjs';
import { partFor, checkParts, PartRefused, OWNER_SAYS } from './part.mjs';
import { nextName } from '../count-the-results/count.mjs';

export class JoinRefused extends Error { constructor(m) { super(m); this.name = 'JoinRefused'; } }
const refuse = (m) => { throw new JoinRefused(m); };
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const list = (x) => (Array.isArray(x) ? x : []);
const SHORT = /^[a-z0-9]{1,16}$/;
const TEXT = 240;
const colOf = (b, k) => (isObj(b.columns) && isObj(b.columns[k]) ? b.columns[k] : { steps: [], who: [], on: [] });
const uniq = (xs) => [...new Set(xs)];
const lineOk = (v) => typeof v === 'string' && v.length <= TEXT && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(v);

// what a department's board holds that the joined board leaves out, in words (for the command line to say)
export function leftOut(depts) {
  const out = [];
  for (const d of depts) {
    const b = d.board, bits = [];
    if (typeof b.objective === 'string' && b.objective) bits.push('its objective');
    const t = b.tray && isObj(b.tray) ? list(b.tray.lanes).reduce((n, l) => n + list(l.nodes).length, 0) : 0;
    if (t) bits.push(`its tray (${t} boxes)`);
    if (b.carry) bits.push('its carry header');
    const own = Object.keys(isObj(b.claims) ? b.claims : {}).filter((k) => ['name', 'what', 'where', 'objective'].includes(k) || k === 'pain' || k === 'cost' || /^lane:/.test(k));
    if (own.length) bits.push(`${own.length} claim${own.length === 1 ? '' : 's'} on its own ${own.join(', ')}`);
    if (bits.length) out.push(`${d.name}: ${bits.join(', ')}`);
  }
  return out;
}

export function joinOf(depts, opts = {}) {
  if (!Array.isArray(depts) || depts.length < 2) refuse('A company has two departments or more: give each one as { name, board }.');
  return joinBoards(depts, opts);
}

// A person's part of a company's board (M6.1 mend): never a part taken from the joined board (its columns hold every department's steps, so a part of it
// would show another department's work). It is the join of the person's own parts of the departments they are in: for each department that has a box with
// that label (foldKey) and where they are not the owner, M4.1's partFor with that department's parts.json; a department without the person gives nothing.
// depts: [{ name, board, parts }] (parts: that department's parts.json, or nothing). Refused with words: a person in no department, or the owner in every one.
export function companyPartFor(depts, label, opts = {}) {
  const key = foldKey(label);
  if (!Array.isArray(depts) || !key) refuse('Give the departments as { name, board, parts } and the label of one person.');
  const parts = []; let owner = 0;
  for (const d of depts) {
    const p = list(d.board && d.board.people).find((x) => foldKey(x.label) === key);
    if (!p) continue;
    if (p.kind === 'you') { owner++; continue; }
    if (d.parts !== undefined) checkParts(d.board, d.parts);
    parts.push({ name: d.name, board: partFor(d.board, p.id, isObj(d.parts) ? d.parts[p.id] : undefined) });
  }
  if (!parts.length) refuse(owner ? `"${label}" is the owner in every department they are in. ${OWNER_SAYS}` : `"${label}" is not a person in any department.`);
  return joinBoards(parts, opts);
}

function joinBoards(depts, opts) {
  if (!Array.isArray(depts) || !depts.length) refuse('Give at least one department as { name, board }.');
  const names = depts.map((d) => d && d.name);
  for (const n of names) if (typeof n !== 'string' || !SHORT.test(n)) refuse(`A department's short name is lowercase letters and digits, at most 16 (so that a prefixed id stays within the format's 24 characters): "${n}" is not.`);
  if (new Set(names).size !== names.length) refuse(`Each department has its own short name: ${names.join(', ')} are not all different.`);
  for (const d of depts) {
    const v = validate(d.board);
    if (!v.ok) refuse(`The board of ${d.name} is not a valid ${FORMAT} board: ${v.errors.slice(0, 3).join(' | ')}`);
  }
  const src = depts.map((d) => ({ name: d.name, b: structuredClone(d.board) }));
  const keys = COLUMNS.map((c) => c.key);
  const cols = Object.fromEntries(keys.map((k) => [k, { steps: [], who: [], on: [] }]));
  const people = [], things = [], pains = [], picks = [], links = [], claims = {}, next = [], stays = [];
  const seen = { people: new Map(), things: new Map() };   // foldKey of a label -> { id, dept } of the first department that has it
  const maps = [];   // per department: old box id -> joined id
  const noneOf = Object.fromEntries(keys.map((k) => [k, []])), unknownOf = Object.fromEntries(keys.map((k) => [k, []]));
  const merge = (box, n, deptName, firstDept, kind) => {
    if (box.kind !== n.kind) refuse(`"${n.label}" is ${box.kind === 'you' ? 'the owner' : 'a ' + box.kind} in ${firstDept} and ${n.kind === 'you' ? 'the owner' : 'a ' + n.kind} in ${deptName}: one box cannot be both.`);
    if (!box.note && n.note) box.note = n.note;
    if (box.mark === 'none' && n.mark !== 'none') box.mark = n.mark;
    box.unknown = box.unknown && n.unknown;
    if (box.job === undefined && n.job !== undefined) box.job = n.job;
  };
  src.forEach(({ name, b }) => {
    const m = new Map();
    for (const [f, into, memo] of [['people', people, seen.people], ['things', things, seen.things]]) {
      const added = new Map();
      for (const n of list(b[f])) {
        const k = foldKey(n.label), prior = memo.get(k);
        if (prior) { merge(into.find((x) => x.id === prior.id), n, name, prior.dept, f); m.set(n.id, prior.id); continue; }
        const box = { ...n, id: name + n.id };
        into.push(box); m.set(n.id, box.id);
        if (!added.has(k)) added.set(k, { id: box.id, dept: name });
      }
      for (const [k, v] of added) memo.set(k, v);
    }
    for (const c of keys) for (const n of list(colOf(b, c).steps)) { const id = name + n.id; cols[c].steps.push({ ...n, id }); m.set(n.id, id); }
    for (const c of keys) {
      const o = colOf(b, c);
      for (const id of list(o.who)) cols[c].who.push(m.get(id));
      for (const id of list(o.on)) cols[c].on.push(m.get(id));
      noneOf[c].push(list(o.none)); unknownOf[c].push(list(o.unknown));
    }
    maps.push(m);
  });
  for (const c of keys) { cols[c].who = uniq(cols[c].who); cols[c].on = uniq(cols[c].on); }
  src.forEach(({ name, b }, i) => {
    const m = maps[i];
    const rewrite = (r) => {   // a pick's Build record: the people it names, and every mark's by
      const o = structuredClone(r);
      if (isObj(o.job) && typeof o.job.who === 'string') o.job.who = m.get(o.job.who) ?? o.job.who;
      if (isObj(o.fit) && typeof o.fit.approver === 'string') o.fit.approver = m.get(o.fit.approver) ?? o.fit.approver;
      const walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (isObj(v)) for (const f of Object.keys(v)) { if (f === 'by' && typeof v[f] === 'string') v[f] = m.get(v[f]) ?? v[f]; else walk(v[f]); } };
      walk(o);
      return o;
    };
    for (const p of list(b.pains)) { const q = { ...structuredClone(p), id: name + p.id }; if (p.box !== undefined) q.box = m.get(p.box) ?? name + p.box; pains.push(q); }
    for (const k of list(b.picks)) { const q = { ...k, id: name + k.id, pain: name + k.pain }; if (k.build !== undefined) q.build = rewrite(k.build); picks.push(q); }
    for (const l of list(b.links)) {
      const q = { ...l, from: m.get(l.from) ?? name + l.from, to: m.get(l.to) ?? name + l.to };
      if (!links.some((x) => x.from === q.from && x.to === q.to && x.label === q.label && x.mark === q.mark)) links.push(q);
    }
    for (const f of [['next', next], ['stays', stays]]) for (const x of list(b[f[0]])) if (!f[1].includes(x)) f[1].push(x);
  });
  const board = { format: FORMAT, name: '', what: '', where: '', columns: {}, people, things, pains, picks, links, next, stays };
  board.name = opts.name !== undefined ? opts.name : uniq(src.map((d) => d.b.name)).join(' and ');
  board.what = opts.what !== undefined ? opts.what : uniq(src.map((d) => d.b.what)).join(' / ');
  board.where = opts.where !== undefined ? opts.where : uniq(src.map((d) => d.b.where)).join(' / ');
  for (const k of ['name', 'what', 'where']) if (!lineOk(board[k])) refuse(`The joined board's ${k} would be "${String(board[k]).slice(0, 40)}...": one line of at most ${TEXT} characters (the format's text limit). Give a shorter one (--name for the name).`);
  for (const c of keys) {
    const col = cols[c], o = { steps: col.steps, who: col.who, on: col.on };
    const every = (xs) => xs.length && xs.every((l) => l.length) ? xs.reduce((a, l) => a.filter((x) => l.includes(x))) : [];
    const hasPain = pains.some((p) => p.column === c);
    const none = every(noneOf[c]).filter((x) => (x === 'pains' ? !hasPain : col[x] && col[x].length === 0));
    const unknown = every(unknownOf[c]).filter((x) => x === 'pains' && !hasPain && !none.includes(x));
    if (none.length) o.none = none;
    if (unknown.length) o.unknown = unknown;
    board.columns[c] = o;
  }
  // the limits of the format, each named
  const over = [];
  const lim = (n, max, what) => { if (n > max) over.push(`${n} ${what}, over the format's limit of ${max}`); };
  for (const c of keys) { lim(cols[c].steps.length, LIMITS2.steps, `steps in ${c}`); lim(cols[c].who.length, LIMITS2.people, `people in who of ${c}`); lim(cols[c].on.length, LIMITS2.things, `things in on of ${c}`); }
  lim(people.length, LIMITS2.people, 'people'); lim(things.length, LIMITS2.things, 'things');
  lim(keys.reduce((n, c) => n + cols[c].steps.length, 0) + people.length + things.length, LIMITS2.boxes, 'boxes');
  lim(pains.length, LIMITS2.pains, 'pains'); lim(picks.length, LIMITS2.picks, 'picks'); lim(links.length, LIMITS2.links, 'links');
  lim(next.length, LIMITS2.list, 'lines in next'); lim(stays.length, LIMITS2.list, 'lines in stays');
  if (over.length) refuse(`The joined board would hold more than the format allows: ${over.join('; ')}. Nothing is joined.`);
  // ids: within 24 characters, and no two that become one
  const longId = [...keys.flatMap((c) => cols[c].steps), ...people, ...things, ...pains, ...picks].find((x) => x.id.length > 24);
  if (longId) refuse(`The id ${longId.id} would be ${longId.id.length} characters: the format's ids are at most 24 (use a shorter department name).`);
  for (const [what, ids] of [['boxes', [...keys.flatMap((c) => cols[c].steps), ...people, ...things].map((x) => x.id)], ['pains', pains.map((x) => x.id)], ['picks', picks.map((x) => x.id)]]) {
    const dup = ids.find((id, i) => ids.indexOf(id) !== i);
    if (dup) refuse(`Two ${what} would both be called ${dup} once the department names are put in front: use department names that do not start one another.`);
  }
  if (people.filter((x) => x.kind === 'you').length > 1) refuse(`The owner is two boxes (${people.filter((x) => x.kind === 'you').map((x) => `"${x.label}"`).join(' and ')}): the owner has one label in every department.`);
  // the claims go with their things
  const keyOf = (k, m, name) => {
    let r;
    if ((r = /^node:(.*)$/.exec(k))) return m.has(r[1]) ? 'node:' + m.get(r[1]) : null;
    if ((r = /^pain:(.*)$/.exec(k))) return 'pain:' + name + r[1];
    if ((r = /^pick:(.*)$/.exec(k))) return 'pick:' + name + r[1];
    if ((r = /^link:(.*)>(.*)$/.exec(k))) return m.has(r[1]) && m.has(r[2]) ? `link:${m.get(r[1])}>${m.get(r[2])}` : null;
    return /^(next|stays):/.test(k) ? k : null;
  };
  const kept = new Set(claimKeys({ ...board, claims: undefined }));
  src.forEach(({ name, b }, i) => {
    for (const [k, c] of Object.entries(isObj(b.claims) ? b.claims : {})) {
      const key = keyOf(k, maps[i], name);
      if (!key || !kept.has(key)) continue;
      const q = structuredClone(c);
      for (const f of ['conflicts', 'maybe']) if (Array.isArray(q[f])) { q[f] = uniq(q[f].map((id) => maps[i].get(id)).filter((x) => x !== undefined)); if (!q[f].length) delete q[f]; }
      if (!claims[key] || q.date > claims[key].date) claims[key] = q;
    }
  });
  if (Object.keys(claims).length) board.claims = claims;
  const v = validate(board);
  if (!v.ok) refuse(`The joined board would not be a valid ${FORMAT} board, so none is made: ${v.errors.slice(0, 3).join(' | ')}`);
  return board;
}

// ---- the command line ----
const isDay = (d) => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;
function main(argv) {
  const opt = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 && i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[i + 1] : null; };
  const usage = () => { console.log('use: join.mjs --dept <short>=<Jobs folder> --dept <short>=<Jobs folder> [--dept ...] [--jobs <the company\'s Jobs folder>] [--today yyyy-mm-dd] [--name "<name>"] [--for "<a person\'s label>"] (the head of this file says how)'); process.exit(3); };
  const given = [];
  for (let i = 0; i < argv.length; i++) if (argv[i] === '--dept') { const v = argv[i + 1] || ''; const at = v.indexOf('='); if (at < 1 || at === v.length - 1) usage(); given.push([v.slice(0, at), v.slice(at + 1)]); }
  if (given.length < (opt('for') !== null ? 1 : 2)) usage();
  const today = opt('today') || new Intl.DateTimeFormat('en-CA').format(new Date());
  if (!isDay(today)) usage();
  try {
    const forWho = opt('for');
    const depts = given.map(([name, jobs]) => {
      const f = newestBoardFile(path.join(jobs, 'boards'));
      if (!f) refuse(`${name} has no board file in ${path.join(path.basename(jobs), 'boards')}.`);
      let board; try { board = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { refuse(`${path.basename(f)} of ${name} is not a board saved as JSON.`); }
      let parts;
      const pf = path.join(jobs, 'boards', 'parts.json');
      if (forWho !== null && fs.existsSync(pf)) { try { parts = JSON.parse(fs.readFileSync(pf, 'utf8')); } catch { refuse(`parts.json of ${name} is not saved as JSON.`); } }
      return { name, board, parts };
    });
    const jobs = opt('jobs');
    if (jobs && given.some(([, j]) => path.resolve(j) === path.resolve(jobs))) refuse('The joined board is saved in the company\'s own Jobs folder, never in a department\'s.');
    const board = forWho !== null ? companyPartFor(depts, forWho, opt('name') !== null ? { name: opt('name') } : {}) : joinOf(depts, opt('name') !== null ? { name: opt('name') } : {});
    const text = JSON.stringify(board, null, 1) + '\n';
    const left = leftOut(depts);
    if (left.length) console.error(`Left out of the joined board: ${left.join('; ')}.`);
    if (!jobs) { process.stdout.write(text); return; }
    const dir = forWho !== null ? path.join(jobs, 'boards', 'joined', 'parts', foldKey(forWho).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'person') : path.join(jobs, 'boards', 'joined');
    const x = nextName(dir, today);
    if (x.error) refuse(x.error);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, x.name), text, { flag: 'wx' });
    const n = COLUMNS.reduce((s, c) => s + board.columns[c.key].steps.length, 0);
    console.log(`Wrote ${path.relative(jobs, path.join(dir, x.name))}:${forWho !== null ? ` the part of ${forWho},` : ''} ${depts.map((d) => d.name).join(' and ')} joined: ${n} steps, ${board.people.length} people, ${board.things.length} things, ${board.pains.length} pains, ${board.picks.length} picks.`);
  } catch (e) {
    if (e instanceof JoinRefused || e instanceof PartRefused) { console.log(`Nothing is written. ${e.message}`); process.exit(1); }
    if (e && e.code === 'EEXIST') { console.log('Nothing is written: that board file already exists, and a board is never written over.'); process.exit(1); }
    throw e;
  }
}
const direct = () => { try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && direct()) { try { main(process.argv.slice(2)); } catch (e) { console.error(e.stack); process.exit(3); } }
