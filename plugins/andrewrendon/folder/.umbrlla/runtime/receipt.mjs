// U4.3: the receipt and the read-back (spec 4.6). One line per entry, one file per line, in receipts/, never rewritten.
//
//   begin(dir, effect, { markers })  before the call: writes an 'unknown' line and returns its id. effect: { job, version, key,
//                                    tool, op, target (a pointer, never customer words), idem (the call's own key with the provider) }.
//                                    Refused while the job has an effect still unknown. If the same idem is already done, writes
//                                    nothing and returns { already: id }: one effect, never two.
//   settle(dir, id, readBack, opts)  after reading the provider back: readBack { found: true|false, ref, status }. found with the
//                                    provider's ref is 'done'; not found is 'failed'. Nothing else settles an effect.
//   verify(dir)                      walks the chain: each file carries the sha256 of the one before it. { ok, files, broken }
//   state(dir)                       each effect's latest state, by id.
//   report(dir, job)                 the numbers finish_job already takes, and nothing else.
//   markersFrom(truth)               the words of a business's truth file no receipt may carry (amounts, rates, phones, names).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const sha = (s) => 'sha256:' + createHash('sha256').update(s).digest('hex');
const NAME = /^(\d{6})\.json$/;
const files = (dir) => { try { return readdirSync(dir).filter((f) => NAME.test(f)).sort(); } catch { return []; } };
// A pointer or a provider's reference: one word with no spaces, like gmail:thread/abc or msg_0042. Never a sentence.
const POINTER = /^[A-Za-z0-9][A-Za-z0-9:/._#@+-]{0,199}$/;
const CODE = /^[a-z][a-z0-9_-]{0,39}$/;

// The same reading of a truth file as dev/scan-facts.mjs (which runs a database export when it is loaded, so it cannot be imported):
// its amounts, rates and phone numbers, and its capitalised names longer than three letters.
// STOP is scan-facts.mjs's own list of ordinary capitalised words, copied as it stands on 2026-12-03.
const STOP = new Set(['The', 'No', 'Yes', 'Only', 'Not', 'From', 'With', 'About', 'Each', 'Every', 'Four', 'Two', 'Ten', 'Never', 'Decided', 'Fully', 'Mowing', 'Monday', 'Tuesday', 'Tuesdays', 'Wednesday', 'Thursday', 'Thursdays', 'Friday', 'Saturday', 'Sundays', 'March', 'January', 'February', 'September', 'October', 'December', 'Jobs', 'Time', 'Keep', 'In', 'At', 'Up', 'Google', 'Calendar', 'Crew', 'Short', 'Plain', 'Restaurants', 'Revit', 'Within', 'Net', 'Construction', 'Schematic', 'Interiors', 'Residential', 'Commercial', 'Rosa,', 'Cedar', 'Ridge', 'Meridian', 'Architecture', 'Studio', 'Office', 'Online', 'CPA', 'HOA', 'AIA', 'Connecticut', 'New', 'York']);
export function markersFrom(truth) {
  const out = new Set();
  const trim = (s) => s.replace(/[.,]+$/, '');
  for (const f of truth?.facts || []) {
    const a = String(f.a || '');
    for (const m of a.match(/\$[\d,]+|\d+(\.\d+)?%|\d{3}-\d{4}/g) || []) out.add(trim(m));
    for (const m of a.match(/\b[A-Z][a-z]+(?: [A-Z][a-z.&]+)*/g) || []) for (const w of [m, ...m.split(' ')].map(trim)) if (!STOP.has(w) && w.length > 3) out.add(w);
  }
  if (truth?.business?.owner) out.add(truth.business.owner);
  return [...out];
}

function carried(entry, markers) {
  const text = JSON.stringify(entry);
  return (markers || []).find((m) => m && new RegExp(`(^|[^A-Za-z0-9])${m.replace(/[.*+?^${}()|[\]\\$]/g, '\\$&')}($|[^A-Za-z0-9])`).test(text));
}

function append(dir, entry, markers) {
  const hit = carried(entry, markers);
  if (hit) throw new Error(`receipt refused: it carries "${hit}" from the business's own records; a receipt holds pointers only`);
  mkdirSync(dir, { recursive: true });
  const fs = files(dir);
  const last = fs[fs.length - 1];
  const n = last ? Number(NAME.exec(last)[1]) + 1 : 1;
  const prev = last ? sha(readFileSync(join(dir, last))) : null;
  const body = JSON.stringify({ n, prev, ...entry }) + '\n';
  writeFileSync(join(dir, String(n).padStart(6, '0') + '.json'), body, { flag: 'wx' });
  return n;
}

const read = (dir) => files(dir).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));

