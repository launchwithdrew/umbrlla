// umbrlla U6.3: lessons travel, facts never (spec 4.7). Node built-ins only. No model, no network, no clock (today is passed in).
//   grant / withdraw / standing         the permission lines the practice holds: a number for the business, the use, two dates, a pointer
//   checklist(lesson, ctx) / admit      the steps a lesson goes through in order; none can be skipped
//   scan(dirs, markers), markersOf      the library searched for a business's markers (the way dev/scan-facts.mjs searches the kit's database)
//   withdrawLesson(...)                 a permission withdrawn: its lessons stop and every release carrying them is marked for review
// The words of a permission live in the business's own account. This side holds only the line.
import fs from 'node:fs';
import path from 'node:path';
import { listFiles } from './layout.mjs';
import { isDate } from './fit.mjs';
import { loadCases } from './template.mjs';

export const USES = { method: 'improving the method', pooled: 'a count in a pooled figure', named: 'a named result', public: 'a public example' };
// The form a business is given, one line per use. Every answer is no until the business writes yes, and each yes is dated.
export const FORM = Object.entries(USES).map(([k, v]) => `${k}: The practice may use what it learns from my business for ${v}.  No (unless I write Yes and the date)`);
export const STEPS = ['permission', 'named', 'case', 'reader', 'changed', 'replayed', 'scanned'];
const WORD = /^[A-Za-z0-9_.:#@\/=+~-]{1,80}$/;
const word = (v) => typeof v === 'string' && WORD.test(v);
const refuse = (m) => { throw new Error(m); };

// ---- permission: one line per use, none by default, dated, withdrawable ----
const lineProblems = (p) => [!p || typeof p !== 'object' || Object.keys(p).sort().join() !== 'business,given,pointer,use,withdrawn' ? 'a line holds exactly business, use, given, withdrawn and pointer' : null,
  !Number.isInteger(p?.business) ? 'the business is a number' : null, !USES[p?.use] ? 'use is one of ' + Object.keys(USES).join(', ') : null, !isDate(p?.given) ? 'given is a date' : null,
  p?.withdrawn !== null && !isDate(p?.withdrawn) ? 'withdrawn is a date, or null' : null, !word(p?.pointer) ? 'the pointer is one word' : null].filter(Boolean);
export const standing = (perms, business, use, today) => perms.some((p) => p.business === business && p.use === use && p.given <= today && !(p.withdrawn && p.withdrawn <= today));
export function grant(perms, line) {
  const bad = lineProblems(line); if (bad.length) refuse('the permission line is refused: ' + bad.join('; '));
  if (perms.some((p) => p.business === line.business && p.use === line.use && !p.withdrawn)) refuse(`business ${line.business} already has a line for ${line.use}: one line for each use`);
  return [...perms, { ...line }];
}
export function withdraw(perms, { business, use }, today) {
  const i = perms.findIndex((p) => p.business === business && p.use === use && !p.withdrawn);
  if (i < 0) refuse(`business ${business} has no line for ${use} to withdraw`);
  return perms.map((p, k) => (k === i ? { ...p, withdrawn: today } : p));
}
// A withdrawal stops the lessons that rested on it, and marks every release that carries one of them for review.
export function withdrawLesson({ perms, releases, lessons, business, use, today }) {
  const next = withdraw(perms, { business, use }, today), stopped = lessons.filter((l) => l.business === business && l.use === use).map((l) => l.id);
  const marked = releases.filter((r) => r.lessons.some((id) => stopped.includes(id)));
  return { perms: next, stopped, marked: marked.map((r) => r.version), releases: releases.map((r) => (marked.includes(r) ? { ...r, review: { since: today, lessons: r.lessons.filter((id) => stopped.includes(id)), why: 'permission withdrawn' } } : r)) };
}

// ---- the scan: what dev/scan-facts.mjs looks for, run on the library ----
// scan-facts.mjs runs on import (it exports the kit's database and exits), so its search is written out here the same way: the amounts, percentages
// and phone numbers in the business's truth file, and its capitalised names, less the same list of ordinary words. The business's own name and
// owner are added: the library, unlike the kit's card, never names the business.
const STOP = new Set(['The', 'No', 'Yes', 'Only', 'Not', 'From', 'With', 'About', 'Each', 'Every', 'Four', 'Two', 'Ten', 'Never', 'Decided', 'Fully', 'Mowing', 'Monday', 'Tuesday', 'Tuesdays', 'Wednesday', 'Thursday', 'Thursdays', 'Friday', 'Saturday', 'Sundays', 'March', 'January', 'February', 'September', 'October', 'December', 'Jobs', 'Time', 'Keep', 'In', 'At', 'Up', 'Google', 'Calendar', 'Crew', 'Short', 'Plain', 'Restaurants', 'Revit', 'Within', 'Net', 'Construction', 'Schematic', 'Interiors', 'Residential', 'Commercial', 'Office', 'Online', 'CPA', 'HOA', 'AIA', 'Connecticut', 'New', 'York']);
export function markersOf(truth, planted = []) {
  const needles = new Set(), names = new Set([truth.business.name.replace(/ \(made up\)$/, ''), truth.business.owner, ...planted]);
  for (const f of truth.facts) {
    for (const m of f.a.match(/\$[\d,]+|\d+(\.\d+)?%|\d{3}-\d{4}/g) || []) needles.add(m);
    for (const m of f.a.match(/\b[A-Z][a-z]+(?: [A-Z][a-z.&]+)*/g) || []) for (const w of [m, ...m.split(' ')]) if (!STOP.has(w) && w.length > 3) names.add(w);
  }
  return { needles: [...needles], names: [...names] };
}
const found = (text, { needles, names }) => [...needles.filter((n) => text.includes(n)), ...names.filter((n) => new RegExp(`(?<![A-Za-z])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`).test(text))];
export function scan(dirs, markers) {
  if (!(markers.needles.length + markers.names.length)) refuse('there is nothing to look for: an empty search proves nothing');
  return [].concat(dirs).flatMap((d) => listFiles(d).flatMap((f) => found(fs.readFileSync(path.join(d, f), 'utf8'), markers).map((marker) => ({ file: path.basename(d) + '/' + f, marker }))));
}

// ---- the steps of a lesson, in order. ctx: { perms, today, markers, templateDir, library } ----
const caseOf = (l, ctx) => { try { return loadCases(ctx.templateDir, l.case?.job).find((c) => c.id === l.case?.id); } catch (e) { return null; } };
const STEP = {
  permission: (l, c) => (standing(c.perms, l.business, l.use, c.today) && c.perms.some((p) => p.business === l.business && p.use === l.use && p.pointer === l.permission?.pointer)
    ? null : `no written permission from business ${l.business} for ${USES[l.use] || l.use} is on file that stands today (${c.today})`),
  named: (l, c) => (!l.named || typeof l.named !== 'string' ? 'the lesson is not named' : found(l.named, c.markers).length ? 'the name of the lesson holds ' + JSON.stringify(found(l.named, c.markers)[0]) : null),
  case: (l, c) => { const k = caseOf(l, c); return !k ? 'the case is not in the template: ' + JSON.stringify(l.case) : found(k.text, c.markers).length ? 'the case holds ' + JSON.stringify(found(k.text, c.markers)[0]) : null; },
  reader: (l) => (word(l.reader?.by) && l.reader.by !== l.author && isDate(l.reader.date) && l.reader.found === 'nothing' && word(l.reader.pointer) ? null : 'a second reader, who is not the author, looked for anything that could identify the business and found nothing'),
  changed: (l) => (isDate(l.changed?.date) && word(l.changed?.pointer) ? null : 'the template change is not recorded (date and pointer)'),
  replayed: (l, c) => { const n = l.case ? (() => { try { return loadCases(c.templateDir, l.case.job).length; } catch (e) { return -1; } })() : -1; return l.replayed && n > 0 && l.replayed.total === n && l.replayed.passing === n && word(l.replayed.pointer) ? null : `the changed template is not replayed on all ${n} of its cases with every one passing`; },
  scanned: (l, c) => { if (!l.scanned) return 'the scan of the library is not recorded'; const h = scan(c.library, c.markers); return h.length ? `the scan of the library found ${JSON.stringify(h[0].marker)} in ${h[0].file}` : null; },
};
export function checklist(lesson, ctx) {
  if (lesson?.format !== 'umbrlla.lesson/1') return { ok: false, done: [], stoppedAt: 'format', why: 'not an umbrlla.lesson/1 record', skipped: [] };
  const done = []; let stoppedAt = null, why = null;
  for (const s of STEPS) { const w = STEP[s](lesson, ctx); if (w) { stoppedAt = s; why = w; break; } done.push(s); }
  const skipped = stoppedAt ? STEPS.slice(STEPS.indexOf(stoppedAt) + 1).filter((s) => lesson[s] !== undefined) : [];
  return { ok: !stoppedAt, done, stoppedAt, why, skipped };
}
export function admit(lesson, ctx) { const r = checklist(lesson, ctx); if (!r.ok) refuse(`the lesson is refused at ${r.stoppedAt}: ${r.why}` + (r.skipped.length ? ` (it records ${r.skipped.join(', ')} past a step that is not done)` : '')); return r; }
