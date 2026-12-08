// andrewrendon.board/2: the one format of a board (W2). The five columns of every business, the same for each: Attract, Sell,
// Deliver, Get paid, Keep. Under each: its work (step boxes), who does it, what it runs on, what hurts (the board's pains in
// that column) and what it costs. What a column costs is never stored: it is what that column's pains' figures say, and the
// sums are the server's (W3), never a number written into a board.
//
// This file is the one home of the format: board/ in the kit. Every other copy (the kit's server, the plugin, the site) is
// made by dev/sync-board.mjs and checked by its --check. No dependencies, no Worker APIs, nothing that touches a network; it
// can be written as a classic script (only `export const` and `export function`), so the board's pages carry it too.
//
//   validate(b)        { ok, errors } for a /2 board. It never changes the board.
//   validateV1(b)      the same for andrewrendon.board/1, unchanged in what it accepts. The front room, the whiteboard document
//                      and the kit's own map still write /1.
//   upgrade(b)         the one road from /1 to /2: a new board, nothing lost, nothing guessed (its rules are below).
//   place(b, id, col)  a box moved from the tray into a column, unchanged: a step into the column's work, a person into
//                      people, a thing into things, with the column naming them. A person or thing already on the board is
//                      named by one more column. A new board; the one given is not changed.
//   claimKeys(b)       the key of the claim about each thing on a board, /1 or /2.
//   (W3) figure(p), price(b), rank(b), lacks(b), handoffs(b), ask(b, move), stageOf(b), clean(b): the arithmetic, the order and the moves'
//   reading of a /2 board, kept here once. The server calls them; the drawing draws what it is handed and computes nothing.
//
// A /2 board: format, name, what, where, objective (optional), columns, people, things, pains, picks, links, next, stays,
// and optionally tray, claims, carry.
//   columns  exactly the five keys. Each: steps (boxes of kind step), who (ids in people), on (ids in things), and optionally
//            none (W3: the parts the owner said the column has none of, each empty) and unknown (W7 fix pass 5: pains, when the
//            owner does not know whether anything hurts there; no pain in the column, and not beside none). Nothing else.
//   people   boxes of kind you or person. things: boxes of kind thing. One box, named by as many columns as it works in.
//   pains    { id, column, words (the owner's), outcome (one of OUTCOMES), figure, box (optional: the box it sits on) }. A
//            figure is { label: said|estimate|open, n (a number; none when open), unit }, or (W3) its working: { unit, working:
//            [2 to 4 factors, each { n, unit, label: said|open }] }, which holds no number and no label of its own: both are
//            computed (figure()), never stored.
//   picks    { id, pain (the id of the pain it lifts), what (what would be built), why, label: proposed|approved, and (C2) build:
//            Build's record for the pick, below }
//   build    (C2, amendment 9) the record under one pick: job { starts, takes, who (an id in people), rules [], exceptions [], good,
//            confirmed (a mark) }, change, proof { measure { counts, record, from, to, n, of, unit }, better, quality }, fit { runs (one
//            of RUNS), where, review, alone ('nothing', or { words, yes: a mark }), exception, pause, approver (an id in people) },
//            rehearsal { copy, normal, exception, shown { normal, exception } (what the work made for each case, as it was shown to
//            the owner: the only words in the record that are the AI's, each one line of at most 600 characters; C2 fix pass 1),
//            accepted (a mark) }, live (a mark), open (the parts the owner does not know yet, or
//            asked to leave open, and job.confirmed while the person who does the work has not confirmed), none (job.rules or
//            job.exceptions, when the owner said there are none). Every part is optional: a record is written one answer at a time.
//            A mark is { by (an id in people), on (YYYY-MM-DD) }: the doer confirms the job, the owner (kind you) accepts the
//            rehearsal, the approver gives the first live run. A rehearsal is accepted only with a counted starting measure, both
//            cases and what was shown for each, the copy and the change (C2 fix pass 2); the first live run only after the job is confirmed and the rehearsal accepted. The starting measure is the
//            owner's own count; it has no label and no working, and nothing that sums or ranks reads it.
//   tray     what came from a /1 board and is not placed yet: lanes (its rows, each 0 to 24 boxes), pain and cost (its words,
//            '' when it had none).
//   A box is the /1 box: id, label, kind, note, mark, unknown, and optionally job (the kit's short name of a job).

export const FORMAT = 'andrewrendon.board/2';
export const FORMAT_V1 = 'andrewrendon.board/1';
export const COLUMNS = [{ key: 'attract', title: 'Attract' }, { key: 'sell', title: 'Sell' }, { key: 'deliver', title: 'Deliver' }, { key: 'paid', title: 'Get paid' }, { key: 'keep', title: 'Keep' }];
export const OUTCOMES = ['more customers', 'more revenue', 'lower costs', 'more time'];
export const FIGURES = ['said', 'estimate', 'open'];
export const PICKS = ['proposed', 'approved'];
export const LABELS = ['said', 'estimate', 'shown', 'inferred', 'open', 'proposed', 'approved'];
export const HOLDS = ['ways in', 'people', 'work', 'places', 'steps'];
export const KINDS = ['you', 'person', 'step', 'thing'];
export const MARKS = ['none', 'hurts', 'lifted'];
export const LIMITS = { lanes: 12, nodes: 24, links: 96, list: 12, text: 240 };
export const LIMITS2 = { steps: 96, people: 96, things: 96, boxes: 288, pains: 24, picks: 24, links: 96, list: 12, text: 240, lanes: 12, nodes: 24 };
// What a board carried out of the front room may say a thing is: what the visitor said, the front room's estimate from
// their figures, a question still open, or a proposal. Nothing carried is shown by a record, inferred or approved.
export const CARRIED = ['said', 'estimate', 'open', 'proposed'];
const TOP = ['format', 'name', 'what', 'where', 'objective', 'lanes', 'links', 'pain', 'cost', 'next', 'stays', 'claims', 'carry'];
const TOP2 = ['format', 'name', 'what', 'where', 'objective', 'columns', 'people', 'things', 'pains', 'picks', 'links', 'next', 'stays', 'tray', 'claims', 'carry'];
const LANE = ['title', 'holds', 'flow', 'nodes'];
const NODE = ['id', 'label', 'kind', 'note', 'mark', 'unknown', 'job'];
const LINK = ['from', 'to', 'label', 'mark'];
const CLAIM = ['is', 'source', 'date', 'by', 'says', 'conflicts', 'maybe', 'unreconciled', 'odd'];
const COLUMN = ['steps', 'who', 'on', 'none', 'unknown'];
// W7 fix pass 5: the parts a column may mark unknown. The work, who does it and what it runs on have a box marked unknown.
export const UNKNOWN_PARTS = ['pains'];
export const PARTS = ['steps', 'who', 'on', 'pains'];
const FACTOR = ['n', 'unit', 'label'];
const PAIN = ['id', 'column', 'words', 'outcome', 'figure', 'box'];
const FIGURE = ['label', 'n', 'unit'];
const PICK = ['id', 'pain', 'what', 'why', 'label', 'build'];
// C2: Build's record. The parts in the spec's order (each the field it is written in), the seven places the work can run, and the
// fields of each part of the record.
export const BUILD_PARTS = ['job.starts', 'job.takes', 'job.who', 'job.rules', 'job.exceptions', 'job.good', 'change', 'proof.measure', 'proof.better', 'proof.quality', 'fit.runs', 'fit.review', 'fit.alone', 'fit.exception', 'fit.pause', 'fit.approver', 'rehearsal.copy', 'rehearsal.normal', 'rehearsal.exception'];
export const RUNS = ['chatgpt workspace', 'chatgpt project', 'custom gpt', 'claude artifact', 'claude app', 'scheduled job', 'owner handoff'];
// what may be listed open: every part, and job.confirmed (asked, not confirmed yet). rehearsal.accepted and live are where the
// conversation stops, and are never open.
export const BUILD_OPEN = BUILD_PARTS.concat(['job.confirmed', 'proof.wants', 'keep.where']);
export const BUILD_NONE = ['job.rules', 'job.exceptions'];
const BUILD = ['job', 'change', 'proof', 'fit', 'rehearsal', 'live', 'open', 'none', 'counts', 'repairs', 'proofs', 'keep'];
const BUILD_FIELDS = { job: ['starts', 'takes', 'who', 'rules', 'exceptions', 'good', 'confirmed'], proof: ['measure', 'better', 'quality', 'wants'], keep: ['where'], fit: ['runs', 'where', 'review', 'alone', 'exception', 'pause', 'approver'], rehearsal: ['copy', 'normal', 'exception', 'shown', 'accepted'] };
// C2 fix pass 1 (ruling 4): what the rehearsal showed, per case: the AI's words, never the owner's, and never open (it is the AI's to do)
export const SHOWN_CASES = ['normal', 'exception'];
export const SHOWN_MAX = 600;
const MEASURE = ['counts', 'record', 'from', 'to', 'n', 'of', 'unit'];
// C3: Count and Keep. Counts, repairs and proofs are lists on a pick's record (limits below); a count carries what was counted and never a
// difference, percent or verdict (the server works those out: compare); a repair or proof-again carries the owner's check only with the
// showing of its known example.
export const COUNT_ASKED = ['dates', 'n', 'record', 'volume', 'changed', 'adoption', 'exceptions', 'quality'];
export const COUNT_OPEN = ['dates', 'n', 'of', 'record', 'volume', 'changed', 'adoption', 'exceptions', 'quality'];
export const REPAIR_PARTS = ['failed', 'found', 'paused', 'fix', 'example'];
export const PROOF_PARTS = ['after', 'what', 'example'];
// a rerun that cannot be made now is listed open as example.shown (the known example said, its showing not): fixed and not yet proven
export const RERUN_OPEN = 'example.shown';
export const AFTERS = ['policy', 'tool', 'model'];
export const SIDES = ['adoption', 'exceptions', 'quality'];
export const CK_LIMITS = { counts: 24, repairs: 12, proofs: 12 };
const COUNT_FIELDS = ['id', 'from', 'to', 'n', 'of', 'unit', 'counts', 'record', 'volume', 'changed', 'adoption', 'exceptions', 'quality', 'open', 'none'];
const MARK = ['by', 'on'];
const TRAY = ['lanes', 'pain', 'cost'];
const CARRY = ['id', 'made', 'from'];
const DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/;
const ID = /^[a-z0-9]{1,24}$/;

// One line of plain text: no line break, tab or other control character anywhere (M1.1 review: a label that holds a line
// break can forge the whiteboard document's own lines).
function isText(v) { return typeof v === 'string' && v.length <= LIMITS.text && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(v); }
function own(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); }

// ---------------------------------------------------------------------------------------------------------------
// the keys of claims
// ---------------------------------------------------------------------------------------------------------------
// The key of the claim about each thing on a board: by what the thing is, never by its place in a list.
export function claimKeys(b) {
  return b && b.format === FORMAT ? claimKeys2(b) : claimKeysV1(b);
}
function claimKeysV1(b) {
  const keys = [];
  for (const k of ['name', 'what', 'where', 'objective', 'pain', 'cost']) if (typeof b[k] === 'string' && (b[k] || k === 'objective')) keys.push(k);
  for (const l of Array.isArray(b.lanes) ? b.lanes : []) {
    if (l && l.title) keys.push('lane:' + l.title);
    for (const n of (l && Array.isArray(l.nodes) ? l.nodes : [])) if (n) keys.push('node:' + n.id);
  }
  for (const k of Array.isArray(b.links) ? b.links : []) if (k) keys.push('link:' + k.from + '>' + k.to);
  for (const x of Array.isArray(b.next) ? b.next : []) keys.push('next:' + x);
  for (const x of Array.isArray(b.stays) ? b.stays : []) keys.push('stays:' + x);
  return keys;
}
// every box on a /2 board, wherever it sits
function boxes2(b) {
  const out = [];
  const cols = b && b.columns && typeof b.columns === 'object' && !Array.isArray(b.columns) ? b.columns : {};
  for (const c of COLUMNS) { const col = own(cols, c.key) ? cols[c.key] : null; for (const n of (col && Array.isArray(col.steps) ? col.steps : [])) out.push(n); }
  for (const k of ['people', 'things']) for (const n of (Array.isArray(b[k]) ? b[k] : [])) out.push(n);
  const t = b && b.tray;
  for (const l of (t && Array.isArray(t.lanes) ? t.lanes : [])) for (const n of (l && Array.isArray(l.nodes) ? l.nodes : [])) out.push(n);
  return out;
}
function claimKeys2(b) {
  const keys = [];
  for (const k of ['name', 'what', 'where', 'objective']) if (typeof b[k] === 'string' && (b[k] || k === 'objective')) keys.push(k);
  const t = b.tray && typeof b.tray === 'object' ? b.tray : {};
  for (const k of ['pain', 'cost']) if (typeof t[k] === 'string' && t[k]) keys.push(k);
  for (const l of Array.isArray(t.lanes) ? t.lanes : []) if (l && l.title) keys.push('lane:' + l.title);
  for (const n of boxes2(b)) if (n) keys.push('node:' + n.id);
  for (const k of Array.isArray(b.links) ? b.links : []) if (k) keys.push('link:' + k.from + '>' + k.to);
  for (const x of Array.isArray(b.next) ? b.next : []) keys.push('next:' + x);
  for (const x of Array.isArray(b.stays) ? b.stays : []) keys.push('stays:' + x);
  for (const p of Array.isArray(b.pains) ? b.pains : []) if (p) keys.push('pain:' + p.id);
  for (const p of Array.isArray(b.picks) ? b.picks : []) if (p) keys.push('pick:' + p.id);
  return keys;
}

