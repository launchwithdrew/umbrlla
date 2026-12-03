#!/usr/bin/env node
// The monthly review (M2.5), made in the business's own account from the business's own records. Claude runs this; it reads only
// the files it is given, writes only the one file it is told to (--reviews), and makes no request of any kind.
//
//   node review.mjs make   --board <the counted board, saved as a file> --brain <documents folder> --job <short name> --pick <the pick's id> --month yyyy-mm
//                          [--jobs <show_board's answer>] [--jobdir <job folder>]
//                          [--sample <file>] [--minutes <n>] [--reviews <reviews.md>] [--json]
//   node review.mjs write  <the same, with --reviews required>            writes the entry into reviews.md (never twice for a month)
//   node review.mjs decide --reviews <reviews.md> --job <short name> --month yyyy-mm --decision <one of five> --said "<their words>"
//                          --who "<name (role)>" --people <people.md> --date <today>
//   node review.mjs verify --board <file> --reviews <reviews.md> --brain <documents folder> --job <short name> --pick <id> [--jobs <file>] [--jobdir <folder>]
//
// --job is the job's own short name (its folder name) and is required by make, write, decide and verify: the job's key, its version line and what the
// owner did with the drafts are looked up under that name, so a review without it would say things of the job that are not so. The pick is named
// with --pick; where it is not, it is found through the job folder's facts.json (--jobdir), the fact `pick`.
//
// The one number: the count is read in numberOf, and only there, from the counted board, through the board format's own compare (the same
// comparison the board page draws). Everything the review says about the count is made from what numberOf answers. The review covers exactly the
// count's own dates (its `from` to its `to`) and counts corrections, holds and touches over them. A repair belongs to the month it was found in;
// a proof-again to the month of the owner's check, and one not yet checked is listed open in the newest review. Exit 0 done, 1 refused or
// different (words printed, nothing written), 3 usage.
import { readFileSync, writeFileSync, existsSync, realpathSync } from 'node:fs';
import { join, basename } from 'node:path';
import { planOf, ruledOf, holdsOpenOf, keysOf, ownerOf } from '../show-the-board/process.mjs';
import { compare, validate, CK_WORDS, newestCount } from '../bring-in-the-board/board-format.mjs';

export const OPTIONS = ['continue', 'adjust', 'investigate', 'change approach', 'stop'];
const READINGS = ['sent as written', 'changed', 'not sent'];
const RANK = { worse: 0, flat: 1, better: 2, 'not counted': 3 };
const NEED = 5;
const INTRO = "*One entry for each job each month, newest first. Made by the review-the-month skill's script from the business's own records; the decision line is the owner's own, written only on their answer.*";