export function state(dir) {
  const effects = new Map();
  for (const e of read(dir)) {
    if (e.kind === 'begin') effects.set(e.id, { ...e, state: 'unknown' });
    else if (e.kind === 'settle' && effects.has(e.id)) Object.assign(effects.get(e.id), { state: e.state, ref: e.ref, readBack: e.readBack });
  }
  return effects;
}

export function begin(dir, effect, { markers } = {}) {
  const { job, version, key, tool, op, target, idem } = effect || {};
  for (const [k, v] of Object.entries({ job, version, key, tool, op, target, idem })) if (typeof v !== 'string' || !POINTER.test(v)) throw new Error(`receipt refused: ${k} must be a pointer or a code, one word`);
  const all = [...state(dir).values()];
  const open = all.find((e) => e.job === job && e.state === 'unknown');
  if (open) throw new Error(`receipt refused: effect ${open.id} of job ${job} is still unknown; settle it against the provider first`);
  const done = all.find((e) => e.idem === idem && e.state === 'done');
  if (done) return { already: done.id };
  const id = `${job}:${idem}:${all.filter((e) => e.idem === idem).length + 1}`;
  append(dir, { kind: 'begin', id, job, version, key, tool, op, target, idem, state: 'unknown' }, markers);
  return { id };
}

export function settle(dir, id, readBack, { markers } = {}) {
  const e = state(dir).get(id);
  if (!e) throw new Error(`receipt refused: no effect ${id}`);
  if (e.state !== 'unknown') throw new Error(`receipt refused: effect ${id} is already ${e.state}`);
  if (!readBack || typeof readBack.found !== 'boolean') throw new Error('receipt refused: an effect is settled only by what the provider says when read back');
  if (readBack.found && (typeof readBack.ref !== 'string' || !POINTER.test(readBack.ref))) throw new Error("receipt refused: done needs the provider's own reference");
  const status = readBack.status ?? (readBack.found ? 'found' : 'not-found');
  if (!CODE.test(status)) throw new Error('receipt refused: what the provider said is kept as a short code');
  const st = readBack.found ? 'done' : 'failed';
  append(dir, { kind: 'settle', id, state: st, ref: readBack.found ? readBack.ref : null, readBack: { found: readBack.found, status } }, markers);
  return { id, state: st };
}

export function verify(dir) {
  const fs = files(dir);
  let prev = null;
  for (let i = 0; i < fs.length; i++) {
    let e;
    const raw = readFileSync(join(dir, fs[i]));
    try { e = JSON.parse(raw); } catch { return { ok: false, files: fs.length, broken: fs[i], why: 'not a receipt' }; }
    if (e.n !== i + 1 || fs[i] !== String(i + 1).padStart(6, '0') + '.json') return { ok: false, files: fs.length, broken: fs[i], why: 'a receipt is missing or out of order' };
    if (e.prev !== prev) return { ok: false, files: fs.length, broken: fs[i - 1] ?? fs[i], why: 'the receipt before this one was changed' };
    prev = sha(raw);
  }
  return { ok: true, files: fs.length, broken: null, head: prev };
}

export function report(dir, job) {
  const es = [...state(dir).values()].filter((e) => e.job === job);
  const found = es.filter((e) => e.state === 'done').length;
  const open = es.filter((e) => e.state !== 'done').length;
  return {
    outcome: !es.length || !open ? 'done' : found ? 'partial' : 'failed',
    drafts_made: es.length,
    expected: es.length,
    found,
    problem: open ? 'other' : 'none',
  };
}