// ---------------------------------------------------------------------------------------------------------------
// the parts both versions check the same way
// ---------------------------------------------------------------------------------------------------------------
function checkBox(n, nt, ids, err) {
  if (!n || typeof n !== 'object') { err(nt + ' is not a box'); return; }
  for (const k of Object.keys(n)) if (!NODE.includes(k)) err(nt + ': unknown field ' + k);
  if (typeof n.id !== 'string' || !ID.test(n.id)) err(nt + ': id');
  else if (ids.has(n.id)) err(nt + ': id ' + n.id + ' twice'); else ids.add(n.id);
  if (!isText(n.label) || !n.label) err(nt + ': label');
  if (!KINDS.includes(n.kind)) err(nt + ': kind ' + n.kind);
  if (!isText(n.note)) err(nt + ': note');
  if (!MARKS.includes(n.mark)) err(nt + ': mark ' + n.mark);
  if (typeof n.unknown !== 'boolean') err(nt + ': unknown must be true or false');
  if (n.job !== undefined && !(typeof n.job === 'string' && /^[a-z0-9-]{1,48}$/.test(n.job))) err(nt + ': job');
}
function checkLinks(b, ids, err) {
  if (!Array.isArray(b.links) || b.links.length > LIMITS.links) err('links must be a list of at most ' + LIMITS.links);
  else b.links.forEach((k, i) => {
    if (!k || typeof k !== 'object') return err('link ' + i + ' is not a link');
    for (const f of Object.keys(k)) if (!LINK.includes(f)) err('link ' + i + ': unknown field ' + f);
    if (!ids.has(k.from) || !ids.has(k.to) || k.from === k.to) err('link ' + i + ' must join two boxes on the board');
    if (!isText(k.label)) err('link ' + i + ': label');
    if (!MARKS.includes(k.mark)) err('link ' + i + ': mark');
  });
}
function checkClaims(b, keyList, ids, err) {
  if (b.claims === undefined) return;
  if (!b.claims || typeof b.claims !== 'object' || Array.isArray(b.claims)) { err('claims must be a set'); return; }
  const keys = new Set(keyList);
  for (const [key, c] of Object.entries(b.claims)) {
    if (!keys.has(key)) { err('claim ' + key + ': nothing on the board by that key'); continue; }
    if (!c || typeof c !== 'object') { err('claim ' + key + ' is not a claim'); continue; }
    for (const f of Object.keys(c)) if (!CLAIM.includes(f)) err('claim ' + key + ': unknown field ' + f);
    if (!LABELS.includes(c.is)) err('claim ' + key + ': label ' + c.is);
    if (!isText(c.source) || !c.source) err('claim ' + key + ': source');
    if (typeof c.date !== 'string' || !DATE.test(c.date)) err('claim ' + key + ': date');
    if (!isText(c.by)) err('claim ' + key + ': by');
    if (c.says !== undefined && !isText(c.says)) err('claim ' + key + ': says');
    for (const f of ['conflicts', 'maybe']) if (c[f] !== undefined && !(Array.isArray(c[f]) && c[f].every((x) => typeof x === 'string' && ids.has(x)))) err('claim ' + key + ': ' + f + ' must name boxes on the board');
    if (c.unreconciled !== undefined && c.unreconciled !== true) err('claim ' + key + ': unreconciled');
    if (c.odd !== undefined && typeof c.odd !== 'boolean') err('claim ' + key + ': odd');
  }
}
function checkCarry(b, err) {
  if (b.carry === undefined) return;
  const c = b.carry;
  if (!c || typeof c !== 'object') { err('carry is not a header'); return; }
  for (const f of Object.keys(c)) if (!CARRY.includes(f)) err('carry: unknown field ' + f);
  if (typeof c.id !== 'string' || !/^[0-9a-f]{64}$/.test(c.id)) err('carry: id');
  if (typeof c.made !== 'string' || !DATE.test(c.made)) err('carry: made');
  if (!isText(c.from) || !c.from) err('carry: from');
}

// ---------------------------------------------------------------------------------------------------------------
// /1
// ---------------------------------------------------------------------------------------------------------------
// { ok, errors }: whether a board is in andrewrendon.board/1. It never changes the board.
export function validateV1(b) {
  const errors = [];
  const err = (m) => { if (errors.length < 40) errors.push(m); };
  const only = (o, allowed, where) => { for (const k of Object.keys(o)) if (!allowed.includes(k)) err(where + ': unknown field ' + k); };
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { ok: false, errors: ['not a board'] };
  only(b, TOP, 'board');
  if (b.format !== undefined && b.format !== FORMAT_V1) err('format is not ' + FORMAT_V1);
  for (const k of ['name', 'what', 'where', 'pain', 'cost']) if (!isText(b[k])) err(k + ' must be text');
  if (b.objective !== undefined && !isText(b.objective)) err('objective must be text');
  for (const k of ['next', 'stays']) if (!Array.isArray(b[k]) || b[k].length > LIMITS.list || !b[k].every(isText)) err(k + ' must be a short list of text');
  const ids = new Set();
  let you = 0;
  if (!Array.isArray(b.lanes) || b.lanes.length > LIMITS.lanes) err('lanes must be a list of at most ' + LIMITS.lanes);
  else b.lanes.forEach((l, i) => {
    const at = 'lane ' + i;
    if (!l || typeof l !== 'object') return err(at + ' is not a row');
    only(l, LANE, at);
    if (!isText(l.title)) err(at + ': title must be text');
    if (l.holds !== undefined && !HOLDS.includes(l.holds)) err(at + ': holds ' + l.holds);
    if (typeof l.flow !== 'boolean') err(at + ': flow must be true or false');
    if (!Array.isArray(l.nodes) || !l.nodes.length || l.nodes.length > LIMITS.nodes) return err(at + ': 1 to ' + LIMITS.nodes + ' boxes');
    l.nodes.forEach((n, j) => { checkBox(n, at + ' box ' + j, ids, err); if (n && n.kind === 'you') you++; });
  });
  if (you > 1) err('the owner is on the board ' + you + ' times');
  checkLinks(b, ids, err);
  checkClaims(b, claimKeysV1(b), ids, err);
  checkCarry(b, err);
  return { ok: !errors.length, errors };
}

// ---------------------------------------------------------------------------------------------------------------
// C2: Build's record under a pick
// ---------------------------------------------------------------------------------------------------------------
function isObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function isDay(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v; }
// one part of a record, by its name (job.starts, change)
function partOf(r, p) {
  const i = p.indexOf('.');
  if (i < 0) return isObject(r) ? r[p] : undefined;
  const o = isObject(r) ? r[p.slice(0, i)] : undefined;
  return isObject(o) ? o[p.slice(i + 1)] : undefined;
}
// a starting measure counted whole: what is counted, from which record, over which dates, the count, in a unit
function measureWhole(m) { return isObject(m) && typeof m.n === 'number' && Number.isFinite(m.n) && isText(m.counts) && !!m.counts && isText(m.record) && !!m.record && isDay(m.from) && isDay(m.to) && isText(m.unit) && !!m.unit; }
// a part the owner has said (a mark: given)
function saidPart(r, p) {
  const v = partOf(r, p);
  if (p === 'proof.measure') return measureWhole(v);
  if (p === 'job.rules' || p === 'job.exceptions') return Array.isArray(v) && v.length > 0;
  return v !== undefined && v !== null && v !== '';
}
// for the server's answer: whether a part of a record is said (a measure counted whole, a mark given)
export function buildSaid(r, p) { return saidPart(r, p); }
// C2 fix pass 1 (ruling 4): one text the rehearsal showed (one line, at most SHOWN_MAX characters, counted as the schema counts them, in
// code points: ruling 8); whether a showing only repeats the case (ruling 8: it holds no word that is not already in rehearsal.normal,
// rehearsal.exception or rehearsal.copy, words compared without case or punctuation; one new word is enough); a text with no letter or
// digit is no showing (ruling 8: missing); and, for the server's answer, the cases with nothing shown and the cases whose showing only
// repeats the case
function isShownText(v) { return typeof v === 'string' && [...v].length <= SHOWN_MAX && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(v); }
function wordsOf(t) { return typeof t === 'string' ? t.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [] : []; }
function repeatsCase(r, c) { const said = new Set(['rehearsal.normal', 'rehearsal.exception', 'rehearsal.copy'].flatMap((p) => wordsOf(partOf(r, p)))); const w = wordsOf((partOf(r, 'rehearsal.shown') || {})[c]); return w.length > 0 && w.every((x) => said.has(x)); }
function shownText(r, c) { const s = partOf(r, 'rehearsal.shown'); return isObject(s) && typeof s[c] === 'string' && wordsOf(s[c]).length > 0; }
export function buildShown(r) { return { missing: SHOWN_CASES.filter((c) => !shownText(r, c)), repeats: SHOWN_CASES.filter((c) => shownText(r, c) && repeatsCase(r, c)) }; }
function kindOfPerson(b) { const out = {}; (Array.isArray(b && b.people) ? b.people : []).forEach((n) => { if (n && typeof n.id === 'string') put(out, n.id, n.kind); }); return out; }
function checkBuild(k, at, people, err) {
  const r = k.build, B = at + ': build';
  if (!isObject(r)) { err(B + ' is not a record'); return; }
  for (const f of Object.keys(r)) {
    if (!BUILD.includes(f)) err(B + ': unknown field ' + f);
  }
  for (const part of Object.keys(BUILD_FIELDS)) {
    if (r[part] === undefined) continue;
    if (!isObject(r[part])) { err(B + '.' + part + ' is not a set of fields'); continue; }
    for (const f of Object.keys(r[part])) if (!BUILD_FIELDS[part].includes(f)) err(B + '.' + part + ': unknown field ' + f);
  }
  const open = Array.isArray(r.open) ? r.open : [], none = Array.isArray(r.none) ? r.none : [];
  const text = (p) => { const v = partOf(r, p); if (v !== undefined && (!isText(v) || !v)) err(B + '.' + p + " must be one line of the owner's words"); };
  const person = (id, name) => { if (id !== undefined && !(typeof id === 'string' && own(people, id))) err(B + '.' + name + ' names ' + id + ", which is not in people (add the person to people first, in the owner's words)"); };
  const mark = (m, name) => {
    if (m === undefined) return;
    if (!isObject(m)) { err(B + '.' + name + ' is not a mark { by, on }'); return; }
    for (const f of Object.keys(m)) if (!MARK.includes(f)) err(B + '.' + name + ': unknown field ' + f);
    if (typeof m.by !== 'string') err(B + '.' + name + '.by must name the box in people who gave the yes'); else person(m.by, name + '.by');
    if (!isDay(m.on)) err(B + '.' + name + '.on must be a date written YYYY-MM-DD');
  };
  for (const p of ['job.starts', 'job.takes', 'job.good', 'change', 'proof.better', 'proof.quality', 'fit.where', 'fit.review', 'fit.exception', 'fit.pause', 'rehearsal.copy', 'rehearsal.normal', 'rehearsal.exception']) text(p);
  const shown = partOf(r, 'rehearsal.shown');
  if (shown !== undefined) {
    if (!isObject(shown)) err(B + '.rehearsal.shown must be { normal, exception }: what the work made for each case, as it was shown to the owner');
    else for (const c of Object.keys(shown)) {
      if (!SHOWN_CASES.includes(c)) err(B + '.rehearsal.shown: unknown field ' + c);
      else if (!isShownText(shown[c])) err(B + '.rehearsal.shown.' + c + ' must be one line of at most ' + SHOWN_MAX + ' characters: what the work made for that case, as it was shown to the owner (its opening, if it is long)');
      else if (!shownText(r, c)) continue;   // no letter or digit: nothing shown for that case (ruling 8)
      else if (!saidPart(r, 'rehearsal.' + c)) err(B + '.rehearsal.shown.' + c + ' shows a case the record does not name: rehearsal.' + c + ' comes first');
      else if (repeatsCase(r, c)) err(B + '.rehearsal.shown.' + c + ' only repeats the case: naming a case is not showing it');
    }
  }
  for (const p of ['job.rules', 'job.exceptions']) { const v = partOf(r, p); if (v !== undefined && (!Array.isArray(v) || v.length > LIMITS2.list || !v.every((x) => isText(x) && !!x))) err(B + '.' + p + " must be a list of at most " + LIMITS2.list + " lines of the owner's words"); }
  person(partOf(r, 'job.who'), 'job.who');
  person(partOf(r, 'fit.approver'), 'fit.approver');
  const runs = partOf(r, 'fit.runs');
  if (runs !== undefined && !RUNS.includes(runs)) err(B + '.fit.runs ' + runs + ' is not one of: ' + RUNS.join(', ') + " (the owner's own name for the place goes in fit.where)");
  const alone = partOf(r, 'fit.alone');
  if (alone !== undefined && alone !== 'nothing') {
    if (!isObject(alone)) err(B + ".fit.alone must be nothing, or { words, yes } with the owner's yes");
    else {
      for (const f of Object.keys(alone)) if (f !== 'words' && f !== 'yes') err(B + '.fit.alone: unknown field ' + f);
      if (!isText(alone.words) || !alone.words) err(B + ".fit.alone: words must be one line of the owner's words");
      if (alone.yes === undefined) err(B + ".fit.alone: what may run without the owner needs the owner's yes in yes; until then it is nothing");
      else { mark(alone.yes, 'fit.alone.yes'); if (isObject(alone.yes) && people[alone.yes.by] !== 'you') err(B + ".fit.alone.yes is the owner's yes: its by must be the owner's box, of kind you"); }
    }
  }
  const m = partOf(r, 'proof.measure');
  if (m !== undefined) {
    if (!isObject(m)) err(B + '.proof.measure is not a measure');
    else {
      for (const f of Object.keys(m)) if (f === 'label' || f === 'working') err(B + '.proof.measure: a starting measure is counted from a record, never labelled or worked out: it has no ' + f); else if (!MEASURE.includes(f)) err(B + '.proof.measure: unknown field ' + f);
      for (const f of ['counts', 'record', 'unit']) if (m[f] !== undefined && (!isText(m[f]) || !m[f])) err(B + '.proof.measure.' + f + " must be one line of the owner's words");
      for (const f of ['from', 'to']) if (m[f] !== undefined && !isDay(m[f])) err(B + '.proof.measure.' + f + ' must be a date written YYYY-MM-DD');
      if (isDay(m.from) && isDay(m.to) && m.from > m.to) err(B + '.proof.measure: its dates end before they start (from is after to)');
      if (m.n !== undefined && !(typeof m.n === 'number' && Number.isFinite(m.n) && m.n >= 0)) err(B + '.proof.measure.n must be the count, a number');
      if (m.of !== undefined && !(typeof m.of === 'number' && Number.isFinite(m.of) && m.of >= 0)) err(B + '.proof.measure.of must be a number');
      else if (typeof m.of === 'number' && typeof m.n === 'number' && m.n > m.of) err(B + '.proof.measure: the count n is more than what it is out of (of)');
      if (!measureWhole(m) && !open.includes('proof.measure')) err(B + '.proof.measure needs counts, record, from, to, n and unit; if the owner has not counted yet, write what they will count and where, and list proof.measure in open');
    }
  }
  if (r.open !== undefined) {
    if (!Array.isArray(r.open) || new Set(r.open).size !== r.open.length) err(B + '.open must list parts, each once');
    for (const p of open) {
      if (p === 'rehearsal.accepted' || p === 'live') err(B + '.open lists ' + p + ', which is never open: it is where the conversation stops');
      else if (p === 'rehearsal.shown') err(B + ".open lists rehearsal.shown, which is never open: it is the AI's to do, not the owner's to know");
      else if (!BUILD_OPEN.includes(p)) err(B + '.open lists ' + p + ', which is not a part of the record');
      else if (saidPart(r, p)) err(B + '.open lists ' + p + ', which is said');
    }
  }
  if (r.none !== undefined) {
    if (!Array.isArray(r.none) || new Set(r.none).size !== r.none.length) err(B + '.none must list parts, each once');
    for (const p of none) {
      if (!BUILD_NONE.includes(p)) err(B + '.none lists ' + p + ': only ' + BUILD_NONE.join(' and ') + ' can be none');
      else if (saidPart(r, p)) err(B + '.none lists ' + p + ', which is said');
      else if (open.includes(p)) err(B + '.none lists ' + p + ', which is also open');
    }
  }
  // the marks: each by the right person, in order
  const confirmed = partOf(r, 'job.confirmed'), accepted = partOf(r, 'rehearsal.accepted');
  mark(confirmed, 'job.confirmed'); mark(accepted, 'rehearsal.accepted'); mark(r.live, 'live');
  if (k.label !== 'approved' && (confirmed !== undefined || accepted !== undefined || r.live !== undefined)) err(at + ': a pick that is not approved carries no yes marks (build.job.confirmed, build.rehearsal.accepted, build.live)');
  if (isObject(confirmed) && (partOf(r, 'job.who') === undefined || confirmed.by !== partOf(r, 'job.who'))) err(B + '.job.confirmed is given by the person who does the work: its by must be job.who');
  if (isObject(accepted)) {
    if (people[accepted.by] !== 'you') err(B + ".rehearsal.accepted is the owner's yes: its by must be the owner's box, of kind you, in people");
    if (!measureWhole(m)) err(B + '.rehearsal.accepted needs a counted starting measure in proof.measure');
    if (!saidPart(r, 'rehearsal.normal') || !saidPart(r, 'rehearsal.exception')) err(B + '.rehearsal.accepted needs both cases, rehearsal.normal and rehearsal.exception');
    if (!SHOWN_CASES.every((c) => shownText(r, c))) err(B + '.rehearsal.accepted needs what the rehearsal showed for both cases, in rehearsal.shown');
    // C2 fix pass 2 (ruling 9, item 3): a rehearsal runs on a copy and rehearses the change
    if (!saidPart(r, 'rehearsal.copy')) err(B + '.rehearsal.accepted needs the copy it runs on, in rehearsal.copy');
    if (!saidPart(r, 'change')) err(B + '.rehearsal.accepted needs the change it rehearses, in change');
  }
  if (r.live !== undefined) {
    if (!isObject(accepted)) err(B + '.live (the first live run) needs rehearsal.accepted first');
    if (!isObject(confirmed)) err(B + '.live (the first live run) needs job.confirmed first');
    if (isObject(r.live) && (partOf(r, 'fit.approver') === undefined || r.live.by !== partOf(r, 'fit.approver'))) err(B + '.live is given by the approver: its by must be fit.approver');
  }
  checkCountKeep(r, B, people, err);
}

