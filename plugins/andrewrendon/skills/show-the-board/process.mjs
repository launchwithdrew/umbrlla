#!/usr/bin/env node
// One process on the board (M1.3): the plan, the keys and the count, read from the business's own company brain beside what
// show_board answered. Claude runs this in the business's own account; it reads only the files it is given, prints, writes
// nothing and makes no request of any kind.
//
//   node process.mjs --brain <documents folder> --job <short name or name> [--board <the counted board file>] [--pick <the pick's id>]
//                    [--jobs <show_board's answer>] [--jobdir <the job's folder>] [--month yyyy-mm] [--words]
//
// --brain: the brain's documents as files <name>.md (plan, decisions, people). --board: the counted board, saved as a file; --pick: the pick on
// it that is this job (without it, the fact `pick` in the job folder's facts.json). --jobs: what show_board answered (its
// structured content, saved as a file): gives the test result and what the owner did with the drafts. --jobdir: the job's
// own folder (beside the brain), to say whether it is still the version the owner approved. --month: the month whose
// corrections are counted (default: this month). Prints JSON, or with --words the same in plain words.
//
// What each view reads, and nothing else:
//   plan    plan.md: the job's section, its "Result we expect", each measure with its starting number and whether it was counted or
//           is the owner's estimate, the line "Money in:" (what it returns) and, if the plan has one, "Cost to run:".
//   keys    decisions.md ("Rulings, approvals and reviews"): every job drafts until the owner's plain yes, for one version of the
//           job, moves its key to asks (in Claude, the sending tool set to Always ask) or acts (the scheduled task's own lasting
//           approval, "Allow for all scheduled runs", in Manual mode); one step takes it back (Blocked). The key and the entry
//           behind it are named; a folder changed since the yes is drafts again until proven (M2.1); with show_board's key the
//           lower of the two is shown. The approval of the job is named with its version, and the job folder is compared with it.
//   count   the counted board: the pick's starting measure and each count on it, with the board format's own comparison (the same one the
//           board page draws, never worked out here); and the corrections of the month counted from decisions.md: the rows of kind
//           ruling dated in the month.
//   tested  the last run's checks (show_board): passed of total. A test result, never the owner's.
//   used    what the owner did with the drafts (show_board): sent as written, changed, did not send. Real use, never the test result.
// The three of tested, used and the change in the business (count) are separate and never fed from one another.