// ---- the count: the one place the review reads it ----
// state ok: a count on the board ends in the month; the review is of the newest one, whenever it is made. none: no count ends in the month.
// unreadable: the board is not one the format takes. The month's repairs and proofs-again, and where the last working procedure is kept, are
// read here too, from the same board.
const nameKey = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const plusDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const SIDES = [['adoption', 'adoption'], ['exceptions', 'exceptions'], ['quality', 'quality']];
const AFTER = { policy: 'a policy changed', tool: 'a tool changed', model: 'the model changed' };
const said = (n, of) => (typeof of === 'number' ? `${n} of ${of}` : `${n}`);
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
export function numberOf(board, pick, month) {
  const none = { state: 'none', entry: null, newest: null, baseline: null, window: null, rows: null, count: null, comparison: null, repairs: [], proofs: [], keep: null, notRead: [], reason: null };
  if (!isObj(board)) return { ...none, state: 'unreadable', reason: 'the counted board could not be read' };
  const v = validate(board);
  if (!v.ok) return { ...none, state: 'unreadable', reason: `the board is not one the format takes: ${v.errors[0]}` };
  const k = (board.picks || []).find((x) => isObj(x) && x.id === pick);
  if (!k) return { ...none, state: 'unreadable', reason: `the board has no pick "${pick}"` };
  const r = isObj(k.build) ? k.build : null, cmp = compare(board)[pick];
  const counts = r && Array.isArray(r.counts) ? r.counts.filter(isObj) : [], dated = (c) => (typeof c.to === 'string' ? c.to : null);
  // the newest month the record is dated in: a count's end, the day a repair was found, the day a proof-again was checked
  const days = [...counts.map(dated), ...((r && r.repairs) || []).map((x) => x.found), ...((r && r.proofs) || []).map((x) => x.checked && x.checked.on)].filter((d) => typeof d === 'string');
  const newestMonth = days.length ? days.map((d) => d.slice(0, 7)).sort().at(-1) : null, isNewest = !newestMonth || month >= newestMonth;
  const repairs = ((r && r.repairs) || []).filter(isObj).filter((x) => (typeof x.found === 'string' ? x.found.slice(0, 7) === month : isNewest))
    .map((x) => ({ id: x.id, found: x.found || null, failed: x.failed ?? null, paused: typeof x.paused === 'boolean' ? x.paused : null, fix: x.fix ?? null, example: x.example || null, checked: x.checked || null, open: x.open || [] }));
  const proofs = ((r && r.proofs) || []).filter(isObj).filter((x) => (x.checked && x.checked.on ? x.checked.on.slice(0, 7) === month : isNewest))
    .map((x) => ({ id: x.id, after: x.after ?? null, what: x.what ?? null, example: x.example || null, checked: x.checked || null, open: x.open || [] }));
  const keep = r && isObj(r.keep) && typeof r.keep.where === 'string' ? r.keep.where : null;
  const newest = (newestCount(counts) || {}).to || null;
  const base = { ...none, newest, repairs, proofs, keep };
  if (!cmp) return { ...base, reason: 'the board holds no counted starting measure for this pick yet' };
  const mine = counts.filter((c) => dated(c) && dated(c).startsWith(month));
  if (!mine.length) return base;
  const c = newestCount(mine), e = cmp.counts.find((x) => x.id === c.id) || null, m = r.proof.measure;
  const rows = [{ n: 1, name: m.counts, unit: c.unit, before: said(m.n, m.of), now: typeof c.n === 'number' ? said(c.n, c.of) : 'not known yet', direction: e && e.computed ? e.verdict : 'not counted', basis: 'counted' }];
  for (const [key, label] of SIDES) if (isObj(c[key])) rows.push({ n: label, name: c[key].counts, unit: c[key].unit, before: '-', now: said(c[key].n, c[key].of), direction: 'not compared', basis: 'counted' });
  return { ...base, state: 'ok', entry: c.id, baseline: { from: m.from, to: m.to }, window: { from: c.from, to: plusDays(c.to, 1) }, rows, count: c, comparison: e, wants: r.proof.wants || null, measure: m };
}