// ---------------------------------------------------------------------------------------------------------------
// C3: Count and Keep
// ---------------------------------------------------------------------------------------------------------------
const isLine = (v) => isText(v) && v.length > 0;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
// a key for comparing two texts: case, spacing and a closing full stop folded
export function foldKey(u) { return String(u == null ? '' : u).trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.]+$/, ''); }
// half away from zero, to 2 places, from the number's own decimal text (a negative half goes away from zero, as a positive one does)
// a non-negative number as an exact fraction [numerator, denominator] of BigInts, from its own decimal text (0.135 is 135/1000)
function exactOf(x) {
  const m = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(Math.abs(x)));
  if (!m) return [BigInt(Math.round(Math.abs(x) * 1e9)), 10n ** 9n];
  const sc = (m[2] || '').length - Number(m[3] || 0), n = BigInt(m[1] + (m[2] || ''));
  return sc > 0 ? [n, 10n ** BigInt(sc)] : [n * 10n ** BigInt(-sc), 1n];
}
// a fraction rounded half away from zero to 2 places
function roundF(f) {
  let n = f[0], d = f[1]; if (d < 0n) { n = -n; d = -d; }
  const neg = n < 0n, a = neg ? -n : n, q = (a * 200n + d) / (2n * d), v = Number(q) / 100;
  return neg && q !== 0n ? -v : v;
}
export function round2(x) { const a = Math.abs(x), t = String(a), v = /e/.test(t) ? Math.round(a * 100) / 100 : Number(Math.round(Number(t + 'e2')) + 'e-2'); return x < 0 && v !== 0 ? -v : v; }
const daysIn = (f, t) => Math.round((Date.parse(t + 'T00:00:00Z') - Date.parse(f + 'T00:00:00Z')) / 864e5) + 1;
const monthsIn = (f, t) => { const a = f.split('-').map(Number), z = t.split('-').map(Number); return a[2] === 1 && z[2] === new Date(Date.UTC(z[0], z[1], 0)).getUTCDate() ? z[0] * 12 + z[1] - (a[0] * 12 + a[1]) + 1 : null; };
// whether a part of a count, repair or proof is said (not open, not none)
function saidCK(x, p) { return p === 'dates' ? x.from !== undefined && x.to !== undefined : p === 'changed' ? (Array.isArray(x.changed) && x.changed.length > 0) || (Array.isArray(x.none) && x.none.includes('changed')) : p === 'example' ? !!(x.example && x.example.ref) : p === 'example.shown' ? !!(x.example && x.example.shown !== undefined) : x[p] !== undefined; }
function checkCountKeep(r, B, people, err) {
  const hasC3 = r.counts !== undefined || r.repairs !== undefined || r.proofs !== undefined || r.keep !== undefined || (isObject(r.proof) && r.proof.wants !== undefined);
  if (!hasC3) return;
  if (isObject(r.proof) && r.proof.wants !== undefined && !['higher', 'lower'].includes(r.proof.wants)) err(B + '.proof.wants must be higher or lower: which way is better');
  if (r.keep !== undefined && isObject(r.keep) && r.keep.where !== undefined && !isLine(r.keep.where)) err(B + '.keep.where must be one line: where the last working procedure is kept');
  const listOk = (f) => {
    if (r[f] === undefined) return false;
    if (!Array.isArray(r[f])) { err(B + '.' + f + ' must be a list'); return false; }
    if (r[f].length > CK_LIMITS[f]) { err(B + '.' + f + ' must be a list of at most ' + CK_LIMITS[f] + ': the oldest may be taken off the board to make room'); return false; }
    return true;
  };
  const openOk = (p, a, parts) => {
    if (p.open === undefined) return;
    if (!Array.isArray(p.open) || new Set(p.open).size !== p.open.length) return err(a + '.open must list parts, each once');
    for (const x of p.open) { if (x === 'checked') err(a + '.open lists checked, which is never open: it is where the conversation stops'); else if (!parts.includes(x)) err(a + '.open lists ' + x + ', which is not a part'); else if (saidCK(p, x)) err(a + '.open lists ' + x + ', which is said'); }
  };
  const mark = (c, a) => { if (c === undefined) return; if (!isObject(c) || typeof c.by !== 'string' || !isDay(c.on)) err(a + '.checked is not a mark { by, on }'); else if (people[c.by] !== 'you') err(a + ".checked is the owner's check: its by must be the owner's box, of kind you"); };
  const m = partOf(r, 'proof.measure'), measure = measureWhole(m) ? m : null, ids = new Set();
  if (listOk('counts')) r.counts.forEach((c, j) => {
    const a = B + '.counts[' + j + ']';
    if (!isObject(c)) return err(a + ' is not a count');
    for (const f of Object.keys(c)) if (!COUNT_FIELDS.includes(f)) err(a + ': unknown field ' + f + (['verdict', 'percent', 'diff'].includes(f) ? ' (a count holds only what was counted: the server works out the comparison, never the model)' : ''));
    if (typeof c.id !== 'string' || !ID.test(c.id)) err(a + '.id must be lowercase letters and digits, at most 24'); else if (ids.has(c.id)) err(a + '.id ' + c.id + ' is used twice'); else ids.add(c.id);
    for (const f of ['from', 'to']) if (c[f] !== undefined && !isDay(c[f])) err(a + '.' + f + ' must be a date written YYYY-MM-DD');
    if ((c.from === undefined) !== (c.to === undefined)) err(a + ': from and to come together: say both dates, or list dates in open');
    if (isDay(c.from) && isDay(c.to) && c.from > c.to) err(a + ': its dates end before they start (from is after to)');
    if (c.n !== undefined && !isNum(c.n)) err(a + '.n must be the count, a number');
    if (c.of !== undefined && !isNum(c.of)) err(a + '.of must be a number'); else if (isNum(c.of) && c.of === 0) err(a + CK_WORDS.ofZero);
    else if (isNum(c.of) && isNum(c.n) && c.n > c.of) err(a + ': the count n is more than what it is out of (of)');
    if (c.unit !== undefined && !isLine(c.unit)) err(a + '.unit must be one line');
    if (measure && c.unit !== undefined && isLine(c.unit) && foldKey(c.unit) !== foldKey(measure.unit)) err(a + '.unit is ' + c.unit + ' but the starting measure counts in ' + measure.unit + ': a count in a different unit is not the same measure');
    if (c.n !== undefined) {
      if (!measure) err(a + '.n cannot be compared: the starting measure is not counted yet (proof.measure); list n in open');
      else {
        if (c.unit === undefined) err(a + '.unit is needed with the count: the starting measure counts in ' + measure.unit);
        const share = typeof measure.of === 'number';
        if (share && c.of === undefined && !(c.open || []).includes('of')) err(a + '.of is needed: the starting measure is a share, n out of of; give of, or list of in open');
        if (!share && c.of !== undefined) err(a + '.of must be left out: the starting measure is a number, not a share');
        if (c.record === undefined && !(c.open || []).includes('record')) err(a + ".record is needed with the count: the starting measure's record is " + measure.record + '; give it, or list record in open');
      }
    }
    if (measure && c.of !== undefined && typeof measure.of !== 'number' && c.n === undefined) err(a + '.of must be left out: the starting measure is a number, not a share');
    if (measure && c.counts !== undefined && foldKey(c.counts) !== foldKey(measure.counts)) err(a + ".counts is not the starting measure's own (" + measure.counts + '): a different definition is not like for like');
    if (measure && c.record !== undefined && foldKey(c.record) !== foldKey(measure.record)) err(a + '.record is ' + c.record + " but the starting measure's record is " + measure.record + ': a number from another record is not this count');
    if (measure && isDay(c.from) && c.from <= measure.to) err(a + ".from must be after the starting measure's to (" + measure.to + ')');
    if (measure && typeof measure.of !== 'number' && isDay(c.from) && isDay(c.to)) {
      const bd = daysIn(measure.from, measure.to), nd = daysIn(c.from, c.to), mb = monthsIn(measure.from, measure.to), mn = monthsIn(c.from, c.to);
      if (nd !== bd && !(mb !== null && mb === mn)) err(a + ': a number that is not a share is counted over a window as long as the starting one (' + bd + ' days, or whole months as the start was); this one is ' + nd + ' days: count a window as long as the starting one, or list dates in open');
    }
    if (c.volume !== undefined && (!isObject(c.volume) || !isNum(c.volume.n) || !isLine(c.volume.unit) || Object.keys(c.volume).some((f) => !['n', 'unit'].includes(f)))) err(a + '.volume must be { n, unit }');
    if (c.changed !== undefined && (!Array.isArray(c.changed) || c.changed.length > LIMITS2.list || !c.changed.every(isLine))) err(a + '.changed must be a list of at most ' + LIMITS2.list + ' lines');
    for (const sd of SIDES) if (c[sd] !== undefined) {
      if (!isObject(c[sd])) { err(a + '.' + sd + ' must be { counts, n, of, unit }'); continue; }
      for (const f of Object.keys(c[sd])) if (!['counts', 'n', 'of', 'unit'].includes(f)) err(a + '.' + sd + ': unknown field ' + f);
      if (!isLine(c[sd].counts)) err(a + '.' + sd + '.counts must say what is counted');
      if (!isNum(c[sd].n)) err(a + '.' + sd + '.n must be the number'); else if (c[sd].of !== undefined && !(isNum(c[sd].of) && c[sd].n <= c[sd].of)) err(a + '.' + sd + ': n is more than of');
      if (!isLine(c[sd].unit)) err(a + '.' + sd + '.unit must be one line');
    }
    if (c.none !== undefined) { if (!Array.isArray(c.none) || c.none.some((x) => x !== 'changed')) err(a + '.none can list changed only'); else if (c.changed && c.changed.length) err(a + '.none lists changed, which is said'); }
    openOk(c, a, COUNT_OPEN);
    for (const o of r.counts.slice(0, j)) if (isObject(o) && isDay(o.from) && isDay(o.to) && isDay(c.from) && isDay(c.to) && c.from <= o.to && o.from <= c.to) err(a + ' overlaps count ' + o.id + ': the dates of two counts never overlap (to replace a count, send it with the same id)');
  });
  // the known example, its showing and the owner's check: the showing is recorded only with the check, and the check only with the showing
  const exam = (x, a, need) => {
    if (x.example !== undefined) {
      if (!isObject(x.example)) err(a + '.example must be { ref, shown }');
      else {
        for (const f of Object.keys(x.example)) if (!['ref', 'shown'].includes(f)) err(a + '.example: unknown field ' + f);
        if (x.example.ref !== undefined && !isLine(x.example.ref)) err(a + '.example.ref must be one line');
        const sh = x.example.shown;
        if (sh !== undefined) {
          if (!isShownText(sh)) err(a + '.example.shown must be one line of at most ' + SHOWN_MAX + ' characters');
          else if (!wordsOf(sh).length) { /* no letter or digit: nothing shown */ }
          else if (x.checked === undefined) err(a + ".example.shown is recorded only with the owner's check, in checked: show it in your reply, and send it with their yes; until then leave it out");
          else if (wordsOf(sh).every((w) => wordsOf(x.example.ref).includes(w))) err(a + '.example.shown only repeats the known example: naming it is not showing what the work made');
        }
      }
    }
    if (x.checked !== undefined) {
      mark(x.checked, a);
      if (!isObject(x.example) || !wordsOf(x.example.shown).length) err(a + '.checked needs what the rerun showed, in example.shown');
      if (!isObject(x.example) || !x.example.ref) err(a + '.checked needs the known example, in example.ref');
      for (const f of need) if (x[f] === undefined) err(a + '.checked needs ' + f);
    }
  };
  const listItems = (name, fields, parts, need, extra) => {
    if (!listOk(name)) return;
    const seen = new Set();
    r[name].forEach((x, j) => {
      const a = B + '.' + name + '[' + j + ']';
      if (!isObject(x)) return err(a + ' is not a ' + name.slice(0, -1));
      for (const f of Object.keys(x)) if (!fields.includes(f)) err(a + ': unknown field ' + f);
      if (typeof x.id !== 'string' || !ID.test(x.id)) err(a + '.id must be lowercase letters and digits, at most 24'); else if (seen.has(x.id)) err(a + '.id ' + x.id + ' is used twice'); else seen.add(x.id);
      extra(x, a);
      openOk(x, a, parts.concat(['example.shown', 'checked'])); exam(x, a, need);
    });
  };
  listItems('repairs', ['id', 'found', 'failed', 'paused', 'fix', 'example', 'checked', 'open'], REPAIR_PARTS, ['fix'], (x, a) => {
    if (x.found !== undefined && !isDay(x.found)) err(a + '.found must be a date written YYYY-MM-DD');
    for (const f of ['failed', 'fix']) if (x[f] !== undefined && !isLine(x[f])) err(a + '.' + f + ' must be one line');
    if (x.paused !== undefined && typeof x.paused !== 'boolean') err(a + '.paused must be true or false: whether the work was paused');
  });
  listItems('proofs', ['id', 'after', 'what', 'example', 'checked', 'open'], PROOF_PARTS, ['after', 'what'], (x, a) => {
    if (x.after !== undefined && !AFTERS.includes(x.after)) err(a + '.after must be one of: ' + AFTERS.join(', '));
    if (x.what !== undefined && !isLine(x.what)) err(a + '.what must be one line');
  });
}

