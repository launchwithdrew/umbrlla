#!/usr/bin/env node
// One process on the board (M1.3): the plan, the keys and the count, read from the business's own company brain beside what
// show_board answered. Claude runs this in the business's own account; it reads only the files it is given, prints, writes
// nothing and makes no request of any kind.
//
//   node process.mjs --brain <documents folder> --job <short name or name> [--jobs <show_board's answer>] [--jobdir <the job's folder>]
//                    [--month yyyy-mm] [--words]
//
// --brain: the brain's documents as files <name>.md (plan, decisions, results, people). --jobs: what show_board answered (its
// structured content, saved as a file): gives the test result and what the owner did with the drafts. --jobdir: the job's
// own folder (beside the brain), to say whether it is still the version the owner approved. --month: the month whose
// corrections are counted (default: this month). Prints JSON, or with --words the same in plain words.
//
// What each view reads, and nothing else:
//   plan    plan.md: the job's section, its "Result we expect", each measure with its starting number and whether it was counted or
//           is the owner's estimate, the line "Money in:" (what it returns) and, if the plan has one, "Cost to run:".
//   keys    decisions.md ("Rulings, approvals and reviews"): every job drafts until a ruling by the owner on the job's settings
//           record (settings.md) moves a tool to "Needs approval" (asks) or "Always allow" (acts); the key and the entry behind it
//           are named. The approval of the job is named with its version, and the job folder is compared with it.
//   count   results.md: the newest dated entry's before and now for each measure, and the baseline entry; and the corrections
//           of the month counted from decisions.md: the rows of kind ruling dated in the month.
//   tested  the last run's checks (show_board): passed of total. A test result, never the owner's.
//   used    what the owner did with the drafts (show_board): sent as written, changed, did not send. Real use, never the test result.
// The three of tested, used and the change in the business (count) are separate and never fed from one another.

import { readFileSync, existsSync, readdirSync, statSync, realpathSync } from 'node:fs';
import { join, relative, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HEADRE = /^#{1,6}\s*[*_]*\s*Rulings, approvals and reviews\s*[*_]*\s*$/;
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
const isRule = (c) => /^:?-+:?$/.test(c[0] || '');
const kindOf = (e) => (e.kind || '').replace(/\s*\(by hand\)$/, '');
const plain = (t) => String(t || '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();

// ---- decisions.md ----
export function entriesOf(text) {
  const ls = String(text || '').split(/\r?\n/), out = [];
  for (let i = 0; i < ls.length; i++) {
    if (!HEADRE.test(ls[i])) continue;
    let head = null;
    for (let k = i + 1; k < ls.length && !/^#{1,6}\s/.test(ls[k]); k++) {
      if (!/^\s*\|/.test(ls[k])) continue;
      const c = cells(ls[k]);
      if (!head) { head = c.map((x) => x.toLowerCase()); continue; }
      if (isRule(c)) continue;
      out.push(Object.fromEntries(head.map((h, j) => [h, c[j] ?? ''])));
    }
  }
  return out;
}
// The corrections of a month, counted from the brain's dated history: the rows of kind ruling dated in that month.
export function ruledOf(decisions, month) {
  const ids = entriesOf(decisions).filter((e) => kindOf(e) === 'ruling' && /^\d{4}-\d\d-\d\d$/.test(e.when) && e.when.startsWith(month)).map((e) => e.entry);
  return { month, n: ids.length, entries: ids };
}
function ownerOf(people) {
  const ls = String(people || '').split(/\r?\n/);
  const NAME = /^(?:[-*]\s*)?(?:\*\*)?([A-Z][\p{L}'’-]*(?:\s+[A-Z][\p{L}'’-]*)+)/u;
  for (let i = 0; i < ls.length; i++) {
    if (/^#{1,6}\s*Owners?\b/i.test(ls[i])) { for (let k = i + 1; k < ls.length && !/^#/.test(ls[k]); k++) { const m = NAME.exec(ls[k].trim()); if (m) return m[1]; } }
    const m = /^(?:[-*]\s*)?(?:\*\*)?Owner(?:\*\*)?:\s*([A-Z][\p{L}'’-]*(?:\s+[A-Z][\p{L}'’-]*)+)/u.exec(ls[i].trim()) || /([A-Z][\p{L}'’-]*(?:\s+[A-Z][\p{L}'’-]*)+)\s*\(owner\)/u.exec(ls[i]);
    if (m) return m[1];
  }
  return null;
}

