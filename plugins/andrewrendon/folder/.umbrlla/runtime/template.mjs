// umbrlla U6.2: the trade template and its grades (spec 4.7). Node built-ins only. No model, no network, no clock (today is passed in).
//   checkTemplate(dir, { facts, markers })   the problems with a template folder; empty when it is sound and holds no business's fact
//   grade(t, dir, today)                     the grade its records support, set against the grade it claims
//   apply(t, dir, board, picks)              what a board still has to answer, and which of the template's suggestions its picks take up
//   loadCases(dir, job)                      the template's practice cases for one suggestion (examples of good work; nothing is laid or replayed)
//   page(t, board, job, pickId)              the suggestion as a brain page the AI reads: the owner's own rules first, then the trade's (U6.4)
// A template is runtime/templates/<trade>/template.json (umbrlla.template/1) and cases/<job>/<id>.json. Amendment 12: a template
// suggests (what to ask, what usually pays, which tools fit); it sets up no job, and the host runs the work its own way.
import fs from 'node:fs';
import path from 'node:path';
import { BUILD_PARTS, buildSaid } from '../server/board-format.mjs';
import { listFiles } from './layout.mjs';
import { loadShelf, isDate } from './fit.mjs';

export function loadCases(dir, job) {
  if (!/^[a-z0-9][a-z0-9_-]{0,59}$/.test(String(job))) throw new Error(JSON.stringify(job) + ' is not a suggestion\'s name');
  const at = path.join(dir, 'cases', job), names = fs.existsSync(at) ? fs.readdirSync(at).filter((f) => f.endsWith('.json')).sort() : [];
  return names.map((f) => { const text = fs.readFileSync(path.join(at, f), 'utf8'); let data; try { data = JSON.parse(text); } catch { throw new Error(`cases/${job}/${f} is not JSON`); } if (data.id !== f.slice(0, -5)) throw new Error(`cases/${job}/${f}: its id is not its name`); return { id: data.id, text, data }; });
}

export const FORMAT = 'umbrlla.template/1';
export const GRADES = ['Drafted', 'Rehearsed', 'Used', 'Carried', 'Kept'];
export const MAY_SAY = { Drafted: 'We can scope this', Rehearsed: 'We can show it on examples', Used: 'It is in use', Carried: 'It repeats, under these conditions', Kept: 'Offered as a standing part of Care' };
// What a record may hold. Every field is a fixed word, a number, a date or a pointer: never a business's words or name (a business is a number).
const RECORD = { 'practice-run': ['model', 'copy', 'passed', 'of'], use: ['business', 'count_in'], carried: ['business', 'from_template_only', 'hours', 'exceptions'], kept: ['business', 'since', 'care', 'reproof'] };
const WORD = /^[A-Za-z0-9_.:#@\/=+~-]{1,80}$/;
const OK = { word: (v) => typeof v === 'string' && WORD.test(v), yes: (v) => v === true, int: (v) => Number.isInteger(v) && v >= 0, num: (v) => typeof v === 'number' && v >= 0, date: isDate, passed: (v) => v === 'passed' };
const TYPE = { model: 'word', copy: 'yes', passed: 'int', of: 'int', business: 'int', count_in: 'yes', from_template_only: 'yes', hours: 'num', exceptions: 'int', since: 'date', care: 'yes', reproof: 'passed', date: 'date', pointer: 'word' };
const days = (a, z) => (Date.parse(z) - Date.parse(a)) / 864e5;
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const BLANK = /\{\{(\w+)\}\}/g;
const partOf = (o, p) => p.split('.').reduce((v, k) => (isObj(v) ? v[k] : undefined), o);
export const loadTemplate = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'template.json'), 'utf8'));
export const recordProblems = (r) => {
  if (!isObj(r) || !RECORD[r.kind]) return ['a record has a kind: ' + Object.keys(RECORD).join(', ')];
  const keys = ['kind', 'date', 'pointer', ...RECORD[r.kind]], bad = Object.keys(r).filter((k) => !keys.includes(k)).map((k) => `${k} is not a field of a ${r.kind} record`);
  return bad.concat(keys.slice(1).filter((k) => !OK[TYPE[k]](r[k])).map((k) => `${k} is missing or is not a valid ${TYPE[k]}`));
};