// The newest count of a pick: the count with the latest end date (`to`), whatever order the list is in; null where no count has a date. The one
// home of "newest": the question for the result, count.mjs and review.mjs all call it.
export function newestCount(counts) {
  let best = null;
  for (const c of Array.isArray(counts) ? counts : []) if (isObject(c) && isDay(c.to) && (best === null || c.to > best.to)) best = c;
  return best;
}
// The comparison of each count with the starting measure, worked out here and nowhere else (the server and the drawing both call it), never
// stored: ids, numbers, booleans and fixed words only. { [pickId]: { wants, counts: [entry] } }, for each approved pick with a counted
// starting measure and a list of counts. A share is compared as n out of of, in points, with no percent (so is a number counted in percent: inPercent, points only); a number is compared only over
// a window as long as the start's (the same days, or whole calendar months, the same number of months). A count that cannot be compared
// says why: 'n', 'of', 'dates', 'record' or 'wants'.
const PERCENT_UNIT = /^(percent|percentage|%)$/i;   // a number counted in percent is changed in points, never in a percent of a percent
export function compare(b) {
  const out = {};
  for (const k of listOf(b && b.picks)) {
    const r = k.build, m = isObject(r) ? partOf(r, 'proof.measure') : null;
    if (!isObject(r) || k.label !== 'approved' || !Array.isArray(r.counts) || !measureWhole(m) || typeof k.id !== 'string') continue;
    const share = typeof m.of === 'number', bd = daysIn(m.from, m.to), wants = isObject(r.proof) && ['higher', 'lower'].includes(r.proof.wants) ? r.proof.wants : null;
    put(out, k.id, { wants, counts: r.counts.filter(isObject).map((c) => {
      const no = (why) => ({ id: c.id, computed: false, why });
      if (typeof c.n !== 'number') return no('n');
      if (share && !(typeof c.of === 'number' && c.of > 0 && m.of > 0)) return no('of');
      if (!(isDay(c.from) && isDay(c.to))) return no('dates');
      if (c.record === undefined) return no('record');
      const nd = daysIn(c.from, c.to), mb = monthsIn(m.from, m.to), mn = monthsIn(c.from, c.to);
      const windows = share ? null : nd === bd ? 'same days' : mb !== null && mb === mn ? 'calendar months' : 'x';
      if (windows === 'x') return no('dates');
      if (!wants) return no('wants');
      // worked in exact fractions (ruling H.8), then rounded once: the difference of 200 and 199.99 is -0.01, and a half goes away from zero
      const raw = (x) => (share ? [exactOf(x.n)[0] * 100n * exactOf(x.of)[1], exactOf(x.n)[1] * exactOf(x.of)[0]] : exactOf(x.n)), rb = raw(m), rn = raw(c), d = [rn[0] * rb[1] - rb[0] * rn[1], rn[1] * rb[1]];
      const diff = roundF(d), percent = share || rb[0] === 0n || PERCENT_UNIT.test(String(m.unit).trim()) ? null : roundF([d[0] * 100n * rb[1], d[1] * rb[0]]);
      const inPercent = !share && PERCENT_UNIT.test(String(m.unit).trim()), direction = diff > 0 ? 'up' : diff < 0 ? 'down' : 'same';
      const verdict = direction === 'same' ? 'flat' : (wants === 'higher') === (direction === 'up') ? 'better' : 'worse';
      return { id: c.id, computed: true, quantity: share ? 'share' : 'count', base: { n: m.n, ...(share ? { of: m.of } : {}), days: bd, value: roundF(rb) }, now: { n: c.n, ...(share ? { of: c.of } : {}), days: nd, value: roundF(rn) }, diff, percent, direction, verdict, windows, daysApart: share ? null : nd - bd, inPercent, changed: (Array.isArray(c.changed) ? c.changed : []).length };
    }) });
  }
  return out;
}
// what Count and Keep still lack, per approved pick that has had its first live run, in the order the method asks
function countParts(r, c) {
  const m = partOf(r, 'proof.measure'), open = Array.isArray(c.open) ? c.open : [], share = measureWhole(m) && typeof m.of === 'number';
  return COUNT_ASKED.filter((p) => {
    if (open.includes(p)) return false;
    if (p === 'dates') return !(c.from !== undefined && c.to !== undefined);
    if (p === 'n') return c.n === undefined || (share && c.of === undefined && !open.includes('of'));
    if (p === 'volume') return !share && c.volume === undefined;
    if (p === 'changed') return !saidCK(c, 'changed');
    return c[p] === undefined;
  });
}
export function lacksCountKeep(b) {
  const count = {}, keep = {};
  for (const k of listOf(b && b.picks)) {
    if (!(k.label === 'approved' && isObject(k.build) && k.build.live && typeof k.id === 'string')) continue;
    const r = k.build, open = Array.isArray(r.open) ? r.open : [];
    const rep = (x, parts) => { const lack = parts.filter((p) => !saidCK(x, p) && !(Array.isArray(x.open) && x.open.includes(p))); if (!x.checked) lack.push('checked'); return lack; };
    const each = (list, f) => { const o = {}; for (const x of Array.isArray(list) ? list.filter(isObject) : []) put(o, x.id, f(x)); return o; };
    put(count, k.id, { wants: !(isObject(r.proof) && r.proof.wants !== undefined) && !open.includes('proof.wants'), counts: each(r.counts, (c) => countParts(r, c)) });
    put(keep, k.id, { where: !(isObject(r.keep) && r.keep.where !== undefined) && !open.includes('keep.where'), repairs: each(r.repairs, (x) => rep(x, REPAIR_PARTS)), proofs: each(r.proofs, (x) => rep(x, PROOF_PARTS)) });
  }
  return { count, keep };
}
// Count's and Keep's questions, in the planner's words (rulings.md, section F), filled from the board
const CK_ASK = {
  NEW: (m, share) => "Ask the owner for the count since the last one, by the starting measure's own definition: " + m.counts + ', from ' + m.record + '. Ask for it whole, in one answer: the dates it covers, the number' + (share ? ', and out of how many' : ', how much work came in') + ', and anything that changed that affects it.',
  dates: (m, share) => 'Ask which dates this count covers.' + (share ? '' : ' The window is as long as the starting one: ' + daysIn(m.from, m.to) + ' days, or whole months as the start was.'),
  n: (m) => "Ask for the number by the starting measure's own definition: " + m.counts + ', from ' + m.record + ', in ' + m.unit + '. A different kind of number is not this count. If the owner does not have it, list it open.',
  record: (m) => 'Ask whether this number comes from the same record as the start: ' + m.record + '. A number from another record is not this count.',
  volume: () => "Ask how much work came in over those dates, in the owner's own unit.",
  changed: () => 'Ask what changed since the start that affects this number: a price, a season, staff, a tool, how much work came in. If the owner says nothing did, record none. A number the owner offered that is not this count does not go here.',
  adoption: () => 'Ask how much of the work went the new way over those dates, as a count.',
  exceptions: () => 'Ask how many cases went to a person as exceptions over those dates.',
  quality: (m, share, r) => 'Ask for the quality check the record names, counted over those dates: ' + (isObject(r.proof) && typeof r.proof.quality === 'string' ? r.proof.quality : 'the one the record names') + '.',
  wants: () => 'Ask the owner which way is better for this number, higher or lower. Record their answer, not your reading of it.',
  where: () => 'Ask where the last working procedure is kept: the place a person would open to run the work the way it last worked.',
  failed: () => "Ask what failed, in the owner's words.", found: () => 'Ask the date it was found.', paused: () => "Ask whether the work was paused while it was fixed. It is the owner's to say.", fix: () => 'Ask what the fix was.',
  example: () => 'Ask for one known example to run again: a case that worked before, or the case that failed.',
  show: () => "Run the known example again and put what it made in front of the owner, in full, in this reply. Send no board in this turn. Ask whether it is right. If you cannot run the work from here, ask the owner to run it where the work runs and paste what it made, and show that. Never make one up. If it cannot be run now, list example.shown open. After the owner's yes, send example.shown and checked together.",
  after: () => 'Ask what changed: a policy, a tool or the model.', what: () => "Ask what changed, in the owner's words.",
};
const RESULT_A = "The comparison is worked out from the board. Tell the owner these numbers as they are: ", RESULT_B = ' Add no percent, difference or verdict of your own.', RESULT_C = ' Something changed that affects this comparison. Say what changed in the same reply as the result.';
// builder-written sentences (listed in dev/runs/C3/refusals.md)
export const CK_WORDS = {
  none: 'Count starts after the first live run: no approved pick has one yet.',
  done: 'Nothing is left to ask in Count and Keep.',
  ofZero: '.of is 0: a share needs something it is out of. If nothing came in over those dates, list n and of in open, or send the dates over which something did',
  monthsDiffer: ' The months differ in length: {now} days now against {base} at the start ({gap} {more}).',
  resultMid: (e) => (e.quantity === 'share' || e.inPercent ? e.base.value + ' percent at the start, ' + e.now.value + ' percent now: ' + (e.direction === 'same' ? 'same' : e.direction) + ' ' + Math.abs(e.diff) + ' points, ' + e.verdict + '.' : e.base.value + ' at the start, ' + e.now.value + ' now: ' + (e.direction === 'same' ? 'same' : e.direction) + ' ' + Math.abs(e.diff) + (e.percent === null ? '' : ', ' + Math.abs(e.percent) + ' percent') + ', ' + e.verdict + '.') + (e.windows === 'calendar months' && e.daysApart ? CK_WORDS.monthsDiffer.replace('{now}', e.now.days).replace('{base}', e.base.days).replace('{gap}', Math.abs(e.daysApart) + (Math.abs(e.daysApart) === 1 ? ' day' : ' days')).replace('{more}', e.daysApart < 0 ? 'fewer' : 'more') : ''),
};
// the one question Count (move 'count') or Keep (move 'keep') asks next: { pick, item, id, part, words }
function askCountKeep(b, move) {
  const live = listOf(b && b.picks).filter((k) => k.label === 'approved' && isObject(k.build) && k.build.live && typeof k.id === 'string');
  if (!live.length) return { words: CK_WORDS.none };
  const L = lacksCountKeep(b), C = compare(b);
  const q = (k, item, id, part, words) => ({ pick: k.id, item, id, part, words });
  if (move === 'count') {
    for (const k of live) {
      const r = k.build, m = partOf(r, 'proof.measure'), share = measureWhole(m) && typeof m.of === 'number', l = L.count[k.id];
      if (l.wants) return q(k, 'count', undefined, 'proof.wants', CK_ASK.wants());
      for (const c of Array.isArray(r.counts) ? r.counts.filter(isObject) : []) { const p = l.counts[c.id][0]; if (p) return q(k, 'count', c.id, p, CK_ASK[p](m, share, r)); }
    }
    for (const k of live) {
      const r = k.build, m = partOf(r, 'proof.measure'), cs = C[k.id] ? C[k.id].counts : [], nc = newestCount(r.counts), last = nc ? cs.find((x) => x.id === nc.id) : undefined;
      if (last && last.computed) {
        return q(k, 'count', last.id, 'result', RESULT_A + CK_WORDS.resultMid(last) + RESULT_B + (last.changed > 0 ? RESULT_C : ''));
      }
      if (measureWhole(m)) return q(k, 'count', undefined, 'new', CK_ASK.NEW(m, typeof m.of === 'number'));
    }
    return { pick: live[0].id, words: CK_WORDS.done };
  }
  for (const k of live) {
    const r = k.build;
    for (const [list, item, parts] of [['repairs', 'repair', REPAIR_PARTS], ['proofs', 'proof', PROOF_PARTS]]) for (const x of Array.isArray(r[list]) ? r[list].filter(isObject) : []) {
      const p = parts.find((y) => !saidCK(x, y) && !(Array.isArray(x.open) && x.open.includes(y)));
      if (p) return q(k, item, x.id, p, CK_ASK[p]());
      if (!x.checked && !(Array.isArray(x.open) && x.open.includes(RERUN_OPEN)) && saidCK(x, 'example') && (item === 'repair' ? saidCK(x, 'fix') : saidCK(x, 'after') && saidCK(x, 'what'))) return q(k, item, x.id, 'checked', CK_ASK.show());
    }
  }
  for (const k of live) if (L.keep[k.id].where) return q(k, 'keep', undefined, 'keep.where', CK_ASK.where());
  return { pick: live[0].id, words: CK_WORDS.done };
}