import { readFileSync, existsSync, readdirSync, statSync, realpathSync } from 'node:fs';
import { join, relative, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { compare, validate, CK_WORDS } from '../bring-in-the-board/board-format.mjs';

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
export function ruledOf(decisions, month, win = null) {
  const inside = (w) => (win ? w >= win.from && w < win.to : w.startsWith(month));
  const ids = entriesOf(decisions).filter((e) => kindOf(e) === 'ruling' && /^\d{4}-\d\d-\d\d$/.test(e.when) && inside(e.when)).map((e) => e.entry);
  return { month, n: ids.length, entries: ids };
}
// The holds still open: a hold row that no ruling "settles". With before (a date, yyyy-mm-dd) only rows dated before it count, which is
// what was open when a counting period ended.
export function holdsOpenOf(decisions, before = null) {
  const es = entriesOf(decisions).filter((e) => !before || (e.when && e.when < before));
  const settled = (id) => es.some((x) => kindOf(x) === 'ruling' && new RegExp(`settles ${id}\\b`).test(x.version));
  return es.filter((e) => kindOf(e) === 'hold' && !settled(e.entry)).map((e) => e.entry);
}
export function ownerOf(people) {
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
// The level of a key is read only from the field record.mjs writes at the end of a Version cell, "; key=<level>; job=<the
// job's folder name>; for=<the job's version>", never from the owner's words. It is written on an entry of kind key (record.mjs
// key, the owner's plain yes; record.mjs takeback, anyone the people document names, back to drafts) or, the older way, on the
// owner's ruling about the job's settings record. A move names one job and moves no other.
// M2.1: a key is for one version of the job. When the folder is no longer the version the yes was for, the job is drafts again
// until it is proven and the owner says yes for the new version. Given the server's key (show_board's job.key), the board shows
// the lower of the two halves: a key the server holds above drafts with no matching yes in the brain is drafts.
const KEYTAG = /; key=(drafts|asks|acts); job=([a-z0-9-]+)(?:; for=([0-9a-f]{12}))?$/;
const RANK = { drafts: 0, asks: 1, acts: 2 };
const BACK_STEP = 'In Claude, set the job\'s sending tool to Blocked on the connector\'s page, and remove it from the scheduled task\'s "Always allowed" list.';
// The valid key moves of one job, in the record's order: a move up is the owner's (an entry of kind key, or the older ruling
// on the job's settings record); a move back to drafts is anyone's the record script let write it (kind key), or the owner's ruling.
export function keyMovesOf(es, owner, slug) {
  const isOwner = (e) => !!owner && e.who.replace(/\s*\(.*$/, '').trim().toLowerCase() === owner.toLowerCase();
  const out = [];
  es.forEach((e, at) => {
    const t = KEYTAG.exec(e.version || '');
    if (!t || t[2] !== slug) return;
    const k = kindOf(e);
    if (!((k === 'ruling' && isOwner(e)) || (k === 'key' && (t[1] === 'drafts' || isOwner(e))))) return;
    const said = k === 'key' ? (/ "(.*)" Asked: /.exec(e.what) || /Said: "(.*)"$/.exec(e.what) || [, ''])[1] : (/^"(.*)" Asked: /.exec(e.what) || [, ''])[1];
    out.push({ at, level: t[1], for: t[3] || null, because: { entry: e.entry, who: e.who, when: e.when, said } });
  });
  return out;
}
// Second pass (B2): after the job changed since an earlier yes, acts needs a fresh proof of the version now: a proof entry
// (record.mjs proved) that confirms an approval of it, written before the yes to acts.
export function freshProofOf(es, moves, version, before = Infinity) {
  const changed = moves.some((m) => m.level !== 'drafts' && m.for && m.for !== version);
  if (!changed) return { needed: false, entry: null };
  const p = es.findIndex((e, i) => i < before && kindOf(e) === 'proof' && new RegExp(`It confirms E\\d+ again \\(job ${version}\\)`).test(e.what || ''));
  return { needed: true, entry: p >= 0 ? es[p].entry : null };
}
export function keysOf(decisions, people, { slug, jobdir, server } = {}) {
  const es = entriesOf(decisions), owner = ownerOf(people);
  const ap = es.filter((e) => kindOf(e) === 'approval' && e.what.includes(`(folder ${slug})`)).at(-1) || null;
  const now = jobdir && existsSync(jobdir) ? jobVersion(jobdir) : null;
  let approval = null;
  if (ap) {
    const approved = (ap.version.match(/^job ([0-9a-f]{12})/) || [])[1] || null;
    approval = { entry: ap.entry, who: ap.who, when: ap.when, version: approved, now, current: now && approved ? now === approved : null };
  }
  const moves = keyMovesOf(es, owner, slug);
  // The brain's half: the newest move, read one level at a time and for one version.
  let move = moves.at(-1) || null, key = move ? move.level : 'drafts', note = '';
  if (move && key !== 'drafts') {
    if (!move.for) {
      // review minor 3: an older row with no version is for no version: drafts
      key = 'drafts'; note = `${move.because.entry} names no version of the job, so it moves nothing: drafts until the owner says yes for this version (record.mjs key).`;
    } else if (now && move.for !== now) {
      key = 'drafts';
      note = `The job folder has changed since ${move.because.entry} moved the key to ${move.level} (for version ${move.for}, now ${now}): drafts again until proven, and the owner's yes for the new version, one level at a time. ${BACK_STEP}`;
    } else if (key === 'acts') {
      // B3: acts only from asks for the same version, since the last move back to drafts
      const lastBack = moves.map((m) => m.level).lastIndexOf('drafts');
      const asks = moves.slice(lastBack + 1, -1).filter((m) => m.level === 'asks' && m.for === move.for).at(-1);
      if (!asks) { key = 'drafts'; note = `${move.because.entry} moves the key to acts with no yes to asks before it for this version: a key moves one level at a time, so it is drafts.`; }
      else {
        const proof = freshProofOf(es, moves, move.for, move.at);
        if (proof.needed && !proof.entry) { key = 'asks'; note = `The job changed since an earlier yes, and no proof of version ${move.for} is recorded before ${move.because.entry} (record.mjs proved): it stays at asks until it is proven.`; move = asks; }
      }
    }
  }
  const brain = { level: key, move };
  // The server's half (Andrew's record, show_board's key). The board shows the lower of the two; a server level is read only
  // when a valid yes in the brain matches it by level, entry and version (review minor 1: not only the newest row).
  let half = 'both';
  if (server && typeof server === 'object' && RANK[server.level] !== undefined) {
    if (server.level === 'drafts') {
      if (key !== 'drafts') { key = 'drafts'; note = `Andrew's record shows the key at drafts${server.reason ? ` (${server.reason})` : ''}: the job is drafts. Record it in the brain too (record.mjs takeback). ${BACK_STEP}`; move = null; }
    } else {
      const match = moves.find((m) => m.level === server.level && m.because.entry === server.ruling && m.for === server.for_version);
      if (!match || (now && match.for !== now)) {
        key = 'drafts'; move = null;
        note = `Andrew's record shows the key at ${server.level}${server.ruling ? ` on ${server.ruling}` : ''}, with no recorded yes for it${now && match ? ' for the job as it is now' : ''} in the decisions document: moved with no recorded yes, so it is drafts. ${BACK_STEP}`;
      } else if (RANK[server.level] < RANK[key]) {
        key = server.level; move = match;
        note = `Andrew's record shows the key at ${server.level} on ${server.ruling}: the job is ${server.level}, the lower of the two records.`;
      }
    }
  } else half = 'brain';
  const keyNote = note || (half === 'brain' && key !== 'drafts' ? "Andrew's record was not read here, so this is the brain's half only." : '');
  if (!note) {
    if (!approval) note = 'No approval of this job is recorded.';
    else if (approval.current === false) note = `The job folder has changed since ${approval.entry} was approved: it is no longer the version the owner approved (${approval.version}, now ${approval.now}). It comes back for review.`;
  }
  return { key, because: move && move.level === key ? move.because : null, for: move && move.level === key ? move.for : null, approval, note, keyNote, half, brain: brain.level };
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
// The count is on the board: the pick's starting measure and each count under it (ruling E.1). The board format's compare works out each count's
// comparison; it is read here and handed to the drawing as it comes, never worked out again. What cannot be read is said so, in words.
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
export function countFromBoard(board, pick, why) {
  const none = (w) => ({ pick: pick || null, measure: null, wants: null, counts: [], notRead: [w] });
  if (!isObj(board)) return none(why || 'there is no counted board in the Jobs folder yet (the newest file in its boards folder is the current one)');
  if (!pick) return none("no pick is named for this job: the job folder's facts.json has none");
  const v = validate(board);
  if (!v.ok) return none(`the counted board is not one the board format takes (${v.errors[0]})`);
  const k = (board.picks || []).find((x) => isObj(x) && x.id === pick);
  if (!k) return none(`the counted board has no pick "${pick}"`);
  const r = isObj(k.build) ? k.build : null;
  if (k.label !== 'approved' || !r || !isObj(r.proof) || !isObj(r.proof.measure)) return none('the board holds no record of this job to count against (the pick is not approved, or Build has not written its starting measure)');
  const cmp = compare(board)[pick];
  if (!cmp) return none('the board holds no counted starting measure for this job to count against');
  const counts = (Array.isArray(r.counts) ? r.counts : []).filter(isObj).map((c) => ({ ...c, comparison: cmp.counts.find((e) => e.id === c.id) || null }));
  return { pick, measure: r.proof.measure, wants: r.proof.wants || null, counts, notRead: [] };
}
// the counted board's own place: <business> - Jobs/boards/<yyyy-mm-dd>-board.json, the newest by name (a second on a day ends -2) is the current one
const BOARD_FILE = /^(\d{4}-\d\d-\d\d)-board(?:-(\d+))?\.json$/;
export function boardFiles(folder) {
  if (!folder || !existsSync(folder)) return [];
  return readdirSync(folder).map((f) => ({ f, m: BOARD_FILE.exec(f) })).filter((x) => x.m).map((x) => ({ file: x.f, day: x.m[1], n: x.m[2] ? Number(x.m[2]) : 1 }))
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.n - b.n));
}
export function newestBoardFile(folder) { const l = boardFiles(folder); return l.length ? join(folder, l[l.length - 1].file) : null; }
// the board in a Jobs folder: { board, why } (board null, and why in words, where there is none or it cannot be read)
export function boardIn(jobsdir) {
  const f = jobsdir ? newestBoardFile(join(jobsdir, 'boards')) : null;
  if (!f) return { board: null, why: null };
  try { return { board: JSON.parse(readFileSync(f, 'utf8')), why: null }; } catch { return { board: null, why: `the newest board file (${basename(f)}) is not a board saved as JSON` }; }
}
// the pick a job counts, from the one fact its folder holds
export function pickOfJob(jobdir) {
  try { const p = jobdir && existsSync(join(jobdir, 'facts.json')) ? JSON.parse(readFileSync(join(jobdir, 'facts.json'), 'utf8')).pick : null; return typeof p === 'string' && p ? p : null; } catch { return null; }
}

// ---- one process ----
const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
// The job is found one way for the plan, the keys and the count: by its whole name or its short name (its folder), case ignored,
// never by a part of either. The jobs the board knows are the ones show_board named and the folders the record names.
const ident = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export function folderesOf(decisions) {
  return [...new Set(entriesOf(decisions).flatMap((e) => { const a = /\(folder ([a-z0-9-]+)\)/.exec(e.what || ''), t = KEYTAG.exec(e.version || ''); return [a && a[1], t && t[2]].filter(Boolean); }))];
}
export function processOf({ plan, decisions, people, board, boardWhy }, { slug, name, jobdir, month, job, known: given, pick }) {
  const m = month || new Intl.DateTimeFormat('en-CA').format(new Date()).slice(0, 7);
  const checks = job?.runs?.[0]?.checks;
  const folders = folderesOf(decisions);
  const list = [...(given || (job ? [job] : [])).filter((j) => j && j.slug).map((j) => ({ slug: j.slug, name: j.name || null })), ...folders.map((f) => ({ slug: f, name: null }))];
  const asked = ident(name || slug), isKnown = list.some((j) => ident(j.slug) === ident(slug) || ident(j.slug) === asked || (j.name && ident(j.name) === asked));
  const inRecord = folders.some((f) => ident(f) === ident(slug) || ident(f) === asked);
  const planR = planOf(plan, { slug, name, whole: list.length > 0 && !isKnown });
  const names = [...new Set(list.map((j) => j.slug))];
  let match = null, keys = keysOf(decisions, people, { slug, jobdir, server: job?.key });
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
    count: { ...countFromBoard(board, pick || pickOfJob(jobdir), boardWhy), corrections: ruledOf(decisions, m) },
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
  else L.push(`Keys (${p.job.name}): ${k.key} on the record. ${k.because ? `${k.because.entry}, ${k.because.who}, ${k.because.when}, moved it${k.for ? `, for job version ${k.for}` : ''}.` : 'No ruling by the owner has moved this key.'} The setting itself is the owner's, in Claude; the board cannot see it.${k.keyNote ? ` ${k.keyNote}` : ''}`);
  if (k.unknown) { /* said above */ } else if (k.approval) L.push(`  Approval: ${k.approval.entry}, ${k.approval.who}, ${k.approval.when}, job version ${k.approval.version}${k.approval.current === true ? '; the job folder is still that version' : k.approval.current === false ? `; ${k.note}` : ''}`);
  else L.push(`  ${k.note}`);
  L.push(`Tested: ${p.tested ? `${p.tested.passed} of ${p.tested.total} checks passed on the last run` : 'no checks reported yet'}`);
  L.push(`In real use: ${p.used ? `the owner sent ${p.used.sent_as_is} as written, changed ${p.used.changed}, did not send ${p.used.not_sent}` : 'nothing yet'}`);
  const c = p.count;
  const said = (n, of) => (typeof of === 'number' ? `${n} of ${of}` : `${n}`), WHY = { n: 'the number is not said yet', of: 'what it is out of is not said yet', dates: 'its dates are not said yet', record: 'its record is not said yet', wants: 'the owner has not said which direction is good' };
  if (c.counts.length) {
    const m = c.measure;
    L.push(`Count (on the counted board; the start was ${said(m.n, m.of)} ${m.unit}, ${m.from} to ${m.to}):`);
    for (const x of c.counts) {
      const e = x.comparison, cmp = e && e.computed ? CK_WORDS.resultMid(e) : `no comparison yet (${e && WHY[e.why] ? WHY[e.why] : 'a part is not known yet'})`;
      L.push(`  ${say(x.from, 'dates not said')} to ${say(x.to, 'dates not said')}: ${typeof x.n === 'number' ? said(x.n, x.of) : 'not read'} ${say(x.unit, '')}: ${cmp}${Array.isArray(x.changed) && x.changed.length ? ` What changed: ${x.changed.join('; ')}.` : ''}`);
    }
  } else if (c.measure) L.push(`Count: the board holds the start (${said(c.measure.n, c.measure.of)} ${c.measure.unit}, ${c.measure.from} to ${c.measure.to}) and no count after the job yet.`);
  else L.push(`Count: ${(c.notRead && c.notRead[0]) || 'nothing is counted on the board yet'} (the board could not read it)`);
  L.push(`  Corrections in ${c.corrections.month} (the whole business's, not this job's): ${c.corrections.n} (rulings in the brain's dated history${c.corrections.n ? ': ' + c.corrections.entries.join(', ') : ''})`);
  return L.join('\n');
}

// What carry-in.mjs calls: every job in what show_board answered gets its process, read from the brain folder and the counted board in the
// Jobs folder (jobsdir/boards/, the newest file by name), the job's pick being the fact `pick` in the job's own folder.
export function attach(jobs, brain, { jobsdir, month } = {}) {
  const doc = (n) => { const f = join(brain, n + '.md'); return existsSync(f) ? readFileSync(f, 'utf8') : ''; };
  const docs = { plan: doc('plan'), decisions: doc('decisions'), people: doc('people') }, counted = boardIn(jobsdir);
  if (!docs.plan && !docs.decisions && !counted.board) return jobs;
  for (const s of Object.keys(jobs)) {
    const j = jobs[s];
    const jd = jobsdir && existsSync(join(jobsdir, s)) ? join(jobsdir, s) : null;
    jobs[s] = { ...j, process: processOf({ ...docs, board: counted.board, boardWhy: counted.why }, { slug: s, name: j.name, jobdir: jd, month, job: j, known: Object.keys(jobs).map((x) => ({ slug: x, name: jobs[x].name })) }) };
  }
  return jobs;
}

function main(argv) {
  const f = {};
  for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === '--words') f.words = true; else if (a.startsWith('--')) f[a.slice(2)] = argv[++i]; }
  if (!f.brain || !f.job) { console.error('use: process.mjs --brain <documents folder> --job <short name or name> [--board <file>] [--pick <id>] [--jobs <file>] [--jobdir <folder>] [--month yyyy-mm] [--words]'); process.exit(3); }
  let job = null, all = null;
  if (f.jobs) {
    const d = JSON.parse(readFileSync(f.jobs, 'utf8')), sc = d.structuredContent || d.result?.structuredContent || d;
    all = (sc.jobs || []).filter((j) => j && j.slug);
    job = all.find((j) => ident(j.slug) === ident(f.job) || ident(j.name) === ident(f.job)) || null;
  }
  const doc = (n) => { const p = join(f.brain, n + '.md'); return existsSync(p) ? readFileSync(p, 'utf8') : ''; };
  const slug = job?.slug || f.job.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  let board = null, boardWhy = null;
  if (f.board) { try { board = JSON.parse(readFileSync(f.board, 'utf8')); } catch { boardWhy = `${basename(f.board)} is not a board saved as JSON`; } }
  const p = processOf({ plan: doc('plan'), decisions: doc('decisions'), people: doc('people'), board, boardWhy }, { slug, name: job?.name || f.job, jobdir: f.jobdir, month: f.month, job, known: all, pick: f.pick });
  return f.words ? wordsOf(p) : JSON.stringify(p, null, 1);
}
const direct = () => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && direct()) {
  try { console.log(main(process.argv.slice(2))); } catch (e) { console.error(e.stack); process.exit(3); }
}