// ---- grades: computed from the records, never declared ----
const need = {
  Rehearsed: 'a record of a passed practice run on a named model (kind practice-run: model, copy, passed equal to of, date, pointer)',
  Used: 'a record that one business took it into real use and its count is in (kind use: business, count_in, date, pointer)',
  Carried: 'a record that a second, unrelated business took it from the template alone, hours and exceptions recorded (kind carried: a business other than the one in use)',
  Kept: 'a record that it was under Care for a quarter, with a re-proof passed (kind kept: since at least 90 days before date, by a business that used or carried it)',
};
export function grade(t, dir, today) {
  const recs = (Array.isArray(t.records) ? t.records : []).filter((r) => !recordProblems(r).length && r.date <= today);
  const of = (k, f = () => true) => recs.filter((r) => r.kind === k && f(r));
  const used = of('use').map((r) => r.business), carried = of('carried', (r) => !used.includes(r.business)).map((r) => r.business);
  let drafted = null;
  try {
    const j = t.jobs || [], hold = (b, p) => typeof partOf(b, p) === 'string' && partOf(b, p);
    if (!j.length || !j.every((x) => hold(x.build, 'job.starts') && hold(x.build, 'job.takes') && hold(x.build, 'proof.measure.counts') && loadCases(dir, x.id).length)) drafted = 'a named job with its words, a count and practice cases';
    if (!(t.tools || []).length) drafted = 'the tools the job needs';
  } catch (e) { drafted = 'practice cases that load: ' + e.message; }
  const why = [drafted, of('practice-run', (r) => r.of > 0 && r.passed === r.of).length ? null : need.Rehearsed, of('use', (r) => r.count_in).length ? null : need.Used, carried.length ? null : need.Carried,
    of('kept', (r) => days(r.since, r.date) >= 90 && [...used, ...carried].includes(r.business)).length ? null : need.Kept];
  const earned = why.findIndex((w) => w) < 0 ? GRADES.length - 1 : why.findIndex((w) => w) - 1, claimed = GRADES.indexOf(t.claims);
  return { claimed: t.claims, earned: GRADES[earned] || null, effective: GRADES[Math.min(claimed, earned)] || null, markedDown: claimed > earned, missing: claimed > earned ? why[earned + 1] ? `${GRADES[earned + 1] || 'Drafted'} needs ${why[earned + 1]}` : null : null };
}
// Later text is checked against the table: it may not use words a higher grade has earned.
export const overSays = (text, effective) => GRADES.slice(GRADES.indexOf(effective) + 1).filter((g) => text.toLowerCase().includes(MAY_SAY[g].toLowerCase()));

