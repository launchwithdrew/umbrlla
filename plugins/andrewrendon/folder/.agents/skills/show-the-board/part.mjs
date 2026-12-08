#!/usr/bin/env node
// A person's part of the board (M4.1, station 12). A person who is not the owner is shown the part of the board they work in, never the
// whole board. This makes that part: a new board in the same format (andrewrendon.board/2), that the format's own validate takes.
// Claude runs this in the business's own account; it reads the files it is given, writes one file only when it is given the Jobs folder,
// and makes no request of any kind. Sharing the part is the workspace's own sharing of the folder it is kept in: nothing here controls access.
//
//   node part.mjs <person id> --jobs <the "<business> - Jobs" folder> [--today yyyy-mm-dd]
//       reads the newest board in <Jobs>/boards and <Jobs>/boards/parts.json (what the owner holds back, below), and saves the part as
//       <Jobs>/boards/parts/<person id>/<yyyy-mm-dd>-board.json, create-only, by the boards' own naming rule (a second on a day ends -2).
//   node part.mjs <person id> --board <a board file> [--parts <a parts.json>]
//       prints the part as JSON and writes nothing.
//   Exit 0 a part; 1 a refusal (it says why, and nothing is written); 3 not used right.
//
// What the part holds (partFor(board, personId, held)), and nothing else:
//   columns   the columns whose who names the person. The other columns stay as keys, empty.
//   in them   their steps, the people in who, the things in on (and the person's own box), less what the owner holds back.
//   pains     the pains of those columns, when the pain's box (if it names one) is kept. picks: the picks of those pains. A pick's record of
//             Build (build) is not carried: it names other people, and it is the owner's work with Andrew, not the person's part.
//   links     the links with both ends kept. claims: the claims whose key (the format's claimKeys) is a thing kept; a claim's conflicts and
//             maybe name only boxes that are kept.
//   left out  objective, tray and carry (optional in the format); next and stays are kept as the empty lists (required in the format);
//             name, what and where are kept as they are (required in the format, one line each).
// The board given is never changed. The owner (the box of kind you) is never given a part: the owner has the whole board.
//
// What the owner holds back: <Jobs>/boards/parts.json, { "<person id>": { "without": ["<id of a box, a pain or a pick>", ...] } }. Every id
// must be on the board, or this refuses and names it. An item held back is dropped with everything that hangs on it: its pains (a box's),
// their picks, its links and its claims.
//
// The guard (not only the check): once the part is made, its whole text is scanned for the label or words of every dropped item (and its
// note, its why, an arrow's label, a claim's words; the owner's objective, next, stays and tray too), case folded, as a whole phrase; and
// for every dropped id, wherever an id stands (a who or on list, an arrow's end, a pain's box, a pick's pain, a claim's key or conflicts) and,
// when the id has a digit, anywhere in the text. A phrase shorter than 4 letters, or one that is also the whole or part of a kept box's
// label, a kept pain's words or a kept pick's what, is not a leak. A hit: no part is made, and it says where.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate, claimKeys, COLUMNS, FORMAT } from '../bring-in-the-board/board-format.mjs';
import { boardFiles, newestBoardFile } from './process.mjs';
import { nextName } from '../count-the-results/count.mjs';

export const OWNER_SAYS = 'The owner has the whole board: no part is made for the owner.';
export class PartRefused extends Error { constructor(m, hits) { super(m); this.name = 'PartRefused'; this.hits = hits || []; } }
const refuse = (m, hits) => { throw new PartRefused(m, hits); };

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const list = (x) => (Array.isArray(x) ? x : []);
const colOf = (b, k) => (isObj(b.columns) && isObj(b.columns[k]) ? b.columns[k] : { steps: [], who: [], on: [] });
const ids = (b) => {   // every id on the board: boxes (anywhere), pains, picks
  const s = { box: new Set(), pain: new Set(), pick: new Set() };
  for (const c of COLUMNS) for (const n of list(colOf(b, c.key).steps)) s.box.add(n.id);
  for (const k of ['people', 'things']) for (const n of list(b[k])) s.box.add(n.id);
  for (const l of list(b.tray && b.tray.lanes)) for (const n of list(l.nodes)) s.box.add(n.id);
  for (const p of list(b.pains)) s.pain.add(p.id);
  for (const k of list(b.picks)) s.pick.add(k.id);
  return s;
};
const onBoard = (s, id) => s.box.has(id) || s.pain.has(id) || s.pick.has(id);