// A job's version, as record.mjs gives it: every file of the folder, nested ones too, except proof.md and the folders runs/,
// questions/, pieces/ and published/, in path order: the path, a NUL byte, the bytes, a NUL byte; the first 12 hex characters of the sha256.
function jobFiles(dir, base = dir) {
  return readdirSync(dir).sort().flatMap((x) => {
    const p = join(dir, x), rel = relative(base, p);
    if (statSync(p).isDirectory()) return base === dir && ['runs', 'questions', 'pieces', 'published'].includes(x) ? [] : jobFiles(p, base);
    return rel === 'proof.md' ? [] : [rel];
  }).sort();
}
export function jobVersion(dir) {
  const h = createHash('sha256');
  for (const f of jobFiles(dir)) { h.update(f + '\0'); h.update(readFileSync(join(dir, f))); h.update('\0'); }
  return h.digest('hex').slice(0, 12);
}

// ---- the keys ----
// The level of a key is read only from the field record.mjs writes at the end of a ruling's Version cell, "; key=<level>; job=<the
// job's folder name>", never from the owner's words. A ruling moves the key of the job it names and no other; a ruling that settles a
// hold is read like any other; a ruling without the field moves nothing.
const KEYTAG = /; key=(drafts|asks|acts); job=([a-z0-9-]+)$/;
export function keysOf(decisions, people, { slug, jobdir } = {}) {
  const es = entriesOf(decisions), owner = ownerOf(people);
  const ap = es.filter((e) => kindOf(e) === 'approval' && e.what.includes(`(folder ${slug})`)).at(-1) || null;
  let approval = null;
  if (ap) {
    const approved = (ap.version.match(/^job ([0-9a-f]{12})/) || [])[1] || null;
    const now = jobdir && existsSync(jobdir) ? jobVersion(jobdir) : null;
    approval = { entry: ap.entry, who: ap.who, when: ap.when, version: approved, now, current: now && approved ? now === approved : null };
  }
  let move = null;
  for (const e of es) {
    if (kindOf(e) !== 'ruling' || !owner || e.who.replace(/\s*\(.*$/, '').trim().toLowerCase() !== owner.toLowerCase()) continue;
    const t = KEYTAG.exec(e.version || '');
    if (!t || t[2] !== slug) continue;
    move = { key: t[1], because: { entry: e.entry, who: e.who, when: e.when, said: (/^"(.*)" Asked: /.exec(e.what) || [, ''])[1] } };
  }
  const key = move ? move.key : 'drafts';
  let note = '';
  if (!approval) note = 'No approval of this job is recorded.';
  else if (approval.current === false) note = `The job folder has changed since ${approval.entry} was approved: it is no longer the version the owner approved (${approval.version}, now ${approval.now}). It comes back for review.`;
  return { key, because: move ? move.because : null, approval, note };
}

// ---- reading tables and headings by what they say, never by position ----
const heads = (ls) => ls.map((l, i) => { const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l); return m ? { i, level: m[1].length, text: plain(m[2]) } : null; }).filter(Boolean);
function tablesIn(ls) {
  const out = [];
  for (let i = 0; i < ls.length; i++) {
    if (!/^\s*\|/.test(ls[i])) continue;
    let k = i; const rows = [];
    while (k < ls.length && /^\s*\|/.test(ls[k])) { rows.push(cells(ls[k])); k++; }
    if (rows.length >= 2 && isRule(rows[1])) out.push({ at: i, rawHeader: rows[0].map((h) => plain(h)), header: rows[0].map((h) => plain(h).toLowerCase()), rows: rows.slice(2).filter((r) => !isRule(r)).map((r) => r.map(plain)) });
    i = k;
  }
  return out;
}
const colOf = (header, re, not) => header.findIndex((h) => re.test(h) && !(not && not.test(h)));
const stem = (w) => w.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '');
const stems = (t) => String(t || '').split(/[^A-Za-z0-9']+/).map(stem).filter(Boolean);
const hasRun = (hay, needle) => needle.length > 0 && hay.some((_, i) => needle.every((w, j) => hay[i + j] === w));
const labelKind = (t) => (!t ? null : /not counted|not known|cannot|can't/i.test(t) ? 'not counted' : /\bestimate\b|rests on/i.test(t) ? 'estimate' : /counted/i.test(t) ? 'counted' : null);

// ---- the plan ----
// The job's section is found by its name or its short name (words compared without a plural s), however the plan words its headings.
// A measures table is read by its column headers. What cannot be read is said in notRead, in plain words; the plan is never said to
// lack what it may have.
export function planOf(text, { slug, name, whole } = {}) {
  const ls = String(text || '').split(/\r?\n/), source = 'plan.md';
  if (!String(text || '').trim()) return { found: false, source, note: 'There is no plan document in the brain folder.', measures: null, notRead: ['no plan document'] };
  const wants = [name, String(slug || '').replace(/-/g, ' ')].filter(Boolean).map(stems).filter((w) => w.length);
  const hs = heads(ls);
  // whole: the board holds a list of the jobs it knows and this is not on it, so only a heading that is the whole name counts
  // (after its "Job 2:" label), never a heading that merely has the word in it.
  const bare = (t) => stems(t.replace(/^job\s*\d+\s*[:.\-\u2013\u2014]?\s*/i, ''));
  const hit = hs.filter((h) => (whole ? wants.some((w) => w.length === bare(h.text).length && w.every((x, i) => x === bare(h.text)[i])) : wants.some((w) => hasRun(stems(h.text), w))));
  const h = hit.find((x) => /^job\s*\d+/i.test(x.text)) || hit[0];
  if (!h) return { found: false, source, note: `The board could not find this job's section in the plan: it looked for "${name || slug}" in the plan's headings. Read the plan itself (${source}).`, measures: null, notRead: ['the job\'s section'] };
  const next = hs.find((x) => x.i > h.i && x.level <= h.level);
  const sec = ls.slice(h.i, next ? next.i : ls.length), notRead = [];
  const line = (re) => { const l = sec.find((x) => re.test(x)); return l ? plain(l.replace(re, '')) : null; };
  const expected = line(/^\s*(?:\*\*|__)?Result(?: we expect)?\s*:?\s*(?:\*\*|__)?\s*:?\s*/);
  if (!expected) notRead.push('the result the plan expects (a line starting "Result:" or "Result we expect:")');
  let measures = null;
  for (const t of tablesIn(sec)) {
    const nameC = colOf(t.header, /^(measure|metric|what is counted)/), num = colOf(t.header, /number today|^before|baseline|starting|^today|^number|^count$/, /counted or estimate|^how|^period/);
    if (nameC < 0 || num < 0) continue;
    const per = colOf(t.header, /^period/), bas = colOf(t.header, /counted or estimate|^basis|estimate/), how = colOf(t.header, /^how/);
    measures = t.rows.filter((r) => r[nameC]).map((r) => ({ name: r[nameC], how: how >= 0 ? r[how] ?? null : null, start: r[num] ?? null, period: per >= 0 ? r[per] ?? null : null, basis: bas >= 0 ? r[bas] ?? null : null, kind: bas >= 0 ? labelKind(r[bas]) : null }));
    break;
  }
  if (!measures) notRead.push('the measures: the board could not read the measures in the plan (it reads a table whose headers name the measure and its number today or before); the plan is at plan.md');
  const returns = line(/^\s*(?:\*\*)?Money in\s*:\s*(?:\*\*)?\s*/), cost = line(/^\s*(?:\*\*)?Costs? to run\s*:\s*(?:\*\*)?\s*/);
  return { found: true, source, heading: h.text, expected, measures, money: { returns, cost }, notRead };
}

// ---- the count ----
// Entries are the dated headings ("## yyyy-mm-dd"), put in order by their dates: the earliest is the baseline, the latest the count
// after. Each entry's first table is read by its column headers. What cannot be read is said so, with no number made up.
export function countOf(text) {
  const t = String(text || '');
  if (!t.trim()) return { baseline: null, latest: null, notRead: ['there is no results document in the brain folder'] };
  const ls = t.split(/\r?\n/), hs = heads(ls);
  const dated = hs.map((h) => { const m = /^(\d{4}-\d\d-\d\d)\b:?\s*(.*)$/.exec(h.text); return m ? { ...h, date: m[1], title: m[2] } : null; }).filter(Boolean);
  if (!dated.length) return { baseline: null, latest: null, notRead: ['the board found no dated entry (a heading "## yyyy-mm-dd") in the results document'] };
  const entries = dated.map((d) => { const next = hs.find((x) => x.i > d.i && x.level <= d.level); return { ...d, lines: ls.slice(d.i + 1, next ? next.i : ls.length) }; }).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.i - b.i));
  const notRead = [];
  // An entry's tables are all read, each by its own headers: a table with a Now column is a count (before and now); one without is a
  // baseline (a number each). The direction is the table's own Direction or Change column; where it has none, none is shown.
  const read = (e) => {
    const rows = []; let kind = null;
    for (const tb of tablesIn(e.lines)) {
      const nameC = colOf(tb.header, /^(measure|metric)/), before = colOf(tb.header, /^before|^baseline|^count$|^number/), now = colOf(tb.header, /^now/);
      if (nameC < 0 || before < 0) { notRead.push(`the board could not read a table in the entry dated ${e.date}`); continue; }
      const k = now >= 0 ? 'count' : 'baseline';
      if (kind && kind !== k) { notRead.push(`the board did not read a ${k} table in the entry dated ${e.date}, which also holds a ${kind} table`); continue; }
      kind = k;
      const dir = colOf(tb.header, /^(direction|change)/), bas = colOf(tb.header, /counted or estimate|^basis/), num = colOf(tb.header, /^#$/);
      // A column the board has no name for may hold the direction ("Which way"): then the direction is not "none stated", it is not read.
      const strange = dir >= 0 ? [] : tb.rawHeader.map((h, j) => (j === nameC || j === before || j === now || j === bas || j === num || !h ? null : `"${h}"`)).filter(Boolean);
      const andList = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]);
      for (const r of tb.rows.filter((x) => x[nameC])) {
        if (k === 'baseline') { rows.push({ name: r[nameC], count: r[before] ?? null, basis: bas >= 0 ? r[bas] || null : null }); continue; }
        const nowV = r[now] ?? null, c = dir >= 0 ? String(r[dir] || '').toLowerCase().replace(/[*_]/g, '').trim() : '';
        const direction = /^(worse|flat|better)\b/.test(c) ? c.match(/^(worse|flat|better)/)[1] : /not counted|cannot tell|no count/i.test(String(nowV)) ? 'not counted'
          : dir >= 0 && c ? `could not read the direction "${plain(r[dir])}" (the board reads worse, flat or better)`
          : dir < 0 && strange.length ? `could not read the direction (the table has ${strange.length > 1 ? 'columns' : 'a column'} the board does not know: ${andList(strange)})` : null;
        rows.push({ n: num >= 0 ? r[num] : null, name: r[nameC], before: r[before] ?? null, now: nowV, direction, basis: direction === 'not counted' ? 'not counted' : labelKind(bas >= 0 ? r[bas] : '') });
      }
    }
    if (!kind) { notRead.push(`the board could not read the table of the entry dated ${e.date}`); return { kind: null, date: e.date, title: e.title, rows: null }; }
    return { kind, date: e.date, title: e.title, rows };
  };
  const first = entries[0], last = entries[entries.length - 1];
  const f = read(first), l = entries.length > 1 && last.date !== first.date ? read(last) : null;
  const out = (e) => (e ? { date: e.date, title: e.title, rows: e.rows } : null);
  if (!l) return f.kind === 'count' ? { baseline: null, latest: out(f), notRead } : { baseline: out(f), latest: null, notRead };
  if (f.kind === 'count') notRead.push(`the earliest entry (${f.date}) holds before and now columns, not a baseline: it was not read as the baseline`);
  if (l.kind === 'baseline') { notRead.push(`the latest entry (${l.date}) holds a baseline table, not a count: it was not read as the count after`); return { baseline: f.kind === 'baseline' ? out(f) : null, latest: { date: l.date, title: l.title, rows: null }, notRead }; }
  return { baseline: f.kind === 'baseline' ? out(f) : null, latest: out(l), notRead };
}