// ---------------------------------------------------------------------------------------------------------------
// /2
// ---------------------------------------------------------------------------------------------------------------
// { ok, errors }: whether a board is in andrewrendon.board/2. It never changes the board.
export function validate(b) {
  const errors = [];
  const err = (m) => { if (errors.length < 40) errors.push(m); };
  const only = (o, allowed, where) => { for (const k of Object.keys(o)) if (!allowed.includes(k)) err(where + ': unknown field ' + k); };
  const list = (v, max, what) => { if (!Array.isArray(v) || v.length > max) { err(what + ' must be a list of at most ' + max); return []; } return v; };
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { ok: false, errors: ['not a board'] };
  only(b, TOP2, 'board');
  if (b.format !== FORMAT) err('format is not ' + FORMAT);
  for (const k of ['name', 'what', 'where']) if (!isText(b[k])) err(k + ' must be text');
  if (b.objective !== undefined && !isText(b.objective)) err('objective must be text');
  for (const k of ['next', 'stays']) if (!Array.isArray(b[k]) || b[k].length > LIMITS2.list || !b[k].every(isText)) err(k + ' must be a short list of text');
  const ids = new Set(), kindOf = {};
  let you = 0, count = 0;
  const box = (n, where, kinds) => {
    checkBox(n, where, ids, err);
    if (!n || typeof n !== 'object') return;
    count++;
    if (n.kind === 'you') you++;
    if (typeof n.id === 'string') kindOf[n.id] = n.kind;
    if (KINDS.includes(n.kind) && !kinds.includes(n.kind)) err(where + ': kind ' + n.kind + ' does not go here');
  };
  list(b.people, LIMITS2.people, 'people').forEach((n, i) => box(n, 'people ' + i, ['you', 'person']));
  list(b.things, LIMITS2.things, 'things').forEach((n, i) => box(n, 'things ' + i, ['thing']));
  const cols = b.columns;
  if (!cols || typeof cols !== 'object' || Array.isArray(cols)) err('columns must be the set of the five columns: ' + COLUMNS.map((c) => c.key).join(', '));
  else {
    for (const k of Object.keys(cols)) if (!COLUMNS.some((c) => c.key === k)) err('columns: unknown column ' + k + ' (the five are fixed: ' + COLUMNS.map((c) => c.key).join(', ') + ')');
    for (const c of COLUMNS) {
      const at = 'column ' + c.key;
      if (!own(cols, c.key)) { err('columns: ' + c.key + ' is missing'); continue; }
      const col = cols[c.key];
      if (!col || typeof col !== 'object' || Array.isArray(col)) { err(at + ' is not a column'); continue; }
      only(col, COLUMN, at);
      list(col.steps, LIMITS2.steps, at + ': steps').forEach((n, i) => box(n, at + ' step ' + i, ['step']));
    }
    // who and on, once every box on the board is known
    for (const c of COLUMNS) {
      const col = own(cols, c.key) ? cols[c.key] : null;
      if (!col || typeof col !== 'object' || Array.isArray(col)) continue;
      for (const [f, kinds, what] of [['who', ['you', 'person'], 'people'], ['on', ['thing'], 'things']]) {
        const seen = new Set();
        list(col[f], LIMITS2[what], 'column ' + c.key + ': ' + f).forEach((id) => {
          const inList = Array.isArray(b[what]) && b[what].some((n) => n && n.id === id);
          if (typeof id !== 'string' || !inList) err('column ' + c.key + ': ' + f + ' names ' + id + ', which is not in ' + what);
          else if (seen.has(id)) err('column ' + c.key + ': ' + f + ' names ' + id + ' twice');
          seen.add(id);
          if (inList && !kinds.includes(kindOf[id])) err('column ' + c.key + ': ' + f + ' names ' + id + ', of kind ' + kindOf[id]);
        });
      }
    }
  }
  if (cols && typeof cols === 'object' && !Array.isArray(cols)) for (const c of COLUMNS) {   // W3: what the owner said a column has none of
    const col = own(cols, c.key) ? cols[c.key] : null;
    if (!col || typeof col !== 'object' || col.none === undefined) continue;
    if (!Array.isArray(col.none) || new Set(col.none).size !== col.none.length || !col.none.every((x) => PARTS.includes(x))) { err('column ' + c.key + ': none must name parts, each once: ' + PARTS.join(', ')); continue; }
    for (const x of col.none) {
      const full = x === 'pains' ? (Array.isArray(b.pains) && b.pains.some((p) => p && p.column === c.key)) : Array.isArray(col[x]) && col[x].length > 0;
      if (full) err('column ' + c.key + ': none names ' + x + ', which is not empty');
    }
  }
  // W7 fix pass 5: the owner does not know whether anything hurts in a column (rehearsal 5: 04 and 14 said so and had no answer
  // the board could hold). Only what hurts: an unknown step, person or thing is a box. Never beside none, never beside a pain.
  if (cols && typeof cols === 'object' && !Array.isArray(cols)) for (const c of COLUMNS) {
    const col = own(cols, c.key) ? cols[c.key] : null;
    if (!col || typeof col !== 'object' || col.unknown === undefined) continue;
    if (!Array.isArray(col.unknown) || new Set(col.unknown).size !== col.unknown.length || !col.unknown.every((x) => UNKNOWN_PARTS.includes(x))) { err('column ' + c.key + ': unknown must name ' + UNKNOWN_PARTS.join(', ') + ' only, once (a step, person or thing the owner does not know is a box marked unknown)'); continue; }
    for (const x of col.unknown) {
      if (Array.isArray(col.none) && col.none.includes(x)) err('column ' + c.key + ': ' + x + ' is in both none and unknown');
      if (x === 'pains' && Array.isArray(b.pains) && b.pains.some((p) => p && p.column === c.key)) err('column ' + c.key + ': unknown names ' + x + ', which is not empty');
    }
  }
  if (b.tray !== undefined) {
    const t = b.tray;
    if (!t || typeof t !== 'object' || Array.isArray(t)) err('tray is not a tray');
    else {
      only(t, TRAY, 'tray');
      for (const k of ['pain', 'cost']) if (!isText(t[k])) err('tray: ' + k + ' must be text');
      list(t.lanes, LIMITS2.lanes, 'tray: lanes').forEach((l, i) => {
        const at = 'tray lane ' + i;
        if (!l || typeof l !== 'object') return err(at + ' is not a row');
        only(l, LANE, at);
        if (!isText(l.title)) err(at + ': title must be text');
        if (l.holds !== undefined && !HOLDS.includes(l.holds)) err(at + ': holds ' + l.holds);
        if (typeof l.flow !== 'boolean') err(at + ': flow must be true or false');
        if (!Array.isArray(l.nodes) || l.nodes.length > LIMITS2.nodes) return err(at + ': 0 to ' + LIMITS2.nodes + ' boxes');
        l.nodes.forEach((n, j) => box(n, at + ' box ' + j, KINDS));
      });
    }
  }
  if (count > LIMITS2.boxes) err('the board holds ' + count + ' boxes, more than ' + LIMITS2.boxes);
  if (you > 1) err('the owner is on the board ' + you + ' times');
  const painIds = new Set();
  list(b.pains, LIMITS2.pains, 'pains').forEach((p, i) => {
    const at = 'pain ' + i;
    if (!p || typeof p !== 'object') return err(at + ' is not a pain');
    only(p, PAIN, at);
    if (typeof p.id !== 'string' || !ID.test(p.id)) err(at + ': id');
    else if (painIds.has(p.id)) err(at + ': id ' + p.id + ' twice'); else painIds.add(p.id);
    if (!COLUMNS.some((c) => c.key === p.column)) err(at + ': column ' + p.column + ' is not one of the five');
    if (!isText(p.words) || !p.words) err(at + ': words (the owner\'s, one line)');
    if (!OUTCOMES.includes(p.outcome)) err(at + ': outcome ' + p.outcome + ' is not one of: ' + OUTCOMES.join(', '));
    const g = p.figure;
    if (!g || typeof g !== 'object' || Array.isArray(g)) err(at + ': figure is not a figure');
    else if (own(g, 'working')) {   // W3: a figure's working; its number and label are computed, never stored
      for (const k of Object.keys(g)) if (k !== 'unit' && k !== 'working') err(at + ' figure: a figure with its working holds no ' + k + ' of its own (it is computed)');
      if (!isText(g.unit) || !g.unit) err(at + ': figure unit');
      if (!Array.isArray(g.working) || g.working.length < 2 || g.working.length > 4) err(at + ': a working has 2 to 4 factors');
      else g.working.forEach((f, j) => {
        const ft = at + ' factor ' + j;
        if (!f || typeof f !== 'object' || Array.isArray(f)) return err(ft + ' is not a factor');
        only(f, FACTOR, ft);
        if (f.label !== 'said' && f.label !== 'open') err(ft + ': label ' + f.label + ' is not said or open');
        if (f.label === 'open' && f.n !== undefined) err(ft + ': an open factor has no number');
        if (f.label === 'said' && !(typeof f.n === 'number' && Number.isFinite(f.n) && f.n >= 0)) err(ft + ': a said factor needs its number');
        if (!isText(f.unit)) err(ft + ': unit');
      });
      if (Array.isArray(g.working) && g.working.every((f) => f && typeof f.n === 'number') && !Number.isFinite(g.working.reduce((a, f) => a * f.n, 1))) err(at + ': its working multiplies to a number too large to be a figure');
    } else {
      only(g, FIGURE, at + ' figure');
      if (!FIGURES.includes(g.label)) err(at + ': figure label ' + g.label + ' is not one of: ' + FIGURES.join(', '));
      if (g.label === 'open') { if (g.n !== undefined) err(at + ': an open figure has no number'); if (g.unit !== undefined && !isText(g.unit)) err(at + ': figure unit'); }
      else if (FIGURES.includes(g.label)) {
        if (typeof g.n !== 'number' || !Number.isFinite(g.n) || g.n < 0) err(at + ': a figure that is ' + g.label + ' needs its number');
        if (!isText(g.unit) || !g.unit) err(at + ': figure unit');
      }
    }
    if (p.box !== undefined && !ids.has(p.box)) err(at + ': box ' + p.box + ' is not on the board');
  });
  const pickIds = new Set();
  list(b.picks, LIMITS2.picks, 'picks').forEach((k, i) => {
    const at = 'pick ' + i;
    if (!k || typeof k !== 'object') return err(at + ' is not a pick');
    only(k, PICK, at);
    if (typeof k.id !== 'string' || !ID.test(k.id)) err(at + ': id');
    else if (pickIds.has(k.id)) err(at + ': id ' + k.id + ' twice'); else pickIds.add(k.id);
    if (typeof k.pain !== 'string' || !painIds.has(k.pain)) err(at + ': it must name the pain it lifts, by its id (' + k.pain + ' is not a pain on the board)');
    if (!isText(k.what) || !k.what) err(at + ': what');
    if (!isText(k.why) || !k.why) err(at + ': why');
    if (!PICKS.includes(k.label)) err(at + ': label ' + k.label + ' is not one of: ' + PICKS.join(', '));
    if (k.build !== undefined) checkBuild(k, at, kindOfPerson(b), err);
  });
  checkLinks(b, ids, err);
  checkClaims(b, claimKeys2(b), ids, err);
  checkCarry(b, err);
  return { ok: !errors.length, errors };
}