// ---- the template is sound, and holds no business's fact ----
// A fact that is one lower-case word (a unit such as "requests") is a common word, not a business's own, and is left out of the search.
export function checkTemplate(dir, { facts = [], markers = [] } = {}) {
  const bad = [];
  let t; try { t = loadTemplate(dir); } catch (e) { return ['template.json cannot be read: ' + e.message]; }
  if (t.format !== FORMAT) bad.push('format is not ' + FORMAT);
  if (t.trade !== path.basename(dir)) bad.push('trade is not the folder name');
  if (!GRADES.includes(t.claims)) bad.push('claims is not one of ' + GRADES.join(', '));
  for (const q of t.questions || []) if (typeof q.ask !== 'string' || !q.ask.endsWith('?') || typeof q.part !== 'string') bad.push('a question must be a question and name the board part it fills: ' + JSON.stringify(q.ask));
  if (!(t.questions || []).length) bad.push('no questions');
  const shelf = loadShelf().tools;
  for (const x of t.tools || []) for (const o of x.ops || []) { const c = shelf[x.tool]?.ops?.[o]?.class; if (!c) bad.push(`tool ${x.tool} ${o} is not on the shelf`); else if (c === 'effect') bad.push(`tool ${x.tool} ${o} acts, and a template job only drafts`); }
  for (const j of t.jobs || []) {
    const text = JSON.stringify(j.build), used = new Set([...text.matchAll(BLANK)].map((m) => m[1])), named = Object.keys(j.blanks || {});
    if (!isObj(j.build) || Object.keys(j.build).some((k) => !['job', 'change', 'proof', 'fit', 'rehearsal'].includes(k))) bad.push(`${j.id}: its build record holds only job, change, proof, fit and rehearsal`);
    for (const n of named) if (!used.has(n) || ![...BUILD_PARTS, 'fit.where'].includes(j.blanks[n]) || !JSON.stringify(partOf(j.build, j.blanks[n]) ?? '').includes(`{{${n}}}`)) bad.push(`${j.id}: blank ${n} is not left where it says`);
    for (const n of used) if (!named.includes(n)) bad.push(`${j.id}: blank ${n} is not named`);
    try { if (!loadCases(dir, j.id).length) bad.push(j.id + ' has no practice cases'); } catch (e) { bad.push(e.message); }
  }
  for (const r of t.records || []) for (const p of recordProblems(r)) bad.push('record: ' + p);
  for (const f of listFiles(dir)) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const x of facts.filter((x) => !/^[a-z]+$/.test(x))) if (text.includes(x)) { bad.push(`${f} holds a business's fact: ${JSON.stringify(x)}`); break; }
    for (const m of markers) if (text.toLowerCase().includes(m.toLowerCase())) { bad.push(`${f} holds a marker of a business: ${JSON.stringify(m)}`); break; }
  }
  return bad;
}

// ---- applying it to a business: it asks and it checks; it never answers for the owner ----
const answered = (b, part) => { const k = part.split('.'), last = k.pop(), o = partOf(b, k.join('.')) ?? b, v = o[last]; return (Array.isArray(v) ? v.length > 0 : !!v) || (Array.isArray(o.none) && o.none.includes(last)); };
export function apply(t, dir, board, picks = {}) {
  const jobs = (t.jobs || []).map((j) => {
    const id = picks[j.id] ?? j.id, pick = board.picks.find((p) => p.id === id), parts = [...new Set(Object.values(j.blanks))];
    const missing = parts.filter((p) => !pick || !buildSaid(pick.build || {}, p));
    return { job: j.id, pick: pick ? id : null, missing, ready: !!pick && pick.label === 'approved' && !missing.length };
  });
  return { unanswered: (t.questions || []).filter((q) => !answered(board, q.part)).map((q) => q.ask), jobs };
}

// U6.4 (amendment 12): with no job page, a suggestion reaches the AI as a page in the business's brain. The board's words come first and
// stand; the template's fill what the board leaves, with {{who}} filled from the board's people. The fitter writes it to brain/.
export function page(t, board, job, pickId) {
  const j = (t.jobs || []).find((x) => x.id === job), pick = (board.picks || []).find((p) => p.id === pickId);
  if (!j || !pick) throw new Error(`no suggestion ${job}, or no pick ${pickId} on the board`);
  const own = pick.build?.job ?? {}, whoId = own.who ?? 'owner', who = String(board.people?.find((p) => p.id === whoId)?.label ?? whoId).split(',')[0];
  const fill = (s) => String(s).replace(/\{\{who\}\}/g, who), list = (xs) => xs.map((x) => '- ' + fill(x)).join('\n'), m = pick.build?.proof?.measure;
  return ['<!-- umbrlla: layer=business; written by the fitter from the trade template -->', `# ${pick.what}`, '',
    `Starts when: ${own.starts ?? fill(j.build.job.starts)}`, `Takes: ${own.takes ?? fill(j.build.job.takes)}`, `Good looks like: ${own.good ?? fill(j.build.job.good)}`, '',
    "## The owner's own rules", list([...(own.rules ?? []), ...(own.exceptions ?? [])]) || '- none said yet', '',
    '## What usually works in this trade', list([...j.build.job.rules, ...j.build.job.exceptions]), '',
    `Counted by: ${m?.counts ?? fill(j.build.proof.measure.counts)}${m?.record ? ` (${m.record})` : ''}.`, ''].join('\n');
}