// What the owner holds back for one person, checked against the board: the ids, as a list. Refuses what is not on the board, by name.
function heldFor(board, personId, held) {
  if (held === undefined || held === null) return [];
  if (!isObj(held) || Object.keys(held).some((k) => k !== 'without')) refuse(`parts.json: what is held back from ${personId} holds only "without": ${Object.keys(isObj(held) ? held : {}).filter((k) => k !== 'without').join(', ') || 'it is not an object'} is not a field.`);
  if (held.without === undefined) return [];
  if (!Array.isArray(held.without) || !held.without.every((x) => typeof x === 'string')) refuse(`parts.json: "without" for ${personId} must be a list of ids.`);
  const s = ids(board);
  for (const id of held.without) {
    if (!onBoard(s, id)) refuse(`parts.json: "${id}" (held back from ${personId}) is not a box, a pain or a pick on the board.`);
    if (id === personId) refuse(`parts.json: ${personId} cannot be held back from themselves.`);
  }
  return [...new Set(held.without)];
}

// The whole of parts.json, checked once: every person in it is a person on the board (never the owner), every entry is held for them.
export function checkParts(board, parts) {
  if (!isObj(parts)) refuse('parts.json must be an object: { "<person id>": { "without": [ids] } }.');
  const people = list(board.people);
  for (const [id, held] of Object.entries(parts)) {
    const p = people.find((x) => x.id === id);
    if (!p) refuse(`parts.json: "${id}" is not a person on the board.`);
    if (p.kind === 'you') refuse(`parts.json: "${id}" is the owner. ${OWNER_SAYS}`);
    heldFor(board, id, held);
  }
}

// ---- the scan ----
const fold = (s) => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const countable = (s) => (s.match(/[a-z0-9]/gi) || []).length;
const whole = (hay, phrase) => new RegExp(`(^|[^a-z0-9])${esc(phrase)}(?=$|[^a-z0-9])`).test(hay);
const hasDigit = (s) => /\d/.test(s);
// every string of a board with the path it stands at, and whether it is a claim's key (a key holds ids)
function strings(v, at, out) {
  if (typeof v === 'string') out.push({ at, s: v, key: false });
  else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${at}[${i}]`, out));
  else if (isObj(v)) for (const k of Object.keys(v)) {
    if (at === 'claims') { out.push({ at: `claims[${JSON.stringify(k)}]`, s: k, key: true }); strings(v[k], `claims[${JSON.stringify(k)}]`, out); }
    else strings(v[k], at ? `${at}.${k}` : k, out);
  }
  return out;
}
const ID_AT = /(\.who\[\d+\]$|\.on\[\d+\]$|\.from$|\.to$|\.box$|\.pain$|conflicts\[\d+\]$|maybe\[\d+\]$|\.id$)/;
const PRIMARY = /(\.label$|^pains\[\d+\]\.words$|^picks\[\d+\]\.what$)/;
const tokens = (s) => s.split(/[^a-zA-Z0-9]+/).filter(Boolean);

function scan(part, dropped) {
  const hits = [], own = [];
  // what a kept item is called: a box's label, a pain's words, a pick's what (a phrase that is also one of these is not a leak)
  for (const c of COLUMNS) list(part.columns[c.key].steps).forEach((n) => own.push(fold(n.label)));
  for (const k of ['people', 'things']) list(part[k]).forEach((n) => own.push(fold(n.label)));
  list(part.pains).forEach((p) => own.push(fold(p.words)));
  list(part.picks).forEach((k) => own.push(fold(k.what)));
  for (const { at, s, key } of strings(part, '', [])) {
    const f = fold(s);
    if (!key) for (const d of dropped.phrases) {
      const p = fold(d.text);
      if (countable(p) < 4 || !whole(f, p)) continue;
      if (PRIMARY.test(at) ? f === p : own.some((t) => whole(t, p))) continue;   // the same name as a kept item's own
      hits.push({ at, what: d.what, text: d.text });
    }
    // an id is a leak where an id stands (a claim's key holds ids), and anywhere in the text when it has a digit
    const toks = tokens(s), where = key || ID_AT.test(at);
    for (const id of dropped.ids) if ((where || hasDigit(id)) && toks.includes(id)) hits.push({ at, what: 'id', text: id });
  }
  return hits;
}

// the dropped items' words and ids, from the board as given
function droppedOf(board, keep) {
  const phrases = [], dropIds = new Set();
  const addBox = (n) => { if (!keep.box.has(n.id)) { dropIds.add(n.id); phrases.push({ what: `the label of ${n.id}`, text: n.label }); if (n.note) phrases.push({ what: `the note of ${n.id}`, text: n.note }); } };
  for (const c of COLUMNS) list(colOf(board, c.key).steps).forEach(addBox);
  list(board.people).forEach(addBox); list(board.things).forEach(addBox);
  for (const l of list(board.tray && board.tray.lanes)) { if (l.title) phrases.push({ what: 'a tray row title', text: l.title }); for (const n of list(l.nodes)) { dropIds.add(n.id); phrases.push({ what: `the label of ${n.id}`, text: n.label }); if (n.note) phrases.push({ what: `the note of ${n.id}`, text: n.note }); } }
  for (const p of list(board.pains)) if (!keep.pain.has(p.id)) { dropIds.add(p.id); phrases.push({ what: `the words of ${p.id}`, text: p.words }); }
  for (const k of list(board.picks)) if (!keep.pick.has(k.id)) { dropIds.add(k.id); phrases.push({ what: `the words of ${k.id}`, text: k.what }); if (k.why) phrases.push({ what: `the why of ${k.id}`, text: k.why }); }
  list(board.links).forEach((l) => { if (!(keep.box.has(l.from) && keep.box.has(l.to)) && l.label) phrases.push({ what: `the label of the arrow ${l.from} to ${l.to}`, text: l.label }); });
  for (const [key, c] of Object.entries(isObj(board.claims) ? board.claims : {})) if (!keep.claims.has(key) && c && c.says) phrases.push({ what: `what is said of ${key}`, text: c.says });
  for (const k of ['objective']) if (typeof board[k] === 'string' && board[k]) phrases.push({ what: `the ${k}`, text: board[k] });
  for (const k of ['next', 'stays']) for (const x of list(board[k])) phrases.push({ what: `a line of ${k}`, text: x });
  if (isObj(board.tray)) for (const k of ['pain', 'cost']) if (board.tray[k]) phrases.push({ what: `the tray's ${k}`, text: board.tray[k] });
  return { phrases, ids: [...dropIds] };
}