// ---------------------------------------------------------------------------------------------------------------
// upgrade: the one road from /1 to /2
// ---------------------------------------------------------------------------------------------------------------
// U1  name, what, where, objective, links, next, stays, claims and carry go to the fields of the same name, unchanged (claims
//     keep their keys, so each still names the same thing).
// U2  every row goes to tray.lanes whole: its title, holds, flow and every box, in order, with every field.
// U3  the /1 pain and cost words go to tray.pain and tray.cost: they carry no outcome and no labelled figure, so they wait.
// U4  the five columns, people, things, pains and picks start empty. No rule puts a /1 box in a column: none cannot be wrong.
// U5  what the /1 format does not know (an unknown field, a format other than /1) is kept in tray.rest; and a board that was
//     not a valid /1 board carries why in tray.refused (validateV1's errors). validate refuses both, so a board that was not a
//     valid /1 board never becomes a valid /2 one, and it is drawn as it is, never mended by a guess.
// U6  a /2 board is returned as a copy, unchanged.
// A field is copied as a field of the same name, never as anything else: a key named __proto__ (a board read from JSON can
// hold one) is defined on the copy as its own field, so it is neither dropped nor read as the box's own words.
function put(o, k, v) { Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }); }
function copy(v) {
  if (Array.isArray(v)) return v.map(copy);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) put(o, k, copy(v[k])); return o; }
  return v;
}
function emptyColumns() { const c = {}; for (const x of COLUMNS) c[x.key] = { steps: [], who: [], on: [] }; return c; }
export function upgrade(b) {
  if (b && typeof b === 'object' && !Array.isArray(b) && b.format === FORMAT) return copy(b);
  const out = { format: FORMAT };
  const rest = {};
  if (!b || typeof b !== 'object' || Array.isArray(b)) {
    Object.assign(out, { name: '', what: '', where: '', columns: emptyColumns(), people: [], things: [], pains: [], picks: [], links: [], next: [], stays: [], tray: { lanes: [], pain: '', cost: '', rest: { board: copy(b) }, refused: ['not a board'] } });
    return out;
  }
  for (const k of ['name', 'what', 'where', 'objective']) if (own(b, k)) out[k] = copy(b[k]);
  out.columns = emptyColumns();
  out.people = []; out.things = []; out.pains = []; out.picks = [];
  for (const k of ['links', 'next', 'stays', 'claims', 'carry']) if (own(b, k)) out[k] = copy(b[k]);
  const tray = {};
  if (own(b, 'lanes')) tray.lanes = copy(b.lanes);
  if (own(b, 'pain')) tray.pain = copy(b.pain);
  if (own(b, 'cost')) tray.cost = copy(b.cost);
  for (const k of Object.keys(b)) if (!TOP.includes(k)) put(rest, k, copy(b[k]));
  if (own(b, 'format') && b.format !== FORMAT_V1) rest.format = copy(b.format);
  if (Object.keys(rest).length) tray.rest = rest;
  const v = validateV1(b);
  if (!v.ok) tray.refused = v.errors;
  out.tray = tray;
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// what is a board, and the one board in a text (C1; W5's notes 1 and 2)
// ---------------------------------------------------------------------------------------------------------------
// isBoard: a board in this format or in /1, or a bare board (no format) that has the five columns or the rows. {}, {"hello":"world"},
// an array, a string and an object of an unknown format are not boards.
export function isBoard(j) {
  if (!j || typeof j !== 'object' || Array.isArray(j)) return false;
  if (j.format === FORMAT || j.format === FORMAT_V1) return true;
  if (j.format !== undefined) return false;
  return (!!j.columns && typeof j.columns === 'object' && !Array.isArray(j.columns)) || Array.isArray(j.lanes);
}
// boardFromText: the one board in a text, as the text came (a saved file, a paste, an AI's sentence around a block of JSON, with or without
// its fence). Every balanced {...} that parses is looked at, braces inside strings do not count; exactly one that is a board is taken.
// Two boards, a cut end, no board, or JSON that is not a board is { ok: false }. Nothing is repaired or guessed.
export function boardFromText(text) {
  const t = String(text == null ? '' : text).replace(/^﻿/, '');
  if (t.length > 4 * 1024 * 1024) return { ok: false };
  const found = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== '{') continue;
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let k = i; k < t.length; k++) {
      const c = t[k];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) { end = k; break; }
    }
    if (end < 0) continue;
    let j; try { j = JSON.parse(t.slice(i, end + 1)); } catch (e) { continue; }
    if (j && typeof j === 'object' && !Array.isArray(j)) { found.push(j); i = end; }
  }
  const boards = found.filter(isBoard);
  return boards.length === 1 ? { ok: true, board: boards[0] } : { ok: false };
}

// ---------------------------------------------------------------------------------------------------------------
// place: from the tray into a column
// ---------------------------------------------------------------------------------------------------------------
export function place(b, id, column) {
  if (!b || b.format !== FORMAT) throw new Error('place takes a board in ' + FORMAT);
  if (!COLUMNS.some((c) => c.key === column)) throw new Error('there is no column ' + column + ' (the five are ' + COLUMNS.map((c) => c.key).join(', ') + ')');
  const out = copy(b);
  const col = out.columns[column];
  const known = (list) => (Array.isArray(list) ? list : []).find((n) => n && n.id === id);
  const person = known(out.people), thing = known(out.things);
  if (person || thing) {   // already on the board: one more column names it
    const f = person ? 'who' : 'on';
    if (!col[f].includes(id)) col[f].push(id);
    return out;
  }
  const lanes = out.tray && Array.isArray(out.tray.lanes) ? out.tray.lanes : [];
  for (const l of lanes) {
    const i = l && Array.isArray(l.nodes) ? l.nodes.findIndex((n) => n && n.id === id) : -1;
    if (i < 0) continue;
    const n = l.nodes.splice(i, 1)[0];
    if (n.kind === 'step') col.steps.push(n);
    else if (n.kind === 'thing') { out.things.push(n); col.on.push(id); }
    else { out.people.push(n); col.who.push(id); }
    return out;
  }
  throw new Error('no box ' + id + ' in the tray');
}

