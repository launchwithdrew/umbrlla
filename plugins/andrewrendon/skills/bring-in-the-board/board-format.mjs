// andrewrendon.board/1: the one format both boards share (M1.1). The front room's board, the installed board and the
// kit's own map for a business without a brain are all this shape. This file is kept byte for byte the same in the site
// (worker/board-format.mjs), the kit's server (server/board-format.mjs) and the plugin
// (plugin/skills/bring-in-the-board/board-format.mjs). No dependencies, no Worker APIs, nothing that touches a network.
//
// A board: name, what, where, objective (the owner's, in their words), pain, cost, next (open questions), stays (what a
// proposal leaves with them), lanes of boxes (each with an id that never changes) and links between boxes. Optional:
// claims, one per thing on the board, saying what it is, where it came from, when, and who confirmed it (with, where it
// applies, the boxes it disagrees with, the boxes it may be the same as, and whether it came in a carry and is not yet
// reconciled with the brain); and carry, the header of a board carried out of the front room. A box may name the job it belongs to (`job`, the kit's short name),
// so a job's numbers can be drawn beside it. Later things (a decision, the plan, a key, a count, a permission) live in
// their own homes and point at a box by its id; they never become a second format.

export const FORMAT = 'andrewrendon.board/1';
export const LABELS = ['said', 'estimate', 'shown', 'inferred', 'open', 'proposed', 'approved'];
export const HOLDS = ['ways in', 'people', 'work', 'places', 'steps'];
export const KINDS = ['you', 'person', 'step', 'thing'];
export const MARKS = ['none', 'hurts', 'lifted'];
export const LIMITS = { lanes: 12, nodes: 24, links: 96, list: 12, text: 240 };
const TOP = ['format', 'name', 'what', 'where', 'objective', 'lanes', 'links', 'pain', 'cost', 'next', 'stays', 'claims', 'carry'];
const LANE = ['title', 'holds', 'flow', 'nodes'];
const NODE = ['id', 'label', 'kind', 'note', 'mark', 'unknown', 'job'];
const LINK = ['from', 'to', 'label', 'mark'];
const CLAIM = ['is', 'source', 'date', 'by', 'says', 'conflicts', 'maybe', 'unreconciled', 'odd'];
// What a board carried out of the front room may say a thing is: what the visitor said, the front room's estimate from
// their figures, a question still open, or a proposal. Nothing carried is shown by a record, inferred or approved.
export const CARRIED = ['said', 'estimate', 'open', 'proposed'];
const CARRY = ['id', 'made', 'from'];
const DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/;

// The key of the claim about each thing on a board: by what the thing is, never by its place in a list.
export function claimKeys(b) {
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

// { ok, errors }: whether a board is in the format. It never changes the board.
export function validate(b) {
  const errors = [];
  const err = (m) => { if (errors.length < 40) errors.push(m); };
  // One line of plain text: no line break, tab or other control character anywhere (M1.1 review: a label that holds a
  // line break can forge the whiteboard document's own lines).
  const isText = (v) => typeof v === 'string' && v.length <= LIMITS.text && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(v);
  const only = (o, allowed, where) => { for (const k of Object.keys(o)) if (!allowed.includes(k)) err(where + ': unknown field ' + k); };
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { ok: false, errors: ['not a board'] };
  only(b, TOP, 'board');
  if (b.format !== undefined && b.format !== FORMAT) err('format is not ' + FORMAT);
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
    l.nodes.forEach((n, j) => {
      const nt = at + ' box ' + j;
      if (!n || typeof n !== 'object') return err(nt + ' is not a box');
      only(n, NODE, nt);
      if (typeof n.id !== 'string' || !/^[a-z0-9]{1,24}$/.test(n.id)) err(nt + ': id');
      else if (ids.has(n.id)) err(nt + ': id ' + n.id + ' twice'); else ids.add(n.id);
      if (!isText(n.label) || !n.label) err(nt + ': label');
      if (!KINDS.includes(n.kind)) err(nt + ': kind ' + n.kind);
      if (n.kind === 'you') you++;
      if (!isText(n.note)) err(nt + ': note');
      if (!MARKS.includes(n.mark)) err(nt + ': mark ' + n.mark);
      if (typeof n.unknown !== 'boolean') err(nt + ': unknown must be true or false');
      if (n.job !== undefined && !(typeof n.job === 'string' && /^[a-z0-9-]{1,48}$/.test(n.job))) err(nt + ': job');
    });
  });
  if (you > 1) err('the owner is on the board ' + you + ' times');
  if (!Array.isArray(b.links) || b.links.length > LIMITS.links) err('links must be a list of at most ' + LIMITS.links);
  else b.links.forEach((k, i) => {
    if (!k || typeof k !== 'object') return err('link ' + i + ' is not a link');
    only(k, LINK, 'link ' + i);
    if (!ids.has(k.from) || !ids.has(k.to) || k.from === k.to) err('link ' + i + ' must join two boxes on the board');
    if (!isText(k.label)) err('link ' + i + ': label');
    if (!MARKS.includes(k.mark)) err('link ' + i + ': mark');
  });
  if (b.claims !== undefined) {
    if (!b.claims || typeof b.claims !== 'object' || Array.isArray(b.claims)) err('claims must be a set');
    else {
      const keys = new Set(claimKeys(b));
      for (const [key, c] of Object.entries(b.claims)) {
        if (!keys.has(key)) { err('claim ' + key + ': nothing on the board by that key'); continue; }
        if (!c || typeof c !== 'object') { err('claim ' + key + ' is not a claim'); continue; }
        only(c, CLAIM, 'claim ' + key);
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
  }
  if (b.carry !== undefined) {
    const c = b.carry;
    if (!c || typeof c !== 'object') err('carry is not a header');
    else {
      only(c, CARRY, 'carry');
      if (typeof c.id !== 'string' || !/^[0-9a-f]{64}$/.test(c.id)) err('carry: id');
      if (typeof c.made !== 'string' || !DATE.test(c.made)) err('carry: made');
      if (!isText(c.from) || !c.from) err('carry: from');
    }
  }
  return { ok: !errors.length, errors };
}