// ---- one process ----
const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
// The job is found one way for the plan, the keys and the count: by its whole name or its short name (its folder), case ignored,
// never by a part of either. The jobs the board knows are the ones show_board named and the folders the record names.
const ident = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export function folderesOf(decisions) {
  return [...new Set(entriesOf(decisions).flatMap((e) => { const a = /\(folder ([a-z0-9-]+)\)/.exec(e.what || ''), t = KEYTAG.exec(e.version || ''); return [a && a[1], t && t[2]].filter(Boolean); }))];
}
export function processOf({ plan, decisions, people, results }, { slug, name, jobdir, month, job, known: given }) {
  const m = month || new Intl.DateTimeFormat('en-CA').format(new Date()).slice(0, 7);
  const checks = job?.runs?.[0]?.checks;
  const folders = folderesOf(decisions);
  const list = [...(given || (job ? [job] : [])).filter((j) => j && j.slug).map((j) => ({ slug: j.slug, name: j.name || null })), ...folders.map((f) => ({ slug: f, name: null }))];
  const asked = ident(name || slug), isKnown = list.some((j) => ident(j.slug) === ident(slug) || ident(j.slug) === asked || (j.name && ident(j.name) === asked));
  const inRecord = folders.some((f) => ident(f) === ident(slug) || ident(f) === asked);
  const planR = planOf(plan, { slug, name, whole: list.length > 0 && !isKnown });
  const names = [...new Set(list.map((j) => j.slug))];
  let match = null, keys = keysOf(decisions, people, { slug, jobdir });
  if (list.length && !isKnown && !planR.found) {
    match = { state: 'unknown', note: `The board does not know a job called "${name || slug}". A job is found by its whole name or its short name (its folder), never a part of it. It knows: ${names.join(', ')}.` };
    keys = { key: null, because: null, approval: null, note: 'Not read: the board does not know this job.', unknown: true };
    planR.note = 'Not read: the board does not know this job.';
  } else if (planR.found && !isKnown && !inRecord) {
    match = { state: 'plan-only', note: `The plan has a section for "${planR.heading}", but the record names no job with the short name "${slug}", so the key shown is only the default (drafts) until an approval or ruling names this job.` };
  } else if (!planR.found && inRecord) {
    match = { state: 'record-only', note: 'The record names this job, but the plan has no section for it.' };
  }
  return {
    job: { slug, name: name || slug },
    match,
    plan: planR,
    keys,
    count: { ...countOf(results), corrections: ruledOf(decisions, m) },
    tested: checks ? { passed: checks.passed, total: checks.total } : null,
    used: job?.verdicts ? { sent_as_is: job.verdicts.sent_as_is, changed: job.verdicts.changed, not_sent: job.verdicts.not_sent } : null,
  };
}
const say = (x, none) => (x === null || x === undefined || x === '' ? none : x);
export function wordsOf(p) {
  const L = [];
  if (p.match) L.push(p.match.note);
  const q = p.plan;
  L.push(`Plan (${p.job.name}): ${q && q.found ? say(q.expected && `Result we expect: ${q.expected}`, 'the result the plan expects was not read') : q ? q.note : 'no plan was read'}`);
  if (q && q.found) {
    if (q.measures) for (const x of q.measures) L.push(`  Starting number: ${x.name}: ${say(x.start, 'not read')}${x.period ? ` (${x.period})` : ''} (${x.kind === 'estimate' ? "the owner's estimate" : x.kind === 'counted' ? 'counted' : x.kind === 'not counted' ? 'not counted yet' : 'not labelled in the plan'})`);
    else L.push('  Starting numbers: the board could not read the measures in the plan; the plan is at plan.md.');
    L.push(`  Returns and costs: Money in: ${say(q.money.returns, 'the board did not find a "Money in:" line in this job\'s section of the plan (read plan.md)')} | Cost to run: ${say(q.money.cost, 'the board did not find a cost to run (it reads a line starting "Cost to run:" in this job\'s section of the plan)')}`);
  }
  const k = p.keys;
  if (k.unknown) L.push(`Keys (${p.job.name}): ${k.note}`);
  else L.push(`Keys (${p.job.name}): ${k.key} on the record. ${k.because ? `${k.because.entry}, ${k.because.who}, ${k.because.when}, moved it.` : 'No ruling by the owner has moved this key.'} The setting itself is the owner's, in Claude; the board cannot see it.`);
  if (k.unknown) { /* said above */ } else if (k.approval) L.push(`  Approval: ${k.approval.entry}, ${k.approval.who}, ${k.approval.when}, job version ${k.approval.version}${k.approval.current === true ? '; the job folder is still that version' : k.approval.current === false ? `; ${k.note}` : ''}`);
  else L.push(`  ${k.note}`);
  L.push(`Tested: ${p.tested ? `${p.tested.passed} of ${p.tested.total} checks passed on the last run` : 'no checks reported yet'}`);
  L.push(`In real use: ${p.used ? `the owner sent ${p.used.sent_as_is} as written, changed ${p.used.changed}, did not send ${p.used.not_sent}` : 'nothing yet'}`);
  const c = p.count;
  const rowsOf = (e, f) => (e.rows ? e.rows.map(f) : [`  the board could not read the table of the entry dated ${e.date}`]);
  if (c.latest) { L.push(`Count (${c.latest.date}${c.baseline ? `, against the baseline of ${c.baseline.date}` : ', the entry carries its own before and now'}):`); L.push(...rowsOf(c.latest, (x) => `  ${x.name}: before ${say(x.before, 'not read')}, now ${say(x.now, 'not read')} (${[say(x.direction, 'no direction stated'), say(x.basis, 'not labelled')].filter((y, i, a) => a.indexOf(y) === i).join('; ')})`)); }
  else if (c.baseline) { L.push(`Count: only the baseline of ${c.baseline.date} so far, no count after the job yet:`); L.push(...rowsOf(c.baseline, (x) => `  ${x.name}: ${say(x.count, 'not read')}`)); }
  else L.push(`Count: ${(c.notRead && c.notRead[0]) || 'no results document yet'} (the board could not read it)`);
  L.push(`  Corrections in ${c.corrections.month} (the whole business's, not this job's): ${c.corrections.n} (rulings in the brain's dated history${c.corrections.n ? ': ' + c.corrections.entries.join(', ') : ''})`);
  return L.join('\n');
}