// ---------------------------------------------------------------------------------------------------------------
// W3: the arithmetic, the order and the moves' reading of a /2 board. Kept here once; the server calls them and hands what
// they give to the drawing. Nothing they compute is written into a board.
// ---------------------------------------------------------------------------------------------------------------
function cent(x) { return Math.round((x + Number.EPSILON) * 100) / 100; }
function unitKey(u) { return String(u == null ? '' : u).trim().toLowerCase().replace(/\s+/g, ' '); }
function listOf(v) { return Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) : []; }
// a pain's figure: { n (absent when open), label, unit }. A working's number is the product of its factors, to the cent, and
// its label is estimate (worked out from what the owner said), or open when a factor is open.
export function figure(p) {
  const g = p && p.figure && typeof p.figure === 'object' ? p.figure : {};
  if (Array.isArray(g.working)) {
    if (g.working.some((f) => !f || f.label !== 'said' || typeof f.n !== 'number')) return { label: 'open', unit: g.unit };
    return { n: cent(g.working.reduce((a, f) => a * f.n, 1)), label: 'estimate', unit: g.unit };
  }
  if (g.label === 'open' || typeof g.n !== 'number') return { label: 'open', unit: g.unit };
  return { n: g.n, label: g.label, unit: g.unit };
}
function totals(pains) {
  const out = [], by = {};
  for (const p of pains) {
    const f = figure(p), u = unitKey(f.unit);
    if (!own(by, u)) { put(by, u, { unit: u, sum: 0, any: false, said: true, pains: [], open: [] }); out.push(by[u]); }
    const t = by[u];
    if (f.label === 'open') t.open.push(p.id);
    else { t.pains.push(p.id); t.sum += f.n; t.any = true; if (f.label !== 'said') t.said = false; }
  }
  return out.map((t) => Object.assign({ unit: t.unit }, t.any ? { n: cent(t.sum), label: t.said ? 'said' : 'estimate' } : {}, { pains: t.pains, open: t.open }));
}
// every figure, and per column and per outcome one total for each unit (units are never converted)
export function price(b) {
  const pains = listOf(b && b.pains);
  const out = { pains: {}, columns: {}, outcomes: {} };
  // a unit in one spelling everywhere the server worked something out (the board's own text is not changed)
  for (const p of pains) { const f = figure(p); put(out.pains, p.id, Object.assign(f.n !== undefined ? { n: f.n } : {}, { label: f.label, unit: unitKey(f.unit) })); }
  // totals in the order their unit first appears among the board's pains
  const order = []; for (const p of pains) { const u = unitKey(figure(p).unit); if (!order.includes(u)) order.push(u); }
  const sorted = (ts) => ts.sort((a, z) => order.indexOf(a.unit) - order.indexOf(z.unit));
  for (const c of COLUMNS) out.columns[c.key] = sorted(totals(pains.filter((p) => p.column === c.key)));
  for (const o of OUTCOMES) out.outcomes[o] = sorted(totals(pains.filter((p) => p.outcome === o)));
  return out;
}
// the picks in order: within each unit the largest lift first (ties keep the board's order), units in the order they first
// appear among the pains, then the picks whose pain is open. The rank reads no words, so not the objective.
export function rank(b) {
  const pains = listOf(b && b.pains), picks = listOf(b && b.picks);
  const fig = {}; for (const p of pains) put(fig, p.id, figure(p));
  const units = [];
  for (const p of pains) { const f = fig[p.id]; if (f.label !== 'open' && !units.includes(unitKey(f.unit))) units.push(unitKey(f.unit)); }
  const lift = (k) => (own(fig, k.pain) ? fig[k.pain] : null);
  const groups = units.map((u) => ({ unit: u, picks: picks.map((k, i) => ({ k, i, f: lift(k) })).filter((x) => x.f && x.f.label !== 'open' && unitKey(x.f.unit) === u).sort((a, z) => z.f.n - a.f.n || a.i - z.i).map((x) => x.k.id) })).filter((g) => g.picks.length);
  const open = picks.filter((k) => !lift(k) || lift(k).label === 'open').map((k) => k.id);
  return groups.concat(open.length ? [{ unit: null, picks: open }] : []);
}
// Map, Price and Pick, as far as a board has reached: map (no pain), price (a pain, none with a number), pick (a pain with a
// number), picked (a pick approved)
export function stageOf(b) {
  const pains = listOf(b && b.pains);
  if (!pains.length) return 'map';
  if (!pains.some((p) => figure(p).label !== 'open')) return 'price';
  // W7 fix pass 3: an approved pick counts whether or not its pain has a number yet: the owner may pick for a pain that is still
  // open (16 picked its worst, unpriced pain and the board stayed at pick). A board whose every pain is open stays at price above,
  // so Pick still waits for one number (review, B1).
  const onBoard = (id) => pains.some((p) => p.id === id);
  return listOf(b && b.picks).some((k) => k.label === 'approved' && onBoard(k.pain)) ? 'picked' : 'pick';
}
// what each move still has to ask: per column the parts not said (and not said to be none or unknown), the pains whose figure is open or
// has an open factor, and the pains with a number that no pick lifts
export function lacks(b) {
  const cols = b && b.columns && typeof b.columns === 'object' ? b.columns : {}, pains = listOf(b && b.pains), picks = listOf(b && b.picks);
  const columns = {};
  for (const c of COLUMNS) {
    const col = own(cols, c.key) && cols[c.key] && typeof cols[c.key] === 'object' ? cols[c.key] : {}, none = Array.isArray(col.none) ? col.none : [], unknown = Array.isArray(col.unknown) ? col.unknown.filter((x) => UNKNOWN_PARTS.includes(x)) : [];
    columns[c.key] = PARTS.filter((x) => !none.includes(x) && !unknown.includes(x) && !(x === 'pains' ? pains.some((p) => p.column === c.key) : Array.isArray(col[x]) && col[x].length));
  }
  const priced = pains.filter((p) => figure(p).label === 'open').map((p) => ({ pain: p.id, what: Array.isArray(p.figure && p.figure.working) ? 'an open factor' : 'no number' }));
  const picked = pains.filter((p) => figure(p).label !== 'open' && !picks.some((k) => k.pain === p.id)).map((p) => p.id);
  // the board's own name, what it does and where it works, asked before the columns (first model run: never asked)
  const top = ['name', 'what', 'where'].filter((k) => !(b && typeof b[k] === 'string' && b[k].trim()));
  // C2: per approved pick, in the board's order, the parts of its record not said, not open and not none, in the spec's order
  const build = {};
  for (const k of picks) if (k.label === 'approved' && typeof k.id === 'string') put(build, k.id, buildLacks(k.build));
  return { top, columns, pains: priced, picks: picked, build };
}
function buildLacks(r) {
  const open = isObject(r) && Array.isArray(r.open) ? r.open : [], none = isObject(r) && Array.isArray(r.none) ? r.none : [];
  return BUILD_PARTS.filter((p) => !saidPart(r, p) && !open.includes(p) && !none.includes(p));
}
// C2: a record's own stage, for the drawing and the answer only (stageOf and the room count do not read it): none, started,
// confirmed, rehearsed, live
export function buildStage(k) {
  const r = k && isObject(k.build) ? k.build : null;
  if (!r) return 'none';
  if (r.live) return 'live';
  if (partOf(r, 'rehearsal.accepted')) return 'rehearsed';
  if (partOf(r, 'job.confirmed')) return 'confirmed';
  return 'started';
}
// W7 fix pass 2: each pair of next columns that both have a step and no link between a step of one and a step of the other: the
// handoffs Map still has to ask about (the method asks for each; 8 of 12 rehearsal runs asked none). { from, to } column keys.
export function handoffs(b) {
  const cols = b && b.columns && typeof b.columns === 'object' ? b.columns : {}, links = listOf(b && b.links), out = [];
  const stepIds = (k) => listOf(own(cols, k) && cols[k] && cols[k].steps).map((x) => x && x.id).filter(Boolean);
  for (let i = 0; i + 1 < COLUMNS.length; i++) {
    const a = stepIds(COLUMNS[i].key), z = stepIds(COLUMNS[i + 1].key);
    if (!a.length || !z.length) continue;
    if (!links.some((k) => k && ((a.includes(k.from) && z.includes(k.to)) || (z.includes(k.from) && a.includes(k.to))))) out.push({ from: COLUMNS[i].key, to: COLUMNS[i + 1].key });
  }
  return out;
}
// C2: Build's questions, one per part and per mark, in the planner's words (rulings.md, "The question for each part"), said with the
// server's answer at the moment of use. {who} and {approver} are the box's label, {record} the measure's record.
const BUILD_ASK = {
  'job.starts': 'Ask what starts this job today: what happens that means someone has to do it.',
  'job.takes': 'Ask what goes into it: what the person doing it needs in front of them.',
  'job.who': "Ask who does this job today. If they are not on the board yet, add them to people in the owner's words first.",
  'job.rules': "Ask what rules the job follows. If the owner says there are none, add job.rules to the record's none list.",
  'job.exceptions': "Ask which cases are handled differently. If the owner says there are none, add job.exceptions to the record's none list.",
  'job.good': 'Ask what a good result looks like.',
  change: 'Ask what the smallest change is that could move this, with no proposal of yours in the question. Only if the owner has none, propose one in plain words and ask yes or no. The record takes the change itself, in words: when they say yes to yours, write your proposal as the change, never their yes.',
  'proof.measure': "Ask what they will count to know it worked, which record of theirs the count comes from, the dates it covers, and the count. It is their own count, not the figure from Price. If they have not counted yet, write what they will count and where, and add proof.measure to the record's open list.",
  'proof.better': 'Ask what result would count as better.',
  'proof.quality': 'Ask for one thing that must not get worse because of the change.',
  'fit.runs': 'Ask where this work will run: a ChatGPT workspace, a ChatGPT project, a custom GPT, a Claude artifact, a Claude app, a scheduled job, or a handoff the owner runs. Write the one they choose in runs and what they call that place in where.',
  'fit.review': 'Ask where the owner will look at the work before it goes anywhere.',
  'fit.alone': 'Ask whether any part may run without the owner looking first. Nothing does until they say so: write nothing, unless they name a thing and say yes to it.',
  'fit.exception': 'Ask how a case the work cannot handle reaches a person, and who that person is.',
  'fit.pause': 'Ask how the owner stops it if something looks wrong.',
  'fit.approver': 'Ask who may approve the first live run. Take only a person the owner names in answer to this question. Never name one yourself, not even the owner.',
  'rehearsal.copy': 'Ask what copy the rehearsal can run on, so nothing real is touched.',
  // C2 fix pass 2 (ruling 9, item 2): the two cases are kinds of case, in words
  'rehearsal.normal': 'Ask the owner for one normal case to rehearse: a kind of case in their own words, not a file. If they already named one, use it.',
  'rehearsal.exception': 'Ask the owner for one exception to rehearse: a kind of case in their own words, not a file. If they already named one, use it.',
};
const NOT_ASKED_YET = " If they have not asked yet, add job.confirmed to the record's open list and go on: the first live run waits for it.";
const BUILD_MARK_ASK = {
  confirmedOwner: () => 'Read the job back as it is written and ask the owner whether it is right. Only a yes marks it confirmed.' + NOT_ASKED_YET,
  confirmedOther: (who) => 'Read the job back as it is written and ask the owner whether ' + who + ' agrees it is right. Only a yes marks it confirmed.' + NOT_ASKED_YET,
  confirmedOpen: () => 'The job cannot be confirmed until the board says who does it. Ask who does this job, or leave it open and go on.',
  // C2 fix pass 1 (ruling 4): with the three parts and a counted measure, the rehearsal is run and shown before the yes is asked
  shown: () => 'Run the rehearsal now, on the copy. Put what the work would make for the normal case and for the exception in your reply, in full, and ask the owner whether they accept the rehearsal. Send nothing more to build_pick until they have answered: they have seen it only if it is in your reply. After they answer, send the board with what you showed for each in rehearsal.shown (its opening, if it is long), and with the accepted mark only if they said yes. If you cannot open the copy, never make a case up. Ask the owner to paste one normal case and one exception from it, with anything private taken out, and run the work on those. If they have none to paste, show the work on each case as they described it, write [not given] for every detail you were not given, and say that you did.',
  // C2 fix pass 2 (ruling 9, item 1): the showing must reach the owner, not only the record
  acceptedShown: () => 'Put what the work made for the normal case and for the exception in front of the owner now, in this reply, in full. Then ask whether they accept the rehearsal as shown. Only a yes marks it accepted.',
  acceptedMeasureOpen: (record) => 'The rehearsal cannot be accepted until the starting measure is counted. Ask the owner for the count from ' + record + '. If they do not have it yet, stop here: the record waits for the count.',
  acceptedCaseOpen: () => 'The rehearsal cannot be accepted until it has a normal case and an exception. Ask the owner for the one that is missing, or stop here.',
  live: (approver) => 'The record is rehearsed. The first live run is made together with Andrew and ' + approver + '. Do not mark it here.',
  liveApproverOpen: () => 'The record is rehearsed. The first live run is made together with Andrew, once the owner has said who may approve it. Do not mark it here.',
  // not among the planner's words: a record whose first live run is marked (made with Andrew, never in a conversation)
  done: () => 'The first live run is marked. Nothing is left to ask in Build.',
};
// the one question Build asks next: the first approved pick in the board's order whose record is not rehearsed, its first part not said,
// open or none, with the job's confirmation after the job's parts and, after the rest, the rehearsal run and shown (once the starting
// measure is counted), then its acceptance; once every approved
// pick is rehearsed, the first live run, which is not marked here. { pick, part, words }; part is absent when nothing is left.
function askBuild(b) {
  const picks = listOf(b && b.picks).filter((k) => k.label === 'approved' && typeof k.id === 'string');
  if (!picks.length) return { words: 'Pick first: no pick on the board is approved yet.' };
  const people = listOf(b && b.people);
  const box = (id) => people.find((x) => x.id === id);
  for (const k of picks) {
    const r = isObject(k.build) ? k.build : {}, open = Array.isArray(r.open) ? r.open : [];
    const lacking = buildLacks(r), first = (from, to) => BUILD_PARTS.slice(from, to).find((p) => lacking.includes(p));
    let p = first(0, 6);
    if (p) return { pick: k.id, part: p, words: BUILD_ASK[p] };
    if (!partOf(r, 'job.confirmed') && !open.includes('job.confirmed')) {
      const who = partOf(r, 'job.who'), bx = typeof who === 'string' ? box(who) : null;
      return { pick: k.id, part: 'job.confirmed', words: !bx ? BUILD_MARK_ASK.confirmedOpen() : bx.kind === 'you' ? BUILD_MARK_ASK.confirmedOwner() : BUILD_MARK_ASK.confirmedOther(bx.label) };
    }
    p = first(6);
    if (p) return { pick: k.id, part: p, words: BUILD_ASK[p] };
    if (!partOf(r, 'rehearsal.accepted')) {
      const m = partOf(r, 'proof.measure');
      if (measureWhole(m) && saidPart(r, 'rehearsal.normal') && saidPart(r, 'rehearsal.exception') && !SHOWN_CASES.every((c) => shownText(r, c))) return { pick: k.id, part: 'rehearsal.shown', words: BUILD_MARK_ASK.shown() };
      const words = !measureWhole(m) ? BUILD_MARK_ASK.acceptedMeasureOpen(isObject(m) && isText(m.record) && m.record ? m.record : 'their own records') : !saidPart(r, 'rehearsal.normal') || !saidPart(r, 'rehearsal.exception') ? BUILD_MARK_ASK.acceptedCaseOpen() : BUILD_MARK_ASK.acceptedShown();
      return { pick: k.id, part: 'rehearsal.accepted', words };
    }
  }
  for (const k of picks) {
    if (k.build.live) continue;
    const ap = partOf(k.build, 'fit.approver'), bx = typeof ap === 'string' ? box(ap) : null;
    return { pick: k.id, part: 'live', words: bx ? BUILD_MARK_ASK.live(bx.label) : BUILD_MARK_ASK.liveApproverOpen() };
  }
  return { pick: picks[0].id, words: BUILD_MARK_ASK.done() };
}
const ASK = { steps: (t) => 'Ask what work is done in ' + t + '.', who: (t) => 'Ask who does the ' + t + ' work.', on: (t) => 'Ask what the ' + t + ' work runs on.', pains: (t) => 'Ask what hurts in ' + t + '.' };
// the one question a move says to ask next, in fixed words (with the board's own words where it names a pain or a pick)
export function ask(b, move) {
  if (move === 'build') return askBuild(b);
  if (move === 'count' || move === 'keep') return askCountKeep(b, move);
  const L = lacks(b), pains = listOf(b && b.pains), picks = listOf(b && b.picks);
  const words = (id) => { const p = pains.find((x) => x.id === id); return p ? p.words : id; };
  if (move === 'map') {
    // boxes the owner already gave (in the tray, from an earlier board) are placed first, one at a time (review, M7)
    const trayBox = listOf(b && b.tray && b.tray.lanes).reduce((a, l) => a.concat(listOf(l.nodes)), [])[0];
    if (trayBox) return { tray: trayBox.id, words: 'Place the boxes in the tray first, one at a time: ask the owner which of the five columns "' + trayBox.label + '" belongs in.' };
    const TOP = { name: "Ask the business's name.", what: 'Ask what the business does.', where: 'Ask where the business works.' };
    if (L.top.length) return { part: L.top[0], words: TOP[L.top[0]] };
    for (const c of COLUMNS) if (L.columns[c.key].length) { const x = L.columns[c.key][0]; return { column: c.key, part: x, words: ASK[x](c.title) }; }
    return { words: 'Every column is mapped. Ask whether anything else hurts, then price the pains.' };
  }
  if (move === 'price') {
    const p = L.pains[0];
    // W7 fix pass 2: Pick's first question rides on Price's answer, since the AI goes from price_pains to pick_builds with its
    // proposal already on the board and never sees Pick's own question with no pick (14 proposed the biggest figure, unasked)
    // W7 fix pass 3: every pain, open ones too, once one has a number (16's worst pain had none and was not in the list)
    const pq = !picks.length && pains.length > 1 && pains.some((x) => figure(x).label !== 'open') ? ask(b, 'pick').words : '';
    const then = pq ? { then: pq } : {};
    if (p) return { pain: p.pain, words: p.what === 'an open factor' ? 'Ask for the part of "' + words(p.pain) + '" that is still open, as a number the owner gives.' : 'Ask what "' + words(p.pain) + '" costs, as a number the owner gives, or its parts.', ...then };
    return { words: 'Every pain has a figure. Show the owner the sums.', ...then };
  }
  const order = rank(b).reduce((a, g) => a.concat(g.picks), []);
  const next = order.map((id) => picks.find((k) => k.id === id)).find((k) => k && k.label !== 'approved');
  if (next) return { pick: next.id, words: 'Ask the owner yes or no to "' + next.what + '".' };
  // W7 review of fix pass 1: before the first pick, with more than one pain to pick for, the server does not name one by board order;
  // it asks which hurts most, so the method's "the worst first" and the server's question agree.
  // W7 fix pass 3: the list is every pain on the board, with a number or open: the owner may pick for a pain not priced yet
  if (!picks.length && pains.length > 1) return { words: 'Ask the owner which of these hurts most: ' + pains.map((p) => '"' + p.words + '"').join(', or ') + '. Then propose one thing to build for that one, and ask yes or no.' };
  if (L.picks.length) return { pain: L.picks[0], words: 'Propose one thing to build for "' + words(L.picks[0]) + '", and ask the owner yes or no.' };
  const units = rank(b).filter((g) => g.unit !== null).map((g) => g.unit);
  if (units.length > 1 && !(b && b.objective)) return { words: 'Ask which matters most to the owner: ' + units.join(', or ') + '.' };
  return { words: 'Nothing is left to pick.' };
}
// what every move does to a board first: a /1 board upgraded, a missing list or column added empty, the text of names, labels,
// notes, words, whys and units trimmed with single spaces (never a text a claim is keyed by), an id made for a box, pain or pick that has none, and a column naming one id twice keeping it once. Nothing that
// holds words is dropped, merged or reworded. A new board; the one given is not changed.
export function clean(b) {
  // a board with no format and no rows is a new board being started in this format (an empty one is {}), not a /1 board
  const fresh = b && typeof b === 'object' && !Array.isArray(b) && b.format === undefined && !own(b, 'lanes');
  const out = fresh ? Object.assign(copy(b), { format: FORMAT }) : upgrade(b);
  if (!out || typeof out !== 'object') return out;
  const TEXT = ['name', 'what', 'where', 'objective', 'label', 'note', 'words', 'why', 'unit'];   // never a claim's key (a row's title, next, stays)
  const tidy = (o) => { if (Array.isArray(o)) { o.forEach(tidy); return; } if (!o || typeof o !== 'object') return; for (const k of Object.keys(o)) { if (typeof o[k] === 'string' && TEXT.includes(k)) o[k] = o[k].trim().replace(/[ \t]+/g, ' '); else if (o[k] && typeof o[k] === 'object' && k !== 'claims' && k !== 'carry') tidy(o[k]); } };
  for (const k of ['name', 'what', 'where']) if (typeof out[k] !== 'string') out[k] = '';
  if (!out.columns || typeof out.columns !== 'object' || Array.isArray(out.columns)) out.columns = {};
  for (const c of COLUMNS) {
    if (!own(out.columns, c.key) || !out.columns[c.key] || typeof out.columns[c.key] !== 'object') out.columns[c.key] = { steps: [], who: [], on: [] };
    const col = out.columns[c.key];
    for (const f of ['steps', 'who', 'on']) if (!Array.isArray(col[f])) col[f] = [];
    for (const f of ['who', 'on']) col[f] = col[f].filter((id, i, a) => a.indexOf(id) === i);
  }
  for (const k of ['people', 'things', 'pains', 'picks', 'links', 'next', 'stays']) if (!Array.isArray(out[k])) out[k] = [];
  // review of fix pass 5: a pain the owner names later in a column marked unknown replaces the mark (the mark holds no words)
  for (const c of COLUMNS) { const col = out.columns[c.key]; if (Array.isArray(col.unknown) && col.unknown.includes('pains') && out.pains.some((p) => p && p.column === c.key)) { col.unknown = col.unknown.filter((x) => x !== 'pains'); if (!col.unknown.length) delete col.unknown; } }
  tidy(out);
  const used = new Set();
  const boxes = [];
  for (const c of COLUMNS) boxes.push(...listOf(out.columns[c.key].steps));
  boxes.push(...listOf(out.people), ...listOf(out.things));
  const all = boxes.concat(listOf(out.pains), listOf(out.picks));
  for (const x of all) if (typeof x.id === 'string' && x.id) used.add(x.id);
  // an id the server makes carries no words: a letter for what it names and a number (review, M5)
  const make = (letter) => { let i = 1; while (used.has(letter + i)) i++; used.add(letter + i); return letter + i; };
  for (const x of boxes) if (typeof x.id !== 'string' || !x.id) x.id = make('b');
  for (const x of listOf(out.pains)) if (typeof x.id !== 'string' || !x.id) x.id = make('p');
  for (const x of listOf(out.picks)) if (typeof x.id !== 'string' || !x.id) x.id = make('k');
  // C2: a later answer replaces an earlier mark. A pick turned back to proposed keeps its record's words and loses its yes marks (they
  // hold no words); a part said (a measure counted, a confirmation given) leaves open and none: said wins. Nothing else is changed.
  for (const k of listOf(out.picks)) {
    const r = k.build;
    if (!isObject(r)) continue;
    if (k.label !== 'approved') { if (isObject(r.job)) delete r.job.confirmed; if (isObject(r.rehearsal)) delete r.rehearsal.accepted; delete r.live; }
    // C2 ruling 8: what the rehearsal showed may be a draft of several lines; every run of spaces, tabs and line breaks in it is folded
    // into one space and it is trimmed, so it is taken as one line with its words unchanged
    const sh = isObject(r.rehearsal) ? r.rehearsal.shown : null;
    if (isObject(sh)) for (const c of Object.keys(sh)) if (typeof sh[c] === 'string') sh[c] = sh[c].replace(/\s+/g, ' ').trim();
    for (const f of ['open', 'none']) if (Array.isArray(r[f])) { r[f] = r[f].filter((p, i, a) => a.indexOf(p) === i && !(typeof p === 'string' && saidPart(r, p))); if (!r[f].length) delete r[f]; }
    // C3: counts, repairs and proofs get an id the server makes (c1, r1, p1) when they have none; a pick not approved keeps no owner check and
    // no showing (they hold no words of the owner's); a showing of several lines is folded into one; a part said leaves open and none
    for (const list of ['counts', 'repairs', 'proofs']) {
      if (!Array.isArray(r[list])) continue;
      const letter = list[0];
      for (const x of r[list]) {
        if (!isObject(x)) continue;
        if (typeof x.id !== 'string' || !x.id) { const usedIds = new Set(r[list].map((y) => y && y.id)); let i = 1; while (usedIds.has(letter + i)) i++; x.id = letter + i; }
        if (k.label !== 'approved') { delete x.checked; if (isObject(x.example)) delete x.example.shown; }
        if (isObject(x.example) && typeof x.example.shown === 'string') x.example.shown = x.example.shown.replace(/\s+/g, ' ').trim();
        if (Array.isArray(x.open)) { x.open = x.open.filter((p, i, a) => a.indexOf(p) === i && !(typeof p === 'string' && saidCK(x, p))); if (!x.open.length) delete x.open; }
        if (Array.isArray(x.none) && Array.isArray(x.changed) && x.changed.length) { x.none = x.none.filter((p) => p !== 'changed'); if (!x.none.length) delete x.none; }
      }
    }
  }
  return out;
}