// ---- small readers (of this skill's own document and the show_board answer; the count is read only in numberOf) ----
const ident = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const cellsOf = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
const cell = (t) => String(t ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|').trim();
const rd = (f) => (f && existsSync(f) ? readFileSync(f, 'utf8') : '');
const HEAD = /^## (\d{4}-\d\d) review: (.+?) \((first weeks|month \d+)\)\s*$/;
function splitReviews(text) {
  const ls = String(text || '').split(/\r?\n/), idx = ls.map((l, i) => (HEAD.test(l) ? i : -1)).filter((i) => i >= 0);
  const head = ls.slice(0, idx.length ? idx[0] : ls.length).join('\n');
  const entries = idx.map((i, k) => { const m = HEAD.exec(ls[i]); return { month: m[1], name: m[2], title: m[3], text: ls.slice(i, k + 1 < idx.length ? idx[k + 1] : ls.length).join('\n').replace(/\s+$/, '') }; });
  return { head, entries };
}
function tableRows(entryText, firstHeader) {
  const ls = entryText.split(/\r?\n/);
  for (let i = 0; i < ls.length - 1; i++) {
    if (!/^\s*\|/.test(ls[i])) continue;
    const head = cellsOf(ls[i]).map((h) => h.toLowerCase());
    if (head[0] !== firstHeader) continue;
    const rows = [];
    for (let k = i + 2; k < ls.length && /^\s*\|/.test(ls[k]); k++) { const c = cellsOf(ls[k]); rows.push(Object.fromEntries(head.map((h, j) => [h, c[j] ?? '']))); }
    return rows;
  }
  return [];
}
const lineOf = (text, prefix) => (String(text).split(/\r?\n/).find((l) => l.startsWith(prefix)) || null);
// The owner's show_board answer, saved whole. The dates the review counts touches from are in its structured part (`history`) and, as one line of
// text, in its text ("History, dates only (...): questions: <dates>; alerts: <dates>; corrections: <dates>."), so a client that shows only the text still gives them.
function historyOf(text) {
  const m = /^History, dates only[^:\n]*: questions: (.*?); alerts: (.*?); corrections: (.*?)\.\s*$/m.exec(String(text || ''));
  if (!m) return null;
  const out = [];
  for (const list of [m[1], m[2], m[3]]) {
    const ds = [];
    if (list.trim() !== 'none') for (const tok of list.split(/,\s*/)) { const x = /^(\d{4}-\d\d-\d\d)(?: x(\d+))?$/.exec(tok.trim()); if (!x) return null; for (let i = 0; i < Number(x[2] || 1); i++) ds.push(x[1]); }
    out.push(ds);
  }
  return { questions: out[0], alerts: out[1], corrections: out[2] };
}
const showBoard = (f) => {
  if (!f) return null;
  const d = JSON.parse(readFileSync(f, 'utf8')), sc = d.structuredContent || d.result?.structuredContent || d;
  if (sc && typeof sc === 'object' && !sc.history) {
    const text = (Array.isArray(d.content) ? d.content : Array.isArray(d.result?.content) ? d.result.content : []).map((x) => (x && x.text) || '').join('\n'), h = historyOf(text);
    if (h) return { ...sc, history: h };
  }
  return sc;
};
const rank = (d) => (d in { worse: 0, flat: 1, better: 2, 'not counted': 3 } ? { worse: 0, flat: 1, better: 2, 'not counted': 3 }[d] : 4);
const num = (n) => (n === null || n === undefined || n === '' ? null : Number.isNaN(Number(n)) ? n : Number(n));
const dayBefore = (d) => new Date(Date.parse(`${d}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);

// ---- the review, as data ----
export function reviewOf({ plan, counted, pick, decisions, people, reviews, served, jobdir, sampleList, minutes }, { slug, month }) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) return { error: `"${month}" is not a month: write it as yyyy-mm.` };
  const bj = served && (served.jobs || []).find((j) => ident(j.slug) === ident(slug) || ident(j.name) === ident(slug));
  const name = (bj && bj.name) || slug.replace(/-/g, ' ');
  if (sampleList) {
    const seen = new Set();
    for (const r of sampleList) {
      if (!READINGS.includes(String(r.reading))) return { error: `Nothing is made: a sample reading is "${r.reading}", and it is one of ${READINGS.join(', ')}.` };
      const k = String(r.ref).trim().toLowerCase();
      if (!k || seen.has(k)) return { error: `Nothing is made: the sample lists "${r.ref}" twice, or has an empty reference.` };
      seen.add(k);
    }
  }
  const n = numberOf(counted, pick, month);
  const own = (e) => ident(e.name) === ident(name) || ident(e.name) === ident(slug);
  const prior = splitReviews(reviews).entries.filter((e) => own(e) && e.month < month).sort((a, b) => (a.month < b.month ? 1 : -1));
  const first = prior.length === 0, last = prior[0] ? Object.fromEntries(tableRows(prior[0].text, '#').map((r) => [nameKey(r.measure), r.now])) : null;
  let rows = null, bad = false, why = [], unknown = [];
  if (n.state === 'ok') {
    rows = n.rows.map((r) => ({ ...r, last: last ? last[nameKey(r.name)] ?? null : null }));
    why = rows.filter((r) => r.direction === 'worse').map((r) => r.name);
    bad = why.length > 0;
    unknown = rows.filter((r) => r.direction === 'not counted').map((r) => r.name);
  } else { bad = true; why = [n.state === 'unreadable' ? 'unreadable count' : 'no count']; }
  const w = n.window, to = w ? w.to : null, from = w ? w.from : null;
  const inWin = (d) => d >= from && d < to;
  const rulings = w ? ruledOf(decisions, month, { from, to }).entries : [];
  const hist = served && served.history && typeof served.history === 'object' ? served.history : null;
  const count = (l) => (l || []).filter((d) => inWin(String(d).slice(0, 10))).length;
  const desk = w && hist ? count(hist.corrections) : null;
  const keys = keysOf(decisions, people, { slug, jobdir });
  const job = !keys.approval ? 'not approved' : !jobdir ? 'not checked' : keys.approval.current === true ? 'current' : keys.approval.current === false ? 'changed' : 'not checked';
  const touches = w ? { rulings: rulings.length, questions: hist ? count(hist.questions) : null, alerts: hist ? count(hist.alerts) : null } : { rulings: null, questions: null, alerts: null };
  touches.total = w && hist ? touches.rulings + touches.questions + touches.alerts : null;
  const min = minutes === null || minutes === undefined || touches.total === null ? null : touches.total * minutes;
  const toRun = planOf(plan, { slug, name }).money?.cost || null;
  let sample = null;
  if (sampleList || first) {
    const rs = (sampleList || []).map((r) => ({ ref: String(r.ref), reading: String(r.reading) }));
    const tally = Object.fromEntries(READINGS.map((k) => [k, rs.filter((r) => r.reading === k).length]));
    sample = { rows: rs, tally, enough: rs.length >= NEED, required: first };
  }
  const v = bj && bj.verdicts ? { sent_as_is: bj.verdicts.sent_as_is, changed: bj.verdicts.changed, not_sent: bj.verdicts.not_sent } : null;
  return {
    job: { slug, name }, month, first, number: prior.length + 1,
    source: { entry: n.entry, baseline: n.baseline, newest: n.newest || null, state: n.state, reason: n.reason }, window: w,
    rows, count: n.count ? { id: n.count.id, from: n.count.from, to: n.count.to, volume: n.count.volume || null, changed: n.count.changed || [], none: n.count.none || [], open: n.count.open || [] } : null, comparison: n.comparison, wants: n.wants || null,
    mended: { repairs: n.repairs, proofs: n.proofs, where: n.keep },
    mood: { bad, why, unknown },
    kept: { rulings, holdsOpen: w ? holdsOpenOf(decisions, to) : [], desk, agree: desk === null ? null : desk === rulings.length, job },
    cost: { toRun, touches, perTouch: minutes ?? null, minutes: min, hours: min === null ? null : Math.round((min / 60) * 100) / 100 },
    sample, used: v, decision: { value: 'open', options: OPTIONS },
  };
}

// ---- the review, as the entry in reviews.md ----
const stop = (t) => String(t).replace(/[.!?\s]+$/, '');   // the owner's sentence, without its own full stop, so the review adds exactly one
const exampleText = (x) => `${x.example && x.example.ref ? `Known example: ${stop(x.example.ref)}${x.example.shown ? `; rerun, it made: ${stop(x.example.shown)}` : '; the rerun is not shown yet'}.` : 'Known example: not known yet.'} ${x.checked ? `Checked by the owner ${x.checked.on}.` : 'Not checked by the owner yet: open.'}`;
// The one Job line the review has: four renderings, and verify accepts only these.
const JOBS = ['current', 'changed', 'not approved', 'not checked'];
export const jobLine = (k) => `Job: the job is ${k === 'current' ? 'still the version the owner approved' : k === 'changed' ? 'no longer the version the owner approved' : k === 'not approved' ? 'not approved in the record' : 'not checked against the approved version (no job folder was given)'}.`;
export function renderOf(r) {
  const w = r.window, span = w ? `${w.from} to ${dayBefore(w.to)}` : null;
  const L = [`## ${r.month} review: ${r.job.name} (${r.first ? 'first weeks' : `month ${r.number}`})`, ''];
  if (!r.rows && r.source.state === 'unreadable') L.push(`The counted board could not be read, so there is no number to review: ${r.source.reason}.`, '', 'Window: none, because the counted board could not be read.', '');
  else if (!r.rows) L.push(`The board holds no count ending in ${r.month}${r.source.newest ? ` (its newest count ends ${r.source.newest})` : ''}, so there is no number to review.${r.source.reason ? ` ${r.source.reason[0].toUpperCase()}${r.source.reason.slice(1)}.` : ''}`, '', `Window: none, because no count ends in ${r.month}.`, '');
  else L.push(`Made from the count on the board dated ${span}, against the starting measure counted ${r.source.baseline.from} to ${r.source.baseline.to}, the plan, the decisions and the people documents.${r.first ? ' This is the review of the first weeks: the measure is set against the number before the job, as the board states it, and a sample of real outputs was read with the owner.' : ''}`, '', `Window: ${span}. The count, the corrections, the holds and the touches are all over these same dates.`, '');
  L.push('### The count', '');
  if (r.rows) {
    L.push('| # | Measure | Unit | Before | Now | Direction | Counted or estimate | Last review |', '|---|---|---|---|---|---|---|---|');
    for (const x of r.rows) L.push(`| ${cell(x.n)} | ${cell(x.name)} | ${cell(x.unit)} | ${cell(x.before)} | ${cell(x.now)} | ${cell(x.direction)} | ${cell(x.basis)} | ${cell(x.last ?? '')} |`);
    const e = r.comparison, c0 = r.count;
    L.push('', e && e.computed ? `Comparison with the start: ${CK_WORDS.resultMid(e)}` : `Comparison with the start: none yet, because ${r.wants ? 'a part of the count is not known yet' : 'the owner has not said which way is better'}.`);
    if (c0.volume) L.push(`How much work came in: ${c0.volume.n} ${c0.volume.unit}.`);
    L.push(c0.changed.length ? `What changed: ${c0.changed.map(stop).join('; ')}.` : c0.none.includes('changed') ? 'What changed: nothing, the owner said.' : 'What changed: not known yet.');
    if (c0.open.length) L.push(`Not known yet, the owner said: ${c0.open.join(', ')}.`);
    L.push('The sides (adoption, exceptions and quality) are the owner\'s own counts, shown as they were said and not compared.');
  } else L.push('No count to show.');
  const kp = r.mended;
  L.push('', '### What broke and how it was mended', '');
  if (!kp.repairs.length && !kp.proofs.length) L.push('No repair is recorded for this month, and no proof again.');
  for (const x of kp.repairs) L.push(`Repair${x.found ? ` found ${x.found}` : ' (no date said)'}: ${x.failed ? stop(x.failed) : 'what failed is not known yet'}. ${x.paused === null ? 'Whether the work was paused is not known yet.' : x.paused ? 'The work was paused.' : 'The work was not paused.'} The fix: ${x.fix ? stop(x.fix) : 'not known yet'}. ${exampleText(x)}`);
  for (const x of kp.proofs) L.push(`Proved again${x.checked ? ` ${x.checked.on}` : ''} after ${x.after ? AFTER[x.after] || x.after : 'a change that is not known yet'}: ${x.what ? stop(x.what) : 'what changed is not known yet'}. ${exampleText(x)}`);
  L.push(kp.where ? `Where the last working procedure is kept: ${stop(kp.where)}.` : 'Where the last working procedure is kept: not known yet.');
  const k = r.kept, c = r.cost, t = c.touches;
  L.push('', '### What was kept right', '');
  L.push(w ? `Kept: corrections between ${w.from} and ${dayBefore(w.to)} (the whole business's, not this job's): ${k.rulings.length}${k.rulings.length ? ` (${k.rulings.join(', ')})` : ''}; holds still open at the end: ${k.holdsOpen.length ? k.holdsOpen.join(', ') : 'none'}.${k.desk === null ? '' : k.agree ? ` The desk counted the same ${k.desk}.` : ` The desk counted ${k.desk} and the brain's history ${k.rulings.length}: they differ, and neither is changed here.`}` : 'Kept: not counted, because there is no count period to count over.');
  L.push(jobLine(k.job));
  L.push('', '### What it cost, and what it returned', '', `Cost to run: ${c.toRun ? `${c.toRun} (the plan's words)` : 'The plan states no cost to run.'}`);
  const mins = c.minutes === null ? 'The owner has not said how long a touch takes, so no time is stated.' : `At ${c.perTouch} minutes a touch, the owner's estimate, that is ${c.hours} hours of the owner's time.`;
  if (!w) L.push('Touches: not counted, because there is no count period to count over.');
  else if (t.total === null) L.push(`Touches: not counted in full, because the board's answer holds no history of questions and alerts: only the ${t.rulings} rulings are known.`);
  else L.push(`Touches: ${t.total} between ${w.from} and ${dayBefore(w.to)} (the whole business's: ${t.rulings} rulings, ${t.questions} questions asked of Andrew and ${t.alerts} alerts, each answered or not). ${mins}`);
  if (r.sample) {
    const s = r.sample;
    L.push('', '### Read with the owner', '');
    if (!s.rows.length) L.push('Sample: 0 outputs read yet. A first review needs five or more before the owner decides.');
    else {
      L.push(`Sample: ${s.rows.length} outputs read${s.enough ? '' : ` (a first review needs ${NEED} or more before the owner decides)`}. ${READINGS.map((x) => `${s.tally[x]} ${x}`).join(', ')}. This is a sample, not the period's count.`, '', '| Reference | What the owner did |', '|---|---|');
      for (const x of s.rows) L.push(`| ${cell(x.ref)} | ${cell(x.reading)} |`);
    }
    if (r.used) L.push('', `In real use, the board's own numbers for the whole job: ${r.used.sent_as_is} sent as written, ${r.used.changed} changed, ${r.used.not_sent} not sent. They are the board's, not the sample's.`);
  }
  const m = r.mood, noCount = m.why[0] === 'no count' || m.why[0] === 'unreadable count', verdict = m.bad ? `bad (${m.why[0] === 'no count' ? `no count ending in ${r.month}` : m.why[0] === 'unreadable count' ? 'the counted board could not be read' : `worse: ${m.why.join(', ')}`})` : m.unknown.length ? `unknown (no comparison could be made for ${m.unknown.join(', ')} yet)` : 'good';
  L.push('', '### The month and the owner\'s decision', '', `Month: ${verdict}`);
  if (m.bad) L.push(`This month goes to the owner to decide: ${noCount ? 'there is no count to read' : 'the measure got worse (see the top of the table)'}. Nothing is chosen for them.`);
  L.push(`The owner chooses one: ${OPTIONS.join(', ')}.`, 'Decision: open');
  return L.join('\n');
}

// ---- verify: the review against the board, every number and label it states ----
// The stored review is made again from the records as they stand, with the owner's own inputs read back from it (the minutes a touch,
// the sample), and every line is compared except the owner's decision and the job-version line, each of which must still be the one line the script
// makes (the job may change after a review; that is not the count). The verdict is about the count: where the count still matches and only a
// repair, a proof again or keep.where listed in the review has changed since (the owner checked a repair later), it says so and names what changed,
// and exits 0; "no longer matches" is said only when the count itself differs. A board holds at most 24 counts (CK_LIMITS.counts in the format), the
// oldest taken off to make room, so a review of a month whose count has gone from the board is verified against the board file of its day: the
// boards folder keeps every one.
export function verifyOf(reviewsText, ctx, { slug, month = null }) {
  const name = ctx.name || slug.replace(/-/g, ' ');
  const es = splitReviews(reviewsText).entries.filter((e) => ident(e.name) === ident(name) || ident(e.name) === ident(slug)).filter((e) => !month || e.month === month).sort((a, b) => (a.month < b.month ? 1 : -1));
  if (!es.length) return { ok: false, out: `There is no review of ${name}${month ? ` for ${month}` : ''} to check.` };
  const e = es[0], mins = /At (\d+(?:\.\d+)?) minutes a touch/.exec(lineOf(e.text, 'Touches:') || '');
  const sRows = tableRows(e.text, 'reference').map((r) => ({ ref: r.reference, reading: r['what the owner did'] }));
  const fresh = reviewOf({ ...ctx, reviews: reviewsText, sampleList: sRows.length ? sRows : null, minutes: mins ? Number(mins[1]) : null }, { slug: ident(slug), month: e.month });
  if (fresh.error) return { ok: false, out: fresh.error };
  // Only the owner's decision and the job-version line may differ from what the script renders, and only in the one way each is made: exactly one
  // Job line, one of the four renderings; exactly one Decision line, `open` or `<one of five> | <the owner> (owner) | yyyy-mm-dd | "<words>"`.
  // Any other line starting "Job: " or "Decision: ", a second of either, and every other line, is compared with what the records make now.
  const owner = ownerOf(ctx.people || ''), al = e.text.split('\n'), bl = renderOf(fresh).split('\n'), diffs = [];
  const jobs = al.filter((l) => l.startsWith('Job: ')), decs = al.filter((l) => l.startsWith('Decision: '));
  const jobOk = jobs.length === 1 && JOBS.some((k) => jobLine(k) === jobs[0]);
  const dm = decs.length === 1 ? /^Decision: (?:open|(\S.*?) \| (.+?) \(owner\) \| \d{4}-\d\d-\d\d \| "[^"\n]+")$/.exec(decs[0]) : null;
  const decOk = !!dm && (decs[0] === 'Decision: open' || (OPTIONS.includes(dm[1]) && (!owner || dm[2].trim().toLowerCase() === owner.toLowerCase())));
  if (!jobOk) diffs.push(`the review's Job line must be exactly one of the lines the script makes, once; it holds ${jobs.length} Job line${jobs.length === 1 ? '' : 's'}${jobs.length ? `: ${jobs.join(' / ')}` : ''}\n  the board's records say: ${jobLine(fresh.kept.job)}`);
  if (!decOk) diffs.push(`the review's Decision line must be "Decision: open" or "Decision: <one of ${OPTIONS.join(', ')}> | ${owner || '<the owner>'} (owner) | yyyy-mm-dd | \\"<their words>\\"", once; it holds ${decs.length ? decs.join(' / ') : 'none'}\n  the board's records say: Decision: open, or the owner's own answer`);
  // a wrong Job or Decision line is already reported above; here each such line is one placeholder (the extra ones dropped), so one wrong line shows as one difference
  const mark = (ls) => { let j = false, d = false; return ls.flatMap((l) => (l.startsWith('Job: ') ? (j ? [] : ((j = true), ['(the job line)'])) : l.startsWith('Decision: ') ? (d ? [] : ((d = true), ['(the decision line)'])) : [l])); };
  // The listed part (what broke and how it was mended: the repairs, the proofs again and where the working procedure is kept) is the owner's record, and it
  // moves after a review is made (a repair checked later, a keep.where changed). It is compared apart: a difference there is said, never a mismatch of the count.
  const LIST = '### What broke and how it was mended', apart = (ls) => { const i = ls.indexOf(LIST); if (i < 0) return { rest: ls, listed: [] }; let j = ls.findIndex((l, k) => k > i && l.startsWith('### ')); if (j < 0) j = ls.length; return { rest: [...ls.slice(0, i + 1), '(the listed part)', ...ls.slice(j)], listed: ls.slice(i + 1, j).filter((l) => l.trim()) }; };
  const A = apart(mark(al)), B = apart(mark(bl)), a = A.rest, b = B.rest;
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? '') !== (b[i] ?? '')) diffs.push(`the review says: ${a[i] ?? '(nothing)'}\n  the board's records say: ${b[i] ?? '(nothing)'}`);
  if (diffs.length) return { ok: false, out: `The review of ${e.month} no longer matches the board:\n- ${diffs.join('\n- ')}` };
  const moved = [];
  for (let i = 0; i < Math.max(A.listed.length, B.listed.length); i++) if ((A.listed[i] ?? '') !== (B.listed[i] ?? '')) moved.push(`the review says: ${A.listed[i] ?? '(nothing)'}\n  the board's records say now: ${B.listed[i] ?? '(nothing)'}`);
  return moved.length
    ? { ok: true, out: `The count in the review of ${e.month} still matches the board: every number and label it states. What the review lists as mended has changed since it was made (a repair or proof again checked later, or where the procedure is kept; the count did not change):\n- ${moved.join('\n- ')}` }
    : { ok: true, out: `The review of ${e.month} matches the board: every number and label it states.` };
}

// ---- the command line ----
const fail = (msg, code = 1) => { console.log(msg); process.exit(code); };
function main() {
  const argv = process.argv.slice(2), cmd = argv[0];
  const opt = (k) => { const i = argv.indexOf(`--${k}`); return i > 0 && i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[i + 1] : null; };
  const has = (k) => argv.includes(`--${k}`);
  const usage = () => fail('use: review.mjs make|write --board <file> --brain <folder> --job <short name> --pick <id> --month yyyy-mm [--jobs f] [--jobdir d] [--sample f] [--minutes n] [--reviews f] [--json] | decide … | verify --board <file> --reviews <file> --brain <folder> --job <short name> --pick <id> … (the head of this file says how)', 3);
  if (!['make', 'write', 'decide', 'verify'].includes(cmd)) usage();
  const doc = (n) => rd(join(opt('brain') || '', n + '.md'));
  // the pick: --pick, else the job folder's facts.json says it (the fact `pick`); the job's own name is --job, which is always required
  const pickOf = () => {
    if (opt('pick')) return opt('pick');
    const f = opt('jobdir') && join(opt('jobdir'), 'facts.json');
    try { const p = f && existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')).pick : null; if (typeof p === 'string' && p) return p; } catch { /* said below */ }
    fail('Nothing is made: say which pick this review is of. Give --pick <the pick\'s id on the board>, or --jobdir with the job\'s folder, whose facts.json names it.');
  };
  const counted = (verb) => {
    if (!opt('board')) fail(`${verb}: --board is the counted board, saved as a file.`);
    try { return JSON.parse(readFileSync(opt('board'), 'utf8')); } catch { fail(`${verb}: --board is not a board saved as JSON.`); }
  };
  if (cmd === 'make' || cmd === 'write') {
    const month = opt('month'); // the job's name or short name, either way: its folder name; without one, the pick's id
    if (!opt('brain') || !month || !opt('job') || (!opt('pick') && !opt('jobdir'))) usage();
    if (cmd === 'write' && !opt('reviews')) usage();
    const pick = pickOf(), slug = ident(opt('job')), theBoard = counted('Nothing is made');
    let served = null, sampleList = null;
    try { served = showBoard(opt('jobs')); } catch { fail('Nothing is made: --jobs is not a show_board answer saved as JSON.'); }
    if (opt('sample')) { try { sampleList = JSON.parse(readFileSync(opt('sample'), 'utf8')); if (!Array.isArray(sampleList)) throw 0; } catch { fail('Nothing is made: --sample is a list of { ref, reading } saved as JSON.'); } }
    const minutes = opt('minutes') === null ? null : Number(opt('minutes'));
    if (minutes !== null && !(minutes >= 0 && minutes <= 1440)) fail('Nothing is made: --minutes is a number of minutes a touch takes.');
    const reviews = rd(opt('reviews'));
    const r = reviewOf({ plan: doc('plan'), counted: theBoard, pick, decisions: doc('decisions'), people: doc('people'), reviews, served, jobdir: opt('jobdir'), sampleList, minutes }, { slug, month });
    if (r.error) fail(r.error);
    const entry = renderOf(r);
    if (cmd === 'make') { console.log(has('json') ? JSON.stringify(r, null, 1) : entry); return; }
    const sp = splitReviews(reviews);
    if (sp.entries.some((e) => e.month === month && ident(e.name) === ident(r.job.name))) fail(`Nothing is written: ${r.job.name} already has a review of ${month}.`);
    const all = [...sp.entries.map((e) => ({ month: e.month, text: e.text })), { month, text: entry }].sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : 0));
    writeFileSync(opt('reviews'), `${sp.head.trim() ? sp.head.trim() : `# Reviews\n\n${INTRO}`}\n\n${all.map((e) => e.text).join('\n\n')}\n`);
    console.log(entry);
    return;
  }
  if (cmd === 'decide') {
    const f = opt('reviews'), slug = opt('job'), month = opt('month'), d = opt('decision'), said = opt('said');
    if (!f || !slug || !month || d === null || opt('who') === null || !opt('people')) usage();
    const sp = splitReviews(rd(f)), e = sp.entries.find((x) => x.month === month && ident(x.name) === ident(slug));
    if (!e) fail(`Nothing is written: there is no review of ${slug} for ${month} in ${basename(f)}.`);
    if (!OPTIONS.includes(d)) fail(`Nothing is written: "${d}" is not one of ${OPTIONS.join(', ')}.`);
    if (!said || !said.trim()) fail('Nothing is written: the owner\'s own words are missing.');
    const owner = ownerOf(rd(opt('people'))), who = opt('who').replace(/\s*\(.*$/, '').trim();
    if (!owner || who.toLowerCase() !== owner.toLowerCase()) fail(`Nothing is written: the decision is the owner's${owner ? ` (${owner})` : ''}, not ${who || 'nobody'}'s.`);
    const today = new Intl.DateTimeFormat('en-CA').format(new Date());
    if (opt('date') !== today) fail(`Nothing is written: the date is today's (${today}).`);
    if (!/^Decision: open$/m.test(e.text)) fail(`Nothing is written: the review of ${month} already holds a decision.`);
    if (e.title === 'first weeks') { const s = /^Sample: (\d+) outputs read/m.exec(e.text); if (!s || Number(s[1]) < NEED) fail(`Nothing is written: a first review needs a sample of ${NEED} or more outputs read with the owner before they decide (it holds ${s ? s[1] : 0}).`); }
    const line = `Decision: ${d} | ${owner} (owner) | ${today} | "${said.replace(/[\r\n]+/g, ' ').replace(/"/g, "'").trim()}"`;
    writeFileSync(f, rd(f).replace(e.text, () => e.text.replace(/^Decision: open$/m, () => line)));
    console.log(`Written in ${basename(f)}: ${line}`);
    return;
  }
  // verify
  const f = opt('reviews');
  if (!f || !opt('brain') || !opt('job') || (!opt('pick') && !opt('jobdir'))) usage();
  const pick = pickOf(), slug = opt('job'), theBoard = counted('Not checked');
  let served = null; try { served = showBoard(opt('jobs')); } catch { fail('Not checked: --jobs is not a show_board answer saved as JSON.'); }
  const bj = served && (served.jobs || []).find((j) => ident(j.slug) === ident(slug));
  const v = verifyOf(rd(f), { plan: doc('plan'), counted: theBoard, pick, decisions: doc('decisions'), people: doc('people'), served, jobdir: opt('jobdir'), name: bj && bj.name }, { slug: ident(slug), month: opt('month') });
  console.log(v.out);
  process.exit(v.ok ? 0 : 1);
}
import { fileURLToPath } from 'node:url';
const direct = () => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && direct()) { try { main(); } catch (e) { console.error(e.stack); process.exit(3); } }