// What carry-in.mjs calls: every job in what show_board answered gets its process, read from the brain folder.
export function attach(jobs, brain, { jobsdir, month } = {}) {
  const doc = (n) => { const f = join(brain, n + '.md'); return existsSync(f) ? readFileSync(f, 'utf8') : ''; };
  const docs = { plan: doc('plan'), decisions: doc('decisions'), people: doc('people'), results: doc('results') };
  if (!docs.plan && !docs.decisions && !docs.results) return jobs;
  for (const s of Object.keys(jobs)) {
    const j = jobs[s];
    const jd = jobsdir && existsSync(join(jobsdir, s)) ? join(jobsdir, s) : null;
    jobs[s] = { ...j, process: processOf(docs, { slug: s, name: j.name, jobdir: jd, month, job: j, known: Object.keys(jobs).map((x) => ({ slug: x, name: jobs[x].name })) }) };
  }
  return jobs;
}

function main(argv) {
  const f = {};
  for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === '--words') f.words = true; else if (a.startsWith('--')) f[a.slice(2)] = argv[++i]; }
  if (!f.brain || !f.job) { console.error('use: process.mjs --brain <documents folder> --job <short name or name> [--jobs <file>] [--jobdir <folder>] [--month yyyy-mm] [--words]'); process.exit(3); }
  let job = null, all = null;
  if (f.jobs) {
    const d = JSON.parse(readFileSync(f.jobs, 'utf8')), sc = d.structuredContent || d.result?.structuredContent || d;
    all = (sc.jobs || []).filter((j) => j && j.slug);
    job = all.find((j) => ident(j.slug) === ident(f.job) || ident(j.name) === ident(f.job)) || null;
  }
  const doc = (n) => { const p = join(f.brain, n + '.md'); return existsSync(p) ? readFileSync(p, 'utf8') : ''; };
  const slug = job?.slug || f.job.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const p = processOf({ plan: doc('plan'), decisions: doc('decisions'), people: doc('people'), results: doc('results') }, { slug, name: job?.name || f.job, jobdir: f.jobdir, month: f.month, job, known: all });
  return f.words ? wordsOf(p) : JSON.stringify(p, null, 1);
}
const direct = () => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && direct()) {
  try { console.log(main(process.argv.slice(2))); } catch (e) { console.error(e.stack); process.exit(3); }
}