// Money and units as an owner reads them, the one way for the drawing and the server's words (review, M1 to M3): a leading
// currency sign goes before the number ("$600 a week"); with no number, the sign is said as a word ("dollars a month").
const MONEY = { '$': 'dollars', '€': 'euros', '£': 'pounds' };
export function amount(n, unit) {
  const u = typeof unit === 'string' ? unit.trim() : '', m = /^([$€£])\s*(.*)$/.exec(u), num = typeof n === 'number' ? n.toLocaleString('en-US') : String(n);
  return (m ? m[1] + num + (m[2] ? ' ' + m[2] : '') : num + (u ? ' ' + u : '')) + hoursWords(n, u);
}
// W7 fix pass 3: a figure in minutes, 120 or more, is said with its hours as well, worked out here once, so the AI never converts it
// itself (15 and 17 said "23 hours" and "60 hours" of their own): { h, m } in whole minutes, or null.
export function hoursOf(n, unit) {
  const u = typeof unit === 'string' ? unit.trim() : '';
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 120 || !/^minutes?\b/i.test(u)) return null;
  const all = Math.round(n);
  return { h: Math.floor(all / 60), m: all % 60 };
}
function hoursWords(n, unit) {
  const x = hoursOf(n, unit);
  return x ? ' (' + x.h.toLocaleString('en-US') + ' hours' + (x.m ? ' ' + x.m + (x.m === 1 ? ' minute' : ' minutes') : '') + ')' : '';
}
export function unitWords(unit) {
  const u = typeof unit === 'string' ? unit.trim() : '', m = /^([$€£])\s*(.*)$/.exec(u);
  return m ? MONEY[m[1]] + (m[2] ? ' ' + m[2] : '') : u;
}

// The shape of a board in this format, as a JSON schema, for the tools that take one (the server's moves): built from the
// format's own lists, so a model that has never seen a board can write one.
const LINE = { type: 'string', description: "The owner's words, one line." };
const MARK_SCHEMA = { type: 'object', description: 'A yes: by is the id of the box in people who gave it. Leave on out and the server writes the date.', properties: { by: { type: 'string' }, on: { type: 'string', description: 'YYYY-MM-DD' } }, required: ['by'], additionalProperties: false };
const SHOWN_LINE = { type: 'string', maxLength: SHOWN_MAX, description: 'What the work made for this case, one line.' };
const SIDE_SCHEMA = { type: 'object', properties: { counts: LINE, n: { type: 'number' }, of: { type: 'number', description: "Only when the owner said this number out of a whole of its own. Never the count's volume or another side's total." }, unit: LINE }, required: ['counts', 'n', 'unit'], additionalProperties: false };
const EXAMPLE_SCHEMA = { type: 'object', description: 'ref names the known example. shown is what running it again made, as it was put in front of the owner: send it only with checked, after the owner said yes.', properties: { ref: LINE, shown: SHOWN_LINE }, additionalProperties: false };
const BUILD_SCHEMA = {
  type: 'object',
  description: "Build's record for an approved pick, written one answer at a time with build_pick. Every part is optional.",
  properties: {
    job: { type: 'object', properties: { starts: LINE, takes: LINE, who: { type: 'string', description: 'The id of a box in people.' }, rules: { type: 'array', items: LINE }, exceptions: { type: 'array', items: LINE }, good: LINE, confirmed: MARK_SCHEMA }, additionalProperties: false },
    change: LINE,
    proof: { type: 'object', properties: { measure: { type: 'object', description: "The owner's own count, from a record of theirs, over dates they name. Never a figure from Price.", properties: { counts: LINE, record: LINE, from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' }, n: { type: 'number' }, of: { type: 'number' }, unit: LINE }, additionalProperties: false }, better: LINE, quality: LINE, wants: { type: 'string', enum: ['higher', 'lower'], description: "Which way is better for the starting measure's number, in the owner's own answer. Never your reading of it." } }, additionalProperties: false },
    fit: { type: 'object', properties: { runs: { type: 'string', enum: RUNS }, where: LINE, review: LINE, alone: { anyOf: [{ type: 'string', enum: ['nothing'] }, { type: 'object', properties: { words: LINE, yes: MARK_SCHEMA }, required: ['words', 'yes'], additionalProperties: false }] }, exception: LINE, pause: LINE, approver: { type: 'string', description: 'The id of a box in people.' } }, additionalProperties: false },
    rehearsal: { type: 'object', properties: { copy: LINE, normal: LINE, exception: LINE, shown: { type: 'object', description: 'What the work made for each case in the rehearsal, as it was shown to the owner (its opening, if it is long). These are your words, not the owner\'s.', properties: { normal: SHOWN_LINE, exception: SHOWN_LINE }, additionalProperties: false }, accepted: MARK_SCHEMA }, additionalProperties: false },
    live: MARK_SCHEMA,
    counts: { type: 'array', maxItems: CK_LIMITS.counts, description: 'Count: the starting measure counted again, one entry per window, written with count_pick. An entry holds only what was counted; the server works out the comparison.', items: { type: 'object', properties: { id: { type: 'string', description: 'Lowercase letters and digits. Leave it out and the server makes one. Send an id again to replace that count.' }, from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' }, n: { type: 'number' }, of: { type: 'number', description: 'Only when the starting measure is a share.' }, unit: LINE, counts: LINE, record: LINE, volume: { type: 'object', properties: { n: { type: 'number' }, unit: LINE }, required: ['n', 'unit'], additionalProperties: false }, changed: { type: 'array', items: LINE }, adoption: SIDE_SCHEMA, exceptions: SIDE_SCHEMA, quality: SIDE_SCHEMA, open: { type: 'array', items: { type: 'string', enum: COUNT_OPEN } }, none: { type: 'array', items: { type: 'string', enum: ['changed'] } } }, additionalProperties: false } },
    repairs: { type: 'array', maxItems: CK_LIMITS.repairs, description: 'Keep: what broke and how it was fixed, written with keep_pick.', items: { type: 'object', properties: { id: { type: 'string' }, found: { type: 'string', description: 'YYYY-MM-DD' }, failed: LINE, paused: { type: 'boolean', description: 'Whether the work was paused while it was fixed. The owner says.' }, fix: LINE, example: EXAMPLE_SCHEMA, checked: MARK_SCHEMA, open: { type: 'array', items: { type: 'string', enum: REPAIR_PARTS.concat([RERUN_OPEN]) } } }, additionalProperties: false } },
    proofs: { type: 'array', maxItems: CK_LIMITS.proofs, description: 'Keep: the work proved again after a policy, a tool or the model changed, written with keep_pick.', items: { type: 'object', properties: { id: { type: 'string' }, after: { type: 'string', enum: AFTERS }, what: LINE, example: EXAMPLE_SCHEMA, checked: MARK_SCHEMA, open: { type: 'array', items: { type: 'string', enum: PROOF_PARTS.concat([RERUN_OPEN]) } } }, additionalProperties: false } },
    keep: { type: 'object', properties: { where: LINE }, additionalProperties: false, description: 'Where the last working procedure is kept.' },
    open: { type: 'array', items: { type: 'string', enum: BUILD_OPEN }, description: 'The parts the owner does not know yet, or asked to leave open.' },
    none: { type: 'array', items: { type: 'string', enum: BUILD_NONE }, description: 'job.rules or job.exceptions, when the owner said there are none.' },
  },
  additionalProperties: false,
};
const BOX_SCHEMA = { type: 'object', properties: { id: { type: 'string', description: 'Lowercase letters and digits, at most 24, unique on the board. Leave it out and the server makes one.' }, label: { type: 'string', description: "The owner's words, one line." }, kind: { type: 'string', enum: KINDS }, note: { type: 'string' }, mark: { type: 'string', enum: MARKS }, unknown: { type: 'boolean' } }, required: ['label', 'kind', 'note', 'mark', 'unknown'], additionalProperties: false };
export const SCHEMA = {
  type: 'object',
  description: 'A board in ' + FORMAT + '. Start a new one as {} and send back the whole board each move returns.',
  properties: {
    format: { type: 'string', enum: [FORMAT] },
    name: { type: 'string' }, what: { type: 'string' }, where: { type: 'string' }, objective: { type: 'string' },
    columns: { type: 'object', description: 'The five columns, always all five: ' + COLUMNS.map((c) => c.key + ' (' + c.title + ')').join(', ') + '.', properties: Object.fromEntries(COLUMNS.map((c) => [c.key, { type: 'object', properties: { steps: { type: 'array', items: BOX_SCHEMA, description: 'The work: boxes of kind step.' }, who: { type: 'array', items: { type: 'string' }, description: 'Ids of boxes in people.' }, on: { type: 'array', items: { type: 'string' }, description: 'Ids of boxes in things.' }, none: { type: 'array', items: { type: 'string', enum: PARTS }, description: 'Parts the owner said this column has none of.' }, unknown: { type: 'array', items: { type: 'string', enum: UNKNOWN_PARTS }, description: 'pains, when the owner does not know whether anything hurts in this column. Never beside none.' } }, additionalProperties: false }])), additionalProperties: false },
    people: { type: 'array', items: BOX_SCHEMA, description: 'Boxes of kind you (the owner, once) or person.' },
    things: { type: 'array', items: BOX_SCHEMA, description: 'Boxes of kind thing: what the work runs on.' },
    pains: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, column: { type: 'string', enum: COLUMNS.map((c) => c.key) }, words: { type: 'string', description: "The owner's words." }, outcome: { type: 'string', enum: OUTCOMES }, figure: { type: 'object', description: 'Either { label: "said", n, unit } for a number the owner gave, { label: "open", unit } when they do not know it, or { unit, working: [2 to 4 factors, each { n, unit, label: "said" } or { unit, label: "open" }] } for a number the owner gave in parts: the server multiplies.', properties: { label: { type: 'string', enum: FIGURES }, n: { type: 'number' }, unit: { type: 'string' }, working: { type: 'array', items: { type: 'object', properties: { n: { type: 'number' }, unit: { type: 'string' }, label: { type: 'string', enum: ['said', 'open'] } }, required: ['unit', 'label'], additionalProperties: false } } }, additionalProperties: false }, box: { type: 'string' } }, required: ['column', 'words', 'outcome', 'figure'], additionalProperties: false } },
    picks: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, pain: { type: 'string', description: 'The id of the pain it lifts.' }, what: { type: 'string', maxLength: LIMITS2.text, description: 'What would be built, in words only, with no digit and no amount: the server works out what it lifts from the pain\'s own figure.' }, why: { type: 'string', maxLength: LIMITS2.text, description: 'Why it lifts that pain, in words only, with no digit and no amount.' }, label: { type: 'string', enum: PICKS }, build: BUILD_SCHEMA }, required: ['pain', 'what', 'why', 'label'], additionalProperties: false } },
    links: { type: 'array', items: { type: 'object', description: 'How work passes from one box to another, in the owner\'s words.', properties: { from: { type: 'string', description: 'The id of the box that hands the work on.' }, to: { type: 'string', description: 'The id of the box that picks it up.' }, label: { type: 'string', description: "The owner's words." }, mark: { type: 'string', enum: MARKS } }, required: [...LINK], additionalProperties: false } }, next: { type: 'array', items: { type: 'string' } }, stays: { type: 'array', items: { type: 'string' } },
    tray: { type: 'object', description: 'What an earlier board held that is not placed yet. Place it into the columns; never invent it.' }, claims: { type: 'object' }, carry: { type: 'object' },
  },
  additionalProperties: false,
};