// ---- the part ----
export function partFor(board, personId, held) {
  const v = validate(board);
  if (!v.ok) refuse(`The board is not a valid ${FORMAT} board: ${v.errors.slice(0, 3).join(' | ')}`);
  const person = list(board.people).find((x) => x.id === personId);
  if (!person) refuse(`"${personId}" is not a person on the board.`);
  if (person.kind === 'you') refuse(OWNER_SAYS);
  const without = new Set(heldFor(board, personId, held));
  const src = structuredClone(board);
  const mine = COLUMNS.filter((c) => list(colOf(src, c.key).who).includes(personId)).map((c) => c.key);
  // the boxes kept: in the columns the person works in, less what is held back, and the person
  const box = new Set([personId]);
  for (const k of mine) { const c = colOf(src, k); for (const n of list(c.steps)) if (!without.has(n.id)) box.add(n.id); for (const id of list(c.who).concat(list(c.on))) if (!without.has(id)) box.add(id); }
  const pains = list(src.pains).filter((p) => mine.includes(p.column) && !without.has(p.id) && (p.box === undefined || box.has(p.box)));
  const painIds = new Set(pains.map((p) => p.id));
  const picks = list(src.picks).filter((k) => painIds.has(k.pain) && !without.has(k.id)).map((k) => { const o = { ...k }; delete o.build; return o; });
  const links = list(src.links).filter((l) => box.has(l.from) && box.has(l.to));
  const columns = {};
  for (const c of COLUMNS) {
    if (!mine.includes(c.key)) { columns[c.key] = { steps: [], who: [], on: [] }; continue; }
    const o = colOf(src, c.key), k = { steps: list(o.steps).filter((n) => box.has(n.id)), who: list(o.who).filter((id) => box.has(id)), on: list(o.on).filter((id) => box.has(id)) };
    if (o.none !== undefined) k.none = o.none;
    if (o.unknown !== undefined) k.unknown = o.unknown;
    columns[c.key] = k;
  }
  const part = { format: FORMAT, name: src.name, what: src.what, where: src.where, columns, people: list(src.people).filter((n) => box.has(n.id)), things: list(src.things).filter((n) => box.has(n.id)), pains, picks, links, next: [], stays: [] };
  const keys = new Set(claimKeys(part));
  const claims = {};
  for (const [key, c] of Object.entries(isObj(src.claims) ? src.claims : {})) {
    if (!keys.has(key)) continue;
    const o = { ...c };
    for (const f of ['conflicts', 'maybe']) if (Array.isArray(o[f])) { o[f] = o[f].filter((id) => box.has(id)); if (!o[f].length) delete o[f]; }
    claims[key] = o;
  }
  if (Object.keys(claims).length) part.claims = claims;
  const check = validate(part);
  if (!check.ok) refuse(`The part would not be a valid board, so none is made: ${check.errors.slice(0, 3).join(' | ')}`);
  const keep = { box, pain: painIds, pick: new Set(picks.map((k) => k.id)), claims: new Set(Object.keys(claims)) };
  const hits = scan(part, droppedOf(board, keep));
  if (hits.length) refuse(`The part for ${personId} would still carry what is held back from them, so none is made: ${hits.slice(0, 5).map((h) => `${h.at} carries ${h.what === 'id' ? `the id ${h.text}` : `${h.what} ("${h.text}")`}`).join('; ')}${hits.length > 5 ? `; and ${hits.length - 5} more` : ''}.`, hits);
  return part;
}

// ---- the command line ----
const isDay = (d) => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;
function main(argv) {
  const person = argv[0] && !argv[0].startsWith('--') ? argv[0] : null;
  const opt = (k) => { const i = argv.indexOf(`--${k}`); return i > 0 && i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[i + 1] : null; };
  const usage = () => { console.log('use: part.mjs <person id> --jobs <the Jobs folder> [--today yyyy-mm-dd] | part.mjs <person id> --board <file> [--parts <file>] (the head of this file says how)'); process.exit(3); };
  if (!person || (!opt('jobs') && !opt('board'))) usage();
  const today = opt('today') || new Intl.DateTimeFormat('en-CA').format(new Date());
  if (!isDay(today)) usage();
  const boards = opt('jobs') ? path.join(opt('jobs'), 'boards') : null;
  const boardFile = opt('board') || newestBoardFile(boards);
  const partsFile = opt('parts') || (boards ? path.join(boards, 'parts.json') : null);
  try {
    if (!boardFile || !fs.existsSync(boardFile)) refuse('There is no board file to make a part from.');
    let board; try { board = JSON.parse(fs.readFileSync(boardFile, 'utf8')); } catch { refuse(`${path.basename(boardFile)} is not a board saved as JSON.`); }
    let parts = {};
    if (partsFile && fs.existsSync(partsFile)) { try { parts = JSON.parse(fs.readFileSync(partsFile, 'utf8')); } catch { refuse('parts.json is not saved as JSON.'); } }
    const v = validate(board);
    if (!v.ok) refuse(`The board is not a valid ${FORMAT} board: ${v.errors.slice(0, 3).join(' | ')}`);
    checkParts(board, parts);
    const part = partFor(board, person, parts[person]);
    const text = JSON.stringify(part, null, 1) + '\n';
    if (!boards) { process.stdout.write(text); return; }
    const dir = path.join(boards, 'parts', person);
    const x = nextName(dir, today);
    if (x.error) refuse(x.error);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, x.name), text, { flag: 'wx' });
    const mine = COLUMNS.filter((c) => part.columns[c.key].who.includes(person)).map((c) => c.title);
    console.log(`Wrote boards/parts/${person}/${x.name}: the part of ${(part.people.find((p) => p.id === person) || {}).label || person}, in ${mine.join(', ') || 'no column'}: ${part.columns && COLUMNS.reduce((n, c) => n + part.columns[c.key].steps.length, 0)} steps, ${part.pains.length} pains, ${part.picks.length} picks, ${part.links.length} links.`);
  } catch (e) {
    if (e instanceof PartRefused) { console.log(`Nothing is written. ${e.message}`); process.exit(1); }
    if (e && e.code === 'EEXIST') { console.log('Nothing is written: that part file already exists, and a part is never written over.'); process.exit(1); }
    throw e;
  }
}
const direct = () => { try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && direct()) { try { main(process.argv.slice(2)); } catch (e) { console.error(e.stack); process.exit(3); } }
